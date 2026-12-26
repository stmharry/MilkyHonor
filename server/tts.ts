import { MsEdgeTTS, OUTPUT_FORMAT, type ProsodyOptions } from 'msedge-tts'
import { isMood, plainLine, type Mood } from '../src/broadcast/voice-line.ts'
import { FishAudio } from './fish.ts'
import { ClipStore } from './clip-store.ts'
import { speechDirectory } from './env.ts'
import { validFishMp3 } from './fish-mp3.ts'
import type { Lang } from '../src/sim/types.ts'

export const voices = {
  tw: 'zh-TW-YunJheNeural',
  cn: 'zh-CN-YunjianNeural',
  en: 'en-US-GuyNeural',
} as const
const alternate = 'zh-TW-HsiaoChenNeural'
const maxClip = 512 * 1024
const maxBytes = 24 * 1024 * 1024
type Line = { lang: Lang; text: string; mood?: Mood }
type Clip = { voice: string; bytes: Buffer }
type Engine = (voice: string, text: string, signal: AbortSignal, options: ProsodyOptions) => Promise<Buffer>
const prosody = {
  hype: { rate: '+12%', pitch: '+6Hz' },
  shock: { rate: '+10%', pitch: '+8Hz' },
  tense: { rate: '+9%', pitch: '+3Hz' },
  playful: { rate: '+3%', pitch: '+4Hz' },
  calm: { rate: '-2%', pitch: '+0Hz' },
} satisfies Record<Mood, ProsodyOptions>

export function readLine(value: unknown): Required<Line> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  if (!Object.hasOwn(value, 'lang') || !Object.hasOwn(value, 'text')) return
  const hasMood = Object.hasOwn(value, 'mood')
  if (Object.keys(value).length !== (hasMood ? 3 : 2)) return
  const fields = value as Record<string, unknown>
  const { lang, text } = fields
  const mood = hasMood ? fields.mood : 'calm'
  if (lang !== 'tw' && lang !== 'cn' && lang !== 'en') return
  if (!isMood(mood) || typeof text !== 'string') return
  const normalized = plainLine(text)
  if (normalized) return { lang, text: normalized, mood }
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

const edge: Engine = async (voice, text, signal, options) => {
  const engine = new MsEdgeTTS({ connectionTimeoutMs: 3000, synthesisTimeoutMs: 3200 })
  const cancel = () => engine.close()
  signal.addEventListener('abort', cancel, { once: true })
  try {
    await engine.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)
    signal.throwIfAborted()
    // msedge-tts permits SSML input, so encode even a literal ampersand.
    const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    const { audioStream } = engine.toStream(escaped, options)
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

async function bounded<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const abort = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(Error('Speech timed out'))
        abort.abort()
      }, ms)
    })
    return await Promise.race([run(abort.signal), timeout])
  } finally {
    clearTimeout(timer)
  }
}

export class SpeechCache {
  private clips = new Map<string, Clip>()
  private pending = new Map<string, Promise<Clip>>()
  private size = 0
  private retryTaiwan = 0
  private disk?: ClipStore

  constructor(
    private engine: Engine = edge,
    private deadline = 3500,
    private limit = 240,
    private capacity = maxBytes,
    // Injecting a test engine is hermetic, even on a host with credentials.
    private fish: FishAudio | undefined = engine === edge ? FishAudio.configured() : undefined,
    storage?: ClipStore | string | false,
  ) {
    if (
      storage === undefined &&
      engine === edge &&
      !process.env.NODE_TEST_CONTEXT &&
      process.env.NODE_ENV !== 'test'
    )
      storage = speechDirectory()
    if (storage) this.disk = typeof storage === 'string' ? new ClipStore(storage) : storage
  }

  private key({ lang, text, mood = 'calm' }: Line, voice: string) {
    // Hosts may already have S3 audio rendered with the earlier text and
    // sampling settings. Invalidate only that provider's old deliveries.
    if (voice.startsWith('fish:')) voice += ':v2'
    return [lang, voice, mood, text].join('|')
  }

  private cached(key: string) {
    const clip = this.clips.get(key)
    if (clip) {
      this.clips.delete(key)
      this.clips.set(key, clip)
      this.disk?.touch(key)
    }
    return clip
  }

  private async persist(key: string, clip: Clip) {
    // Complete the atomic rename before a successful response. A subsequent
    // host process can serve it even if the party host restarts immediately.
    if (this.disk) await this.disk.write(key, clip.bytes)
    return this.save(key, clip)
  }

  private async restore(key: string, voice: string) {
    const bytes = await this.disk?.read(key, voice.startsWith('fish:') ? validFishMp3 : validMp3)
    // Reconstruct the public label from the configured voice used to derive
    // the hash. Neither a nickname nor a private reference goes in a file.
    if (bytes) return this.save(key, { voice, bytes })
  }

  private save(key: string, clip: Clip) {
    this.size += clip.bytes.length
    this.clips.set(key, clip)
    while (this.clips.size > this.limit || this.size > this.capacity) {
      const oldest = this.clips.keys().next().value!
      this.size -= this.clips.get(oldest)!.bytes.length
      this.clips.delete(oldest)
    }
    return clip
  }

  private async requestEdge(line: Line, voice: string, ms: number) {
    const bytes = await bounded(ms, (signal) =>
      this.engine(voice, line.text, signal, prosody[line.mood ?? 'calm']),
    )
    if (!validMp3(bytes)) throw Error('Incomplete audio')
    return this.persist(this.key(line, voice), { voice, bytes })
  }

  private cachedEdge(line: Line) {
    return (
      this.cached(this.key(line, voices[line.lang])) ??
      (line.lang === 'tw' ? this.cached(this.key(line, alternate)) : undefined)
    )
  }

  private async synthesize(line: Line, key: string) {
    if (this.disk && this.fish) {
      const clip = await this.restore(key, this.fish.label(line.lang, line.mood, line.text))
      if (clip) return clip
    }
    const start = performance.now()
    let remaining = this.deadline
    if (this.fish?.ready) {
      const provider = this.fish
      try {
        const clip = await bounded(provider.timeout, (signal) =>
          provider.request(line.lang, line.text, signal, line.mood),
        )
        return this.persist(key, clip)
      } catch {
        // Never relay upstream error text or attach the HTTP request to an error.
        provider.unavailable()
        remaining = Math.min(remaining, Math.max(1, 5200 - (performance.now() - start)))
      }
    }
    const cached = this.cachedEdge(line)
    if (cached) return cached
    const primary = voices[line.lang]
    if (this.disk) {
      const clip =
        (await this.restore(this.key(line, primary), primary)) ??
        (line.lang === 'tw' && (await this.restore(this.key(line, alternate), alternate)))
      if (clip) return clip
    }
    if (line.lang !== 'tw') return this.requestEdge(line, primary, remaining)
    const started = performance.now()
    // A listed voice can be unavailable at a particular Edge region. Stay in
    // Taiwanese Mandarin, share the remaining deadline and periodically retry.
    if (started >= this.retryTaiwan) {
      try {
        return await this.requestEdge(line, primary, Math.ceil(remaining * 0.36))
      } catch {
        this.retryTaiwan = performance.now() + 60_000
      }
    }
    return this.requestEdge(line, alternate, Math.max(1, remaining - (performance.now() - started)))
  }

  say(line: Line): Promise<Clip> {
    const key = this.key(line, this.fish?.identity(line.lang, line.mood, line.text) ?? voices[line.lang])
    // Cache hits remain usable during provider backoff. Only read an Edge
    // fallback before trying Fish if the primary is currently unavailable.
    const cached =
      this.cached(key) ?? (!this.fish || (!this.disk && !this.fish.ready) ? this.cachedEdge(line) : undefined)
    if (cached) return Promise.resolve(cached)
    const current = this.pending.get(key)
    if (current) return current
    if (this.pending.size >= 6) return Promise.reject(Error('Busy'))
    // One slot covers the full fallback chain, including the gap between
    // providers. Multiple TVs watching the same play share the same request.
    const job = this.synthesize(line, key).finally(() => this.pending.delete(key))
    this.pending.set(key, job)
    return job
  }
}
