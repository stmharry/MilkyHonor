import { WebSocket, WebSocketServer } from 'ws'
import { Bucket, type RequestLimits } from './limits.ts'
import { BufferedSpeech, readLine, type SpeechCache } from './tts.ts'
import { maxSpeechBytes } from './speech-body.ts'

const protocol = 'mh-tts-v1'

// The grant is offered as a second protocol. Never echo it, even on LAN.
export function liveGrant(header?: string) {
  const offered = header?.split(',').map((v) => v.trim())
  if (offered?.[0] !== protocol || offered.length > 2) return false
  if (offered.length === 1) return undefined
  return /^tts\.[\w-]{32}$/.test(offered[1]) ? offered[1].slice(4) : false
}

export class LiveSockets {
  readonly server = new WebSocketServer({
    noServer: true,
    clientTracking: false,
    maxPayload: maxSpeechBytes,
    maxFragments: 16,
    maxBufferedChunks: 64,
    perMessageDeflate: false,
    handleProtocols: () => protocol,
  })
  private clients = new Map<WebSocket, { pong: boolean; last: number }>()

  constructor(
    private speech: SpeechCache,
    private limits: RequestLimits,
  ) {}

  get size() {
    return this.clients.size
  }

  attach(ws: WebSocket, ip: string, authorized: () => boolean) {
    const state = { pong: true, last: performance.now() }
    this.clients.set(ws, state)
    const lines = new Map<number, AbortController>()
    const commands = new Bucket(32, 8)
    const stop = () => {
      for (const controller of lines.values()) controller.abort()
      lines.clear()
    }
    const drop = () => {
      stop()
      ws.terminate()
    }
    const send = (payload: Buffer | string) => {
      if (ws.readyState !== WebSocket.OPEN || ws.bufferedAmount + payload.length > 128 * 1024) return drop()
      try {
        ws.send(payload)
      } catch {
        drop()
      }
    }
    ws.on('pong', () => {
      state.pong = true
    })
    ws.on('error', drop)
    ws.on('close', () => {
      stop()
      this.clients.delete(ws)
      if (!this.clients.size) this.speech.closeIdle?.()
    })
    ws.on('message', (data, binary) => {
      const now = performance.now()
      if (binary || ws.readyState !== WebSocket.OPEN || !commands.take(now)) return drop()
      let command
      try {
        command = JSON.parse(data.toString())
      } catch {
        return drop()
      }
      if (!command || typeof command !== 'object') return drop()
      const { type, id, ...fields } = command
      if (!Number.isInteger(id) || id < 1 || id > 0xffffffff) return drop()
      if (type === 'cancel' && !Object.keys(fields).length) {
        lines.get(id)?.abort()
        lines.delete(id)
        return
      }
      if (type !== 'speak' || lines.has(id) || !authorized()) return drop()
      const line = readLine(fields)
      if (!line) return drop()
      if (lines.size >= 4 || this.limits.check(ip)) {
        send(JSON.stringify({ type: 'error', id, code: 'rate' }))
        return
      }
      state.last = now
      const controller = new AbortController()
      lines.set(id, controller)
      const complete = (code?: string) => {
        // A delayed completion from a cancelled request cannot close a new
        // request reusing that id or append stale audio to its timeline.
        if (lines.get(id) !== controller) return
        lines.delete(id)
        send(JSON.stringify(code ? { type: 'error', id, code } : { type: 'end', id }))
      }
      void this.speech
        .live(line, controller.signal, {
          start(voice, preSkip, cached) {
            if (!controller.signal.aborted)
              send(
                JSON.stringify({
                  type: 'start',
                  id,
                  voice,
                  codec: 'opus',
                  sampleRate: 48_000,
                  channels: 1,
                  preSkip,
                  provider: voice.startsWith('fish:') ? 'fish' : 'neural',
                  cached,
                }),
              )
          },
          packet(bytes) {
            if (controller.signal.aborted) return
            const frame = Buffer.allocUnsafe(4 + bytes.length)
            frame.writeUInt32BE(id)
            bytes.copy(frame, 4)
            send(frame)
          },
        })
        .then(
          () => complete(),
          (err) => complete(err instanceof BufferedSpeech ? err.code : 'edge'),
        )
    })
  }

  heartbeat(now: number) {
    for (const [ws, state] of this.clients) {
      if (!state.pong || now - state.last > 120_000) ws.terminate()
      else if (ws.readyState === WebSocket.OPEN) {
        state.pong = false
        ws.ping()
      }
    }
  }

  close() {
    for (const ws of this.clients.keys()) ws.terminate()
    this.server.close()
  }
}
