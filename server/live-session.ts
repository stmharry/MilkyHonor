import { readClause } from '../src/broadcast/voice-line.ts'
import { speechToken } from '../src/room-code.ts'
import type { Lang } from '../src/sim/types.ts'
import { DelayedSpeech } from './delayed-speech.ts'
import { FightInput, readOpening } from './fight-input.ts'
import type { Listener } from './live-take.ts'
import { Bucket } from './limits.ts'
import { BufferedSpeech, readLine, type SpeechCache } from './speech-core.ts'

export const protocol = 'mh-tts-v1'

// The grant is offered as a second protocol. Never echo it, even on LAN.
export function liveGrant(header?: string) {
  const offered = header?.split(',').map((v) => v.trim())
  if (offered?.[0] !== protocol || offered.length > 2) return false
  if (offered.length === 1) return undefined
  const token = offered[1].slice(4)
  return offered[1].startsWith('tts.') && speechToken(token) ? token : false
}

interface Connection {
  readonly readyState: number
  readonly bufferedAmount: number
  send(data: string | Buffer): void
  drop(): void
}
type Follow = (key: string, ip: string, listener: DelayedSpeech, lang: Lang) => (() => void) | undefined

/** Transport-independent protocol. Both runtimes use exactly the same
 * cancellation, duplicate-id, speaker ownership and paid-prefix rules. */
export function liveSession(
  ws: Connection,
  ip: string,
  speech: SpeechCache,
  authorized: () => boolean,
  limited: () => boolean,
  active: (now: number) => void,
  follow?: Follow,
) {
  const lines = new Map<number, { controller: AbortController; input?: FightInput }>()
  const commands = new Bucket(32, 8)
  let delayed: DelayedSpeech | undefined
  let unbind: (() => void) | undefined
  const steering = () => [...lines.values()].some(({ input }) => input?.first.speaker === 'lead')
  const unsubscribe = () => {
    unbind?.()
    unbind = undefined
    delayed?.detach()
    delayed = undefined
  }
  const cancel = (id: number) => {
    const line = lines.get(id)
    if (!line) return
    lines.delete(id)
    line.controller.abort()
    line.input?.close()
  }
  const stop = () => {
    unsubscribe()
    for (const id of lines.keys()) cancel(id)
  }
  const drop = () => {
    stop()
    ws.drop()
  }
  const send = (payload: Buffer | string) => {
    if (ws.readyState !== 1 || ws.bufferedAmount + payload.length > 128 * 1024) return drop()
    try {
      ws.send(payload)
    } catch {
      drop()
    }
  }
  const receive = (data: string) => {
    const now = performance.now()
    if (ws.readyState !== 1 || !commands.take(now)) return drop()
    let command
    try {
      command = JSON.parse(data)
    } catch {
      return drop()
    }
    if (!command || typeof command !== 'object') return drop()
    const { type, id, ...fields } = command
    if (type === 'follow') {
      const { key, lang } = fields
      if (
        !authorized() ||
        Object.keys(command).length !== 3 ||
        typeof key !== 'string' ||
        !/^[A-Za-z0-9_-]{32}$/.test(key) ||
        (lang !== 'tw' && lang !== 'cn' && lang !== 'en')
      )
        return drop()
      unsubscribe()
      // Never expose the presence, contents or timing of a future frame.
      // Unknown, expired and misbound subscriptions retain ordinary TTS.
      const listener = new DelayedSpeech(
        lang,
        speech,
        () => authorized() && ws.readyState === 1 && lines.size < 4 && !steering() && !limited(),
      )
      unbind = follow?.(key, ip, listener, lang)
      if (unbind) delayed = listener
      return
    }
    if (!Number.isInteger(id) || id < 1 || id > 0xffffffff) return drop()
    if (type === 'cancel' && !Object.keys(fields).length) return cancel(id)
    if (!authorized()) return drop()
    if (type === 'append' || type === 'close') {
      const line = lines.get(id)
      if (line && !line.input) return drop()
      // A legitimate final packet can cross an idle stop, rejection or
      // cancel. Validate it, but never reopen the stream or spend again.
      if (type === 'close') {
        if (Object.keys(fields).length) return drop()
        return line?.input?.close()
      }
      const clause = readClause(fields)
      if (!clause) return drop()
      return line?.input?.append(clause, () => !limited())
    }
    if (lines.has(id)) return drop()
    const opening = type === 'open' ? readOpening(fields) : undefined
    const line = type === 'speak' ? readLine(fields) : opening
    if (!line) return drop()
    const occupied = opening && [...lines.values()].some(({ input }) => input?.first.speaker === opening.speaker)
    const warm = !occupied && lines.size < 4 ? delayed?.claim(line, opening) : undefined
    if (occupied || (!warm && (lines.size + Number(!!delayed?.busy) >= 4 || limited()))) {
      send(JSON.stringify({ type: 'error', id, code: 'rate' }))
      return
    }
    active(now)
    const controller = warm?.controller ?? new AbortController()
    const input = opening && (warm?.input ?? new FightInput(opening))
    lines.set(id, { controller, input })
    const complete = (code?: string, sent?: number) => {
      // A delayed completion from a cancelled request cannot close a new
      // request reusing that id or append stale audio to its timeline.
      if (lines.get(id)?.controller !== controller) return
      lines.delete(id)
      input?.close()
      send(JSON.stringify(code ? { type: 'error', id, code } : { type: 'end', id, sent }))
    }
    const sink: Listener = {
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
    }
    const result = warm
      ? warm.attach(sink).then((count) => (opening ? count : undefined))
      : input
        ? speech.steer(input, controller.signal, sink)
        : speech.live(line, controller.signal, sink)
    void result.then(
      (sent) => complete(undefined, sent ?? undefined),
      (err) => complete(err instanceof BufferedSpeech ? err.code : 'edge'),
    )
  }
  return { receive, stop, drop }
}
