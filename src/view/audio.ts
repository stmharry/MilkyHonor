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
    return nav.userActivation?.hasBeenActive || nav.getAutoplayPolicy?.('audiocontext') === 'allowed'
  } catch {
    return false
  }
}

export class Sound {
  readonly music = new Soundtrack(prefs.musicMode, (ctx) => this.effects.verifyPlayback(ctx))
  readonly effects = new Sfx(
    () => this.sync(),
    this.music.duck,
    () => this.playback(true),
  )
  readonly heroes = new HeroVoices(() => this.effects.voiceBus(), this.music.duck)
  private unlocked = false
  private away = false
  private claimed?: { session: PlaybackSession; previous: string }
  private listeners = new Set<() => void>()
  private waiting = false
  private enabling = new WeakSet<Event>()
  constructor(autoplay = true) {
    // The capture listener can unlock on pointerdown, before the same tap
    // reaches the speaker's click handler. Preserve the original intent.
    let firstPress: EventTarget | null = null
    const unlock = (event: Event) => {
      if (event.type === 'pointerdown' || (event.type === 'keydown' && !(event as KeyboardEvent).repeat))
        firstPress = null
      if (this.waitingForGesture) firstPress = event.target
      if (event.type === 'click') {
        if (firstPress && event.target === firstPress) this.enabling.add(event)
        firstPress = null
      }
      this.unlock()
    }
    for (const event of ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click'])
      window.addEventListener(event, unlock, { capture: true, passive: true })
    window.addEventListener('online', () => this.music.retry())
    window.addEventListener('pagehide', () => {
      this.away = true
      this.sync()
    })
    const foreground = () => this.unlock(false, true)
    window.addEventListener('pageshow', foreground)
    window.addEventListener('focus', () => this.unlock(false))
    document.addEventListener('visibilitychange', () =>
      document.hidden ? this.sync() : foreground(),
    )
    if (autoplay && !prefs.muted && prefs.music && !document.hidden) {
      this.music.warm()
      if (mayAutoplay()) {
        this.playback(true)
        this.effects.unlock(false)
      }
    }
    this.sync()
  }
  get waitingForGesture() {
    const ctx = this.effects.voiceBus()?.context
    return (
      !prefs.muted &&
      !this.away &&
      !document.hidden &&
      (prefs.music > 0 || prefs.effects > 0) &&
      (!this.unlocked || this.effects.needsGesture || ctx?.state !== 'running' || ctx.currentTime === 0)
    )
  }
  observeActivation(listener: () => void) {
    this.listeners.add(listener)
    listener()
    return () => this.listeners.delete(listener)
  }
  unlock(gesture = true, foreground = false) {
    // Standalone iOS can deliver pagehide without a matching pageshow.
    this.away = false
    if (!prefs.muted && !document.hidden && (prefs.music > 0 || prefs.effects > 0)) {
      if (gesture || (this.unlocked && !this.effects.needsGesture)) {
        this.playback(true)
        this.effects.unlock(gesture, foreground)
      }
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
    // Downloads may run before the first gesture. Decoding needs the live
    // device and resumes here on activation or graph replacement.
    const effects = !quiet && prefs.effects > 0
    this.heroes.setEnabled(prefs.heroVoices && effects)
    if (effects) {
      this.effects.preload()
      if (prefs.heroVoices && bus?.context.state === 'running') this.heroes.resumeWarm()
    }
    this.music.sync(!quiet && this.unlocked ? prefs.music : 0, bus?.context, bus?.output)
    if (quiet) this.effects.suspend()
    const waiting = this.waitingForGesture
    if (waiting !== this.waiting) {
      this.waiting = waiting
      for (const listener of this.listeners) listener()
    }
  }
  play(battle: boolean) {
    this.heroes.reset()
    this.music.select(battle)
    this.sync()
  }
  setMuted(muted: boolean) {
    prefs.muted = muted
    if (muted || document.hidden || this.away) this.sync()
    else this.unlock()
  }
  toggle(event?: Event) {
    if (event && this.enabling.has(event)) return
    if (this.waitingForGesture) return this.unlock()
    this.setMuted(!prefs.muted)
  }
}
