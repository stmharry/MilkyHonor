import type { Words } from '../sim/types.ts'

export const trackNames = {
  'milky-rollcall': ['奶氏家族點名歌 · 原版', 'Milky Roll Call · Original', '奶氏家族点名歌 · 原版'],
  'milky-lofi': ['Lo-Fi 茶館混音', 'Lo-Fi Teahouse', 'Lo-Fi 茶馆混音'],
  'milky-jazz': ['爵士派對混音', 'Bossa Party', '爵士派对混音'],
  'milky-chiptune': ['8-Bit 電玩混音', '8-Bit Arcade', '8-Bit 电玩混音'],
  'milky-guofeng': ['古風峽谷混音', 'Canyon Orchestra', '古风峡谷混音'],
  'milky-edm': ['派對電音混音', 'Arcade Dance Mix', '派对电音混音'],
  'across-the-tea-gardens': ['穿越茶園', 'Across the Tea Gardens', '穿越茶园'],
} satisfies Record<string, Words>

export type Track = keyof typeof trackNames
export const playlists: Record<'lobby' | 'battle', readonly Track[]> = {
  lobby: ['milky-rollcall', 'milky-lofi', 'milky-jazz', 'milky-chiptune', 'milky-guofeng', 'milky-edm'],
  battle: ['milky-guofeng', 'milky-edm', 'across-the-tea-gardens', 'milky-chiptune'],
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
  private buffers = new Map<Track, AudioBuffer>()
  private offset = 0
  private started = 0
  private level = 0
  private listeners = new Set<() => void>()

  private get list() {
    return playlists[this.mode]
  }
  get current() {
    const position = this.index[this.mode]
    return {
      id: this.list[position],
      position: position + 1,
      count: this.list.length,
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
    this.index[this.mode] = (this.index[this.mode] + 1) % this.list.length
  }
  select(battle: boolean) {
    const mode = battle ? 'battle' : 'lobby'
    if (this.mode === mode) return
    const before = this.current.id
    if (this.sounded) this.increment()
    this.mode = mode
    this.failures = 0
    if (this.current.id !== before) this.load()
    else this.notify()
  }
  next() {
    this.failures = 0
    this.advance()
  }
  private advance() {
    this.increment()
    this.load()
  }
  private load() {
    this.pause()
    this.offset = 0
    this.sounded = false
    this.apply()
    this.notify()
  }
  retry() {
    if (this.failures) {
      this.failures = 0
      this.apply()
    }
  }

  private pause() {
    this.pending?.abort()
    this.pending = undefined
    const source = this.source
    if (!source) return
    // The context clock stops during an interruption, unlike wall time.
    this.offset += Math.max(0, source.context.currentTime - this.started)
    source.onended = null
    this.source = undefined
    source.stop()
    source.disconnect()
    this.notify()
  }
  sync(level: number, context?: AudioContext, output?: AudioNode) {
    if (!this.level && level > 0) this.failures = 0
    this.level = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0
    if (context?.state === 'closed') context = undefined
    if (context !== this.context) {
      this.pause()
      this.gain?.disconnect()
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
    // Compensate the older -19.9 LUFS recording against the -16 LUFS masters.
    const volume = this.level * (id === 'across-the-tea-gardens' ? 10 ** (3.9 / 20) : 1)
    gain.gain.setTargetAtTime(volume, ctx.currentTime, 0.012)
    if (!volume || ctx.state !== 'running') return this.pause()
    if (this.source || this.pending || this.failures >= this.list.length || !ctx.decodeAudioData) return
    const request = (this.pending = new AbortController())
    void this.start(id, ctx, gain, request)
  }
  private async start(id: Track, ctx: AudioContext, gain: GainNode, request: AbortController) {
    const signal = request.signal
    const timeout = setTimeout(() => request.abort(), 15000)
    try {
      let buffer = this.buffers.get(id)
      if (!buffer) {
        const response = await fetch('./audio/' + id + '.mp3', { signal })
        if (!response.ok) throw Error('Music unavailable')
        const bytes = await response.arrayBuffer()
        signal.throwIfAborted()
        buffer = await ctx.decodeAudioData(bytes)
        signal.throwIfAborted()
      }
      // Two decoded songs cover a quick away/back without retaining a whole
      // album of stereo PCM. AudioBuffers can be reused on a new context.
      this.buffers.delete(id)
      if (this.buffers.size >= 2) this.buffers.delete(this.buffers.keys().next().value!)
      this.buffers.set(id, buffer)
      if (ctx.state !== 'running') return
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.connect(gain)
      source.onended = () => {
        if (this.source !== source) return
        source.disconnect()
        this.source = undefined
        this.next()
      }
      this.started = ctx.currentTime
      if (this.offset >= buffer.duration) this.offset = 0
      source.start(0, this.offset)
      this.source = source
      this.sounded = true
      this.failures = 0
    } catch {
      if (this.pending !== request) return
      this.pending = undefined
      if (++this.failures < this.list.length) this.advance()
      else this.notify()
      return
    } finally {
      clearTimeout(timeout)
      if (this.pending === request) this.pending = undefined
    }
    this.notify()
  }
}
