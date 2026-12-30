import { LiveOutput } from './live-output.ts'
import { LiveSocket } from './live-socket.ts'
import type { FightChain } from './fight-chain.ts'
import { isMood, isSpeaker, maxSpeechBytes, plainLine, readClauses } from './voice-line.ts'
import { responseBytes } from './response.ts'
import type { Lang } from '../sim/types.ts'
import type { Mood, Speaker, VoiceClause } from './types.ts'

interface Buffered {
  decoded: AudioBuffer
  live?: never
  fish: boolean
  voice?: string
}

interface Streaming {
  live: LiveOutput
  decoded?: never
  fish: boolean
  voice: string
  claim(): void
}

export type Take = Buffered | Streaming
export const duration = (take: Take) => (take.live ? take.live.playLength : take.decoded.duration)
export type Copy = { text: string; mood?: Mood; speaker?: Speaker; clauses?: VoiceClause[] }
type Entry = Buffered & { bytes: number; expires: number }
const budget = 4 * 1024 * 1024

/** Short-lived per-TV cache. The language and server stay fixed for its lifetime.
 * Never persist speech or player names in the browser. */
export class VoiceBuffer {
  #ttsToken?: string
  private socket?: LiveSocket
  private preflight = 0
  private clips = new Map<string, Entry>()
  private bytes = 0

  constructor(
    private readonly url: string,
    private lang: Lang,
  ) {}

  prepare(audio: AudioContext) {
    if (audio.audioWorklet && typeof window.WebSocket === 'function') void LiveOutput.prepare(audio)
  }

  preconnect(audio: AudioContext, key?: string) {
    if (!audio.audioWorklet || typeof window.WebSocket !== 'function' || window.navigator?.onLine === false)
      return
    const epoch = ++this.preflight
    void LiveOutput.prepare(audio).then((supported) => {
      if (!supported || epoch !== this.preflight || audio.state === 'closed') return
      const socket = (this.socket ??= new LiveSocket(this.url))
      socket.setToken(this.#ttsToken)
      socket.preconnect(key ? { key, lang: this.lang } : undefined)
    })
  }

  setTtsToken(token: string | undefined) {
    if (token !== this.#ttsToken) this.preflight++
    this.#ttsToken = token
    this.socket?.setToken(token)
  }

  leaveMatch() {
    this.preflight++
    this.socket?.leaveMatch()
  }

  clear() {
    this.preflight++
    this.socket?.close()
    this.clips.clear()
    this.bytes = 0
  }

  private remove(key: string) {
    const entry = this.clips.get(key)
    if (entry) this.bytes -= entry.bytes
    this.clips.delete(key)
  }

  // Resolve on the first playable packet, or two after a real underrun. Before adoption
  // the preparation owns cancellation, afterwards the mixer owns the tail.
  private stream(
    line: Copy,
    signal: AbortSignal,
    audio: AudioContext,
    resetDeadline?: () => void,
    fight?: FightChain,
  ) {
    const socket = (this.socket ??= new LiveSocket(this.url))
    socket.setToken(this.#ttsToken)
    return new Promise<Streaming | boolean>((resolve, reject) => {
      let output: LiveOutput | undefined
      let done = false
      let cancel = () => {}
      const detach = () => signal.removeEventListener('abort', abort)
      const abort = () => {
        done = true
        clearTimeout(timer)
        cancel()
        output?.stop()
        detach()
        reject(signal.reason)
      }
      const fallback = (edgeOnly: boolean) => {
        if (done) {
          fight?.cancel()
          output?.fail()
          return
        }
        done = true
        clearTimeout(timer)
        detach()
        cancel()
        output?.stop()
        resolve(edgeOnly)
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      signal.addEventListener('abort', abort, { once: true })
      try {
        const sink: Parameters<LiveSocket['request']>[1] = {
          // The opening WebGL draw can block delivery of the socket's open event.
          // Give Fish its response window only once speak has actually left the TV.
          sent() {
            timer = setTimeout(() => fallback(true), 4450)
            resetDeadline?.()
          },
          start({ voice, provider, preSkip }) {
            if (done) return
            const live = (output = new LiveOutput(audio, preSkip, () => cancel()))
            void live.ready.then(
              () => {
                if (done) return
                done = true
                clearTimeout(timer)
                resolve({ live, fish: provider === 'fish', voice, claim: detach })
              },
              () => fallback(true),
            )
          },
          packet(bytes) {
            output?.packet(bytes)
          },
          end(sent) {
            if (sent !== undefined) fight?.drained(sent)
            output?.finish()
          },
          error: fallback,
        }
        if (fight) {
          const steering = socket.open({ ...fight.opening, lang: this.lang, speaker: 'lead' }, sink)
          cancel = () => steering.cancel()
          fight.attach(steering)
        } else cancel = socket.request({ ...line, lang: this.lang }, sink)
      } catch {
        fallback(true)
      }
    })
  }

  async get(
    line: Copy,
    signal: AbortSignal,
    audio: AudioContext,
    resetDeadline?: () => void,
    edgeOnly = false,
    fight?: FightChain,
    liveOnly = false,
  ): Promise<Take> {
    const { speaker, mood } = line
    const text = plainLine(line.text)
    const clauses = line.clauses === undefined ? undefined : readClauses(this.lang, line.clauses, text)
    if (
      !text ||
      (line.clauses !== undefined && !clauses) ||
      (speaker !== undefined && !isSpeaker(speaker)) ||
      (mood !== undefined && !isMood(mood))
    )
      throw Error('Invalid speech')
    const copy = { text, mood, speaker, clauses }
    const body = JSON.stringify({ lang: this.lang, ...copy })
    const opener = fight && !fight.separate
    const hit = !opener && this.clips.get(body)
    if (hit && hit.expires > performance.now()) {
      this.clips.delete(body)
      this.clips.set(body, hit)
      return hit
    }
    if (!opener) this.remove(body)
    if (window.navigator?.onLine === false) throw Error()
    edgeOnly ||= !!fight?.edgeOnly
    if (
      !edgeOnly &&
      !fight?.separate &&
      audio.state !== 'closed' &&
      audio.audioWorklet &&
      typeof window.WebSocket === 'function' &&
      (await LiveOutput.prepare(audio))
    ) {
      signal.throwIfAborted()
      const result = await this.stream(copy, signal, audio, resetDeadline, fight)
      signal.throwIfAborted()
      if (typeof result !== 'boolean') return result
      edgeOnly = result
      // Give the legacy chain its own network/decoder deadline.
      resetDeadline?.()
    }
    if (liveOnly) throw Error('Optional live voice unavailable')
    if (opener) fight.fallback(edgeOnly)
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (edgeOnly) headers['X-TTS-Fallback'] = 'edge'
    if (this.#ttsToken) headers['X-TTS-Token'] = this.#ttsToken
    let payload = body
    if (edgeOnly && clauses) payload = JSON.stringify({ lang: this.lang, text, mood, speaker })
    else if (clauses && new TextEncoder().encode(body).length > maxSpeechBytes)
      payload = JSON.stringify({ lang: this.lang, clauses, mood, speaker })
    const response = await fetch(this.url, {
      method: 'POST',
      headers,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      body: payload,
      signal,
    })
    const data = await responseBytes(response, 'audio/mpeg', 512 * 1024, signal)
    signal.throwIfAborted()
    if (!data.byteLength) throw Error()
    const voice = response.headers.get('x-voice')?.trim() || undefined
    const fish = !!voice?.startsWith('fish:')
    const decoded = await audio.decodeAudioData(data.buffer.slice(0, data.byteLength))
    signal.throwIfAborted()
    if (!(decoded.duration > 0 && decoded.duration <= 75)) throw Error()
    const bytes = decoded.length * decoded.numberOfChannels * Float32Array.BYTES_PER_ELEMENT
    if (bytes > 0 && bytes <= budget) {
      // Retry the preferred voice soon after a provider fallback.
      const expires = performance.now() + (fish ? 180000 : 15000)
      this.remove(body) // Two concurrent turns can finish decoding the same line.
      while (this.clips.size >= 12 || this.bytes + bytes > budget)
        this.remove(this.clips.keys().next().value!)
      this.clips.set(body, { decoded, fish, voice, bytes, expires })
      this.bytes += bytes
    }
    return { decoded, fish, voice }
  }
}
