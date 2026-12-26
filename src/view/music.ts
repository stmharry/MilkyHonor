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

// Keep the element that received the original user gesture, even between
// arenas. Only the active song is streamed and decoded.
export class Soundtrack {
  private mode: keyof typeof playlists = 'lobby'
  private index = { lobby: 0, battle: 0 }
  private sounded = false
  private failures = 0
  private gain?: GainNode
  private level = 0
  private listeners = new Set<() => void>()

  constructor(private readonly media: HTMLAudioElement = new Audio()) {
    media.loop = false
    media.preload = 'none'
    media.onplaying = () => {
      this.sounded = true
      this.notify()
    }
    media.onpause = () => this.notify()
    media.onended = () => {
      if (media.ended) this.next()
    }
    media.onerror = () => {
      // Do not cycle forever when an HTTP host disappears. A manual skip
      // or a network recovery starts a fresh attempt.
      if (!media.error || !this.level) return
      if (++this.failures < this.list.length) this.advance()
      else this.notify()
    }
  }

  private get list() {
    return playlists[this.mode]
  }
  get current() {
    const position = this.index[this.mode]
    return {
      id: this.list[position],
      position: position + 1,
      count: this.list.length,
      playing: !this.media.paused && !this.media.ended && this.level > 0,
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
    // Visiting another panel does not restart the lobby. When a match
    // actually changes the music, save the next song for the return trip.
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
    this.sounded = false
    this.media.pause()
    this.media.src = './audio/' + this.current.id + '.mp3'
    this.apply()
    this.notify()
  }
  retry() {
    if (this.media.error) {
      this.failures = 0
      this.load()
    }
  }

  sync(level: number, context?: AudioContext, output?: AudioNode) {
    const resuming = !this.level && level > 0
    this.level = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0
    // iOS can ignore media.volume. Route through the already-unlocked
    // audio context with a separate gain so effects and music stay independent.
    if (context && !this.gain && context.state !== 'closed') {
      try {
        const gain = context.createGain()
        gain.gain.value = 0
        gain.connect(output ?? context.destination)
        context.createMediaElementSource(this.media).connect(gain)
        this.gain = gain
        this.media.volume = 1
      } catch {
        // Web views without a media-element source can play directly.
      }
    }
    if (resuming && this.media.error) return this.retry()
    if (this.level && !this.media.getAttribute('src')) return this.load()
    this.apply()
  }
  private apply() {
    // The existing battle recording measures -19.9 LUFS. All six new
    // masters measure -16 LUFS. Its -5 dBTP peak allows the extra gain.
    const volume = this.level * (this.current.id === 'across-the-tea-gardens' ? 10 ** (3.9 / 20) : 1)
    if (this.gain) this.gain.gain.setTargetAtTime(volume, this.gain.context.currentTime, 0.012)
    else this.media.volume = Math.min(1, volume)
    if (!volume) this.media.pause()
    else if (this.media.paused && !this.media.error) {
      // A rejected autoplay attempt is recoverable on the next gesture.
      void this.media.play().catch(() => this.notify())
    }
  }
}
