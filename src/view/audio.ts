import { prefs } from '../prefs.ts'
import { HeroVoices } from './hero-voices.ts'
import { Sfx } from './sfx.ts'

export class Sound {
  readonly effects = new Sfx()
  readonly heroes = new HeroVoices(() => this.effects.voiceBus())
  private music = new Audio()
  private unlocked = false
  private track = ''
  constructor() {
    this.music.loop = true
    this.music.preload = 'none'
    const unlock = () => {
      if (prefs.muted) return
      this.unlocked = true
      // Safari may suspend a previously unlocked context on a background tab.
      // Reuse it and offer every fresh gesture a chance to resume playback.
      this.effects.unlock()
      if (this.music.paused) this.sync()
    }
    window.addEventListener('pointerdown', unlock, true)
    window.addEventListener('keydown', unlock, true)
    document.addEventListener('visibilitychange', () => this.sync())
    this.sync()
  }
  sync() {
    this.effects.setVolume(prefs.muted || document.hidden ? 0 : prefs.effects)
    this.heroes.setEnabled(prefs.heroVoices && !prefs.muted && !document.hidden && prefs.effects > 0)
    this.music.volume = prefs.music
    if (document.hidden || prefs.muted || prefs.music === 0) {
      this.music.pause()
      return
    }
    if (this.unlocked && this.track && this.music.paused) this.music.play().catch(() => {})
  }
  play(battle: boolean) {
    this.heroes.reset()
    const track = battle ? 'across-the-tea-gardens' : 'high-noon'
    if (track !== this.track) {
      this.track = track
      this.music.src = './audio/' + track + '.mp3'
    }
    this.sync()
  }
  toggle() {
    prefs.muted = !prefs.muted
    if (!prefs.muted) {
      this.unlocked = true
      this.effects.unlock()
    }
    this.sync()
  }
}
