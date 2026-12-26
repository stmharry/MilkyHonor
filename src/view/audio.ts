import { prefs } from '../prefs.ts'
import { HeroVoices } from './hero-voices.ts'
import { Soundtrack } from './music.ts'
import { Sfx } from './sfx.ts'

export class Sound {
  readonly effects = new Sfx()
  readonly heroes = new HeroVoices(() => this.effects.voiceBus())
  readonly music = new Soundtrack()
  private unlocked = false
  private away = false
  constructor() {
    const unlock = () => {
      if (prefs.muted) return
      this.unlocked = true
      // Safari may suspend a previously unlocked context on a background tab.
      // Reuse it and offer every fresh gesture a chance to resume playback.
      this.effects.unlock()
      if (!this.music.current.playing) this.sync()
    }
    window.addEventListener('pointerdown', unlock, true)
    window.addEventListener('pointerup', unlock, true)
    window.addEventListener('keydown', unlock, true)
    window.addEventListener('online', () => this.music.retry())
    window.addEventListener('pagehide', () => {
      this.away = true
      this.sync()
    })
    window.addEventListener('pageshow', () => {
      this.away = false
      this.sync()
    })
    document.addEventListener('visibilitychange', () => this.sync())
    this.sync()
  }
  sync() {
    const quiet = prefs.muted || document.hidden || this.away
    this.effects.setVolume(quiet ? 0 : prefs.effects)
    this.heroes.setEnabled(prefs.heroVoices && !quiet && prefs.effects > 0)
    const bus = this.effects.voiceBus()
    this.music.sync(!quiet && this.unlocked ? prefs.music : 0, bus?.context, bus?.output)
  }
  play(battle: boolean) {
    this.heroes.reset()
    this.music.select(battle)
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
