import { voiceURL, type VoiceCue } from '../art/voices.ts'
import type { Frame, HeroId, Unit } from '../sim/types.ts'

type Bus = { context: AudioContext; master: GainNode }
type Line = {
  hero: HeroId
  cue: VoiceCue
  controller: AbortController
  source?: AudioBufferSourceNode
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
  private current?: Line
  private quip?: { time: number; audioTime: number }
  private last = { ultimate: -Infinity, kill: -Infinity }

  constructor(private readonly bus: () => Bus | undefined) {}

  setEnabled(on: boolean): void {
    this.enabled = on && !this.disposed
    if (!this.enabled) this.stop()
  }

  select(id: HeroId): void {
    if (!this.enabled || this.ended) return
    if (this.current?.cue === 'select' && this.current.hero === id) return
    this.stop()
    const bus = this.bus()
    if (bus && bus.context.state !== 'closed') void this.play(bus, id, 'select')
  }

  update(frame: Frame, me: Unit): void {
    if (this.disposed || this.ended || frame.tick < this.tick || frame.time < this.time) return
    if (frame.winner !== null) {
      this.ended = true
      this.stop()
      return
    }
    // A late join or a reconnect starts with a rolling log of earlier actions.
    const seed = this.tick < 0 ? frame.time > 0 : frame.time - this.time > 2
    if (seed) this.stop()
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
    if ((!ultimate && !kill) || !me.hero || me.kind !== 'hero') return
    const bus = this.bus()
    if (bus?.context.state !== 'running') return
    if (ultimate && this.time - this.last.ultimate >= 3 && this.current?.cue !== 'ultimate') {
      this.stop()
      void this.play(bus, me.hero, 'ultimate')
    }
    if (kill && this.time - this.last.kill >= 5) {
      if (this.current?.cue === 'ultimate') this.quip = { time: this.time, audioTime: bus.context.currentTime }
      else if (!this.current) void this.play(bus, me.hero, 'kill')
    }
  }

  private async load(context: AudioContext, url: string, signal: AbortSignal): Promise<AudioBuffer> {
    let buffer = this.cache.get(url)
    if (buffer) this.cache.delete(url)
    else {
      const response = await fetch(url, { signal })
      signal.throwIfAborted()
      if (!response.ok) throw new Error('Voice clip unavailable')
      const bytes = await response.arrayBuffer()
      signal.throwIfAborted()
      buffer = await context.decodeAudioData(bytes)
      signal.throwIfAborted()
      if (this.cache.size >= cacheLimit) this.cache.delete(this.cache.keys().next().value!)
    }
    this.cache.set(url, buffer)
    return buffer
  }

  private async play(bus: Bus, hero: HeroId, cue: VoiceCue): Promise<void> {
    const line: Line = { hero, cue, controller: new AbortController() }
    this.current = line
    const { context, master } = bus
    const timeout = setTimeout(() => {
      line.controller.abort()
      this.finish(line, context)
    }, 2000)
    line.controller.signal.onabort = () => clearTimeout(timeout)
    try {
      const buffer = await this.load(context, voiceURL(hero, cue), line.controller.signal)
      if (this.current !== line) return
      // The activating gesture may still have been resuming the bus on pick.
      if (context.state !== 'running' || this.bus()?.master !== master) return this.finish(line, context)
      const source = context.createBufferSource()
      line.source = source
      source.buffer = buffer
      source.connect(master)
      source.onended = () => this.finish(line, context)
      source.start()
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
    this.current = undefined
    const queued = this.quip
    this.quip = undefined
    if (!queued || this.time - queued.time > quipWindow || context.currentTime - queued.audioTime > quipWindow)
      return
    const bus = this.bus()
    if (bus?.context === context && context.state === 'running') void this.play(bus, line.hero, 'kill')
  }

  private stop(): void {
    const line = this.current
    this.current = this.quip = undefined
    if (!line) return
    line.controller.abort()
    if (line.source) {
      line.source.onended = null
      line.source.stop()
      line.source.disconnect()
    }
  }

  reset(): void {
    this.stop()
    this.tick = -1
    this.time = this.seen = 0
    this.ended = false
    this.last = { ultimate: -Infinity, kill: -Infinity }
  }

  dispose(): void {
    this.disposed = true
    this.setEnabled(false)
    this.cache.clear()
  }
}
