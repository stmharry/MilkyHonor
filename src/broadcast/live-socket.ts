import type { Lang } from '../sim/types.ts'
import { MAX_PACKETS, validOpusPacket } from './live-packet.ts'
import {
  fightLimits,
  isMood,
  isSpeaker,
  maxSpeechBytes,
  plainLine,
  readClause,
  readClauses,
  type Mood,
  type Speaker,
  type VoiceClause,
} from './voice-line.ts'

const protocol = 'mh-tts-v1'
const maxPending = 8
const maxBuffered = 16 * 1024
const handshakeMs = 1800
const idleMs = 30_000
const matchIdleMs = 90_000
const responseMs = 6000
const encoder = new TextEncoder()

type Line = { lang: Lang; text?: string; mood?: Mood; speaker?: Speaker; clauses?: readonly VoiceClause[] }
type Opening = VoiceClause & { lang: Lang; speaker: Speaker }
export type Steering = {
  append(clause: VoiceClause): boolean
  close(): void
  cancel(): void
}
type Start = { voice: string; provider: 'fish' | 'neural'; preSkip: number; cached: boolean }
type Sink = {
  sent?(): void
  start(info: Start): void
  packet(packet: Uint8Array): void
  end(sent?: number): void
  error(edgeOnly: boolean): void
}
type Pending = {
  id: number
  sink: Sink
  flat: boolean
  sent: boolean
  input?: Input
  started: boolean
  packets: number
  timer?: ReturnType<typeof setTimeout>
}
type Input = {
  speaker: Speaker
  closed: boolean
  count: number
  chars: number
  bytes: number
  deadline?: ReturnType<typeof setTimeout>
}

function fields(value: object, allowed: string[]) {
  if (!value || typeof value !== 'object' || !Object.hasOwn(value, 'lang')) return false
  const proto = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) return false
  return Reflect.ownKeys(value).every((key) => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    return typeof key === 'string' && allowed.includes(key) && descriptor?.enumerable && 'value' in descriptor
  })
}

function language(lang: Lang) {
  return lang === 'tw' || lang === 'en' || lang === 'cn'
}

function accept(input: Input, text: string) {
  const chars = input.chars + [...text].length
  const bytes = input.bytes + encoder.encode(text).length
  if (input.count >= fightLimits.clauses || chars > fightLimits.characters || bytes > fightLimits.bytes)
    return false
  input.count++
  input.chars = chars
  input.bytes = bytes
  return true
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

function rejected(sink: Sink, edgeOnly = false): Steering {
  // Even a synchronous WebSocket constructor failure returns a usable cancel handle first.
  let cancelled = false
  queueMicrotask(() => {
    if (!cancelled) report(sink, edgeOnly)
  })
  return {
    append: () => false,
    close() {},
    cancel() {
      cancelled = true
    },
  }
}

/** One lazy connection for the TV's foreground, prefetch and reaction lines. */
export class LiveSocket {
  #token?: string
  #active = false
  #follow?: string
  #attached = false
  #socket?: WebSocket
  #queued: { line: Pending; data: string }[] = []
  private timer?: ReturnType<typeof setTimeout>
  private nextId = 0
  private pending = new Map<number, Pending>()

  constructor(private readonly url: string) {}

  setToken(token?: string) {
    if (this.#token === token) return
    this.#token = token
    this.close()
  }

  preconnect(follow?: { key: string; lang: Lang }): void {
    if (this.#socket && this.#socket.readyState > WebSocket.OPEN) this.disconnect()
    const alreadyWarm = this.#active && this.#socket
    this.#active = true
    const previous = this.#follow
    if (follow && fields(follow, ['key', 'lang']) && Object.hasOwn(follow, 'key')) {
      const { key, lang } = follow
      if (typeof key === 'string' && /^[A-Za-z0-9_-]{32}$/.test(key) && language(lang))
        this.#follow = JSON.stringify({ type: 'follow', key, lang })
    }
    // A LAN watch can reconnect with a fresh subscription and no token change.
    if (previous !== this.#follow) this.#attached = false
    else if (alreadyWarm) return
    try {
      const ws = this.#socket ?? this.connect()
      if (ws.readyState === WebSocket.OPEN) this.attach(ws)
    } catch {
      this.disconnect()
    }
  }

  private attach(ws: WebSocket) {
    if (this.#follow && !this.#attached) {
      ws.send(this.#follow)
      this.#attached = true
    }
    if (!this.pending.size) this.idle(ws)
  }

  private idle(ws: WebSocket) {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      if (this.#socket === ws && !this.pending.size) this.disconnect()
    }, this.#active ? matchIdleMs : idleMs)
  }

  leaveMatch() {
    // A final credit may still be on its way. The game subscription owns
    // detaching the delayed listener, so leave that one request intact.
    this.#active = false
    this.#follow = undefined
    this.#attached = false
    if (!this.pending.size) this.disconnect()
  }

  close() {
    this.#active = false
    this.#follow = undefined
    this.disconnect()
  }

  // Transport loss keeps match state for the next request, without scheduling retries.
  private disconnect() {
    this.#attached = false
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
    this.#queued = []
    for (const line of old.values()) {
      clearTimeout(line.timer)
      clearTimeout(line.input?.deadline)
      report(line.sink, line.sent)
    }
  }

  request(value: Line, sink: Sink): () => void {
    if (!fields(value, ['lang', 'text', 'mood', 'speaker', 'clauses'])) return rejected(sink).cancel
    const { lang, mood = 'calm', speaker = 'lead' } = value
    if (!language(lang) || !isMood(mood) || !isSpeaker(speaker)) return rejected(sink).cancel
    const text = typeof value.text === 'string' ? plainLine(value.text) : undefined
    const clauses = readClauses(lang, value.clauses, value.text)
    if (value.clauses === undefined ? !text : !clauses) return rejected(sink).cancel
    return this.begin({ type: 'speak', lang, text, mood, speaker, clauses }, sink).cancel
  }

  open(value: Opening, sink: Sink): Steering {
    if (!fields(value, ['lang', 'speaker', 'text', 'mood', 'cue'])) return rejected(sink)
    const { lang, speaker, ...copy } = value
    const clause = readClause(copy)
    if (!language(lang) || !isSpeaker(speaker) || !clause) return rejected(sink)
    return this.begin({ type: 'open', lang, speaker, ...clause }, sink)
  }

  private begin(command: (Line & { type: 'speak' }) | (Opening & { type: 'open' }), sink: Sink): Steering {
    if (this.#socket && this.#socket.readyState > WebSocket.OPEN) this.disconnect()
    if (this.pending.size >= maxPending || (this.#socket && this.#socket.bufferedAmount > maxBuffered))
      return rejected(sink)
    let input: Input | undefined
    if (command.type === 'open') {
      for (const line of this.pending.values())
        if (line.input?.speaker === command.speaker) return rejected(sink)
      input = { speaker: command.speaker, count: 0, chars: 0, bytes: 0, closed: false }
      if (!accept(input, command.text)) return rejected(sink)
    }

    do {
      this.nextId = (this.nextId + 1) >>> 0 || 1
    } while (this.pending.has(this.nextId))
    const id = this.nextId
    const flat = command.type === 'speak' && !command.clauses
    const line: Pending = { id, sink, input, flat, sent: false, started: false, packets: 0 }
    try {
      let data = JSON.stringify({ id, ...command })
      // The host can reconstruct the validated joined text from the beats.
      if (command.type === 'speak' && command.clauses && encoder.encode(data).length > maxSpeechBytes)
        data = JSON.stringify({ id, ...command, text: undefined })
      const ws = this.#socket ?? this.connect()
      if (ws.readyState === WebSocket.OPEN) clearTimeout(this.timer)
      this.pending.set(id, line)
      this.write(ws, line, data)
    } catch {
      this.pending.delete(id)
      this.disconnect()
      return rejected(sink, line.sent)
    }
    return {
      append: (value) => {
        if (!input || input.closed || this.pending.get(id) !== line) return false
        if (this.#socket && this.#socket.bufferedAmount > maxBuffered) return false
        const clause = readClause(value)
        if (!clause || !accept(input, clause.text)) return false
        return this.control(line, { type: 'append', id, ...clause })
      },
      close: () => {
        if (!input || input.closed || this.pending.get(id) !== line) return
        input.closed = true
        this.control(line, { type: 'close', id })
      },
      cancel: () => {
        this.remove(line, true)
      },
    }
  }

  private control(line: Pending, command: object) {
    const ws = this.#socket
    if (ws && ws.bufferedAmount > maxBuffered) {
      this.fail(line)
      return false
    }
    try {
      if (!ws || ws.readyState > WebSocket.OPEN) throw Error()
      this.write(ws, line, JSON.stringify(command))
      return true
    } catch {
      this.disconnect()
      return false
    }
  }

  private write(ws: WebSocket, line: Pending, data: string) {
    if (ws.readyState !== WebSocket.OPEN || this.#queued.length) this.#queued.push({ line, data })
    else this.send(ws, line, data)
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
      if (this.#socket === ws) this.disconnect()
    }
    this.timer = setTimeout(lost, handshakeMs)
    ws.onclose = ws.onerror = lost
    ws.onopen = () => {
      if (this.#socket !== ws) return
      if (ws.protocol !== protocol) return lost()
      clearTimeout(this.timer)
      try {
        this.attach(ws)
        while (this.#socket === ws && this.#queued.length) {
          const { line, data } = this.#queued.shift()!
          this.send(ws, line, data)
        }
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

  private send(ws: WebSocket, line: Pending, data: string) {
    if (ws.bufferedAmount > maxBuffered) throw Error()
    if (line.sent) return ws.send(data)
    // Only legacy flat speak treats a synchronous send exception as definitely unsent.
    if (!line.flat) line.sent = true
    ws.send(data)
    line.sent = true
    line.timer = setTimeout(() => this.fail(line), responseMs)
    if (line.input) line.input.deadline = setTimeout(() => this.fail(line), fightLimits.deadlineMs)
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
    if (this.#queued.length) this.#queued = this.#queued.filter((entry) => entry.line !== line)
    clearTimeout(line.timer)
    clearTimeout(line.input?.deadline)
    const ws = this.#socket
    if (!ws) return true
    if (cancel && line.sent) {
      try {
        ws.send(JSON.stringify({ type: 'cancel', id: line.id }))
      } catch {
        this.disconnect()
        return true
      }
    }
    if (!this.pending.size) {
      if (ws.readyState === WebSocket.OPEN) this.idle(ws)
      else if (!this.#active || ws.readyState > WebSocket.OPEN) this.disconnect()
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
    if (!line.sent) throw Error()
    try {
      if (packet) {
        if (!line.started || line.packets >= MAX_PACKETS || !validOpusPacket(packet)) return this.fail(line)
        line.packets++
        return line.sink.packet(packet)
      }
      if (message.type === 'start' && !line.started) {
        const info = startInfo(message)
        if (!info || (line.input && (info.cached || info.provider !== 'fish'))) return this.fail(line)
        line.started = true
        clearTimeout(line.timer)
        this.watch(line)
        return line.sink.start(info)
      }
      if (message.type === 'error') {
        const { code } = message
        if (Object.keys(message).length !== 3 || (code !== 'mp3' && code !== 'edge' && code !== 'rate'))
          return this.fail(line)
        this.remove(line)
        return report(line.sink, !!line.input || line.started || code !== 'mp3')
      }
      if (message.type === 'end' && line.packets) {
        const { sent } = message
        if (Object.keys(message).length !== (line.input ? 3 : 2)) return this.fail(line)
        if (
          line.input &&
          (typeof sent !== 'number' || !Number.isInteger(sent) || sent < 1 || sent > line.input.count)
        )
          return this.fail(line)
        this.remove(line)
        try {
          if (typeof sent === 'number') line.sink.end(sent)
          else line.sink.end()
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
