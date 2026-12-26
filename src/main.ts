import { armed } from './ui/boost.ts'
import type { PartyReturn } from './net/api.ts'
import { Broadcast } from './broadcast/index.ts'
import type { Bridge } from './bridge.ts'
import { tx } from './i18n.ts'
import { Meta } from './meta/index.ts'
import { offline } from './offline.ts'
import { prefs } from './prefs.ts'
import { milestone } from './release.ts'
import { LocalSession } from './sim/game.ts'
import type { Options, Session, Team } from './sim/types.ts'
import { Control } from './ui/control.ts'
import { popups, settings } from './ui/dialog.ts'
import { AramDraft } from './ui/aram-draft.ts'
import { Draft } from './ui/draft.ts'
import { Home } from './ui/home.ts'
import { Hud } from './ui/hud.ts'
import { Lobby } from './ui/lobby.ts'
import { portrait } from './ui/words.ts'
import { Sound } from './view/audio.ts'
import { Battle } from './view/battle.ts'
import { Showcase } from './view/showcase.ts'
import { Surface } from './view/surface.ts'
import './home.css'

const get = (id: string) => document.getElementById(id)!
const menu = get('menu'),
  host = get('match'),
  panels = get('panels'),
  cover = get('loading')
let toastTimer = 0
function toast(text: string) {
  const label = get('toast')
  label.textContent = text
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    label.textContent = ''
  }, 2400)
}

function start() {
  const canvas = get('scene') as HTMLCanvasElement
  const surface = new Surface(canvas)
  surface.quality(prefs.quality)
  const showcase = new Showcase(surface, get('spot'))
  const meta = new Meta(panels, portrait, (id, look) => showcase.show(id, look))
  const sound = new Sound()
  let match: { draw: (dt: number) => void; dispose: () => void } | undefined
  let lobby: Lobby | undefined
  let cast: Broadcast | undefined
  let ranking: Draft | AramDraft | undefined
  let lost = false,
    loading = false,
    queuedUpdate = false
  const home = new Home(menu, surface, showcase, sound, meta, {
    play: solo,
    rooms: () => rooms(),
    spectate: () => spectate(false),
    draft,
    meta: (tab) => {
      menu.hidden = true
      document.body.dataset.page = tab
      showcase.reframe()
      meta.open(tab, prefs.hero, back, prefs.mode)
    },
  })

  function cleanup() {
    match?.dispose()
    match = undefined
    ranking?.dispose()
    ranking = undefined
    cast?.dispose()
    cast = undefined
    lobby?.dispose()
    lobby = undefined
    meta.dispose()
    for (const el of document.querySelectorAll<HTMLDialogElement>('dialog.prompt[open]')) el.close()
    clearTimeout(toastTimer)
    get('toast').textContent = ''
  }
  function back() {
    cleanup()
    if (queuedUpdate) {
      location.reload()
      return
    }
    sound.play(false)
    home.draw()
  }
  function draft() {
    cleanup()
    sound.play(false)
    menu.hidden = true
    document.body.dataset.page = 'draft'
    ranking = new Draft(panels, meta, showcase, home.lane, {
      exit: back,
      play: solo,
      click: () => sound.effects.play('click'),
      voice: (hero) => sound.heroes.select(hero),
    })
  }
  function spectate(direct: boolean) {
    cleanup()
    menu.hidden = true
    document.body.dataset.page = 'broadcast'
    showcase.hide()
    surface.gl.clear()
    sound.play(false)
    cast = new Broadcast(panels, surface, prefs.lang, portrait, back, direct, sound.effects)
  }
  function rooms(returning?: PartyReturn) {
    if (milestone < 5) return
    cleanup()
    menu.hidden = true
    document.body.dataset.page = 'lobby'
    showcase.hide()
    surface.gl.clear()
    sound.play(false)
    lobby = new Lobby(panels, {
      returning,
      voice: (hero) => sound.heroes.select(hero),
      lang: prefs.lang,
      name: prefs.name,
      hero: prefs.hero,
      portrait,
      toast,
      loadout: (id, mode) => meta.loadout(id, mode),
      prep: (id, mode, done) => meta.open('prep', id, done, mode),
      play: (s) => launch(s),
      exit: back,
    })
  }
  function solo(options: Options) {
    if (options.mode !== 'aram') return launch(new LocalSession(options), options)
    cleanup()
    sound.play(false)
    menu.hidden = true
    document.body.dataset.page = 'aram-draft'
    ranking = new AramDraft(panels, meta, showcase, options, {
      exit: back,
      play: (draw) => launch(new LocalSession(draw), draw),
      click: () => sound.effects.play('click'),
      voice: (hero) => sound.heroes.select(hero),
    })
  }
  function launch(session: Session, options?: Options) {
    if (loading) {
      session.dispose()
      return
    }
    loading = true
    if (armed()) session.setBoost?.(true)
    cleanup()
    cover.hidden = false
    menu.hidden = true
    document.body.dataset.page = 'battle'
    showcase.hide()
    sound.play(true)
    // Let the browser paint the transition before baking the arena meshes.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        try {
          const online = !options
          const me = () => session.frame.roster.find((u) => u.id === session.id)!
          const team = me().team as Team
          if (online) {
            // On slow GPUs a single render can span several network updates.
            // Hear fresh, confirmed actions in packet order without replay on draw.
            session.onSnapshot = (frame, self) => {
              if (!document.hidden && !lost) sound.heroes.update(frame, self)
            }
          }
          const field = new Battle(surface, session.arena, team, prefs.lang, sound.effects)
          let modal = false,
            shopping = false,
            over = false
          let lastTick = -1,
            lastPacket = 0,
            lastDraw = 0,
            warned = false
          const b: Bridge = {
            id: session.id,
            setBoost: (enabled) => session.setBoost?.(enabled),
            feedback: session.feedback,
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
          const control = new Control(host, b),
            hud = new Hud(host, b)
          const escape = (e: KeyboardEvent) => {
            if (!e.defaultPrevented && e.key === 'Escape' && !b.blocked()) {
              e.preventDefault()
              b.menu()
            }
          }
          window.addEventListener('keydown', escape)
          match = {
            draw(dt: number) {
              if (over) return
              const paused = !online && popups.open
              control.update()
              if (!paused) session.advance(dt)
              const frame = session.frame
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
                if (frame.tick !== lastTick) {
                  if (warned) toast(tx(b.lang, '已重新連線', 'Reconnected', '已重新连线'))
                  lastTick = frame.tick
                  lastPacket = now
                  warned = false
                } else if (!warned && now - lastPacket > 2500) {
                  toast(tx(b.lang, '連線中斷，正在重連', 'Reconnecting…', '连线中断，正在重连'))
                  warned = true
                }
              }
              if (frame.winner !== null && popups.open) popups.close()
              const finished = field.draw(
                frame,
                me(),
                paused && frame.winner === null ? 0 : dt,
                session.sampleRemote,
                session.feedback,
              )
              if (frame.winner === null) hud.update()
              sound.effects.update(frame, me(), session.feedback)
              sound.heroes.update(frame, me())
              if (!finished) return
              over = true
              for (const el of document.querySelectorAll<HTMLDialogElement>('dialog.prompt[open]')) el.close()
              meta.result(frame, b.id, !!options?.ranked, back, () => {
                if (options?.ranked) draft()
                else if (options?.mode === 'aram') solo({ ...home.options(), mode: 'aram' })
                else if (options) solo({ ...options, seed: home.options().seed })
                else rooms(session.takeParty?.())
              })
            },
            dispose() {
              session.onSnapshot = undefined
              window.removeEventListener('keydown', escape)
              control.dispose()
              hud.dispose()
              field.dispose()
              session.dispose()
            },
          }
          match.draw(0)
        } catch (e) {
          console.error(e)
          session.dispose()
          back()
          toast(tx(prefs.lang, '戰場載入失敗', 'Arena failed to load', '战场加载失败'))
        } finally {
          loading = false
          cover.hidden = false
          requestAnimationFrame(() => {
            cover.hidden = true
          })
        }
      }),
    )
  }

  let previous = 0
  const frame = (time: number) => {
    requestAnimationFrame(frame)
    if (document.hidden || lost || loading) {
      previous = 0
      return
    }
    const raw = previous ? (time - previous) / 1000 : 1 / 60
    previous = time
    const dt = Math.min(0.2, Math.max(0, raw))
    if (match || cast) surface.sample(raw)
    if (surface.size()) showcase.reframe()
    if (match) match.draw(dt)
    else if (cast) cast.draw(dt)
    else showcase.draw(Math.min(dt, 0.075))
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    lost = true
    cover.hidden = false
  })
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false
    cover.hidden = true
    showcase.reframe()
  })
  document.addEventListener('visibilitychange', () => {
    previous = 0
  })
  home.draw()
  sound.play(false)
  const query = new URL(location.href).searchParams
  if (milestone >= 5 && query.get('spectate') === '1') spectate(true)
  else if (milestone >= 5 && query.has('room')) rooms()
  offline((state) => {
    home.offline = state === 'ready'
    home.hasUpdate = queuedUpdate = state === 'upgrade'
    if (queuedUpdate && !menu.hidden && !popups.open) {
      location.reload()
      return
    }
    home.status()
  })
  showcase.draw(1 / 60)
  requestAnimationFrame(frame)
  const glyphs = Promise.all([
    document.fonts.load('15px Cloudrise', '繁對抗閃現'),
    document.fonts.load('32px Daybreak', '奶蛙榮耀'),
  ])
  void Promise.race([glyphs, new Promise((resolve) => setTimeout(resolve, 1800))])
    .catch(() => {})
    .then(() => {
      if (!loading) cover.hidden = true
    })
}

try {
  start()
} catch (e) {
  console.error(e)
  cover.innerHTML =
    '<small>奶蛙榮耀 · Honor of Milky</small><small>請啟用 WebGL 2 後重新整理</small><small>Enable WebGL 2 and reload</small>'
}
