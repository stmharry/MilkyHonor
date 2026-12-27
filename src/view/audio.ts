import { prefs } from '../prefs.ts'
import { HeroVoices } from './hero-voices.ts'
import { Soundtrack } from './music.ts'
import { Sfx } from './sfx.ts'

type PlaybackSession = { type: string }
type AudioNavigator = Navigator & {
  audioSession?: PlaybackSession
  getAutoplayPolicy?: (kind: 'audiocontext') => string
}

function mayAutoplay() {
  try {
    const nav = navigator as AudioNavigator
    const policy = nav.getAutoplayPolicy?.('audiocontext')
    if (policy) return policy === 'allowed'
    return nav.userActivation?.hasBeenActive || window.matchMedia?.('(any-pointer: fine)').matches
  } catch {
    return false
  }
}

export class Sound {
  readonly music = new Soundtrack(prefs.musicMode)
  readonly effects = new Sfx(() => this.sync(), this.music.duck)
  readonly heroes = new HeroVoices(() => this.effects.voiceBus(), this.music.duck)
  private unlocked = false
  private away = false
  private claimed?: { session: PlaybackSession; previous: string }
  constructor(autoplay = true) {
    // A standalone iOS app can receive pagehide without a matching pageshow.
    // A visible document or fresh gesture independently ends that absence.
    const foreground = (gesture: boolean) => {
      this.away = false
      if (!prefs.muted && !document.hidden) {
        if (gesture) this.unlocked = true
        if (this.unlocked && (gesture || !this.effects.needsGesture)) {
          this.playback(prefs.music > 0 || prefs.effects > 0)
          this.effects.unlock(gesture)
        }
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
    if (autoplay && !prefs.muted && prefs.music && !document.hidden && mayAutoplay()) {
      this.playback(true)
      this.effects.unlock(false)
    }
    this.sync()
  }
  private playback(enabled: boolean) {
    // On iOS an ambient session can follow the silent switch. Release our
    // playback request as soon as the game is muted or goes into the background.
    try {
      if (!enabled) {
        const claim = this.claimed
        this.claimed = undefined
        if (claim?.session.type === 'playback') claim.session.type = claim.previous
      } else if (this.claimed) {
        if (this.claimed.session.type !== 'playback') this.claimed.session.type = 'playback'
      } else if ('audioSession' in navigator) {
        const session = (navigator as AudioNavigator).audioSession
        if (!session || session.type === 'playback') return
        const previous = session.type
        session.type = 'playback'
        this.claimed = { session, previous }
      }
    } catch {
      // Audio Session is optional and can be read-only in an embedded view.
    }
  }
  sync() {
    const quiet = prefs.muted || document.hidden || this.away
    this.effects.setVolume(quiet ? 0 : prefs.effects)
    const bus = this.effects.voiceBus()
    if (bus?.context.state === 'running') this.unlocked = true
    this.playback(!quiet && !!bus && (prefs.music > 0 || prefs.effects > 0))
    this.heroes.setEnabled(prefs.heroVoices && !quiet && prefs.effects > 0 && !!bus)
    this.music.sync(!quiet && this.unlocked ? prefs.music : 0, bus?.context, bus?.output)
    if (quiet) this.effects.suspend()
  }
  play(battle: boolean) {
    this.heroes.reset()
    this.music.select(battle)
    this.sync()
  }
  toggle() {
    prefs.muted = !prefs.muted
    if (!prefs.muted && !document.hidden && !this.away) {
      this.unlocked = true
      this.playback(prefs.music > 0 || prefs.effects > 0)
      this.effects.unlock()
    }
    this.sync()
  }
}
