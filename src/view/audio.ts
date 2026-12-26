import { prefs } from '../prefs.ts'
import { HeroVoices } from './hero-voices.ts'
import { Soundtrack } from './music.ts'
import { Sfx } from './sfx.ts'

export class Sound {
  readonly effects = new Sfx(() => this.sync())
  readonly heroes = new HeroVoices(() => this.effects.voiceBus())
  readonly music = new Soundtrack(prefs.musicMode)
  private unlocked = false
  private away = false
  constructor() {
    // A standalone iOS app can receive pagehide without a matching pageshow.
    // A visible document or fresh gesture independently ends that absence.
    const foreground = (gesture: boolean) => {
      this.away = false
      if (!prefs.muted && !document.hidden) {
        if (gesture) this.unlocked = true
        if (this.unlocked) this.effects.unlock(gesture)
      }
      this.sync()
    }
    const unlock = () => foreground(true)
    for (const event of ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click'])
      window.addEventListener(event, unlock, { capture: true, passive: true })
    window.addEventListener('online', () => this.music.retry())
    window.addEventListener('pagehide', () => {
      this.away = true
      this.sync()
    })
    for (const event of ['pageshow', 'focus']) window.addEventListener(event, () => foreground(false))
    document.addEventListener('visibilitychange', () => (document.hidden ? this.sync() : foreground(false)))
    this.sync()
  }
  sync() {
    const quiet = prefs.muted || document.hidden || this.away
    this.effects.setVolume(quiet ? 0 : prefs.effects)
    const bus = this.effects.voiceBus()
    this.heroes.setEnabled(prefs.heroVoices && !quiet && prefs.effects > 0 && !!bus)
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
