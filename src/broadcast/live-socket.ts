import type { Lang } from '../sim/types.ts'
import { MAX_PACKETS, validOpusPacket } from './live-packet.ts'
import { isMood, isSpeaker, plainLine, type Mood, type Speaker } from './voice-line.ts'

const protocol = 'mh-tts-v1'
const maxPending = 8
const maxBuffered = 16 * 1024
const handshakeMs = 1800
const idleMs = 30_000
const responseMs = 6000

type Line = { lang: Lang; text: string; mood?: Mood; speaker?: Speaker }
type Start = { voice: string; provider: 'fish' | 'neural'; preSkip: number; cached: boolean }
type Sink = {
  sent?(): void
  start(info: Start): void
  packet(packet: Uint8Array): void
  end(): void
  error(edgeOnly: boolean): void
}
type Pending = {
  id: number
  sink: Sink
  speak?: string // Cleared only after send succeeds. Never replay a possibly billed line.
  started: boolean
  packets: number
  timer?: ReturnType<typeof setTimeout>
}

function readFrame(data: unknown) {
  if (data instanceof ArrayBuffer) {
    return { id: new DataView(data).getUint32(0), packet: new Uint8Array(data, 4) }
  }
  if (typeof data !== 'string' || data.length > 512) throw Error()
  const message: Record<string, unknown> = JSON.parse(data)
  return { id: message.id, message }
}

function startInfo(message: Record<string, unknown>): Start | undefined {
  const { provider, voice, preSkip, cached } = message
  if (
    Object.keys(message).length !== 9 ||
    message.codec !== 'opus' ||
    message.sampleRate !== 48000 ||
    message.channels !== 1 ||
    (provider !== 'fish' && provider !== 'neural') ||
    typeof voice !== 'string' ||
    !/^(fish|edge):[a-f0-9]{24}$/.test(voice) ||
    voice.startsWith('fish:') !== (provider === 'fish') ||
    typeof preSkip !== 'number' ||
    !Number.isInteger(preSkip) ||
    preSkip < 0 ||
    preSkip >= 960 ||
    typeof cached !== 'boolean'
  )
    return
  return { voice, provider, preSkip, cached }
}

function report(sink: Sink, edgeOnly: boolean) {
  try {
    sink.error(edgeOnly)
  } catch {
    // A disposed decoder must not interrupt the other speaker's fallback.
  }
}

function rejected(sink: Sink) {
  // Even a synchronous WebSocket constructor failure returns a usable cancel handle first.
  let cancelled = false
  queueMicrotask(() => {
    if (!cancelled) report(sink, false)
  })
  return () => {
    cancelled = true
  }
}

/** One lazy connection for the TV's foreground, prefetch and reaction lines. */
export class LiveSocket {
  #token?: string
  #socket?: WebSocket
  private timer?: ReturnType<typeof setTimeout>
  private nextId = 0
  private pending = new Map<number, Pending>()

  constructor(private readonly url: string) {}

  setToken(token?: string) {
    if (this.#token === token) return
    this.#token = token
    this.close()
  }

  close() {
    const ws = this.#socket
    this.#socket = undefined
    clearTimeout(this.timer)
    if (ws) {
      ws.onopen = ws.onclose = ws.onerror = ws.onmessage = null
      try {
        ws.close()
      } catch {
        /* Already detached. */
      }
    }
    // A fallback can synchronously queue a new line on a fresh connection.
    const old = this.pending
    this.pending = new Map()
    for (const line of old.values()) {
      clearTimeout(line.timer)
      report(line.sink, line.speak === undefined)
    }
  }

  request({ lang, text, mood = 'calm', speaker = 'lead' }: Line, sink: Sink): () => void {
    if (this.#socket && this.#socket.readyState > WebSocket.OPEN) this.close()
    if (
      this.pending.size >= maxPending ||
      (this.#socket && this.#socket.bufferedAmount > maxBuffered) ||
      (lang !== 'tw' && lang !== 'en' && lang !== 'cn') ||
      !isMood(mood) ||
      !isSpeaker(speaker) ||
      typeof text !== 'string' ||
      !plainLine(text)
    )
      return rejected(sink)

    do {
      this.nextId = (this.nextId + 1) >>> 0 || 1
    } while (this.pending.has(this.nextId))
    const id = this.nextId
    const speak = JSON.stringify({ type: 'speak', id, lang, text, mood, speaker })
    const line: Pending = { id, speak, sink, started: false, packets: 0 }
    try {
      const ws = this.#socket ?? this.connect()
      if (ws.readyState === WebSocket.OPEN) {
        clearTimeout(this.timer)
        this.send(ws, line)
      }
      this.pending.set(id, line)
    } catch {
      this.close()
      return rejected(sink)
    }
    return () => {
      this.remove(line, true)
    }
  }

  private connect() {
    const url = new URL(this.url)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw Error()
    const scheme = url.protocol === 'https:' ? 'wss' : 'ws'
    const protocols = this.#token ? [protocol, 'tts.' + this.#token] : [protocol]
    const ws = new WebSocket(scheme + '://' + url.host + '/tts/live', protocols)
    this.#socket = ws
    ws.binaryType = 'arraybuffer'
    const lost = () => {
      if (this.#socket === ws) this.close()
    }
    this.timer = setTimeout(lost, handshakeMs)
    ws.onclose = ws.onerror = lost
    ws.onopen = () => {
      if (this.#socket !== ws) return
      if (ws.protocol !== protocol) return lost()
      clearTimeout(this.timer)
      try {
        for (const line of this.pending.values()) this.send(ws, line)
      } catch {
        lost()
      }
    }
    ws.onmessage = ({ data }) => {
      if (this.#socket !== ws) return
      try {
        this.receive(data)
      } catch {
        // Unaddressable frames invalidate the connection. Never log raw messages.
        lost()
      }
    }
    return ws
  }

  private send(ws: WebSocket, line: Pending) {
    if (line.speak === undefined) return
    ws.send(line.speak)
    line.speak = undefined
    line.timer = setTimeout(() => this.fail(line), responseMs)
    // Keep a local notification failure from retrying an already sent line.
    if (line.sink.sent) {
      try {
        line.sink.sent()
      } catch {
        // The transport still has its own response deadline.
      }
    }
  }

  // Check progress in batches instead of allocating a new timer for every packet.
  private watch(line: Pending, remaining = MAX_PACKETS * 20 + responseMs) {
    const count = line.packets
    line.timer = setTimeout(
      () => {
        if (line.packets === count || remaining <= responseMs) this.fail(line)
        else this.watch(line, remaining - responseMs)
      },
      Math.min(responseMs, remaining),
    )
  }

  private remove(line: Pending, cancel = false) {
    if (this.pending.get(line.id) !== line) return false
    this.pending.delete(line.id)
    clearTimeout(line.timer)
    const ws = this.#socket
    if (!ws) return true
    if (cancel && line.speak === undefined) {
      try {
        ws.send(JSON.stringify({ type: 'cancel', id: line.id }))
      } catch {
        this.close()
        return true
      }
    }
    if (!this.pending.size) {
      if (ws.readyState === WebSocket.OPEN) this.timer = setTimeout(() => this.close(), idleMs)
      else this.close()
    }
    return true
  }

  private fail(line: Pending) {
    if (this.remove(line, true)) report(line.sink, true)
  }

  private receive(data: unknown) {
    const { id, packet, message } = readFrame(data)
    if (typeof id !== 'number' || !Number.isInteger(id) || id < 1 || id > 0xffffffff) throw Error()
    const line = this.pending.get(id)
    if (!line) return // Late frame for a cancelled or completed line.
    if (line.speak !== undefined) throw Error()
    try {
      if (packet) {
        if (!line.started || line.packets >= MAX_PACKETS || !validOpusPacket(packet)) return this.fail(line)
        line.packets++
        return line.sink.packet(packet)
      }
      if (message.type === 'start' && !line.started) {
        const info = startInfo(message)
        if (!info) return this.fail(line)
        line.started = true
        clearTimeout(line.timer)
        this.watch(line)
        return line.sink.start(info)
      }
      if (message.type === 'error') {
        this.remove(line)
        return report(line.sink, message.code !== 'mp3' || Object.keys(message).length !== 3)
      }
      if (message.type === 'end' && line.packets && Object.keys(message).length === 2) {
        this.remove(line)
        try {
          line.sink.end()
        } catch {
          report(line.sink, true)
        }
        return
      }
    } catch {
      // The decoder may reject a valid header or packet. Stop only this stream.
    }
    this.fail(line)
  }
}
