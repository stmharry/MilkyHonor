import { MsEdgeTTS, OUTPUT_FORMAT, type ProsodyOptions } from 'msedge-tts'
import {
  fightLimits,
  isMood,
  isSpeaker,
  joinClauses,
  plainLine,
  readClauses,
  type Mood,
  type Speaker,
  type VoiceClause,
} from '../src/broadcast/voice-line.ts'
import type { FightInput } from './fight-input.ts'
import { FishAudio, FishResponseError } from './fish.ts'
import { FishBudgetExceeded } from './fish-budget.ts'
import { LiveTake, opusKey, replay, validTake, type Listener } from './live-take.ts'
import { ClipStore } from './clip-store.ts'
import { speechDirectory, voiceLabel } from './env.ts'
import { validFishMp3 } from './fish-mp3.ts'
import type { Lang } from '../src/sim/types.ts'

export const voices = {
  tw: 'zh-TW-YunJheNeural',
  cn: 'zh-CN-YunjianNeural',
  en: 'en-US-GuyNeural',
} as const
export const cohosts = {
  tw: 'zh-TW-HsiaoChenNeural',
  cn: 'zh-CN-XiaoxiaoNeural',
  en: 'en-US-JennyNeural',
} as const
const maxClip = 512 * 1024
const maxBytes = 24 * 1024 * 1024
type Line = { lang: Lang; text: string; mood?: Mood; speaker?: Speaker; clauses?: VoiceClause[] }
type Clip = { voice: string; bytes: Buffer }
type Engine = (voice: string, text: string, signal: AbortSignal, options: ProsodyOptions) => Promise<Buffer>
const prosody = {
  hype: { rate: '+12%', pitch: ['+6Hz', '+5Hz'] },
  shock: { rate: '+8%', pitch: ['+7Hz', '+6Hz'] },
  tense: { rate: '+4%', pitch: ['+2Hz', '+1Hz'] },
  playful: { rate: '+0%', pitch: ['+3Hz', '+2Hz'] },
  calm: { rate: '-5%', pitch: ['+0Hz', '+1Hz'] },
  analytic: { rate: '-4%', pitch: ['-1Hz', '+0Hz'] },
  dry: { rate: '-4%', pitch: ['-3Hz', '-2Hz'] },
  somber: { rate: '-8%', pitch: ['-4Hz', '-3Hz'] },
} satisfies Record<Mood, { rate: string; pitch: string[] }>

function edgeVoice({ lang, speaker }: Line) {
  return speaker === 'cohost' ? cohosts[lang] : voices[lang]
}

function alternateVoice({ lang, speaker }: Line) {
  if (lang === 'tw') return speaker === 'cohost' ? voices.tw : cohosts.tw
}

const lineFields = new Set(['lang', 'text', 'mood', 'speaker', 'clauses'])
export function readLine(value: unknown): (Line & { mood: Mood; speaker: Speaker }) | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  if (!Object.hasOwn(value, 'lang')) return
  const hasText = Object.hasOwn(value, 'text')
  const structured = Object.hasOwn(value, 'clauses')
  const hasMood = Object.hasOwn(value, 'mood')
  const hasSpeaker = Object.hasOwn(value, 'speaker')
  if (Object.keys(value).some((key) => !lineFields.has(key))) return
  const fields = value as Record<string, unknown>
  const { lang, text } = fields
  const mood = hasMood ? fields.mood : 'calm'
  const speaker = hasSpeaker ? fields.speaker : 'lead'
  if (lang !== 'tw' && lang !== 'cn' && lang !== 'en') return
  if (!isMood(mood) || !isSpeaker(speaker) || (hasText && typeof text !== 'string')) return
  if (structured) {
    const clauses = readClauses(lang, fields.clauses, hasText ? text : undefined)
    if (!clauses) return
    return { lang, text: joinClauses(lang, clauses), speaker, mood, clauses }
  }
  if (!hasText || typeof text !== 'string') return
  const normalized = plainLine(text)
  if (normalized) return { lang, text: normalized, mood, speaker }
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

class SpeechTimeout extends Error {}

// Only use the ordinary HTTP Fish path if no live request was dispatched.
// An ambiguous failure after dispatch must never buy the same text again.
export class BufferedSpeech extends Error {
  constructor(readonly code: 'mp3' | 'edge') {
    super(code)
  }
}

type FishFallback = FishBudgetExceeded['reason'] | 'auth' | 'quota' | 'timeout' | 'upstream' | 'invalid-mp3'
const nextWarning = new Map<FishFallback, number>()

// Share the throttle across TVs and speakers. Never log a raw exception,
// request, response body, voice identity or line of commentary.
function warnFishFallback(error: unknown) {
  let category: FishFallback = 'upstream'
  let code = ''
  if (error instanceof FishBudgetExceeded) category = error.reason
  else if (error instanceof SpeechTimeout) category = 'timeout'
  else if (error instanceof FishResponseError) {
    const { status } = error
    if (status === 200) category = 'invalid-mp3'
    else if (Number.isInteger(status) && status >= 100 && status <= 599) {
      if (status === 401 || status === 403) category = 'auth'
      if (status === 402) category = 'quota'
      code = ' HTTP ' + status
    }
  }
  const now = performance.now()
  if (now < (nextWarning.get(category) ?? 0)) return
  nextWarning.set(category, now + 30_000)
  console.warn('[tts] Fish -> Edge: ' + category + code)
}

async function bounded<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const abort = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new SpeechTimeout('Speech timed out'))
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
  private streams = new Map<string, LiveTake>()
  private steering = 0
  private writes = new Set<Promise<void>>()
  private size = 0
  private retryTaiwan = { lead: 0, cohost: 0 }
  private nextPitch: Partial<Record<Mood, number>> = {}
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

  private get busy() {
    return this.streams.size + this.pending.size + this.steering >= 6
  }

  private key({ lang, text, mood = 'calm', speaker = 'lead', clauses }: Line, voice: string) {
    // Keep the namespace outside the flat key. A literal separator in a
    // nickname must never turn a single beat into a different performance.
    if (clauses) return 'clauses:v1:' + JSON.stringify([lang, speaker, voice, mood, clauses])
    // The extra role field also invalidates older clips with different prosody.
    return [lang, speaker, voice, mood, text].join('|')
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
    if (bytes) return this.save(key, { voice: voiceLabel(voice), bytes })
  }

  private save(key: string, clip: Clip) {
    this.size -= this.clips.get(key)?.bytes.length ?? 0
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
    const mood = line.mood ?? 'calm'
    const { rate, pitch } = prosody[mood]
    const index = this.nextPitch[mood] ?? 0
    this.nextPitch[mood] = (index + 1) % pitch.length
    const bytes = await bounded(ms, (signal) =>
      this.engine(voice, line.text, signal, { rate, pitch: pitch[index] }),
    )
    if (!validMp3(bytes)) throw Error('Incomplete audio')
    return this.persist(this.key(line, voice), { voice: voiceLabel(voice), bytes })
  }

  private cachedEdge(line: Line) {
    const alternate = alternateVoice(line)
    return (
      this.cached(this.key(line, edgeVoice(line))) ?? (alternate && this.cached(this.key(line, alternate)))
    )
  }

  private async synthesize(line: Line, key: string, identity: string, fish?: FishAudio) {
    if (this.disk && fish) {
      const clip = await this.restore(key, identity)
      if (clip) return clip
    }
    // An Opus-only cache from a previous host cannot be sent as audio/mpeg.
    // A legacy viewer can use Edge without a second paid synthesis.
    if (fish?.supportsLive && (await this.disk?.has(opusKey(key)))) fish = undefined
    const start = performance.now()
    let remaining = this.deadline
    if (fish?.ready) {
      const provider = fish
      try {
        const clip = await bounded(provider.timeout, (signal) =>
          provider.request(line.lang, line.text, signal, line.mood, line.speaker, line.clauses),
        )
        return this.persist(key, clip)
      } catch (error) {
        warnFishFallback(error)
        if (!(error instanceof FishBudgetExceeded)) {
          provider.unavailable()
          remaining = Math.min(remaining, Math.max(1, 5200 - (performance.now() - start)))
        }
      }
    }
    const cached = this.cachedEdge(line)
    if (cached) return cached
    const primary = edgeVoice(line)
    const alternate = alternateVoice(line)
    if (this.disk) {
      const clip =
        (await this.restore(this.key(line, primary), primary)) ??
        (alternate && (await this.restore(this.key(line, alternate), alternate)))
      if (clip) return clip
    }
    if (!alternate) return this.requestEdge(line, primary, remaining)
    const speaker = line.speaker ?? 'lead'
    const started = performance.now()
    // A listed voice can be unavailable at a particular Edge region. Stay in
    // Taiwanese Mandarin, share the remaining deadline and periodically retry.
    if (started >= this.retryTaiwan[speaker]) {
      try {
        return await this.requestEdge(line, primary, Math.ceil(remaining * 0.36))
      } catch {
        this.retryTaiwan[speaker] = performance.now() + 60_000
      }
    }
    return this.requestEdge(line, alternate, Math.max(1, remaining - (performance.now() - started)))
  }

  private provider(line: Line) {
    return line.speaker === 'cohost' && !this.fish?.hasCohost(line.lang) ? undefined : this.fish
  }

  async live(line: Line, signal: AbortSignal, sink: Listener): Promise<void> {
    signal.throwIfAborted()
    const fish = this.provider(line)
    if (!fish?.supportsLive) throw new BufferedSpeech('mp3')
    const identity = fish.identity(line.lang, line.mood, line.text, line.speaker)
    const key = this.key(line, identity)
    const recordKey = opusKey(key)
    const hit = this.cached(recordKey)
    if (hit) return replay(hit.bytes, hit.voice, sink, signal)
    const current = this.streams.get(key)
    if (current) return current.subscribe(signal, sink)
    // A legacy TV may already have paid for this line. Reuse its MP3 job.
    if (this.pending.has(key) || this.clips.has(key)) throw new BufferedSpeech('mp3')
    if (this.busy) throw new BufferedSpeech('edge')
    const take = new LiveTake(voiceLabel(identity))
    this.streams.set(key, take)
    take.signal.addEventListener('abort', () => this.streams.delete(key), { once: true })
    const subscribed = take.subscribe(signal, sink)
    void this.produce(line, key, take, fish).catch((error) => {
      if (take.signal.aborted) return
      if (!(error instanceof BufferedSpeech)) {
        warnFishFallback(error)
        if (!(error instanceof FishBudgetExceeded)) fish.unavailable()
      }
      take.finish(error instanceof BufferedSpeech ? error : new BufferedSpeech('edge'))
    })
    return subscribed
  }

  private async produce(line: Line, key: string, take: LiveTake, fish: FishAudio) {
    const recordKey = opusKey(key)
    if (this.disk) {
      const bytes = await this.disk.snapshot(recordKey, (bytes) => validTake(recordKey, bytes))
      take.signal.throwIfAborted()
      if (bytes) {
        this.save(recordKey, { voice: take.voice, bytes })
        return take.cached(bytes)
      }
      if (await this.disk.has(key)) throw new BufferedSpeech('mp3')
    }
    take.signal.throwIfAborted()
    if (!fish.ready) throw new BufferedSpeech('edge')
    // Bound both time to first packet and gaps. Synthesis may outlast the
    // startup deadline as long as audio is arriving for the listening TVs.
    const timeout = new AbortController()
    const signal = AbortSignal.any([timeout.signal, take.signal])
    const expire = () => timeout.abort(new SpeechTimeout())
    const idle = setTimeout(expire, fish.timeout)
    const total = setTimeout(expire, 75_000)
    try {
      await fish.stream(
        line.lang,
        line.text,
        signal,
        line.mood ?? 'calm',
        line.speaker ?? 'lead',
        (bytes, skip) => {
          signal.throwIfAborted()
          idle.refresh()
          take.append(bytes, skip)
        },
        line.clauses,
      )
      signal.throwIfAborted()
    } catch (error) {
      throw timeout.signal.aborted ? timeout.signal.reason : error
    } finally {
      clearTimeout(idle)
      clearTimeout(total)
    }
    const bytes = take.record(recordKey)
    take.finish()
    this.save(recordKey, { voice: take.voice, bytes })
    // Resolve all subscribers before touching disk. A slow or unavailable
    // volume may lose a persistence opportunity, never a spoken line.
    const disk = this.disk
    if (disk && this.writes.size < 24) {
      const write = new Promise<void>((resolve) => setImmediate(resolve))
        .then(() => disk.write(recordKey, bytes))
        .catch(() => {})
        .finally(() => this.writes.delete(write))
      this.writes.add(write)
    }
  }

  // A fight belongs to one viewer. It has no immutable key, no subscribers
  // and no reason to retain any Opus after delivery.
  async steer(input: FightInput, cancel: AbortSignal, sink: Listener): Promise<number> {
    cancel.throwIfAborted()
    const { first, feed } = input
    const { lang, speaker, text, mood, cue } = first
    const fish = this.provider(first)
    if (!fish?.supportsLive) throw new BufferedSpeech('mp3')
    if (this.busy || !fish.ready) throw new BufferedSpeech('edge')
    const timeout = new AbortController()
    const signal = AbortSignal.any([cancel, timeout.signal])
    const expire = () => timeout.abort(new SpeechTimeout())
    const total = setTimeout(expire, fightLimits.deadlineMs)
    const startup = setTimeout(expire, fish.timeout)
    let started = false
    this.steering++
    try {
      await fish.stream(
        lang,
        text,
        signal,
        mood,
        speaker,
        (bytes, skip) => {
          signal.throwIfAborted()
          if (!started) {
            started = true
            clearTimeout(startup)
            sink.start(fish.label(lang, mood, text, speaker), skip, false)
            signal.throwIfAborted()
          }
          sink.packet(bytes)
        },
        undefined,
        { feed, cue },
      )
      signal.throwIfAborted()
      return feed.sent
    } catch (error) {
      cancel.throwIfAborted()
      warnFishFallback(timeout.signal.aborted ? timeout.signal.reason : error)
      if (!(error instanceof FishBudgetExceeded)) fish.unavailable()
      throw new BufferedSpeech('edge')
    } finally {
      clearTimeout(startup)
      clearTimeout(total)
      this.steering--
    }
  }

  closeIdle() {
    this.fish?.closeIdle()
  }

  async flush() {
    this.closeIdle()
    await Promise.all(this.writes)
  }

  say(line: Line, edgeOnly = false): Promise<Clip> {
    // An existing host may only have a Fish anchor. Give its new analyst
    // a distinct voice. Explicitly assigning the same ID still opts into
    // sequential single-voice delivery, even across a cache restart.
    const fish = edgeOnly ? undefined : this.provider(line)
    const identity = fish?.identity(line.lang, line.mood, line.text, line.speaker) ?? edgeVoice(line)
    const key = this.key(line, identity)
    // Cache hits remain usable during provider backoff. Only read an Edge
    // fallback before trying Fish if the primary is currently unavailable.
    const cached =
      this.cached(key) ?? (!fish || (!this.disk && !fish.ready) ? this.cachedEdge(line) : undefined)
    if (cached) return Promise.resolve(cached)
    const current = this.pending.get(key)
    if (current) return current
    if (fish && (this.streams.has(key) || this.clips.has(opusKey(key)))) return this.say(line, true)
    if (this.busy) return Promise.reject(Error('Busy'))
    // One slot covers the full fallback chain, including the gap between
    // providers. Multiple TVs watching the same play share the same request.
    const job = this.synthesize(line, key, identity, fish).finally(() => this.pending.delete(key))
    this.pending.set(key, job)
    return job
  }
}
