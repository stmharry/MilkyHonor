import type { Bridge } from './bridge.ts'
import { GoldTrace } from './meta/gold.ts'
import { tx } from './i18n.ts'
import type { Loading } from './loading.ts'
import { prefs } from './prefs.ts'
import type { Frame, Session, Team, Vec } from './sim/types.ts'
import { currentPad } from './ui/gamepad.ts'
import { Control } from './ui/control.ts'
import { popups } from './ui/dialog.ts'
import { settings } from './ui/settings.ts'
import { Haptics } from './ui/haptics.ts'
import { Hud } from './ui/hud.ts'
import { portrait } from './ui/words.ts'
import type { Sound } from './view/audio.ts'
import { Battle } from './view/battle.ts'
import type { Surface } from './view/surface.ts'

type MatchOptions = {
  loading: Loading
  host: HTMLElement
  surface: Surface
  sound: Sound
  session: Session
  online: boolean
  back(): void
  toast(message: string): void
  canHear(): boolean
  finish(frame: Frame, gold: GoldTrace['points']): void
}

export function mountMatch({
  loading,
  host,
  surface,
  sound,
  session,
  online,
  back,
  toast,
  canHear,
  finish,
}: MatchOptions) {
  const me = () => session.frame.roster.find((u) => u.id === session.id)!
  const team = me().team as Team
  const field = new Battle(surface, session.arena, team, prefs.lang, sound.effects)
  loading.terrainReady()
  const point = { x: 0, y: 0 }
  // Project after draw so red-team rotation and map peeks match what is visible.
  const panFor = (p: Vec) => {
    if (p.x < 0 || p.z < 0 || surface.width <= 0) return 0
    const x = field.screen(p, 0, point).x / surface.width
    return Math.max(-0.55, Math.min(0.55, (2 * x - 1) * 0.55))
  }
  let modal = false,
    shopping = false,
    respawning = false,
    over = false
  let lastTick = -1,
    lastPacket = 0,
    lastDraw = 0,
    recovering = false,
    warned = false
  const b: Bridge = {
    id: session.id,
    setBoost: (enabled) => session.setBoost?.(enabled),
    feedback: session.feedback,
    get reconnecting() {
      return session.reconnecting || warned
    },
    get rttMs() {
      return session.rttMs
    },
    online,
    team,
    mode: session.arena.mode,
    arena: session.arena,
    viewport: surface,
    lang: prefs.lang,
    portrait,
    me,
    frame: () => session.frame,
    send(input) {
      if (input.go) field.mark(input.go, session.frame.time)
      session.input(input)
    },
    screen: (p, y) => field.screen(p, y),
    world: (x, y) => field.world(x, y),
    vector: (x, y) => field.vector(x, y),
    peek: (p) => {
      field.peek = p
    },
    focus: () => field.focus,
    aim: (a) => {
      field.aim = a
    },
    blocked: () => modal || over || popups.open,
    modal: (v, shop) => {
      modal = v
      shopping = v && !!shop
    },
    shopOpen: () => shopping && !over && !popups.open,
    menu: () => {
      if (!modal && !over && !popups.open) settings(surface, sound, back, online)
    },
    sound: (id) => sound.effects.play(id),
    toast,
  }
  const control = new Control(host, b, true),
    hud = new Hud(host, b, sound)
  const haptics = new Haptics()
  const gold = new GoldTrace()
  gold.observe(session.frame)
  haptics.update(session.frame, b)
  if (online) {
    // A slow render can span several host updates. Consume confirmed casts
    // on receipt, including while muted, so a later draw never replays one.
    session.onSnapshot = (frame, self) => {
      gold.observe(frame)
      haptics.update(frame, b)
      if (canHear()) sound.heroes.update(frame, self)
    }
  }
  const escape = (e: KeyboardEvent) => {
    if (!e.defaultPrevented && e.key === 'Escape' && !b.blocked()) {
      e.preventDefault()
      b.menu()
    }
  }
  window.addEventListener('keydown', escape)
  return {
    prepare: () => field.prepare(session.frame, loading.warm),
    draw(dt: number) {
      if (over) return
      const paused = !online && popups.open
      const pad = currentPad()
      control.update(pad, hud.handlePad(pad))
      if (!paused) session.advance(dt)
      const frame = session.frame
      if (!online) {
        gold.observe(frame)
        haptics.update(frame, b)
      }
      if (online && frame.winner === null) {
        if (session.disconnected) {
          back()
          toast(
            tx(
              b.lang,
              '連線已結束，請重新加入房間',
              'Connection ended. Please rejoin the room.',
              '连接已结束，请重新加入房间',
            ),
          )
          return
        }
        const now = performance.now()
        // Compiling shaders on first draw and resuming a suspended tab
        // can stall message delivery. Give queued packets a turn first.
        if (now - lastDraw > 1500) lastPacket = now
        lastDraw = now
        if (session.reconnecting) {
          warned = true
          lastPacket = now
        } else if (frame.tick !== lastTick || recovering) {
          lastTick = frame.tick
          lastPacket = now
          warned = false
        } else if (now - lastPacket > 2500) warned = true
        recovering = !!session.reconnecting
      }
      const player = me()
      // This canvas is shared by the gallery and TV. Only a live player
      // match owns the death effect, including the frame before a finale.
      const down = frame.winner === null && player.hp <= 0 && player.deadUntil > frame.time
      if (respawning !== down) {
        respawning = down
        surface.gl.domElement.toggleAttribute('data-respawning', down)
      }
      if (frame.winner !== null) {
        if (popups.open) popups.close()
        sound.music.finish(frame.winner === team, sound.effects.audible)
      }
      const finished = field.draw(
        frame,
        player,
        paused && frame.winner === null ? 0 : dt,
        session.sampleRemote,
        session.feedback,
      )
      if (frame.winner === null) hud.update()
      sound.effects.update(frame, player, session.feedback, panFor, sound.music.scoringResult)
      sound.heroes.update(frame, player)
      if (!finished) return
      over = true
      for (const el of document.querySelectorAll<HTMLDialogElement>('dialog.prompt[open]')) el.close()
      gold.observe(frame)
      finish(frame, gold.points)
    },
    dispose() {
      if (respawning) surface.gl.domElement.removeAttribute('data-respawning')
      session.onSnapshot = undefined
      window.removeEventListener('keydown', escape)
      control.dispose()
      hud.dispose()
      sound.effects.endMatch()
      field.dispose()
      session.dispose()
    },
  }
}
