import type { Lang } from '../sim/types.ts'
import type { Mood, Speaker } from './types.ts'

export interface Take {
  decoded: AudioBuffer
  fish: boolean
  voice?: string
}

type Entry = Take & { bytes: number; expires: number }
const budget = 4 * 1024 * 1024

/** Short-lived per-TV cache. The language and server stay fixed for its lifetime.
 * Never persist speech or player names in the browser. */
export class VoiceBuffer {
  #ttsToken?: string
  private clips = new Map<string, Entry>()
  private bytes = 0

  constructor(
    private readonly url: string,
    private lang: Lang,
  ) {}

  setTtsToken(token: string | undefined) {
    this.#ttsToken = token
  }

  clear() {
    this.clips.clear()
    this.bytes = 0
  }

  private remove(key: string) {
    const entry = this.clips.get(key)
    if (entry) this.bytes -= entry.bytes
    this.clips.delete(key)
  }

  async get(
    line: { text: string; mood?: Mood; speaker?: Speaker },
    signal: AbortSignal,
    audio: AudioContext,
  ): Promise<Take> {
    const body = JSON.stringify({ lang: this.lang, text: line.text, mood: line.mood, speaker: line.speaker })
    const hit = this.clips.get(body)
    if (hit && hit.expires > performance.now()) {
      this.clips.delete(body)
      this.clips.set(body, hit)
      return hit
    }
    this.remove(body)
    if (window.navigator?.onLine === false) throw Error()
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (this.#ttsToken) headers['X-TTS-Token'] = this.#ttsToken
    const response = await fetch(this.url, {
      method: 'POST',
      headers,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      body,
      signal,
    })
    signal.throwIfAborted()
    if (
      !response.ok ||
      response.headers.get('content-type')?.split(';')[0] !== 'audio/mpeg' ||
      Number(response.headers.get('content-length')) > 524288
    )
      throw Error()
    const voice = response.headers.get('x-voice')?.trim() || undefined
    const fish = !!voice?.startsWith('fish:')
    const data = await response.arrayBuffer()
    if (!data.byteLength || data.byteLength > 524288 || signal.aborted) throw Error()
    const decoded = await audio.decodeAudioData(data)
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
