import type { Duck } from './music.ts'
import { finish, type Buffers, type Synthesis } from './sfx/warm.ts'
import { audioWait } from './audio-wait.ts'

// The order matches sprite-manifest.json. The short sub transient is always synthesized.
const presets = {
  jab: ['body', 0.095, 130],
  bonk: ['body', 0.215, 74],
  crack: ['body', 0.16, 105],
  slash: ['air', 0.18, 4800],
  snip: ['teeth', 0.145, 6300],
  shot: ['air', 0.095, 1730],
  rush: ['air', 0.19, 760],
  zap: ['teeth', 0.23, 2400],
  slam: ['body', 0.28, 53],
  collapse: ['body', 0.52, 44],
  clang: ['metal', 0.28, 1330],
  charge: ['air', 0.42, 1820],
  splash: ['water', 0.29, 510],
  plop: ['water', 0.14, 355],
  boil: ['water', 0.46, 235],
  ice: ['teeth', 0.34, 4140],
  heal: ['bell', 0.31, 940],
  pour: ['water', 0.36, 640],
  shell: ['teeth', 0.14, 1840],
  sizzle: ['air', 0.29, 6880],
  ward: ['rubber', 0.29, 195],
  boing: ['rubber', 0.36, 208],
  tick: ['teeth', 0.07, 1820],
  scratch: ['teeth', 0.25, 980],
  coins: ['metal', 0.32, 2960],
  till: ['metal', 0.39, 2210],
  puff: ['rubber', 0.23, 92],
  pop: ['body', 0.105, 295],
  stomp: ['body', 0.31, 65],
  bark: ['rubber', 0.18, 392],
  parcel: ['body', 0.16, 119],
  feather: ['air', 0.13, 3430],
  squeak: ['rubber', 0.28, 885],
  tea: ['water', 0.24, 784],
  lid: ['metal', 0.18, 620],
  whistle: ['rubber', 0.2, 1490],
  click: ['teeth', 0.055, 3170],
  back: ['air', 0.07, 1980],
  gather: ['bell', 0.2, 910],
  warning: ['bell', 0.28, 725],
  rally: ['bell', 0.24, 568],
  marker: ['bell', 0.18, 1460],
  emote: ['rubber', 0.13, 412],
  recall: ['bell', 0.56, 440],
  kill: ['metal', 0.39, 372],
  sub: ['body', 0.145, 58],
} as const

// Tiny, single-attack controls stay procedural even after the combat sprite loads.
// Duration, start and end frequencies, partial ratio and partial strength.
const ticks = {
  lockOn: [0.032, 820, 1390, 2, 0.16],
  cancelAim: [0.038, 590, 230, 1.5, 0.12],
  quickBuy: [0.042, 1520, 1620, 2.37, 0.28],
} as const
type Tick = keyof typeof ticks
export function isTick(id: string): id is Tick {
  return Object.hasOwn(ticks, id)
}

export type Sample = Exclude<keyof typeof presets, 'sub'>
type Key = keyof typeof presets | Tick
export type Stinger = 'overload' | 'detonate' | 'win' | 'lose'
type Entry = { start: number; duration: number; gain: number; jitter: number }
type Bank = Record<Sample, Entry>
export type Options = {
  gain?: number
  rate?: number
  delay?: number
  pan?: number
  priority?: 0 | 1 | 2
  gap?: number
  trim?: number
  jitter?: number
}
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const pi2 = 2 * Math.PI

function tick(ctx: Buffers, key: Tick) {
  const [seconds, from, to, ratio, strength] = ticks[key]
  const rate = 24000,
    buffer = ctx.createBuffer(1, Math.round(seconds * rate), rate),
    data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) {
    const t = i / rate,
      x = i / (data.length - 1),
      phase = pi2 * t * (from + 0.5 * (to - from) * x),
      envelope = Math.min(1, t / 0.002) * (1 - x) ** 3
    data[i] = 0.75 * envelope * (Math.sin(phase) + strength * Math.sin(ratio * phase))
  }
  return buffer
}

// One buffer per cue per context. Equal-timbre families use different fundamentals,
// envelopes and transient patterns. No timer or per-sample work during playback.
function* synth(ctx: Buffers, key: Key): Synthesis {
  if (isTick(key)) return tick(ctx, key)
  const [kind, d, f] = presets[key],
    sr = 24000,
    b = ctx.createBuffer(1, Math.round(d * sr), sr)
  const x = b.getChannelData(0)
  let p = 0,
    low = 0,
    high = 0,
    max = 0.01,
    seed = Math.floor(f * 71 + 1000 * d)
  for (let i = 0; i < x.length; i++) {
    if (i && !(i % 1024)) yield
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    const t = i / sr,
      u = t / d,
      n = seed / 2147483648,
      env = 1 - u
    low += 0.09 * (n - low)
    high += clamp((f / sr) * (2 + 3 * env), 0.07, 0.92) * (n - high)
    let v = 0
    switch (kind) {
      case 'body': {
        p += (pi2 * f * (1 + 2.8 * Math.exp(-44 * t))) / sr
        const grit = key === 'sub' ? 0 : key === 'collapse' ? 3 : key === 'crack' ? 1.55 : 0.66
        v =
          (Math.sin(p) + 0.21 * Math.sin(2.04 * p) + grit * (n * Math.exp(-68 * t) + low)) *
          Math.exp(-3.8 * u)
        break
      }
      case 'air': {
        p += (pi2 * f * (key === 'charge' ? 0.13 + 0.76 * u * u : 0.08 + 0.52 * env ** 3)) / sr
        v = ((high - low) * 2 + 0.13 * Math.sin(p)) * (0.68 + 0.32 * Math.sin(3.14 * u)) * env
        break
      }
      case 'teeth': {
        const period =
          key === 'snip'
            ? 0.068
            : key === 'zap'
              ? 0.021
              : key === 'ice'
                ? 0.044
                : key === 'scratch'
                  ? 0.084
                  : 1
        const z = t % period
        v =
          (n - low + 0.62 * Math.sin(pi2 * f * z * (0.8 + 0.19 * env))) *
          Math.exp(-z * (key === 'scratch' ? 35 : 153)) *
          env
        break
      }
      case 'metal': {
        const z = key === 'coins' ? t % 0.067 : t
        const a = pi2 * f * z * (key === 'coins' ? 1 + 0.034 * Math.floor(t / 0.067) : 1)
        v =
          (0.7 * Math.sin(a) + 0.38 * Math.sin(2.37 * a) + 0.24 * Math.sin(3.09 * a)) * Math.exp((-4 * z) / d)
        v += n * Math.exp(-143 * z) + (key === 'kill' ? Math.sin(454 * t) * Math.exp(-17 * t) : 0)
        break
      }
      case 'water': {
        const period = key === 'plop' ? d : key === 'boil' ? 0.052 : 0.088,
          z = t % period
        const a = pi2 * f * (0.8 + 0.24 * Math.cos(2.4 * Math.floor(t / period)))
        v =
          (Math.sin(a * z * (1 + z * 8)) + 0.43 * low) * Math.exp((-4 * z) / period) +
          (key === 'splash' ? high * 0.42 : 0)
        break
      }
      case 'rubber': {
        const k =
          key === 'whistle'
            ? 1.63 - u
            : key === 'puff'
              ? 0.77 + 0.14 * Math.sin(180 * t)
              : 0.6 + 0.8 * Math.sin(4.8 * u) ** 2 + 0.33 * Math.sin(61 * t) * env
        p += (pi2 * f * k) / sr
        v =
          Math.sin(p) +
          0.28 * Math.sin(2 * p) +
          (key === 'bark' || key === 'puff' ? 0.42 * Math.sin(4 * p) + low : 0)
        break
      }
      case 'bell': {
        const sign = key === 'warning' || key === 'marker' ? -1 : 1
        p += (pi2 * f * (1 + sign * (u > 0.34 ? 0.28 : 0) + (key === 'recall' ? u : 0.0))) / sr
        v = (Math.sin(p) + 0.14 * Math.sin(2.03 * p)) * Math.exp(-2 * (u % 0.34))
        break
      }
    }
    x[i] = v * env * Math.min(1, i / 14, (x.length - 1 - i) / 91)
    max = Math.max(max, Math.abs(x[i]))
  }
  for (let i = 0; i < x.length; i++) {
    if (!(i % 1024)) yield
    x[i] *= (kind === 'bell' || kind === 'rubber' ? 0.36 : 0.64) / max
  }
  return b
}

// Find the first attack rather than treating trailing encoder padding as a start offset.
// A gapless decode has the first jab 120 + 2.792 ms in.
export function originOf(buffer: AudioBuffer) {
  if (buffer.numberOfChannels !== 1 || buffer.duration < 26.7 || buffer.duration > 26.97)
    throw Error('sprite format')
  const r = buffer.sampleRate,
    pcm = buffer.getChannelData(0)
  let peak = 0
  for (let i = 0; i < r * 0.295; i++) peak = Math.max(peak, Math.abs(pcm[i]))
  if (peak < 0.04) throw Error('missing calibration transient')
  let i = 0
  while (i < r * 0.295 && Math.abs(pcm[i]) < 0.1 * peak) i++
  const origin = i / r - 0.122792
  if (origin < -0.001 || origin > 0.105) throw Error('unrecognized MP3 delay')
  return Math.abs(origin) < 0.0008 ? 0 : origin
}

// An instantaneous soft knee keeps the attack on the input frame. The second
// ceiling sees the sum of music, dialogue and combat, even at full volume.
export function ceiling(ctx: AudioContext, destination: AudioNode, knee: number, limit: number) {
  if (!ctx.createWaveShaper) {
    const trim = ctx.createGain()
    trim.gain.value = 0.64
    trim.connect(destination)
    return trim
  }
  const limiter = ctx.createWaveShaper()
  const span = limit - knee
  limiter.curve = Float32Array.from({ length: 4097 }, (_, i) => {
    const x = (i - 2048) / 2048
    return Math.abs(x) <= knee ? x : Math.sign(x) * (knee + span * Math.tanh((Math.abs(x) - knee) / span))
  })
  limiter.connect(destination)
  return limiter
}

// Decoded PCM is independent of the rendering device. Carry only the
// verified sprite across a context replacement, never its nodes or voices.
export type Sprite = { audio: AudioBuffer; meta: Bank; origin: number }

// Fetching compressed bytes needs neither a device nor an activation gesture.
// A failed speculative request can be retried when playback is unlocked.
export class SpriteSource {
  private pending?: AbortController
  private raw?: Promise<{ meta: Bank; bytes: ArrayBuffer } | undefined>

  read(base = './audio/') {
    if (this.raw) return this.raw
    const request = (this.pending = new AbortController())
    const timer = setTimeout(() => request.abort(), 10000)
    return (this.raw = audioWait(this.fetch(base, request.signal), request.signal)
      .catch(() => {
        request.abort()
        if (this.pending === request) this.raw = undefined
        return undefined
      })
      .finally(() => {
        clearTimeout(timer)
        if (this.pending === request) this.pending = undefined
      }))
  }
  clear() {
    this.pending?.abort()
    this.pending = undefined
    this.raw = undefined
  }
  interrupt() {
    if (this.pending) this.clear()
  }
  private async fetch(base: string, signal: AbortSignal) {
    const get = async (file: string) => {
      const r = await fetch(base + file, { signal })
      if (!r.ok) throw Error('sprite HTTP ' + r.status)
      return r
    }
    const [meta, bytes] = await Promise.all([
      get('sprite-manifest.json').then((r) => r.json() as Promise<Bank>),
      get('sfx-sprite.mp3').then((r) => r.arrayBuffer()),
    ])
    if (bytes.byteLength !== 322272 || !meta || Object.keys(meta).length !== 45)
      throw Error('unexpected bank')
    return { meta, bytes }
  }
}

export class Hybrid {
  private ctx: AudioContext
  private out: AudioNode
  private bank?: Sprite
  private loading?: AbortController
  private abort = new AbortController()
  private cache = new Map<Key, AudioBuffer>()
  private last = new Map<string, number>()
  private active = new Map<AudioBufferSourceNode, () => void>()
  private levels: GainNode[] = []
  private sides: StereoPannerNode[] = []
  private paused = false
  private loaded?: Promise<boolean>
  private random: () => number
  constructor(
    ctx: AudioContext,
    master: GainNode,
    random = Math.random,
    private readonly duck?: Duck,
    sprite?: Sprite,
    private readonly source = new SpriteSource(),
  ) {
    this.ctx = ctx
    this.random = random
    this.bank = sprite
    this.out = typeof ctx.createWaveShaper === 'function' ? ceiling(ctx, master, 0.35, 0.72) : master
  }
  get voices() {
    return this.active.size
  }

  get sprite() {
    return this.bank
  }
  load(base = './audio/') {
    if (this.loaded) return this.loaded
    if (this.bank || this.abort.signal.aborted) return (this.loaded = Promise.resolve(!!this.bank))
    if (this.ctx.state !== 'running') return Promise.resolve(false)
    const request = (this.loading = new AbortController())
    const timer = setTimeout(() => request.abort(), 10000)
    return (this.loaded = audioWait(this.fetchBank(base, request.signal), request.signal)
      .catch(() => false)
      .finally(() => {
        clearTimeout(timer)
        if (this.loading === request) {
          this.loading = undefined
          this.source.clear()
        }
      }))
  }
  interrupt() {
    this.source.interrupt()
    this.loading?.abort()
    this.loading = undefined
    if (!this.bank) this.loaded = undefined
  }
  private async fetchBank(base: string, signal: AbortSignal) {
    const raw = await this.source.read(base)
    if (!raw || signal.aborted || this.ctx.state !== 'running') return false
    const { meta, bytes } = raw
    // Native decode detaches its input. Keep a retryable copy until validated.
    const audio = await this.ctx.decodeAudioData(bytes.slice(0))
    if (signal.aborted || this.ctx.state !== 'running') return false
    const origin = originOf(audio)
    let end = 0
    for (const key of Object.keys(presets) as (keyof typeof presets)[]) {
      if (key === 'sub') continue
      const e = meta[key]
      if (
        !e ||
        ![e.start, e.duration, e.gain, e.jitter].every(Number.isFinite) ||
        e.start < end + 0.0599 ||
        e.duration <= 0 ||
        e.duration > 1.5 ||
        e.gain <= 0 ||
        e.gain > 1.2 ||
        e.jitter < 0.06 ||
        e.jitter > 0.09
      )
        throw Error('invalid cue ' + key)
      end = e.start + e.duration
    }
    if (Math.abs(end - 26.641) > 0.0001 || origin + end > audio.duration) throw Error('mismatched bank')
    this.bank = { audio, meta, origin }
    for (const key of this.cache.keys()) if (key !== 'sub' && !isTick(key)) this.cache.delete(key)
    return true
  }
  static bass(buffers: Buffers) {
    return synth(buffers, 'sub')
  }
  useBass(buffer: AudioBuffer) {
    if (!this.cache.has('sub')) this.cache.set('sub', buffer)
  }
  private *prime(key: Key) {
    if (this.cache.has(key) || (key !== 'sub' && this.bank)) return
    const buffer = yield* synth(this.ctx, key)
    // A live cue or completed decode may have won the race between slices.
    if (!this.cache.has(key) && (!this.bank || key === 'sub')) this.cache.set(key, buffer)
    yield
  }
  *primeFallback() {
    for (const key of Object.keys(presets) as Key[]) {
      if (this.bank) return
      yield* this.prime(key)
    }
  }
  private procedural(key: Key) {
    let b = this.cache.get(key)
    if (!b) {
      b = finish(synth(this.ctx, key))
      this.cache.set(key, b)
    }
    return b
  }

  play(key: Key, o: Options = {}) {
    return this.start(key, o)
  }

  // Finale and result buffers use the same admission, mute and lifetime rules.
  stinger(key: Stinger, buffer: AudioBuffer, gain: number, delay = 0) {
    return this.start(key, { priority: 2, gain, delay, jitter: 0 }, buffer)
  }

  private start(key: Key | Stinger, o: Options, custom?: AudioBuffer) {
    const ctx = this.ctx,
      p = o.priority ?? 0,
      gain = o.gain ?? 1,
      t = ctx.currentTime
    if (
      this.paused ||
      this.abort.signal.aborted ||
      ctx.state !== 'running' ||
      gain <= 0 ||
      !Number.isFinite(gain)
    )
      return false
    if (this.voices >= (p === 0 ? 10 : p === 1 ? 14 : 16)) return false
    // The next frame may predict the same purchase. Mouse's pitched till is a separate cast.
    const when = t + clamp(o.delay ?? 0, 0, 2),
      purchase = key === 'quickBuy' || (key === 'till' && p === 1 && o.rate === undefined),
      gate = purchase ? 'purchase' : key === 'sub' ? key : p + '-' + key
    const gap = o.gap ?? (purchase ? 0.08 : key === 'sub' ? 0.085 : p === 2 ? 0.026 : p === 1 ? 0.048 : 0.09)
    const clock = custom ? t : when
    if (clock - (this.last.get(gate) ?? -Infinity) < gap) return false
    const bank = this.bank,
      entry = !custom && key !== 'sub' ? bank?.meta[key as Sample] : undefined
    const jit = clamp(o.jitter ?? entry?.jitter ?? 0.075, 0, 0.09)
    const rate = clamp((o.rate ?? 1) * (1 + jit * (2 * this.random() - 1)), 0.56, 1.65)
    const buffer = custom ?? (entry && bank ? bank.audio : this.procedural(key as Key))
    const offset = entry && bank ? entry.start + bank.origin : 0
    const duration = Math.min(entry?.duration ?? buffer.duration, o.trim ?? Infinity)
    if (!(duration > 0) || !Number.isFinite(rate + when + duration)) return false
    const source = ctx.createBufferSource(),
      level = this.levels.pop() ?? ctx.createGain()
    source.playbackRate.value = rate
    source.buffer = buffer
    const stop = when + duration / rate
    const a =
      ((typeof ctx.createWaveShaper === 'function' ? 0.29 : 0.18) *
        clamp(gain, 0, 1.6) *
        (entry?.gain ?? 1)) /
      Math.sqrt(1 + 0.16 * Math.max(0, this.active.size - 3))
    level.gain.value = a
    if (level.gain.setValueAtTime && level.gain.linearRampToValueAtTime) {
      level.gain.setValueAtTime(a, Math.max(when, stop - 0.009))
      level.gain.linearRampToValueAtTime(0, stop)
    }
    const pan = clamp(o.pan || 0, -0.55, 0.55)
    const side = pan && ctx.createStereoPanner ? (this.sides.pop() ?? ctx.createStereoPanner()) : undefined
    source.connect(level)
    if (side) {
      side.pan.value = pan
      level.connect(side)
      side.connect(this.out)
    } else level.connect(this.out)
    let release: (() => void) | undefined
    const drop = () => {
      if (!this.active.delete(source)) return
      release?.()
      source.onended = null
      source.disconnect()
      level.disconnect()
      side?.disconnect()
      // Buffer sources are single-use. Recycle only the disconnected channel
      // nodes, clearing even delayed fades when mute interrupts a burst.
      if (!this.abort.signal.aborted) {
        if (level.gain.cancelScheduledValues) {
          level.gain.cancelScheduledValues(0)
          this.levels.push(level)
        }
        if (side) this.sides.push(side)
      }
    }
    source.onended = drop
    this.active.set(source, drop)
    try {
      source.start(when, offset, duration)
      if (custom || key === 'kill') release = this.duck?.(when)
    } catch {
      drop()
      return false
    }
    this.last.set(gate, clock)
    return true
  }
  impact(amount: number, crit: boolean, combo: number, o: Options = {}) {
    const d = clamp((amount - 30) / 280, 0, 1)
    const rate = 2 ** ((clamp(combo - 1, 0, 5) * 0.62) / 12) * (o.rate ?? 1)
    const gain = (o.gain ?? 1) * (0.64 + 0.39 * Math.sqrt(d))
    const ok = this.play(crit ? 'crack' : amount > 180 ? 'bonk' : 'jab', { ...o, rate, gain })
    if (ok && (crit || amount > 180))
      this.play('sub', {
        ...o,
        gain: gain * (crit ? 0.48 : 0.22 + 0.15 * d),
        rate: 1.08 - 0.22 * d,
        jitter: 0.06,
        pan: (o.pan ?? 0) * 0.28,
        delay: (o.delay ?? 0) + 0.004,
        gap: 0.085,
      })
    return ok
  }
  takedown(multi: number, ally: boolean, ace = false) {
    const step = clamp((multi || 1) - 1, 0, 4)
    const rate = (ally ? 1 : 0.77) * 2 ** ((step * 1.15) / 12)
    const ok = this.play('kill', { priority: 2, gain: ally ? 1 : 0.74, rate, gap: 0.12, jitter: 0.008 })
    if (ok && ally && (step || ace))
      this.play(ace ? 'rally' : step >= 2 ? 'clang' : 'marker', {
        priority: 2,
        gain: 0.54,
        rate,
        delay: 0.086,
        jitter: 0,
      })
    return ok
  }
  reset() {
    for (const [s, drop] of this.active) {
      try {
        s.stop()
      } catch {}
      drop()
    }
    this.last.clear()
  }
  mute(on: boolean) {
    this.paused = on
    if (on) this.reset()
  }
  dispose() {
    this.interrupt()
    this.abort.abort()
    this.reset()
    this.bank = undefined
    this.levels.length = this.sides.length = 0
    this.cache.clear()
    if (typeof this.ctx.createWaveShaper === 'function') this.out.disconnect()
  }
}
