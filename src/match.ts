import type { Bridge } from './bridge.ts'
import { masteryLevel } from './career.ts'
import { account } from './meta/account.ts'
import { loadingLineup } from './ui/loading-lineup.ts'
import { GoldTrace } from './meta/gold.ts'
import { report } from './meta/report.ts'
import { tr, tx } from './i18n.ts'
import { heroes } from './sim/heroes.ts'
import type { Loading } from './loading.ts'
import { prefs } from './prefs.ts'
import type { Frame, Session, Team, Vec } from './sim/types.ts'
import { currentPad } from './ui/gamepad.ts'
import { Control } from './ui/control.ts'
import { attackHero } from './ui/control/input.ts'
import { popups } from './ui/dialog.ts'
import { rotating } from './ui/orient.ts'
import { showOutcome } from './ui/outcome.ts'
import { matchTips } from './ui/match-tips.ts'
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
  panels: HTMLElement
  surface: Surface
  sound: Sound
  session: Session
  online: boolean
  back(): void
  toast(message: string): void
  canHear(): boolean
  finish(frame: Frame, gold: GoldTrace['points'], playAgain: boolean): void
}

export function showLineup(cover: HTMLElement, session: Session) {
  if (session.practice || session.frame.winner !== null) return
  const { frame, id } = session
  const levels = new Map(session.mastery)
  const hero = frame.roster.find((u) => u.id === id)?.hero
  if (hero && !levels.has(id)) levels.set(id, masteryLevel(account.career.mastery[hero] ?? 0))
  return loadingLineup(cover, prefs.lang, frame, id, levels)
}

export function mountMatch({
  loading,
  host,
  panels,
  surface,
  sound,
  session,
  online,
  back,
  toast,
  canHear,
  finish,
}: MatchOptions) {
  // Keep the authoritative last snapshot through a disconnect or a long
  // pause on the crest. The host may have already retired the room.
  let terminal: Frame | undefined
  let dismissOutcome: (() => void) | undefined
  const ended = () => !!terminal || session.frame.winner !== null
  const me = () => (terminal ?? session.frame).roster.find((u) => u.id === session.id)!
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
  let pausedRevision = -1
  let lastTick = -1,
    lastPacket = 0,
    lastDraw = 0,
    recovering = false,
    warned = false
  const b: Bridge = {
    id: session.id,
    practice: session.practice,
    teamPlay: session.teamPlay,
    get queued() { return session.queued },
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
    tip: (step) => tips?.action(step),
    me,
    frame: () => session.frame,
    ping: signal => hud.sendSignal(signal),
    send(input) {
      if (ended()) return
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
    blocked: () => modal || ended() || popups.open,
    modal: (v, shop) => {
      modal = v
      shopping = v && !!shop
    },
    shopOpen: () => shopping && !ended() && !popups.open,
    menu: () => {
      if (!modal && !ended() && !popups.open)
        settings(surface, sound, { leave: back, online, teamPlay: b.teamPlay, replayTips: tips?.replay })
    },
    sound: (id) => sound.effects.play(id),
    toast,
  }
  // Consume only a deliberate /ff sequence, before the ordinary F heal binding.
  // A new key, a popup or a break in typing restores normal combat immediately.
  let typed = '', lastKey = 0
  function surrenderKey(e: KeyboardEvent) {
    const team = b.teamPlay
    const key = e.key.toLowerCase()
    const now = performance.now()
    if (!team || team.humans.size < 2 || b.blocked() || rotating() || e.defaultPrevented ||
        e.ctrlKey || e.altKey || e.metaKey || e.isComposing ||
        (e.target instanceof Element && e.target.closest('input,textarea,[contenteditable]'))) {
      typed = ''
      return
    }
    if (now - lastKey > 1200) typed = ''
    if (key !== '/' && (key !== 'f' || !typed)) {
      typed = ''
      return
    }
    e.preventDefault()
    if (e.repeat) return
    typed = key === '/' ? '/' : typed + key
    lastKey = now
    if (typed === '/ff') {
      typed = ''
      if (!team.vote && team.now < team.availableAt) {
        const seconds = Math.ceil(team.availableAt - team.now)
        toast(tx(b.lang, `還有 ${seconds} 秒可發起投降`, `Surrender available in ${seconds}s`, `还有 ${seconds} 秒可发起投降`))
      } else team.surrender(true)
    }
  }
  if (b.teamPlay && b.mode !== 'duel') window.addEventListener('keydown', surrenderKey, true)
  const control = new Control(host, b, true),
    hud = new Hud(host, b, sound)
  if (session.honors) session.honors.onLike = (from) => {
    const player = (terminal ?? session.frame).roster.find(u => u.id === from)
    if (!player?.hero) return
    const names = heroes[player.hero].name
    const name = player.name === names[0] ? tr(b.lang, names) : player.name
    toast(tx(b.lang, name + ' 為你按了讚！', name + ' liked your play!', name + ' 为你点赞了！'))
  }
  // A resumed seat can carry an earlier device's choice. The host needs
  // this setting before a terminal tick, when further input is closed.
  let autoEmote: boolean | undefined = online ? undefined : true
  function syncEmotes() {
    if (session.reconnecting) {
      autoEmote = undefined
    } else if (!ended() && autoEmote !== prefs.autoEmote) {
      autoEmote = prefs.autoEmote
      session.input({ autoEmote })
    }
  }
  syncEmotes()
  const tips = session.practice ? undefined : matchTips(host, b.lang)
  const haptics = new Haptics()
  const gold = session.practice ? undefined : new GoldTrace()
  gold?.observe(session.frame)
  haptics.update(session.frame, b)
  if (online) {
    // A slow render can span several host updates. Consume confirmed casts
    // on receipt, including while muted, so a later draw never replays one.
    session.onSnapshot = (frame, self) => {
      if (terminal) return
      gold?.observe(frame)
      haptics.update(frame, b)
      if (canHear()) sound.heroes.update(frame, self)
    }
  }
  function confirm(playAgain = false) {
    if (!terminal || !dismissOutcome || over || rotating()) return
    over = true
    dismissOutcome()
    dismissOutcome = undefined
    finish(terminal, gold?.points ?? [], playAgain)
  }
  const keydown = (e: KeyboardEvent) => {
    if (ended() && !over && (e.key === 'Enter' || e.key === ' ')) {
      if (e.target instanceof Element && e.target.closest('[data-outcome] button')) {
        if (e.repeat) e.preventDefault()
        return
      }
      e.preventDefault()
      if (!e.repeat && !e.isComposing) confirm()
      return
    }
    if (!e.defaultPrevented && e.key === 'Escape' && !b.blocked()) {
      e.preventDefault()
      b.menu()
    }
  }
  window.addEventListener('keydown', keydown)
  return {
    prepare: () => field.prepare(session.frame, loading.warm),
    advance(dt: number) {
      if (over) return
      const paused = !online && popups.open
      if (!ended()) {
        syncEmotes()
        const pad = currentPad()
        control.update(pad, hud.handlePad(pad))
        if (!paused) session.advance(dt)
      }
      const frame = terminal ?? session.frame
      if (!online && !terminal) {
        gold?.observe(frame)
        haptics.update(frame, b)
      }
    },
    draw(dt: number) {
      if (over) return
      const paused = !online && popups.open
      const frame = terminal ?? session.frame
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
      const continuing = !!terminal
      if (frame.winner !== null && !terminal) {
        terminal = frame
        window.removeEventListener('keydown', surrenderKey, true)
        gold?.observe(frame)
        control.dispose()
        hud.dispose()
        tips?.dispose()
        for (const el of document.querySelectorAll<HTMLDialogElement>('dialog.prompt[open]')) el.close()
        sound.music.finish(frame.winner === team, sound.effects.audible)
      }
      field.lockedId = player.state.lock ?? 0
      field.targetId = player.hp <= 0 || frame.winner !== null || field.aim?.cancel ? 0 :
        field.aim ? (field.aim.focus ?? 0) : (attackHero(player, frame, prefs.targetPriority)?.id ?? 0)
      // Keep one paint after releasing aim, then reuse the composited Solo
      // frame until a resize, settings change or surface restoration. Room
      // play and the end sequence always run behind their overlays.
      const freeze = paused && frame.winner === null
      const reuse = freeze && pausedRevision === surface.revision
      pausedRevision = freeze ? surface.revision : -1
      const finished = !reuse && field.draw(
        frame,
        player,
        freeze ? 0 : dt,
        session.sampleRemote,
        session.feedback,
      )
      if (frame.winner === null) {
        hud.update()
        tips?.update(b.blocked() || down || rotating())
      }
      if (!continuing) {
        sound.effects.update(frame, player, session.feedback, panFor, sound.music.scoringResult)
        sound.heroes.update(frame, player)
      }
      // #panels participates in the normal gamepad menu navigation, so
      // only a fresh press of the configured confirm button can continue.
      if (finished && !dismissOutcome)
        dismissOutcome = showOutcome(
          panels, b.lang, frame.winner === team, () => confirm(), () => confirm(true),
          session.resultKey, report(frame, session.id),
        )
      return !reuse
    },
    dispose() {
      if (respawning) surface.gl.domElement.removeAttribute('data-respawning')
      session.onSnapshot = undefined
      if (session.honors) session.honors.onLike = undefined
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keydown', surrenderKey, true)
      dismissOutcome?.()
      if (!terminal) {
        tips?.dispose()
        control.dispose()
        hud.dispose()
      }
      sound.effects.endMatch()
      field.dispose()
      session.dispose()
    },
  }
}
