import { hasHeroVoice, voiceURLs, type VoiceCue } from '../art/voices.ts'
import type { Frame, HeroId, Unit } from '../sim/types.ts'
import type { Duck } from './music.ts'
import { audioWait } from './audio-wait.ts'

type Bus = { context: AudioContext; master: GainNode }
type Line = {
  hero: HeroId
  cue: VoiceCue
  controller: AbortController
  source?: AudioBufferSourceNode
  release?: () => void
}

const cacheLimit = 8
const freshness = 0.35 // seconds of snapshot history to consider
const quipWindow = 4

/** One speaker on the existing effects bus, including while a line is loading. */
export class HeroVoices {
  private enabled = false
  private disposed = false
  private ended = false
  private tick = -1
  private time = 0
  private seen = 0
  private readonly cache = new Map<string, AudioBuffer>()
  private readonly pending = new Map<string, Promise<AudioBuffer>>()
  private context?: AudioContext
  // Preserve each rotation across picks, scenes, rematches and mute toggles.
  private readonly rotations = new Map<string, number>()
  private warm?: { hero: HeroId; controller: AbortController }
  private scheduled?: HeroId
  private current?: Line
  private quip?: { time: number; audioTime: number }
  private last = { ultimate: -Infinity, kill: -Infinity }

  constructor(private readonly bus: () => Bus | undefined, private readonly duck?: Duck) {}

  setEnabled(on: boolean): void {
    this.enabled = on && !this.disposed
    const context = this.enabled ? this.bus()?.context : undefined
    if (!this.enabled || context !== this.context) {
      this.cancel()
      this.pending.clear()
      this.context = context
    }
  }

  preload(hero: HeroId): void {
    if (!hasHeroVoice(hero) || !this.enabled || this.ended || this.warm?.hero === hero) return
    const bus = this.bus()
    if (bus?.context.state !== 'running') return
    this.warm?.controller.abort()
    const controller = new AbortController()
    this.warm = { hero, controller }
    this.scheduled = undefined
    // Decode only the next take in each cycle at the gate. Later takes
    // are warmed as the preceding ones begin to play.
    for (const cue of ['ultimate', 'kill'] as const) {
      const cycle = voiceURLs(hero, cue)
      this.prefetch(bus.context, cycle[this.rotations.get(cycle[0]) ?? 0], controller.signal)
    }
  }

  private prefetch(context: AudioContext, url: string, lifetime: AbortSignal) {
    if (lifetime.aborted || this.cache.has(url) || this.pending.has(url)) return
    // Each alternate has its own deadline. A stalled fetch must not keep
    // the URL pending for the rest of the match or cancel its sibling.
    const controller = new AbortController()
    const cancel = () => {
      clearTimeout(timeout)
      controller.abort()
      lifetime.removeEventListener('abort', cancel)
    }
    const timeout = setTimeout(cancel, 5000)
    lifetime.addEventListener('abort', cancel, { once: true })
    const done = () => {
      clearTimeout(timeout)
      lifetime.removeEventListener('abort', cancel)
    }
    void this.load(context, url, controller.signal).then(done, done)
  }

  select(id: HeroId): void {
    if (!hasHeroVoice(id)) return this.stop()
    if (!this.enabled || this.ended) return
    if (this.current?.cue === 'select' && this.current.hero === id) return
    this.stop()
    const bus = this.bus()
    if (bus && bus.context.state !== 'closed') void this.play(bus, id, 'select')
  }

  update(frame: Frame, me: Unit): void {
    if (!me.hero || me.kind !== 'hero' || !hasHeroVoice(me.hero)) return
    if (this.disposed || this.ended || frame.tick < this.tick || frame.time < this.time) return
    if (frame.winner !== null) {
      this.ended = true
      this.cancel()
      return
    }
    // A late join or a reconnect starts with a rolling log of earlier actions.
    const seed = this.tick < 0 ? frame.time > 0 : frame.time - this.time > 2
    if (seed && this.tick >= 0) this.cancel()
    else if (seed) this.stop()
    const fresh = !frame.events.length || (!seed && frame.tick > this.tick)
    this.tick = frame.tick
    this.time = frame.time
    const previous = this.seen
    let ultimate = false,
      kill = false
    // Authoritative event IDs increase even for actions appended in the same
    // tick. Consume them while muted too. Predicted animation cues have no say.
    for (let i = frame.events.length - 1; i >= 0; i--) {
      const e = frame.events[i]
      if (e.id <= 0) continue
      if (e.id <= previous) break
      this.seen = Math.max(this.seen, e.id)
      if (seed || !this.enabled || e.source !== me.id || e.time > this.time || this.time - e.time > freshness)
        continue
      if (e.type === 'cast' && e.slot === 2) ultimate = true
      if (e.type === 'kill' && frame.roster.some((u) => u.id === e.target && u.kind === 'hero')) kill = true
    }
    if (!this.enabled) return
    if (!ultimate && !kill) {
      // A gesture or unmute may unlock the bus after launch. Let any live
      // cue in this batch of snapshots take priority over background work.
      if (
        fresh &&
        !this.current &&
        !this.warm &&
        !this.scheduled &&
        this.bus()?.context.state === 'running'
      ) {
        const hero = me.hero
        this.scheduled = hero
        queueMicrotask(() => {
          if (this.scheduled !== hero) return
          this.scheduled = undefined
          if (!this.current) this.preload(hero)
        })
      }
      return
    }
    const bus = this.bus()
    if (bus?.context.state !== 'running') return
    if (ultimate && this.time - this.last.ultimate >= 3 && this.current?.cue !== 'ultimate') {
      this.stop()
      void this.play(bus, me.hero, 'ultimate')
    }
    if (kill && this.time - this.last.kill >= 5) {
      if (this.current?.cue === 'ultimate')
        this.quip = { time: this.time, audioTime: bus.context.currentTime }
      else if (!this.current) void this.play(bus, me.hero, 'kill')
    }
  }

  private async load(context: AudioContext, url: string, signal: AbortSignal): Promise<AudioBuffer> {
    const buffer = this.cache.get(url)
    if (buffer) {
      this.cache.delete(url)
      this.cache.set(url, buffer)
      return buffer
    }
    const existing = this.pending.get(url)
    if (existing) return audioWait(existing, signal)
    const request = this.decode(context, url, signal)
    this.pending.set(url, request)
    const clear = () => {
      if (this.pending.get(url) === request) this.pending.delete(url)
    }
    signal.addEventListener('abort', clear, { once: true })
    try {
      return await audioWait(request, signal)
    } finally {
      signal.removeEventListener('abort', clear)
      clear()
    }
  }

  private async decode(context: AudioContext, url: string, signal: AbortSignal): Promise<AudioBuffer> {
    const response = await fetch(url, { signal })
    signal.throwIfAborted()
    if (!response.ok) throw new Error('Voice clip unavailable')
    const bytes = await response.arrayBuffer()
    signal.throwIfAborted()
    const buffer = await context.decodeAudioData(bytes)
    signal.throwIfAborted()
    if (this.cache.size >= cacheLimit) this.cache.delete(this.cache.keys().next().value!)
    this.cache.set(url, buffer)
    return buffer
  }

  private async play(bus: Bus, hero: HeroId, cue: VoiceCue): Promise<void> {
    if (!hasHeroVoice(hero)) return
    const line: Line = { hero, cue, controller: new AbortController() }
    this.current = line
    const { context, master } = bus
    const timeout = setTimeout(() => {
      line.controller.abort()
      this.finish(line, context)
    }, 2000)
    line.controller.signal.onabort = () => clearTimeout(timeout)
    try {
      const urls = voiceURLs(hero, cue)
      const next = this.rotations.get(urls[0]) ?? 0
      const buffer = await this.load(context, urls[next], line.controller.signal)
      if (this.current !== line) return
      // The activating gesture may still have been resuming the bus on pick.
      if (context.state !== 'running' || this.bus()?.master !== master) return this.finish(line, context)
      const source = context.createBufferSource()
      line.source = source
      source.buffer = buffer
      source.connect(master)
      source.onended = () => this.finish(line, context)
      source.start()
      line.release = this.duck?.(context.currentTime)
      if (urls.length > 1) {
        const upcoming = (next + 1) % urls.length
        this.rotations.set(urls[0], upcoming)
        if (cue !== 'select' && this.warm?.hero === hero) {
          this.prefetch(context, urls[upcoming], this.warm.controller.signal)
        }
      }
      if (cue !== 'select') this.last[cue] = this.time
    } catch {
      // A failed clip must leave the speaker free and the next request retryable.
      this.finish(line, context)
    } finally {
      clearTimeout(timeout)
    }
  }

  private finish(line: Line, context: AudioContext): void {
    if (this.current !== line) return
    line.source?.disconnect()
    line.release?.()
    this.current = undefined
    const queued = this.quip
    this.quip = undefined
    if (
      !queued ||
      this.time - queued.time > quipWindow ||
      context.currentTime - queued.audioTime > quipWindow
    )
      return
    const bus = this.bus()
    if (bus?.context === context && context.state === 'running') void this.play(bus, line.hero, 'kill')
  }

  private stop(): void {
    const line = this.current
    this.current = this.quip = undefined
    if (!line) return
    line.controller.abort()
    line.release?.()
    if (line.source) {
      line.source.onended = null
      line.source.stop()
      line.source.disconnect()
    }
  }

  private cancel(): void {
    this.stop()
    this.scheduled = undefined
    this.warm?.controller.abort()
    this.warm = undefined
  }

  reset(): void {
    this.cancel()
    this.tick = -1
    this.time = this.seen = 0
    this.ended = false
    this.last = { ultimate: -Infinity, kill: -Infinity }
  }

  dispose(): void {
    this.disposed = true
    this.setEnabled(false)
    this.cache.clear()
    this.rotations.clear()
  }
}
