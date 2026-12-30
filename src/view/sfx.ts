import { arenas } from '../sim/maps.ts'
import { openingGate } from '../sim/rules.ts'
import type { Feedback } from '../net/feedback.ts'
import type { Frame, GameEvent, Shot, Unit, Vec } from '../sim/types.ts'
import { ActionAudio, attenuation, type Projection } from './action-audio.ts'
import { ceiling, Hybrid, isTick, SpriteSource, type Sprite, type Stinger } from './hybrid.ts'
import { detachedBuffers, finish, warm, type Buffers, type Synthesis } from './sfx/warm.ts'
import type { Duck } from './music.ts'

const centered: Projection = () => 0
// The sustained crystal stages and short result sweeps retain their original envelopes.
const sounds = {
  win: [0.54, 184, 1053, 0.32, 3900, 0.11, 13],
  lose: [0.55, 290, 45, 0.46, 1800, 0.023, 9],
} as const
type Cue = keyof typeof sounds
type FinaleStage = 'overload' | 'detonate'

// Construct each short mono buffer once. Sweep the pitch and the
// band of a seeded noise transient together to keep impacts tight on phones.
function* synth(ctx: Buffers, cue: Cue): Synthesis {
  const [duration, from, to, mix, cutoff, attack, flutter] = sounds[cue]
  const rate = 24000,
    buffer = ctx.createBuffer(1, Math.ceil(duration * rate), rate)
  const data = buffer.getChannelData(0)
  let phase = 0,
    seed = 17071,
    fast = 0,
    slow = 0
  for (let i = 0; i < data.length; i++) {
    if (i && !(i % 1024)) yield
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
function* synthFinale(ctx: Buffers, stage: FinaleStage): Synthesis {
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
    if (i && !(i % 1024)) yield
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
        if (!(j % 1024)) yield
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
      if (!((i - 911) % 1024)) yield
      data[i] += 0.295 * (data[i - 523] + data[i - 709] + data[i - 911])
    }
  }
  for (let i = 0; i < data.length; i++) {
    if (!(i % 1024)) yield
    data[i] = Math.tanh(data[i]) * Math.min(1, i / 12, (data.length - i - 1) / 480)
  }
  return buffer
}

function render(ctx: Buffers, cue: Stinger) {
  return cue === 'overload' || cue === 'detonate' ? synthFinale(ctx, cue) : synth(ctx, cue)
}

export class Sfx {
  private context?: AudioContext
  private master?: GainNode
  private output?: AudioNode
  private mix?: Hybrid
  private sprite?: Sprite
  private readonly source = new SpriteSource()
  private cancelWarm?: () => void
  private bass?: AudioBuffer
  private sleeping = false
  private needsVerify = false
  private stale = false
  private probe?: ReturnType<typeof setTimeout>
  private probingResume = false
  private allowRepair = true
  private resuming?: Promise<void>
  private attempted = -Infinity
  private primed = false
  private readonly actions = new ActionAudio()
  private volume = 0.65
  private readonly cache = new Map<Stinger, AudioBuffer>()
  private readonly events = new Map<number, number>()
  private shots = new Set<number>()
  private readonly fresh: GameEvent[] = []
  private readonly launches: Shot[] = []
  private tick = -1
  private gateTime = -1
  private gateSecond = -1
  private gateSeat?: Feedback | Vec
  private disposed = false

  constructor(
    private readonly onStateChange?: () => void,
    private readonly duck?: Duck,
    private readonly beforeOpen?: () => void,
  ) {}
  get audible() {
    return this.volume > 0 && !this.stale && this.context?.state === 'running'
  }
  get needsGesture() {
    return this.stale
  }

  // Never wake a device for prep. Compressed bytes and generated samples
  // can be ready before the first gesture. Native decode waits for unlock.
  preload(): void {
    if (this.disposed || this.sleeping || !this.volume) return
    const ctx = this.context
    const running = ctx?.state === 'running' && this.mix
    if (running && typeof ctx.decodeAudioData === 'function') void running.load()
    else if (!this.sprite && !this.mix?.sprite) void this.source.read()
    if (this.cancelWarm || (this.bass && this.cache.size === 4 && (!running || running.sprite))) return
    const buffers = running ? ctx : typeof AudioBuffer !== 'undefined' ? detachedBuffers : undefined
    if (buffers) this.cancelWarm = warm(this.primeBuffers(buffers))
  }

  private *primeBuffers(buffers: Buffers) {
    try {
      if (!this.bass) {
        this.bass = yield* Hybrid.bass(buffers)
        this.mix?.useBass(this.bass)
        yield
      }
      for (const cue of ['overload', 'detonate', 'win', 'lose'] as const) {
        if (this.cache.has(cue)) continue
        const buffer = yield* render(buffers, cue)
        if (!this.cache.has(cue)) this.cache.set(cue, buffer)
        yield
      }
      // A slow or unavailable decoder shouldn't move a whole cast onto its input frame.
      if (this.mix && this.context?.state === 'running') yield* this.mix.primeFallback()
    } finally {
      this.cancelWarm = undefined
    }
  }

  private interrupt() {
    this.cancelWarm?.()
    this.cancelWarm = undefined
    if (this.mix) this.mix.interrupt()
    else this.source.interrupt()
  }

  private prepare(): void {
    if (this.disposed || typeof AudioContext === 'undefined') return
    try {
      if (this.context?.state === 'closed') this.detach()
      if (!this.context) {
        // Closing a stalled device can also reset the OS audio session.
        this.beforeOpen?.()
        const ctx = (this.context = new AudioContext())
        this.needsVerify = true
        this.output = ceiling(ctx, ctx.destination, 0.65, 0.94)
        this.master = ctx.createGain()
        this.master.gain.value = this.volume
        this.master.connect(this.output)
        ctx.addEventListener?.('statechange', this.changed)
        this.mix = new Hybrid(ctx, this.master, Math.random, this.duck, this.sprite, this.source)
        this.sprite = undefined
        if (this.bass) this.mix.useBass(this.bass)
        this.mix.mute(!this.volume)
      }
    } catch {
      // A restricted view may only grant a context on a later gesture.
      if (this.context) this.release()
    }
  }

  // Save the music offset and stop voices in Sound.sync before freezing
  // this shared clock. Never wait for a native promise to permit a retry.
  suspend(): void {
    const ctx = this.context
    if (this.sleeping || this.disposed) return
    this.interrupt()
    if (!ctx) return
    this.sleeping = true
    this.cancelProbe()
    this.needsVerify = true
    this.primed = false
    this.resuming = undefined
    try {
      if (ctx.state !== 'closed' && ctx.state !== 'suspended') {
        void ctx.suspend?.().then(() => {
          // A quick return may have seen a still-running clock before this
          // suspension landed. Only wake the same, already reactivated bus.
          if (this.context !== ctx || this.sleeping || this.resuming || globalThis.document?.hidden) return
          if (ctx.state !== 'running' && ctx.state !== 'closed') this.unlock(false)
        }).catch(() => {})
      }
    } catch {
      // Interrupted devices can also reject suspend synchronously.
    }
  }

  private cancelProbe() {
    clearTimeout(this.probe)
    this.probe = undefined
    this.probingResume = false
  }

  // A first decode can outlast the startup check. Recheck once when the
  // source actually starts, using the same guard as after an interruption.
  verifyPlayback(ctx: AudioContext) {
    if (ctx === this.context && ctx.state === 'running') this.verify(ctx, true)
  }

  private verify(ctx: AudioContext, started = false) {
    if ((!this.needsVerify && !started) || this.sleeping || this.stale) return
    // Give a device which just finished resuming its entire render window.
    if (this.probingResume && ctx.state === 'running') this.cancelProbe()
    if (this.probe !== undefined) return
    this.probingResume = ctx.state !== 'running'
    const start = ctx.currentTime
    this.probe = setTimeout(() => {
      this.probe = undefined
      this.probingResume = false
      if (this.context !== ctx || this.sleeping || this.disposed || globalThis.document?.hidden) return
      // On iOS the state can be running with no render callbacks.
      if (ctx.state === 'running' && ctx.currentTime - start >= 0.01) {
        const verified = this.needsVerify
        this.needsVerify = false
        this.allowRepair = true
        if (verified) this.onStateChange?.()
        return
      }
      this.release()
      this.stale = true
      // Allow one immediate replacement while the gesture is still valid.
      // Otherwise the next real gesture will replace it synchronously.
      if (this.allowRepair && globalThis.navigator?.userActivation?.isActive) this.unlock(true)
      else this.onStateChange?.()
    }, 300)
  }

  private async resume(ctx: AudioContext) {
    // Keep the device call inside the gesture, including on web views
    // that throw synchronously instead of returning a rejected promise.
    await ctx.resume()
    // Some WebKit builds resolve without a statechange notification.
    if (this.context === ctx && ctx.state === 'running') {
      this.verify(ctx)
      this.preload()
      this.onStateChange?.()
    }
  }

  unlock(gesture = true, foreground = false): void {
    this.sleeping = false
    const replace = this.stale
    if (replace) {
      if (!gesture) return
      this.stale = false
    }
    this.prepare()
    const ctx = this.context
    if (!ctx || !this.master || this.disposed) {
      if (replace) {
        this.stale = true
        this.onStateChange?.()
      }
      return
    }
    const suspended = ctx.state !== 'running'
    // WebKit can interrupt the clock without sending statechange.
    if (suspended) this.needsVerify = true
    // Never chain repairs, even if resume dispatches statechange inline or
    // the clock stays at zero after a suspended replacement reports running.
    if (replace) this.allowRepair = false
    const retry = gesture && (this.needsVerify || ctx.currentTime === 0)
    if (gesture && (!this.primed || suspended || retry)) {
      try {
        const prime = ctx.createBufferSource()
        prime.buffer = ctx.createBuffer(1, 1, ctx.sampleRate)
        prime.connect(this.master)
        prime.onended = () => prime.disconnect()
        prime.start()
        this.primed = true
      } catch {
        // A failed prime must never consume the opportunity to resume.
      }
    }
    // Touch release and click can grant activation even when the initial
    // pointerdown left its promise pending. A real page return can also
    // supersede a pending focus request, without priming as a gesture.
    const now = performance.now()
    if (retry || (suspended && (gesture || foreground || !this.resuming || now - this.attempted >= 400))) {
      this.attempted = now
      const request = this.resume(ctx)
        .catch((error) => {
          // A policy-blocked clock must wait for activation. Keep the
          // watchdog for stuck promises, running clocks and newer attempts.
          if (error?.name === 'NotAllowedError' && this.resuming === request && ctx.state !== 'running')
            this.cancelProbe()
        })
        .finally(() => {
          if (this.resuming === request) this.resuming = undefined
        })
      this.resuming = request
    }
    this.verify(ctx)
    this.preload()
    if (replace) this.onStateChange?.()
  }

  private changed = () => {
    const pending = this.resuming
    this.resuming = undefined
    const ctx = this.context
    if (ctx?.state === 'closed') this.detach()
    else if (ctx && !this.sleeping) {
      if (ctx.state === 'running') {
        this.verify(ctx)
        this.preload()
      } else {
        this.interrupt()
        // A second OS suspension can interrupt an earlier probe. An
        // intentionally stopped clock tells us nothing about its health.
        // Keep a watchdog only if a resume attempt is itself stuck.
        this.needsVerify = true
        if (!pending) this.cancelProbe()
      }
    }
    this.onStateChange?.()
  }

  voiceBus() {
    if (this.context && this.master && !this.disposed && !this.stale)
      return { context: this.context, master: this.master, output: this.output }
  }

  setVolume(value: number) {
    const wasMuted = !this.volume
    this.volume = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0
    this.mix?.mute(!this.volume)
    if (!this.volume && !wasMuted) this.interrupt()
    if (this.volume && wasMuted && this.context) this.preload()
    if (this.master && this.context) {
      const now = this.context.currentTime
      this.master.gain.cancelScheduledValues?.(now)
      this.master.gain.setTargetAtTime(this.volume, now, 0.012)
    }
  }

  private stinger(cue: Stinger, gain: number, delay = 0) {
    if (!this.volume || !this.mix || this.context?.state !== 'running') return
    let buffer = this.cache.get(cue)
    if (!buffer) {
      buffer = finish(render(this.context, cue))
      this.cache.set(cue, buffer)
    }
    this.mix.stinger(cue, buffer, gain, delay)
  }

  finale(stage: FinaleStage) {
    // Battle starts overload before dispatching the winning frame. Reserve the
    // last three slots before it plays, so a crowded siege cannot swallow it.
    if (stage === 'overload' && this.mix && this.mix.voices > 12) this.mix.reset()
    this.stinger(stage, stage === 'overload' ? 1.1 : 1.55)
  }

  play(id: string) {
    if (isTick(id)) {
      if (this.audible && !this.sleeping && !globalThis.document?.hidden)
        this.mix?.play(id, { gain: 0.3, jitter: 0, priority: 1 })
      return
    }
    // Keep a newly earned hand audible without displacing combat sounds.
    if (id === 'draw') {
      if (this.audible) this.mix?.play('marker', { gain: 0.62, rate: 1.2, priority: 1 })
      return
    }
    if (id === 'victory' || id === 'win') return this.stinger('win', 0.86)
    if (id === 'defeat' || id === 'lose') return this.stinger('lose', 0.86)
    const key = ['close', 'cancel', 'back'].includes(id)
      ? 'back'
      : ['kill', 'start', 'announcement', 'announce'].includes(id)
        ? 'kill'
        : id === 'buy'
          ? 'till'
          : 'click'
    const play = () => this.mix?.play(key, { gain: 0.86, priority: 1 })
    if (this.resuming && this.context?.state !== 'running' && this.volume) {
      // The first Safari click can precede completion of the unlock gesture.
      // Never queue battle events or replay a delayed tap after foregrounding.
      const now = performance.now()
      void this.resuming.then(() => {
        if (performance.now() - now < 120) play()
      })
    } else play()
  }

  update(f: Frame, me: Unit, feedback?: Feedback, pan: Projection = centered, scoringResult = false) {
    if (this.disposed) return
    const seat = feedback ?? me.spawn
    const changed = this.gateSeat !== seat
    if (this.tick >= 0 && (changed || f.tick < this.tick)) {
      if (changed) {
        this.gateTime = this.gateSecond = -1
        this.events.clear()
        this.shots.clear()
      }
      this.actions.reset()
      this.mix?.reset()
    }
    this.gateSeat = seat
    const mix = this.audible ? this.mix : undefined
    // Consume input while locked, muted and suspended as well. Negative press
    // IDs are held through clock corrections until confirmation or expiration.
    if (feedback && f.winner === null)
      for (const { event, age, ranged } of feedback.cues) {
        if (age > 0.35) continue
        const seen = this.events.has(event.id)
        this.events.set(event.id, f.time)
        if (!seen && mix) this.actions.press(mix, event, me, pan, ranged)
      }
    if (!changed && this.tick === f.tick) {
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

    // Seed a late join silently. A rewind in this seat cannot replay countdowns.
    const prior = this.gateTime
    this.gateTime = f.time
    const open = openingGate(f.mode),
      second = Math.min(open, Math.floor(f.time))
    const edge = second > this.gateSecond
    this.gateSecond = Math.max(this.gateSecond, second)
    const continuous = prior < 0 ? f.time === 0 : f.time - prior <= 0.25
    if (edge && continuous && mix && f.winner === null) {
      if (second === open) mix.play('gather', { gain: 0.52, rate: 0.87, jitter: 0, priority: 2 })
      else if (me.team !== 2) {
        const gain = 0.32 * attenuation(me, arenas[f.mode].bases[me.team])
        if (gain > 0.04) mix.play('tick', { gain, rate: 1.16, jitter: 0 })
      }
    }
    let result: Cue | undefined
    this.fresh.length = this.launches.length = 0
    for (const e of f.events) {
      if (f.time - e.time > 0.35 || this.events.has(e.id)) continue
      this.events.set(e.id, e.time)
      if (!mix || feedback?.hiddenEvents.has(e.id)) continue
      if (e.type === 'end' && f.winner !== null) {
        result = f.winner === me.team ? 'win' : 'lose'
      } else this.fresh.push(e)
    }
    const current = new Set<number>()
    for (const s of f.shots) {
      current.add(s.id)
      if (mix && !this.shots.has(s.id) && !feedback?.quietShots.has(s.id)) this.launches.push(s)
    }
    this.shots = current
    if (mix) this.actions.update(mix, f, me, this.fresh, this.launches, pan)
    // Leave the brass or trombone intro clear. Effects-only players still
    // get a short verdict, and the crystal break plays in either mix.
    if (result && !scoringResult) this.stinger(result, 1, 1.45)
  }

  endMatch() {
    this.actions.reset()
    this.mix?.reset()
    this.gateSeat = undefined
    this.tick = this.gateTime = this.gateSecond = -1
    this.events.clear()
    this.shots.clear()
    this.fresh.length = this.launches.length = 0
  }

  private detach() {
    this.interrupt()
    this.context?.removeEventListener?.('statechange', this.changed)
    this.cancelProbe()
    this.stale = this.needsVerify = false
    this.sprite = this.disposed ? undefined : (this.mix?.sprite ?? this.sprite)
    this.primed = false
    this.resuming = undefined
    this.mix?.dispose()
    this.mix = undefined
    this.master?.disconnect()
    this.output?.disconnect()
    this.master = undefined
    this.context = undefined
    this.output = undefined
    if (this.disposed) {
      this.bass = undefined
      this.cache.clear()
    }
  }

  private release() {
    const context = this.context
    this.detach()
    try {
      if (context && context.state !== 'closed') void context.close().catch(() => {})
    } catch {
      // Closing a lost route is best effort and must not block the next open.
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.source.clear()
    this.endMatch()
    this.release()
  }
}
