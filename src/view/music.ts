import type { Words } from '../sim/types.ts'
import { audioWait } from './audio-wait.ts'
import core from './core-music.json' with { type: 'json' }
import endingCues from './endings.json' with { type: 'json' }

export const trackNames = {
  'milky-rollcall': ['奶氏家族點名歌 · 原版', 'Milky Roll Call · Original', '奶氏家族点名歌 · 原版'],
  'milky-lofi': ['Lo-Fi 茶館混音', 'Lo-Fi Teahouse', 'Lo-Fi 茶馆混音'],
  'milky-jazz': ['爵士派對混音', 'Bossa Party', '爵士派对混音'],
  'milky-chiptune': ['8-Bit 電玩混音', '8-Bit Arcade', '8-Bit 电玩混音'],
  'milky-guofeng': ['古風峽谷混音', 'Canyon Orchestra', '古风峡谷混音'],
  'milky-edm': ['派對電音混音', 'Arcade Dance Mix', '派对电音混音'],
  'milky-swing': ['大樂團搖擺爵士', 'Big Band Swing', '大乐团摇摆爵士'],
  'milky-funk': ['放克爵士', 'Funk & Acid Jazz', '放克爵士'],
  'milky-bollywood': ['印度寶萊塢舞曲', 'Bollywood Bhangra', '印度宝莱坞舞曲'],
  'milky-matsuri': ['日本和風祭典', 'Matsuri Rock', '日本和风祭典'],
  'milky-eurobeat': ['歐陸節拍飄移', 'Eurobeat Drift', '欧陆节拍漂移'],
  'milky-latin': ['拉丁派對・騷莎', 'Latin Salsa Party', '拉丁派对・萨尔萨'],
  'milky-celtic': ['愛爾蘭酒館舞曲', 'Irish Celtic Jig', '爱尔兰酒馆舞曲'],
  'across-the-tea-gardens': ['穿越茶園', 'Across the Tea Gardens', '穿越茶园'],
} satisfies Record<string, Words>

export type Track = keyof typeof trackNames
type Ending = keyof typeof endingCues
type Recording = Track | Ending
export const endings = Object.keys(endingCues) as Ending[]
export const endingNames: Record<Ending, Words> = {
  'milky-victory': ['點名歌 · 全員凱旋', 'Roll Call · Victory Parade', '点名歌 · 全员凯旋'],
  'milky-defeat': ['點名歌 · 雨中散會', 'Roll Call · Rain Check', '点名歌 · 雨中散会'],
}
export const isEnding = (id: Recording): id is Ending => Object.hasOwn(endingCues, id)
// Some MP3 decoders keep all MPEG audio frames, including the encoder
// delay and trailing padding. Compare with the encoded size at 44.1 kHz,
// allowing for resampling. A gapless decoder needs no such offset.
export function endingRange(id: Ending, buffer: Pick<AudioBuffer, 'duration' | 'sampleRate'>) {
  const { intro, duration, encodedFrames } = endingCues[id]
  const untrimmed = Math.abs(buffer.duration * 44100 - encodedFrames * 1152) < 2
  const rate = buffer.sampleRate
  const offset = untrimmed ? Math.round((1105 * rate) / 44100) / rate : 0
  return { offset, start: intro + offset, end: untrimmed ? duration + offset : buffer.duration }
}
// Decoded masters target -16 LUFS. Preserve the level of the quieter legacy
// track without remastering its bytes or storing a second decoded buffer.
export const trackTrim = (id: Recording) => (id === 'across-the-tea-gardens' ? 10 ** (3.9 / 20) : 1)
export const battleLevel = 0.82
export const duckLevel = 10 ** (-5 / 20)
export type Duck = (start: number) => () => void
export type MusicMode = Track | 'auto'
export const tracks = Object.keys(trackNames) as Track[]
export const coreTracks = core as Track[]
export function musicMode(value: unknown): MusicMode {
  return typeof value === 'string' && Object.hasOwn(trackNames, value) ? (value as Track) : 'auto'
}
export const playlists: Record<'lobby' | 'battle', readonly Track[]> = {
  lobby: [
    'milky-rollcall',
    'milky-lofi',
    'milky-swing',
    'milky-celtic',
    'milky-jazz',
    'milky-funk',
    'milky-guofeng',
    'milky-latin',
    'milky-chiptune',
    'milky-matsuri',
    'milky-edm',
  ],
  battle: [
    'milky-guofeng',
    'milky-eurobeat',
    'milky-bollywood',
    'milky-edm',
    'milky-matsuri',
    'milky-funk',
    'across-the-tea-gardens',
    'milky-chiptune',
    'milky-swing',
    'milky-latin',
  ],
}

// A blocked first installation may leave serviceWorker.ready pending forever.
// Keep at most one compressed copy per extra song until claim or the deadline.
const heard = new Map<string, ArrayBuffer>()
function shareWithInstaller(worker: ServiceWorkerContainer, url: string, bytes: ArrayBuffer) {
  const address = new URL(url, document.baseURI).href
  if (heard.has(address)) return
  heard.set(address, bytes.slice(0))
  if (heard.size > 1) return
  const flush = () => {
    worker.removeEventListener('controllerchange', flush)
    clearTimeout(timer)
    const receiver = worker.controller
    if (receiver)
      for (const [url, bytes] of heard) {
        try {
          receiver.postMessage({ type: 'heard', url, bytes }, [bytes])
        } catch {
          // Offline storage is optional. The worker may have stopped.
        }
      }
    heard.clear()
  }
  const timer = setTimeout(flush, 45_000)
  if (worker.controller) flush()
  else worker.addEventListener('controllerchange', flush, { once: true })
}

// While offline, skip unplayed tracks without issuing failing network requests.
// Restrict the lookup to this document's distribution, including pinned old tabs.
async function recording(id: Recording, signal: AbortSignal) {
  const url = './audio/' + id + '.mp3'
  const extended = !isEnding(id) && !coreTracks.includes(id)
  const fingerprint =
    globalThis.document?.querySelector?.<HTMLMetaElement>('meta[name=milky-build]')?.content
  let worker: ServiceWorkerContainer | undefined
  try {
    if (globalThis.isSecureContext) worker = navigator.serviceWorker
    if (extended && worker?.controller && !navigator.onLine) {
      const prefix = 'milky-honor/' + new URL('./', document.baseURI).href + '/'
      const cacheName = (await caches.keys()).find(
        (key) => key.startsWith(prefix) && key.endsWith('-' + fingerprint),
      )
      if (cacheName) return (await caches.match(url, { cacheName }))?.arrayBuffer()
    }
  } catch {
    // Private browsing may allow fetch but deny direct cache access.
  }
  const installing = worker && !worker.controller
  // Re-recordings keep their track IDs and saved selections. Before a
  // worker has control (including plain LAN HTTP), use the build's CDN key.
  // The installer still stores the verified bytes at the canonical URL.
  const request = fingerprint && !worker?.controller ? url + '?release=' + fingerprint : url
  const response = await fetch(request, { signal })
  if (!response.ok) return
  const bytes = await response.arrayBuffer()
  if (extended && worker && installing) shareWithInstaller(worker, url, bytes)
  return bytes
}

// Music is part of the game's Web Audio mix. Creating a media element for
// it also registers a media player with iOS and ties it to a different session.
export class Soundtrack {
  private mode: keyof typeof playlists = 'lobby'
  private index = { lobby: 0, battle: 0 }
  private sounded = false
  private failures = 0
  private context?: AudioContext
  private gain?: GainNode
  private source?: AudioBufferSourceNode
  private pending?: AbortController
  private warmup?: { id: Track; request: AbortController; bytes: Promise<ArrayBuffer | undefined> }
  private decoded?: { id: Recording; buffer: AudioBuffer }
  private ending?: Ending
  private introAt = 0
  private concluded = false
  private fadeIn = false
  private inlet?: GainNode
  private stopTail?: () => void
  private decoding?: Promise<AudioBuffer>
  private offset = 0
  private started = 0
  private level = 0
  private readonly foreground = new Set<{ start: number }>()
  private envelope?: { normal: number; start: number }
  private listeners = new Set<() => void>()
  private fallback?: Track
  private unavailable = new Set<Track>()

  constructor(
    private choice: MusicMode = 'auto',
    private readonly onStarted?: (context: AudioContext) => void,
  ) {}

  // Only the first installed lobby recording can get a head start. Leave
  // decoding and ownership of the audio session to the real playback path.
  warm() {
    const id = this.current.id
    if (this.warmup || this.pending || this.decoded || this.mode !== 'lobby') return
    if (isEnding(id) || !coreTracks.includes(id)) return
    const request = new AbortController()
    const timer = setTimeout(() => request.abort(), 5000)
    const bytes = audioWait(recording(id, request.signal), request.signal)
      .catch(() => undefined)
      .finally(() => clearTimeout(timer))
    this.warmup = { id, request, bytes }
  }
  get selected() {
    return this.choice
  }
  get usingFallback() {
    return !!this.fallback
  }
  get scoringResult() {
    return !!this.ending && this.level > 0 && this.context?.state === 'running'
  }

  private get list() {
    return playlists[this.mode]
  }
  get current() {
    const auto = this.choice === 'auto'
    const id =
      this.ending ??
      (this.choice === 'auto' ? this.list[this.index[this.mode]] : (this.fallback ?? this.choice))
    const position = isEnding(id) ? 0 : auto ? this.index[this.mode] : tracks.indexOf(id)
    return {
      id,
      position: position + 1,
      count: this.ending ? 1 : auto ? this.list.length : tracks.length,
      playing: !!this.source && this.context?.state === 'running' && this.level > 0,
    }
  }
  observe(fn: () => void) {
    this.listeners.add(fn)
    fn()
    return () => this.listeners.delete(fn)
  }
  private notify() {
    for (const fn of this.listeners) fn()
  }
  private increment() {
    for (let i = 0; i < this.list.length; i++) {
      this.index[this.mode] = (this.index[this.mode] + 1) % this.list.length
      if (!this.unavailable.has(this.list[this.index[this.mode]])) break
    }
  }
  choose(value: MusicMode) {
    const before = this.current.id
    this.choice = value
    this.failures = 0
    this.fallback = undefined
    if (isEnding(before)) return this.notify()
    if (value === 'auto') {
      const index = this.list.indexOf(before)
      if (index >= 0) this.index[this.mode] = index
    } else this.unavailable.delete(value)
    if (this.current.id !== before || !this.source) return this.load()
    this.source.loop = value !== 'auto'
    this.notify()
  }
  // Endings override a pinned track for this result only. Repeated final
  // snapshots, including one that follows a failed decode, are harmless.
  finish(won: boolean, crystalBreak = false) {
    if (this.concluded) return
    this.concluded = true
    this.ending = won ? 'milky-victory' : 'milky-defeat'
    // Fade the battle music now. Give the crystal impact the foreground
    // before the first brass note. A slow fetch never adds a second wait.
    this.introAt = crystalBreak && this.scoringResult ? this.context!.currentTime + 1.35 : 0
    this.failures = 0
    this.load(true)
  }
  select(battle: boolean) {
    const mode = battle ? 'battle' : 'lobby'
    if (this.mode === mode && !this.concluded) return
    const before = this.current.id
    this.ending = undefined
    this.introAt = 0
    this.concluded = false
    if (this.choice === 'auto' && this.sounded) this.increment()
    this.mode = mode
    this.failures = 0
    if (this.current.id !== before) this.load(isEnding(before))
    else {
      this.balance()
      this.notify()
    }
  }
  next() {
    if (this.ending) return
    if (this.choice !== 'auto') {
      this.choose(tracks[(tracks.indexOf(this.choice) + 1) % tracks.length])
      return
    }
    this.failures = 0
    this.advance()
  }
  private advance() {
    this.increment()
    this.load()
  }
  private load(transition = false) {
    this.pause(transition, true)
    this.fadeIn = transition
    if (this.decoded?.id !== this.current.id) this.decoded = undefined
    this.offset = 0
    this.sounded = false
    this.apply()
    this.notify()
  }
  retry() {
    this.unavailable.clear()
    if (this.fallback) return this.choose(this.choice)
    if (this.failures) {
      this.failures = 0
      this.apply()
    }
  }

  private pause(transition = false, switching = false) {
    this.stopTail?.()
    if (switching || this.pending) {
      this.warmup?.request.abort()
      this.warmup = undefined
    }
    this.pending?.abort()
    this.pending = undefined
    if (!switching) this.decoding = undefined
    const source = this.source
    if (!source) return
    // The context clock stops during an interruption, unlike wall time.
    this.offset += Math.max(0, source.context.currentTime - this.started)
    if (source.loop && source.buffer) {
      const start = source.loopStart || 0
      const end = source.loopEnd || source.buffer.duration
      if (this.offset >= end && end > start)
        this.offset = start + ((this.offset - start) % (end - start))
    }
    source.onended = null
    this.source = undefined
    const inlet = this.inlet
    this.inlet = undefined
    if (transition && this.level && this.gain && source.context.state === 'running') {
      // A short tail bridges the fetch and decode. It remains downstream
      // of the same volume and ducking controls as the incoming theme.
      const tail = inlet ?? source.context.createGain()
      if (!inlet) {
        source.disconnect()
        source.connect(tail)
        tail.connect(this.gain)
      }
      const now = source.context.currentTime
      tail.gain.setTargetAtTime(0, now, 0.045)
      const detach = () => {
        source.onended = null
        source.disconnect()
        tail.disconnect()
        this.stopTail = undefined
      }
      this.stopTail = () => {
        source.stop()
        detach()
      }
      source.onended = detach
      source.stop(now + 0.24)
    } else {
      source.stop()
      source.disconnect()
      inlet?.disconnect()
    }
    this.notify()
  }
  // Each successful source owns one release. The earliest active source
  // wins, so overlapping voice, kill and crystal cues never stack attenuation.
  // Use the audio clock for delayed win/loss cues, even across suspension.
  readonly duck: Duck = (start) => {
    const cue = { start }
    this.foreground.add(cue)
    this.balance()
    return () => {
      if (this.foreground.delete(cue)) this.balance()
    }
  }
  private balance() {
    const ctx = this.context,
      param = this.gain?.gain
    if (!ctx || !param) return
    const now = ctx.currentTime
    const normal =
      this.level *
      trackTrim(this.current.id) *
      (!this.ending && this.mode === 'battle' ? battleLevel : 1)
    let start = Infinity
    for (const cue of this.foreground) start = Math.min(start, cue.start)
    const prior = this.envelope
    const active = start <= now
    const held = !!prior && prior.start <= now
    this.envelope = { normal, start }
    // Gesture retries and new pointers call sync frequently. Leave a running
    // ramp alone when its target and scheduled start haven't changed.
    if (prior?.normal === normal && (prior.start === start || (active && held))) return
    param.cancelScheduledValues?.(now)
    // A setTargetAtTime reaches 95% of its destination in three constants.
    param.setTargetAtTime(
      normal * (active ? duckLevel : 1),
      now,
      held && !active && normal ? 0.1 : 0.012,
    )
    if (Number.isFinite(start) && !active) param.setTargetAtTime(normal * duckLevel, start, 0.012)
  }
  sync(level: number, context?: AudioContext, output?: AudioNode) {
    if (!this.level && level > 0) this.failures = 0
    this.level = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0
    if (context?.state === 'closed') context = undefined
    if (context !== this.context) {
      this.pause()
      this.introAt = 0
      this.gain?.disconnect()
      this.envelope = undefined
      this.foreground.clear()
      // A context lost during an OS interruption may never resolve its
      // native decode. Only serialize decodes on the same live context.
      this.decoding = undefined
      this.context = context
      this.gain = context?.createGain()
      if (context && this.gain) {
        this.gain.gain.value = 0
        this.gain.connect(output ?? context.destination)
      }
    }
    this.apply()
  }
  private apply() {
    const ctx = this.context,
      gain = this.gain
    if (!ctx || !gain) return
    const id = this.current.id
    this.balance()
    if (!this.level || ctx.state !== 'running') return this.pause()
    if (this.source || this.pending || this.failures >= this.list.length || !ctx.decodeAudioData) return
    const request = (this.pending = new AbortController())
    void this.start(id, ctx, gain, request)
  }
  private async start(id: Recording, ctx: AudioContext, gain: GainNode, request: AbortController) {
    const signal = request.signal
    const timeout = setTimeout(() => request.abort(), 15000)
    try {
      let buffer = this.decoded?.id === id ? this.decoded.buffer : undefined
      if (!buffer) {
        // A failed speculative fetch gets a normal attempt on demand.
        let bytes: ArrayBuffer | undefined
        if (this.warmup?.id === id) {
          bytes = await this.warmup.bytes
          signal.throwIfAborted()
          if (ctx.state !== 'running') return
          this.warmup = undefined
        }
        if (!bytes?.byteLength) bytes = await audioWait(recording(id, signal), signal)
        if (!bytes) throw Error('Music unavailable')
        // Keep ordinary skips serialized. Give a superseded native decode
        // a bounded grace period, never a lock on the next song.
        if (this.decoding) {
          let timer: ReturnType<typeof setTimeout> | undefined
          try {
            const deadline = new Promise<void>((resolve) => { timer = setTimeout(resolve, 500) })
            await audioWait(Promise.race([this.decoding.catch(() => {}), deadline]), signal)
          } finally {
            clearTimeout(timer)
          }
        }
        signal.throwIfAborted()
        if (ctx.state !== 'running') return
        const decoding = ctx.decodeAudioData(bytes)
        this.decoding = decoding
        const clear = () => {
          if (this.decoding === decoding) this.decoding = undefined
        }
        void decoding.then(clear, clear)
        buffer = await audioWait(decoding, signal)
        signal.throwIfAborted()
        this.decoded = { id, buffer }
      }
      if (ctx.state !== 'running') return
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = isEnding(id) || this.choice !== 'auto'
      const start = isEnding(id) ? Math.max(ctx.currentTime, this.introAt) : ctx.currentTime
      if (isEnding(id)) {
        const loop = endingRange(id, buffer)
        source.loopStart = loop.start
        source.loopEnd = loop.end
        this.offset = Math.max(this.offset, loop.offset)
      }
      if (this.fadeIn) {
        const inlet = ctx.createGain()
        inlet.gain.value = 0
        inlet.gain.setTargetAtTime(1, start, 0.026)
        source.connect(inlet)
        inlet.connect(gain)
        this.inlet = inlet
        this.fadeIn = false
      } else source.connect(gain)
      source.onended = () => {
        if (this.source !== source) return
        source.disconnect()
        this.inlet?.disconnect()
        this.inlet = undefined
        this.source = undefined
        if (this.choice === 'auto') this.next()
        else this.load()
      }
      this.started = start
      if (this.offset >= buffer.duration) this.offset = 0
      source.start(start, this.offset)
      this.source = source
      this.sounded = true
      this.failures = 0
    } catch (error) {
      if (this.pending !== request) return
      this.decoding = undefined
      this.pending = undefined
      // The OS can interrupt a native decode before statechange arrives.
      // Keep the same song eligible for the next running sync. A deadline
      // on a running device still skips a hung decoder.
      const interrupted = error instanceof Error &&
        (error.name === 'InvalidStateError' || error.name === 'AbortError')
      if (ctx.state !== 'running' || (!signal.aborted && interrupted)) return
      if (isEnding(id)) {
        this.ending = undefined
        this.load(true)
        return
      }
      if (!coreTracks.includes(id)) this.unavailable.add(id)
      if (++this.failures >= this.list.length) return this.notify()
      if (this.choice !== 'auto') {
        // A locked song may not have been played on this installation yet.
        // Keep the preference intact and restore it on the next online event.
        if (this.failures > coreTracks.length) return this.notify()
        this.fallback = coreTracks[this.failures - 1]
        this.load()
      } else this.advance()
      return
    } finally {
      clearTimeout(timeout)
      if (this.pending === request) this.pending = undefined
    }
    this.onStarted?.(ctx)
    this.notify()
  }
}
