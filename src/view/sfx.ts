import { arenas } from '../sim/maps.ts'
import { openingGate } from '../sim/rules.ts'
import { isEmote, isSignalId } from '../sim/signals.ts'
import type { Feedback } from '../net/feedback.ts'
import type { Frame, GameEvent, HeroId, Unit, Vec } from '../sim/types.ts'

// Duration, initial and final sweep frequencies, noise mix, noise cutoff,
// attack time, optional flutter rate. All cues decay to silence in < 600 ms.
const sounds = {
  gateTick: [0.07, 1520, 740, 0.38, 4300, 0.002],
  gateOpen: [0.48, 905, 1340, 0.08, 5100, 0.008],
  gather: [0.2, 740, 1740, 0.045, 5500, 0.002],
  warning: [0.28, 1390, 540, 0.08, 3800, 0.002, 18],
  rally: [0.24, 480, 1220, 0.11, 4400, 0.003, 21],
  marker: [0.18, 1720, 1370, 0.07, 6100, 0.001],
  bubble: [0.13, 410, 1360, 0.065, 1900, 0.007],
  click: [0.055, 1280, 390, 0.26, 5100, 0.001],
  back: [0.07, 710, 235, 0.34, 3400, 0.002],
  buy: [0.18, 1430, 2700, 0.26, 6000, 0.002, 38],
  pop: [0.1, 240, 830, 0.12, 2400, 0.003],
  hop: [0.21, 174, 990, 0.21, 2300, 0.024],
  air: [0.23, 530, 143, 0.93, 3200, 0.058],
  silk: [0.18, 2450, 315, 0.68, 8200, 0.006],
  crack: [0.13, 3160, 83, 0.81, 9900, 0.001],
  vanish: [0.28, 239, 2560, 0.49, 7300, 0.072, 36],
  slice: [0.16, 1450, 195, 0.78, 6700, 0.013],
  shot: [0.095, 1020, 167, 0.52, 3100, 0.009],
  hit: [0.095, 254, 58, 0.51, 3250, 0.001],
  crit: [0.16, 580, 66, 0.56, 6400, 0.002],
  pound: [0.28, 232, 41, 0.4, 1900, 0.004],
  rumble: [0.46, 156, 39, 0.68, 900, 0.01, 28],
  splash: [0.27, 278, 760, 0.75, 3100, 0.02, 33],
  fizz: [0.36, 346, 107, 0.88, 4800, 0.021, 18],
  charge: [0.45, 124, 749, 0.58, 2800, 0.15],
  freeze: [0.34, 2370, 442, 0.69, 7500, 0.005, 42],
  shield: [0.29, 793, 260, 0.29, 4100, 0.012, 24],
  heal: [0.31, 335, 1170, 0.18, 3600, 0.055, 12],
  recall: [0.56, 180, 903, 0.43, 2600, 0.15, 17],
  flash: [0.19, 2370, 184, 0.64, 7200, 0.009],
  smite: [0.24, 860, 49, 0.51, 6100, 0.003],
  execute: [0.32, 496, 47, 0.58, 3200, 0.045],
  cleanse: [0.37, 730, 2470, 0.5, 5100, 0.02, 25],
  weaken: [0.44, 430, 76, 0.38, 1310, 0.042, 18],
  win: [0.54, 184, 1053, 0.32, 3900, 0.11, 13],
  lose: [0.55, 290, 45, 0.46, 1800, 0.023, 9],
  announce: [0.39, 1110, 117, 0.29, 4300, 0.018, 17],
} as const
type Cue = keyof typeof sounds
type FinaleStage = 'overload' | 'detonate'
type Effect = Cue | FinaleStage
const kits: Record<HeroId, [Cue, Cue, Cue]> = {
  frog: ['hit', 'air', 'charge'],
  powder: ['slice', 'pound', 'rumble'],
  bean: ['rumble', 'shield', 'hop'],
  sigma: ['hop', 'flash', 'charge'],
  dog: ['air', 'hop', 'rumble'],
  cat: ['slice', 'air', 'flash'],
  mouse: ['buy', 'hop', 'charge'],
  rabbit: ['hop', 'pop', 'flash'],
  rooster: ['slice', 'air', 'charge'],
  fish: ['splash', 'pop', 'freeze'],
  soy: ['pop', 'splash', 'fizz'],
  tea: ['flash', 'splash', 'charge'],
  little: ['pound', 'pop', 'recall'],
  egg: ['shield', 'pound', 'heal'],
  veil: ['silk', 'crack', 'vanish'],
  bottle: ['heal', 'splash', 'cleanse'],
  trickster: ['pop', 'fizz', 'charge'],
}

// Construct each short mono buffer once on demand. Sweep the pitch and the
// band of a seeded noise transient together to keep impacts tight on phones.
function synth(ctx: AudioContext, cue: Cue): AudioBuffer {
  const [duration, from, to, mix, cutoff, attack, flutter] = sounds[cue]
  const rate = 24000,
    buffer = ctx.createBuffer(1, Math.ceil(duration * rate), rate)
  const data = buffer.getChannelData(0)
  let phase = 0,
    seed = 17071,
    fast = 0,
    slow = 0
  for (let i = 0; i < data.length; i++) {
    const t = i / rate,
      x = t / duration,
      decay = 1 - x
    const glide = from > to ? 1 - decay ** 4 : x * x
    const hz = from + (to - from) * glide
    phase += (2 * Math.PI * hz) / rate
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    fast += (seed / 2147483648 - fast) * Math.min(0.95, (cutoff * (1 + 3 * decay)) / rate)
    slow += 0.065 * (fast - slow)
    const noise = (fast - slow) * 1.85
    const body = Math.sin(phase) + 0.28 * Math.sin(phase * 2.67)
    const pulse = flutter ? 0.68 + 0.32 * Math.cos(t * flutter * Math.PI * 2) : 1
    const envelope = Math.min(1, t / attack) * decay ** 2 * pulse
    data[i] = envelope * ((1 - mix) * body + mix * noise) * 0.72
  }
  return buffer
}

// Mix each stage into one voice so the shards and reflections share the
// impact's gain, lifetime and voice budget even in a crowded fight.
function synthFinale(ctx: AudioContext, stage: FinaleStage): AudioBuffer {
  const rate = 24000,
    duration = stage === 'overload' ? 0.45 : 1.5,
    buffer = ctx.createBuffer(1, duration * rate, rate),
    data = buffer.getChannelData(0),
    radians = (2 * Math.PI) / rate
  let seed = 3917
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }

  let phase = 0,
    low = 0
  for (let i = 0; i < data.length; i++) {
    const t = i / rate,
      noise = 2 * random() - 1
    low += 0.085 * (noise - low)
    if (stage === 'overload') {
      // A hard initial snap gives way to an accelerating, unstable whine.
      const x = t / duration
      phase += radians * (92 + 1050 * x ** 3)
      const whine = Math.sin(phase) + 0.32 * Math.sin(phase * 2.73)
      const swell = (0.22 + 0.36 * x) * (0.8 + 0.2 * Math.cos(32 * x + 46 * x * x))
      data[i] = swell * whine + 0.58 * noise * Math.exp(-42 * t) + low * x
    } else {
      // Fast pressure drop, low turbulent roar, and a brittle leading crack.
      phase += radians * (41 + 132 * Math.exp(-26 * t))
      const kick = Math.sin(phase) + 0.34 * Math.sin(2.13 * phase)
      data[i] = (kick + 2.3 * low) * Math.exp(-5.2 * t) + noise * Math.exp(-23 * t)
    }
  }
  if (stage === 'detonate') {
    // Inharmonic fragments scatter in a dense burst, then tinkle more sparsely.
    for (let n = 0; n < 36; n++) {
      const start = Math.floor(rate * 0.68 * random() ** 3),
        step = radians * (1050 + 3650 * random()),
        length = Math.floor(rate * (0.07 + 0.22 * random())),
        amplitude = 0.27 * (1 - start / rate)
      // Recur the two sine waves to avoid per-sample trig for every shard.
      const a = 2 * Math.cos(step),
        b = 2 * Math.cos(step * 2.31)
      let prev = 0,
        wave = Math.sin(step),
        prevHigh = 0,
        high = Math.sin(step * 2.31)
      for (let j = 0; j < length; j++) {
        const fade = 1 - j / length
        data[start + j] += amplitude * fade * fade * fade * (wave + 0.42 * high)
        const next = a * wave - prev,
          nextHigh = b * high - prevHigh
        prev = wave
        wave = next
        prevHigh = high
        high = nextHigh
      }
    }
    // Feed damped reflections back at uneven intervals for a diffuse tail.
    for (let i = 911; i < data.length; i++) {
      data[i] += 0.295 * (data[i - 523] + data[i - 709] + data[i - 911])
    }
  }
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.tanh(data[i]) * Math.min(1, i / 12, (data.length - i - 1) / 480)
  }
  return buffer
}

function cueFor(e: GameEvent, u?: Unit): Cue | undefined {
  switch (e.type) {
    case 'signal':
      if (!isSignalId(e.tag)) return
      if (isEmote(e.tag)) return 'bubble'
      if (e.tag === 'missing' || e.tag === 'retreat') return 'warning'
      if (e.tag === 'overlord' || e.tag === 'tyrant') return 'rally'
      return e.tag === 'gather' ? 'gather' : 'marker'
    case 'cast':
      return u?.hero ? kits[u.hero][e.slot ?? 0] : 'air'
    case 'spell':
      if (e.tag === 'restore') return 'heal'
      return e.tag && Object.hasOwn(sounds, e.tag) ? (e.tag as Cue) : 'pop'
    case 'attack':
      return (u?.stats.range ?? 0) > 3 ? undefined : 'air'
    case 'hit':
      return e.crit ? 'crit' : (e.amount ?? 0) > 180 ? 'pound' : 'hit'
    case 'shield':
      return 'shield'
    case 'heal':
      return (e.amount ?? 0) > 20 ? 'heal' : undefined
    case 'respawn':
    case 'rune':
      return 'heal'
    case 'buy':
      return 'buy'
    case 'recall':
      return 'recall'
    case 'tower':
    case 'objective':
      return 'rumble'
    case 'kill':
      return 'announce'
    case 'wave':
      return 'air'
    case 'effect': {
      const tag = e.tag || ''
      if (tag === 'veil-cross') return 'silk'
      if (tag === 'veil-execute') return 'crack'
      if (/-(impact|slam|suplex|wave|deliver|counter|stomp|cross|burst)$/.test(tag)) return 'pound'
      if (/-(rewind|freeze|finish|volt)$/.test(tag)) return 'freeze'
      if (/-(snow|jab|gust|bite|beat|backstab|bounce|tear)$/.test(tag)) return 'slice'
      if (/-(pop|bloom|splash|dive|coins)$/.test(tag)) return 'splash'
      // These effects already have a heal, shield or crit sound.
      if (/^item-(drinker|siphon|fang|cauldron|nectar|leechplate|vampblade)$/.test(tag)) return
      if (tag.startsWith('item-')) return 'shield'
    }
  }
}

export class Sfx {
  private context?: AudioContext
  private master?: GainNode
  private volume = 0.65
  private readonly cache = new Map<Effect, AudioBuffer>()
  private readonly voices = new Set<AudioBufferSourceNode>()
  private readonly last = new Map<Effect, number>()
  private readonly events = new Map<number, number>()
  private shots = new Set<number>()
  private tick = -1
  private gateTime = -1
  private gateSecond = -1
  private gateSeat?: Feedback | Vec
  private disposed = false

  unlock(): void {
    if (this.disposed || typeof AudioContext === 'undefined') return
    try {
      if (!this.context) {
        const ctx = new AudioContext()
        this.master = ctx.createGain()
        this.master.gain.value = this.volume
        this.master.connect(ctx.destination)
        this.context = ctx
        // Start a silent buffer inside the activating gesture on mobile Safari.
        const prime = ctx.createBufferSource()
        prime.buffer = ctx.createBuffer(1, 1, ctx.sampleRate)
        prime.connect(this.master)
        prime.start()
      }
      if (this.context.state !== 'running') void this.context.resume().catch(() => {})
    } catch {
      // Some embedded web views deny audio, even during a gesture.
    }
  }

  // Speech shares the gesture-unlocked context, effect volume and master mute.
  voiceBus() {
    if (this.context && this.master && !this.disposed) return { context: this.context, master: this.master }
  }

  setVolume(value: number): void {
    this.volume = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0
    if (this.master && this.context)
      this.master.gain.setTargetAtTime(this.volume, this.context.currentTime, 0.012)
  }

  private emit(cue: Effect, gain: number, speed = 1, important = false, delay = 0): void {
    const ctx = this.context
    if (!ctx || !this.master || !this.volume || gain <= 0 || ctx.state === 'closed') return
    const t = ctx.currentTime,
      gap = important ? 0.026 : cue === 'hit' || cue === 'shot' ? 0.068 : 0.09
    if (this.voices.size >= (important ? 16 : 10) || t - (this.last.get(cue) ?? -1) < gap) return
    this.last.set(cue, t)
    let buffer = this.cache.get(cue)
    if (!buffer) {
      buffer = cue === 'overload' || cue === 'detonate' ? synthFinale(ctx, cue) : synth(ctx, cue)
      this.cache.set(cue, buffer)
    }
    const note = ctx.createBufferSource(),
      level = ctx.createGain()
    note.buffer = buffer
    note.playbackRate.value = speed
    level.gain.value = gain * 0.34
    note.connect(level)
    level.connect(this.master)
    this.voices.add(note)
    note.onended = () => {
      this.voices.delete(note)
      note.disconnect()
      level.disconnect()
    }
    note.start(t + delay)
  }

  finale(stage: FinaleStage): void {
    if (this.context?.state === 'running') this.emit(stage, stage === 'overload' ? 1.1 : 1.55, 1, true)
  }

  play(id: string): void {
    const cue = Object.hasOwn(sounds, id)
      ? (id as Cue)
      : id === 'close' || id === 'cancel'
        ? 'back'
        : id === 'victory'
          ? 'win'
          : id === 'defeat'
            ? 'lose'
            : id === 'kill' || id === 'announcement' || id === 'start'
              ? 'announce'
              : 'click'
    this.emit(cue, 0.86, 1, true)
  }

  update(f: Frame, me: Unit, feedback?: Feedback): void {
    if (this.disposed) return
    // Online feedback and the local hero's spawn point persist across paints.
    // A rewind within the same seat must not re-arm countdown sounds.
    const seat = feedback ?? me.spawn
    if (f.tick < this.tick) {
      if (this.gateSeat !== seat) this.gateTime = this.gateSecond = -1
      this.events.clear()
      this.shots.clear()
      this.last.clear()
    }
    const audible = this.volume > 0 && this.context?.state === 'running'
    // Input edges can arrive between snapshots. Negative IDs share the event
    // cache safely, even while muted or waiting for the first audio gesture.
    if (feedback && f.winner === null) {
      for (const { event, age, ranged } of feedback.cues) {
        if (age > 0.35) continue
        const seen = this.events.has(event.id)
        // Keep a fresh press marked across a jump in the snapshot clock.
        this.events.set(event.id, f.time)
        if (seen || !audible) continue
        if (event.type === 'attack') {
          if (ranged ?? me.stats.range > 3) this.emit('shot', 0.76, 0.96, true)
          else this.emit('air', 1, 1, true)
        } else {
          const cue = cueFor(event, me)
          if (cue) this.emit(cue, 1, event.type === 'cast' ? 0.88 + 0.11 * (event.slot ?? 0) : 1, true)
        }
      }
    }
    // Local input can append an event or launch a shot without stepping the game.
    if (this.tick === f.tick) {
      const event = f.events.at(-1),
        shot = f.shots.at(-1)
      if (
        (!event || f.time - event.time > 0.35 || this.events.has(event.id)) &&
        (!shot || this.shots.has(shot.id))
      )
        return
    }
    this.tick = f.tick
    for (const [id, time] of this.events) if (time < f.time - 0.6) this.events.delete(id)
    const attenuation = (p: Vec) => Math.max(0, 1 - Math.hypot(p.x - me.x, p.z - me.z) / 18) ** 2
    const prior = this.gateTime
    this.gateSeat = seat
    this.gateTime = f.time
    // Consume edges even while muted. Seed a late join silently and never
    // catch up missed seconds after a gap in snapshots.
    const open = openingGate(f.mode)
    const second = Math.min(open, Math.floor(f.time))
    const fresh = second > this.gateSecond
    this.gateSecond = Math.max(this.gateSecond, second)
    const continuous = prior < 0 ? f.time === 0 : f.time - prior <= 0.25
    if (fresh && continuous && audible && f.winner === null) {
      if (second === open) this.emit('gateOpen', 0.52, 1, true)
      else if (me.team !== 2) {
        const gain = 0.32 * attenuation(arenas[f.mode].bases[me.team])
        if (gain > 0.04) this.emit('gateTick', gain)
      }
    }
    for (const e of f.events) {
      if (f.time - e.time > 0.35 || this.events.has(e.id)) continue
      this.events.set(e.id, e.time)
      if (!audible || feedback?.hiddenEvents.has(e.id)) continue
      const own = e.source === me.id || e.target === me.id
      if ((e.type === 'buy' || e.type === 'recall' || e.type === 'respawn') && !own) continue
      if (e.type === 'signal' && e.team !== me.team) continue
      const global = ['kill', 'end', 'tower', 'objective', 'wave', 'signal'].includes(e.type)
      const gain = e.type === 'signal' ? 0.63 : own ? 1 : global ? 0.7 : 0.65 * attenuation(e)
      if (gain < 0.04) continue
      const u = f.units.find((unit) => unit.id === e.source)
      const cue = e.type === 'end' ? (f.winner === me.team ? 'win' : 'lose') : cueFor(e, u)
      if (!cue) continue
      const variation =
        e.type === 'kill'
          ? (e.team === me.team ? 1 : 0.73) + Math.min(5, e.multi ?? 0) * 0.06
          : e.type === 'cast'
            ? 0.88 + 0.11 * (e.slot ?? 0)
            : 0.94 + 0.022 * (e.id % 6)
      // Let the crystal break before the result cue enters over the fading debris.
      const delay = e.type === 'end' && f.winner !== null ? 1.45 : 0
      this.emit(cue, gain, variation, own || global, delay)
    }
    const current = new Set<number>()
    for (const shot of f.shots) {
      current.add(shot.id)
      if (!audible || this.shots.has(shot.id) || feedback?.quietShots.has(shot.id)) continue
      const own = shot.source === me.id || shot.target === me.id
      const gain = own ? 0.76 : 0.39 * attenuation(shot)
      if (gain > 0.05) this.emit('shot', gain, shot.tag === 'rabbit-express' ? 1.35 : 0.96, own)
    }
    this.shots = current
  }

  dispose(): void {
    this.disposed = true
    for (const node of this.voices) node.stop()
    this.master?.disconnect()
    if (this.context) void this.context.close().catch(() => {})
    this.master = undefined
    this.context = undefined
    this.gateSeat = undefined
    this.cache.clear()
    this.voices.clear()
    this.events.clear()
    this.shots.clear()
    this.last.clear()
  }
}
