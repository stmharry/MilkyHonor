import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts'
import type { Lang } from '../src/sim/types.ts'

export const voices = {
  tw: 'zh-TW-YunJheNeural',
  cn: 'zh-CN-YunjianNeural',
  en: 'en-US-GuyNeural',
} as const
const alternate = 'zh-TW-HsiaoChenNeural'
const maxClip = 512 * 1024
const maxBytes = 16 * 1024 * 1024
type Line = { lang: Lang; text: string }
type Clip = { voice: string; bytes: Buffer }
type Engine = (voice: string, text: string, signal: AbortSignal) => Promise<Buffer>

export function readLine(value: unknown): Line | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const { lang, text } = value as Record<string, unknown>
  if (lang !== 'tw' && lang !== 'cn' && lang !== 'en') return
  // Only flat, short, plain-text callouts. Never accept voice IDs or SSML.
  if (Object.keys(value).length !== 2 || typeof text !== 'string' || [...text].length > 240) return
  if (/[<>\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(text)) return
  const normalized = text
    .normalize('NFC')
    .replace(/[\p{Cf}]/gu, '')
    .trim()
    .replace(/\s+/gu, ' ')
  if (!/[\p{L}\p{N}]/u.test(normalized)) return
  return { lang, text: normalized }
}

// The requested 48 kbps, 24 kHz MPEG-2 layer III stream contains 144-byte
// frames. Check the entire response so a partial stream cannot poison the cache.
export function validMp3(bytes: Buffer) {
  if (bytes.length < 288 || bytes.length > maxClip || bytes.length % 144) return false
  for (let i = 0; i < bytes.length; i += 144) {
    if (bytes[i] !== 0xff || (bytes[i + 1] & 0xfe) !== 0xf2 || (bytes[i + 2] & 0xfe) !== 0x64) return false
  }
  return true
}

const edge: Engine = async (voice, text, signal) => {
  const engine = new MsEdgeTTS({ connectionTimeoutMs: 3000, synthesisTimeoutMs: 3200 })
  const cancel = () => engine.close()
  signal.addEventListener('abort', cancel, { once: true })
  try {
    await engine.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)
    signal.throwIfAborted()
    // msedge-tts permits SSML input, so encode even a literal ampersand.
    const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    const { audioStream } = engine.toStream(escaped)
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of audioStream) {
      signal.throwIfAborted()
      size += chunk.length
      if (size > maxClip) throw Error('Clip too long')
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  } finally {
    signal.removeEventListener('abort', cancel)
    engine.close()
  }
}

export class SpeechCache {
  private clips = new Map<string, Clip>()
  private pending = new Map<string, Promise<Clip>>()
  private size = 0
  private retryTaiwan = 0

  constructor(
    private engine: Engine = edge,
    private deadline = 3500,
    private limit = 160,
    private capacity = maxBytes,
  ) {}

  private async request(voice: string, text: string, ms: number) {
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(Error('Speech timed out'))
          abort.abort()
        }, ms)
      })
      const bytes = await Promise.race([this.engine(voice, text, abort.signal), timeout])
      if (!validMp3(bytes)) throw Error('Incomplete audio')
      return { voice, bytes }
    } finally {
      clearTimeout(timer)
    }
  }

  private getClip({ lang, text }: Line, voice: string, ms: number): Promise<Clip> {
    const key = [lang, voice, text].join('|')
    const cached = this.clips.get(key)
    if (cached) {
      this.clips.delete(key)
      this.clips.set(key, cached)
      return Promise.resolve(cached)
    }
    const current = this.pending.get(key)
    if (current) return current
    if (this.pending.size >= 6) return Promise.reject(Error('Busy'))
    const job = this.request(voice, text, ms)
      .then((clip) => {
        this.size += clip.bytes.length
        this.clips.set(key, clip)
        while (this.clips.size > this.limit || this.size > this.capacity) {
          const oldest = this.clips.keys().next().value!
          this.size -= this.clips.get(oldest)!.bytes.length
          this.clips.delete(oldest)
        }
        return clip
      })
      .finally(() => this.pending.delete(key))
    this.pending.set(key, job)
    return job
  }

  async say(line: Line): Promise<Clip> {
    const primary = voices[line.lang]
    if (line.lang !== 'tw') return this.getClip(line, primary, this.deadline)
    const started = performance.now()
    // A listed voice can be unavailable at a particular Edge region. Stay in
    // Taiwanese Mandarin, share the original deadline and periodically retry.
    const cached = (voice: string) => this.clips.has([line.lang, voice, line.text].join('|'))
    if (cached(primary) || (started >= this.retryTaiwan && !cached(alternate))) {
      try {
        return await this.getClip(line, primary, Math.ceil(this.deadline * 0.36))
      } catch {
        this.retryTaiwan = performance.now() + 60_000
      }
    }
    return this.getClip(line, alternate, Math.max(1, this.deadline - (performance.now() - started)))
  }
}
