import { hasHeroVoice, voiceURLs, type VoiceCue } from '../art/voices.ts'
import type { Frame, HeroId, Unit } from '../sim/types.ts'
import type { Duck } from './music.ts'
import { audioWait } from './audio-wait.ts'

type Bus = { context: AudioContext; master: GainNode }
type Bag = { urls: string[]; next: number }
type Line = {
  hero: HeroId
  cue: VoiceCue
  controller: AbortController
  source?: AudioBufferSourceNode
  release?: () => void
}

type Warm = {
  urls: string[]
  controller: AbortController
  fetching: Map<string, Promise<ArrayBuffer>>
  retried: Set<string>
  decoding?: AbortController
  frame?: number
}

const pickCacheSize = 8
const freshness = 0.35 // seconds of snapshot history to consider
const quipWindow = 5 // allow a 4.5 s shout plus the short activation window

/** One speaker on the existing effects bus, including while a line is loading. */
export class HeroVoices {
  private enabled = false
  private disposed = false
  private ended = false
  private tick = -1
  private time = 0
  private seen = 0
  private readonly cache = new Map<string, AudioBuffer>()
  private cacheLimit = pickCacheSize
  private readonly pending = new Map<string, Promise<AudioBuffer>>()
  private context?: AudioContext
  // Picks, rematches and audio interruptions keep each hero's place.
  private readonly bags = new Map<string, Bag>()
  private hero?: HeroId
  private warm?: Warm
  // Only the current hero's undecoded clips survive a device interruption.
  private readonly bytes = new Map<string, ArrayBuffer>()
  private scheduled?: HeroId
  private current?: Line
  private quip?: { time: number; audioTime: number }
  private last = { ultimate: -Infinity, kill: -Infinity }

  constructor(
    private readonly bus: () => Bus | undefined,
    private readonly duck?: Duck,
    private readonly random: () => number = Math.random,
  ) {}

  /** Warming and playback peek at the same order. Only source.start() consumes a take. */
  private bag(hero: HeroId, cue: VoiceCue): Bag {
    const key = hero + '/' + cue
    const previous = this.bags.get(key)
    if (previous && previous.next < previous.urls.length) return previous

    const urls = voiceURLs(hero, cue)
    for (let i = urls.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1))
      ;[urls[i], urls[j]] = [urls[j], urls[i]]
    }
    // A random swap keeps every legal opener equally likely, even for pairs.
    if (urls.length > 1 && urls[0] === previous?.urls.at(-1)) {
      const j = 1 + Math.floor(this.random() * (urls.length - 1))
      ;[urls[0], urls[j]] = [urls[j], urls[0]]
    }
    const bag = { urls, next: 0 }
    this.bags.set(key, bag)
    return bag
  }

  setEnabled(on: boolean): void {
    this.enabled = on && !this.disposed
    if (this.enabled) this.syncContext()
    else {
      this.cancel()
      this.context = undefined
    }
  }

  private syncContext() {
    const context = this.bus()?.context
    if (this.context && (context !== this.context || context?.state !== 'running')) {
      // Raw downloads belong to the match. Only native decodes and sources
      // belong to the interrupted device.
      const activatingPick = this.current?.cue === 'select' && !this.current.source
      if (context !== this.context || !activatingPick) this.stop()
      this.warm?.decoding?.abort()
      if (this.warm) this.warm.decoding = undefined
    }
    this.context = context
  }

  preload(hero: HeroId): void {
    if (this.disposed || this.ended) return
    if (this.hero !== hero) {
      this.cancelWarm()
      this.bytes.clear()
      this.hero = hasHeroVoice(hero) ? hero : undefined
    }
    this.resumeWarm()
  }

  /** Called at launch and when the shared effects device becomes usable. */
  resumeWarm(): void {
    if (!this.enabled || !this.hero || this.ended) return
    this.syncContext()
    if (!this.warm) {
      const urls: string[] = []
      let bankSize = 0
      for (const cue of ['ultimate', 'kill', 'select'] as const) {
        const bag = this.bag(this.hero, cue)
        bankSize += bag.urls.length
        for (let i = 0; i < bag.urls.length; i++) {
          const url = bag.urls[(bag.next + i) % bag.urls.length]
          // Refresh existing takes before new arrivals can evict them.
          if (!this.cached(url)) urls.push(url)
        }
      }
      // Combat never downloads on demand. Keep even the earliest decoded
      // shout through the last pick, then shrink when a smaller hero loads.
      this.cacheLimit = Math.max(pickCacheSize, bankSize)
      while (this.cache.size > this.cacheLimit) this.cache.delete(this.cache.keys().next().value!)
      const warm: Warm = { urls, controller: new AbortController(), fetching: new Map(), retried: new Set() }
      this.warm = warm
      const queue = urls.filter((url) => !this.bytes.has(url))
      // Two independent lanes let a stalled request yield to other takes.
      void this.fetchNext(warm, queue)
      void this.fetchNext(warm, queue)
    }
    this.decodeNext(this.warm)
  }

  private async fetchNext(warm: Warm, queue: string[]) {
    while (queue.length && !warm.controller.signal.aborted) {
      const url = queue.shift()!
      if (this.cache.has(url) || this.pending.has(url)) continue
      const controller = new AbortController()
      const { signal } = controller
      const abort = () => controller.abort()
      // Keep the clip tied to its owner through handoff to a pending
      // decoder. The timeout or the end of the rotation removes this link.
      warm.controller.signal.addEventListener('abort', abort, { once: true, signal })
      const timeout = setTimeout(abort, 5000)
      const request = audioWait(this.read(url, signal), signal)
      warm.fetching.set(url, request)
      try {
        const bytes = await request
        if (!signal.aborted) this.bytes.set(url, bytes)
      } catch {
        // One retry at the tail. Never retry from a combat event.
        if (!warm.retried.has(url)) {
          warm.retried.add(url)
          queue.push(url)
        }
      } finally {
        clearTimeout(timeout)
        warm.fetching.delete(url)
      }
      this.decodeNext(warm)
    }
  }

  private decodeNext(warm: Warm): void {
    const context = this.context
    if (this.warm !== warm || warm.decoding || warm.frame !== undefined || context?.state !== 'running') return
    const url = warm.urls.find((path) => this.bytes.has(path) && !this.pending.has(path))
    if (!url) return
    const controller = new AbortController()
    warm.decoding = controller
    const timeout = setTimeout(() => controller.abort(), 5000)
    const done = (success: boolean) => {
      clearTimeout(timeout)
      if (warm.decoding !== controller || this.warm !== warm) return
      warm.decoding = undefined
      if (!success && !warm.retried.has(url)) {
        warm.retried.add(url)
        warm.urls.splice(warm.urls.indexOf(url), 1)
        warm.urls.push(url)
      } else this.bytes.delete(url)
      // Start the first ready take immediately, then yield between decodes.
      if (!this.bytes.size && !warm.fetching.size) return
      if (typeof requestAnimationFrame === 'undefined') return this.decodeNext(warm)
      warm.frame = requestAnimationFrame(() => {
        warm.frame = undefined
        this.decodeNext(warm)
      })
    }
    void this.load(context, url, controller.signal).then(() => done(true), () => done(false))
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

  private cached(url: string) {
    const buffer = this.cache.get(url)
    if (buffer) {
      this.cache.delete(url)
      this.cache.set(url, buffer)
    }
    return buffer
  }

  private async load(context: AudioContext, url: string, signal: AbortSignal): Promise<AudioBuffer> {
    const buffer = this.cached(url)
    if (buffer) return buffer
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

  private async read(url: string, signal: AbortSignal) {
    const response = await fetch(url, { signal })
    signal.throwIfAborted()
    if (!response.ok) throw new Error('Voice clip unavailable')
    return response.arrayBuffer()
  }

  private async decode(context: AudioContext, url: string, signal: AbortSignal): Promise<AudioBuffer> {
    const bytes = this.bytes.get(url) ?? (await (this.warm?.fetching.get(url) ?? this.read(url, signal)))
    signal.throwIfAborted()
    // Web Audio detaches the input. Save a retry copy only until the device
    // finishes decoding, so a replacement device can start without a fetch.
    if (this.bytes.has(url)) this.bytes.set(url, bytes.slice(0))
    const buffer = await context.decodeAudioData(bytes)
    signal.throwIfAborted()
    this.bytes.delete(url)
    if (this.cache.size >= this.cacheLimit) this.cache.delete(this.cache.keys().next().value!)
    this.cache.set(url, buffer)
    return buffer
  }

  private async play(bus: Bus, hero: HeroId, cue: VoiceCue): Promise<void> {
    if (!hasHeroVoice(hero)) return
    const bag = this.bag(hero, cue)
    const url = bag.urls[bag.next]
    const combat = cue !== 'select' && this.hero === hero
    const ready = this.cached(url)
    // An unlock gesture can itself be a cast. It can join an active decode
    // briefly, but never start a download or wait for a future unlock.
    if (combat && !ready && !this.pending.has(url)) return
    const line: Line = { hero, cue, controller: new AbortController() }
    this.current = line
    const { context, master } = bus
    let timeout: ReturnType<typeof setTimeout> | undefined
    if (!ready) {
      timeout = setTimeout(() => {
        line.controller.abort()
        this.finish(line, context)
      }, combat ? freshness * 1000 : 2000)
      line.controller.signal.onabort = () => clearTimeout(timeout)
    }
    try {
      const buffer = ready ?? (await this.load(context, url, line.controller.signal))
      if (this.current !== line) return
      // The activating gesture may still have been resuming the bus on pick.
      if (context.state !== 'running' || this.bus()?.master !== master) return this.finish(line, context)
      const source = context.createBufferSource()
      line.source = source
      source.buffer = buffer
      source.connect(master)
      source.onended = () => this.finish(line, context)
      source.start()
      bag.next++
      line.release = this.duck?.(context.currentTime)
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

  private cancelWarm(): void {
    this.scheduled = undefined
    this.warm?.controller.abort()
    this.warm?.decoding?.abort()
    if (this.warm?.frame !== undefined) cancelAnimationFrame(this.warm.frame)
    this.warm = undefined
  }

  private cancel(): void {
    this.stop()
    this.cancelWarm()
  }

  reset(): void {
    this.cancel()
    this.hero = undefined
    this.bytes.clear()
    this.tick = -1
    this.time = this.seen = 0
    this.ended = false
    this.last = { ultimate: -Infinity, kill: -Infinity }
  }

  dispose(): void {
    this.disposed = true
    this.setEnabled(false)
    this.bytes.clear()
    this.cache.clear()
    this.bags.clear()
  }
}
