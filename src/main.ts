import type { Broadcast } from './broadcast/index.ts'
import { tr, tx } from './i18n.ts'
import type { Meta } from './meta/index.ts'
import type { PartyReturn } from './net/api.ts'
import { offline } from './offline.ts'
import { prefs } from './prefs.ts'
import { milestone } from './release.ts'
import type { Options, Session, Words } from './sim/types.ts'
import type { AramDraft } from './ui/aram-draft.ts'
import { armed } from './ui/boost.ts'
import type { Draft } from './ui/draft.ts'
import type { Home } from './ui/home.ts'
import type { Lobby } from './ui/lobby.ts'
import { portrait } from './ui/words.ts'
import { Sound } from './view/audio.ts'
import type { Showcase } from './view/showcase.ts'
import { Surface } from './view/surface.ts'
import './home.css'

const get = (id: string) => document.getElementById(id)!
const menu = get('menu'),
  host = get('match'),
  panels = get('panels'),
  cover = get('loading')
const messages = {
  home: ['正在召集奶家人…', 'Gathering the family…', '正在召集奶家人…'],
  lobby: ['正在開啟房間…', 'Opening rooms…', '正在开启房间…'],
  broadcast: ['正在接通觀戰席…', 'Opening spectator view…', '正在接通观战席…'],
  draft: ['正在準備選角…', 'Preparing the draft…', '正在准备选角…'],
  panel: ['正在翻開手冊…', 'Opening the handbook…', '正在翻开手册…'],
  classic: ['正在鋪設峽谷…', 'Entering arena…', '正在铺设峡谷…'],
  duel: ['正在準備單挑場…', 'Entering duel…', '正在准备单挑场…'],
  aram: ['正在鋪設長橋…', 'Entering the bridge…', '正在铺设长桥…'],
  restore: ['正在恢復畫面…', 'Restoring graphics…', '正在恢复画面…'],
} satisfies Record<string, Words>
type Phase = keyof typeof messages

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
  // Begin fetching the selected route while the renderer and audio bus
  // initialize. A TV invitation must never preload the player gallery.
  const query = new URL(location.href).searchParams
  const tv = milestone >= 5 && query.get('spectate') === '1'
  const initial = tv ? { broadcast: import('./broadcast/index.ts') } : { player: import('./player.ts') }
  const canvas = get('scene') as HTMLCanvasElement
  const surface = new Surface(canvas)
  surface.quality(prefs.quality)
  const sound = new Sound()
  let home: Home | undefined
  let meta: Meta
  let showcase: Showcase | undefined
  let match: ReturnType<typeof import('./match.ts').mountMatch> | undefined
  let lobby: Lobby | undefined
  let cast: Broadcast | undefined
  let ranking: Draft | AramDraft | undefined
  let lost = false,
    loading = true,
    queuedUpdate = false,
    offlineReady = false
  let transition = 0
  let previous = 0
  let phase: Phase = 'home'
  const glyphs = Promise.race([
    Promise.all([
      document.fonts.load('15px Cloudrise', '繁對抗閃現'),
      document.fonts.load('32px Daybreak', '奶蛙榮耀'),
    ]),
    new Promise((resolve) => setTimeout(resolve, 1800)),
  ]).catch(() => {})

  function splash() {
    cover.hidden = !lost && !loading
    if (!cover.hidden) get('loading-message').textContent = tr(prefs.lang, messages[lost ? 'restore' : phase])
  }

  // A live room can start while its player is still opening the loadout.
  // Only the latest transition may mount a panel or dismiss the splash.
  async function enter<T>(next: Phase, load: Promise<T>, mount: (result: T) => void, cancel?: () => void) {
    const key = ++transition
    phase = next
    loading = true
    splash()
    let installed = false
    try {
      const [result] = await Promise.all([load, glyphs])
      if (key !== transition) return
      mount(result)
      installed = true
    } catch (error) {
      if (key !== transition) return
      console.error(error)
      if (home) {
        back()
        toast(
          tx(prefs.lang, '載入失敗，請重新整理', 'Could not load. Please refresh.', '加载失败，请重新整理'),
        )
      } else {
        loading = true
        transition++
        get('loading-message').textContent = tx(prefs.lang, '載入失敗', 'Unable to load', '加载失败')
        const retry = get('loading-retry')
        retry.hidden = false
        retry.textContent = tx(prefs.lang, '重新載入', 'Reload', '重新加载')
        retry.onclick = () => location.reload()
      }
    } finally {
      if (!installed) cancel?.()
      if (key === transition) {
        loading = false
        // These routes have already submitted a first frame. Reveal it
        // immediately and ignore any animation callback queued before it.
        if (next === 'home' || next === 'classic' || next === 'duel' || next === 'aram') {
          previous = performance.now()
          splash()
        } else {
          requestAnimationFrame(() => {
            if (key === transition) splash()
          })
        }
      }
    }
  }

  function cleanup() {
    match?.dispose()
    match = undefined
    ranking?.dispose()
    ranking = undefined
    cast?.dispose()
    cast = undefined
    lobby?.dispose()
    lobby = undefined
    meta?.dispose()
    for (const el of document.querySelectorAll<HTMLDialogElement>('dialog.prompt[open]')) el.close()
    clearTimeout(toastTimer)
    get('toast').textContent = ''
  }

  function players(thenRoom = false) {
    const player = initial.player ?? import('./player.ts')
    void enter(thenRoom ? 'lobby' : 'home', player, ({ Home, Meta, Showcase }) => {
      const stage = (showcase = new Showcase(surface, get('spot')))
      meta = new Meta(
        panels,
        portrait,
        (id, look) => stage.show(id, look),
        (mount) => {
          void enter('panel', import('./meta/screens.ts'), ({ Panels }) => mount(Panels))
        },
      )
      home = new Home(menu, surface, stage, sound, meta, {
        play: solo,
        rooms: () => rooms(),
        spectate: () => spectate(false),
        draft,
        meta: (tab) => {
          menu.hidden = true
          document.body.dataset.page = tab
          stage.reframe()
          meta.open(tab, prefs.hero, back, prefs.mode)
        },
      })
      home.offline = offlineReady
      home.hasUpdate = queuedUpdate
      if (thenRoom) {
        meta.lang = prefs.lang
        rooms()
      } else {
        home.draw()
        stage.draw(1 / 60)
      }
    })
  }

  function back() {
    transition++
    cleanup()
    if (queuedUpdate) {
      location.reload()
      return
    }
    sound.play(false)
    if (!home) return players()
    home.draw()
    loading = false
    splash()
  }

  function change(page: string, hideStage = true) {
    cleanup()
    menu.hidden = true
    document.body.dataset.page = page
    if (hideStage) {
      showcase?.hide()
      surface.gl.clear()
    }
  }

  function draft() {
    void enter('draft', import('./ui/draft.ts'), ({ Draft }) => {
      change('draft', false)
      sound.play(false)
      ranking = new Draft(panels, meta, showcase!, home!.lane, {
        exit: back,
        play: solo,
        click: () => sound.effects.play('click'),
        voice: (hero) => sound.heroes.select(hero),
      })
    })
  }
  function spectate(direct: boolean) {
    menu.hidden = true
    const broadcast = initial.broadcast ?? import('./broadcast/index.ts')
    void enter('broadcast', broadcast, ({ Broadcast }) => {
      change('broadcast')
      sound.play(false)
      cast = new Broadcast(panels, surface, prefs.lang, portrait, back, direct, sound.effects)
    })
  }
  function rooms(returning?: PartyReturn) {
    if (milestone < 5) return
    void enter(
      'lobby',
      import('./ui/lobby.ts'),
      ({ Lobby }) => {
        change('lobby')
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
          play: (session) => launch(session),
          exit: back,
        })
      },
      () => returning?.client.dispose(),
    )
  }
  function solo(options: Options) {
    if (options.mode !== 'aram') return launch(undefined, options)
    void enter('draft', import('./ui/aram-draft.ts'), ({ AramDraft }) => {
      change('aram-draft', false)
      sound.play(false)
      ranking = new AramDraft(panels, meta, showcase!, options, {
        exit: back,
        play: (draw) => launch(undefined, draw),
        click: () => sound.effects.play('click'),
        voice: (hero) => sound.heroes.select(hero),
      })
    })
  }
  function launch(remote: Session | undefined, options?: Options) {
    if (loading && !remote) return
    change('battle')
    sound.play(true)
    const hero = remote?.frame.roster.find((u) => u.id === remote.id)?.hero ?? options?.players[0]?.hero
    if (hero) sound.heroes.preload(hero)
    const game = remote
      ? Promise.resolve(remote)
      : import('./sim/game.ts').then(({ LocalSession }) => new LocalSession(options!))
    const paint = new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    )
    void enter(
      remote?.arena.mode ?? options!.mode,
      Promise.all([import('./match.ts'), game, paint]),
      ([{ mountMatch }, session]) => {
        if (armed()) session.setBoost?.(true)
        match = mountMatch({
          host,
          surface,
          sound,
          session,
          online: !!remote,
          back,
          toast,
          canHear: () => !document.hidden && !lost,
          finish: (frame) =>
            meta.result(frame, session.id, !!options?.ranked, back, () => {
              if (options?.ranked) draft()
              else if (options?.mode === 'aram') solo({ ...home!.options(), mode: 'aram' })
              else if (options) solo({ ...options, seed: home!.options().seed })
              else rooms(remote?.takeParty?.())
            }),
        })
        match.draw(0)
      },
      () => remote?.dispose(),
    )
  }

  const frame = (time: number) => {
    requestAnimationFrame(frame)
    if (document.hidden || lost || loading) {
      previous = 0
      return
    }
    if (time <= previous) return
    const raw = previous ? (time - previous) / 1000 : 1 / 60
    previous = time
    const dt = Math.min(0.2, Math.max(0, raw))
    if (match || cast) surface.sample(raw)
    if (surface.size()) showcase?.reframe()
    if (match) match.draw(dt)
    else if (cast) cast.draw(dt)
    else showcase?.draw(Math.min(dt, 0.075))
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    lost = true
    splash()
  })
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false
    splash()
    showcase?.reframe()
  })
  document.addEventListener('visibilitychange', () => {
    previous = 0
  })
  document.documentElement.lang = prefs.lang === 'tw' ? 'zh-Hant' : prefs.lang === 'cn' ? 'zh-Hans' : 'en'
  sound.play(false)
  if (tv) spectate(true)
  else players(milestone >= 5 && query.has('room'))
  offline((state) => {
    offlineReady = state === 'ready'
    queuedUpdate = state === 'upgrade'
    if (!home) return
    home.offline = offlineReady
    home.hasUpdate = queuedUpdate
    if (queuedUpdate && !loading && !menu.hidden && !document.querySelector('dialog.prompt[open]')) {
      location.reload()
      return
    }
    home.status()
  })
  requestAnimationFrame(frame)
}

try {
  start()
} catch (e) {
  console.error(e)
  cover.innerHTML =
    '<small>奶蛙榮耀 · Honor of Milky</small><small>請啟用 WebGL 2 後重新整理</small><small>Enable WebGL 2 and reload</small>'
}
