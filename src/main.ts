import type { Broadcast } from './broadcast/index.ts'
import { tr, tx } from './i18n.ts'
import type { Meta } from './meta/index.ts'
import type { LobbyEntry, PartyReturn, RoomSetup } from './net/api.ts'
import { offline, type UpdateNotice } from './offline.ts'
import { prefs } from './prefs.ts'
import { milestone } from './release.ts'
import type { Options, Session, Words } from './sim/types.ts'
import type { AramDraft } from './ui/aram-draft.ts'
import { armed } from './ui/boost.ts'
import type { Draft } from './ui/draft.ts'
import { watchPads } from './ui/gamepad.ts'
import type { Home } from './ui/home.ts'
import type { Lobby } from './ui/lobby.ts'
import { portrait } from './ui/words.ts'
import { Sound } from './view/audio.ts'
import type { Showcase } from './view/showcase.ts'
import type { Surface } from './view/surface.ts'
import './ui/system.css'
import './ui/fields.css'
import './ui/orient.css'
import { installFields } from './ui/fields.ts'
import { orient } from './ui/orient.ts'
import './home.css'

// Safari emits dedicated pinch gestures. Leave touch and pointer streams
// intact so aiming, moving and scrolling can happen at the same time.
const prevent = (event: Event) => event.preventDefault()
for (const name of ['gesturestart', 'gesturechange', 'gestureend'])
  document.addEventListener(name, prevent, { passive: false })
document.addEventListener(
  'wheel',
  (event) => {
    if (event.ctrlKey || event.metaKey) event.preventDefault()
  },
  { passive: false },
)
for (const name of ['selectstart', 'contextmenu', 'dblclick'])
  document.addEventListener(name, (event) => {
    if (event.target instanceof Element && event.target.closest('input, textarea')) return
    event.preventDefault()
  })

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

const notices = {
  queued: [
    '有新版本，本場結束後自動更新',
    'Update ready — reloading after this match',
    '有新版本，本场结束后自动更新',
  ],
  mismatch: [
    '房間與本頁版本不同，本站尚無相符更新。',
    'Room and page versions differ. No matching update is available here yet.',
    '房间与本页版本不同，本站尚无相符更新。',
  ],
  retry: [
    '更新未下載完成，目前版本仍可使用。',
    'Update download incomplete. You can keep playing.',
    '更新未下载完成，当前版本仍可使用。',
  ],
  blocked: [
    '仍在使用舊版，請手動重新整理。',
    'Still on the previous build. Please reload manually.',
    '仍在使用旧版，请手动刷新。',
  ],
} satisfies Record<Exclude<UpdateNotice, 'none'>, Words>

let noticeTimer = 0
function updateNotice(status: UpdateNotice) {
  const bar = get('update-notice')
  const button = get('update-reload')
  clearTimeout(noticeTimer)
  bar.hidden = status === 'none'
  bar.dataset.status = status
  if (status === 'none') return
  get('update-text').textContent = tr(prefs.lang, notices[status])
  button.hidden = status === 'queued'
  button.textContent =
    status === 'retry'
      ? tx(prefs.lang, '重試更新', 'Retry update', '重试更新')
      : tx(prefs.lang, '重新整理更新', 'Reload to update', '刷新更新')
  if (status === 'queued')
    noticeTimer = window.setTimeout(() => {
      bar.hidden = true
    }, 5500)
}

function start() {
  const pollPads = watchPads(toast)
  // A TV invitation may sit on the standings all evening. Only pull in
  // Three.js and allocate its drawing buffer for a stage or live field.
  const query = new URL(location.href).searchParams
  const tv = milestone >= 5 && query.get('spectate') === '1'
  installFields()
  orient(tv)
  const initial = tv ? { broadcast: import('./broadcast/index.ts') } : { player: import('./player.ts') }
  const canvas = get('scene') as HTMLCanvasElement
  let surface: Surface | undefined
  let rendererError: unknown
  function renderer(Renderer: typeof Surface) {
    if (!surface) {
      try {
        surface = new Renderer(canvas)
      } catch (error) {
        rendererError = error
        throw error
      }
      surface.quality(prefs.quality)
    }
    return surface
  }
  const sound = new Sound(!tv)
  let home: Home | undefined
  let meta: Meta
  let showcase: Showcase | undefined
  let match: ReturnType<typeof import('./match.ts').mountMatch> | undefined
  let lobby: Lobby | undefined
  let cast: Broadcast | undefined
  let ranking: Draft | AramDraft | undefined
  let lost = false,
    loading = true,
    offlineReady = false
  const updates = offline((available) => {
    if (offlineReady === available) return
    offlineReady = available
    if (home) {
      home.offline = available
      home.status()
    }
  }, updateNotice)
  get('update-reload').onclick = updates.retry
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
  async function enter<T>(
    next: Phase,
    load: Promise<T>,
    mount: (result: T) => void | Promise<void>,
    cancel?: () => void,
  ) {
    const key = ++transition
    phase = next
    loading = true
    splash()
    let installed = false
    try {
      const [result] = await Promise.all([load, glyphs])
      if (key !== transition) return
      const mounted = mount(result)
      if (mounted) await mounted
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
        get('loading-message').textContent =
          error === rendererError
            ? tx(
                prefs.lang,
                '請啟用 WebGL 2 後重新整理',
                'Enable WebGL 2 and reload',
                '请启用 WebGL 2 后重新加载',
              )
            : tx(prefs.lang, '載入失敗', 'Unable to load', '加载失败')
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
    void enter(thenRoom ? 'lobby' : 'home', player, ({ Home, Meta, Showcase, Surface }) => {
      const display = renderer(Surface)
      const stage = (showcase = new Showcase(display, get('spot')))
      meta = new Meta(
        panels,
        portrait,
        (id, look) => stage.show(id, look),
        (mount) => {
          void enter('panel', import('./meta/screens.ts'), ({ Panels }) => mount(Panels))
        },
      )
      home = new Home(menu, display, stage, sound, meta, {
        play: solo,
        rooms: (setup, entry) => rooms(undefined, setup, entry),
        checkBuild: updates.check,
        spectate: () => spectate(false),
        draft,
        meta: (tab) => {
          const fromHub = home!.inHub
          home!.hide()
          document.body.dataset.page = tab
          stage.reframe()
          meta.open(tab, prefs.hero, fromHub ? battlefields : back, prefs.mode, prefs.lane)
        },
      })
      home.offline = offlineReady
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
    showMenu(false)
  }

  function battlefields() {
    showMenu(true)
  }

  function showMenu(hub: boolean, entry?: LobbyEntry) {
    transition++
    cleanup()
    updates.playing(false)
    sound.play(false)
    if (!home) return players()
    if (hub) home.hub(entry)
    else home.draw()
    loading = false
    splash()
  }

  function change(page: string, hideStage = true) {
    cleanup()
    home?.hide()
    document.body.dataset.page = page
    if (hideStage) {
      showcase?.hide()
      surface?.gl.clear()
    }
  }

  function draft() {
    updates.playing(true)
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
      cast = new Broadcast(
        panels,
        renderer,
        prefs.lang,
        portrait,
        back,
        direct,
        sound.effects,
        updates,
        sound.music,
      )
    })
  }
  function rooms(returning?: PartyReturn, setup?: RoomSetup, entry?: LobbyEntry) {
    if (milestone < 5) return
    const fromHub = home?.inHub
    void enter(
      'lobby',
      import('./ui/lobby.ts'),
      ({ Lobby }) => {
        change('lobby')
        sound.play(false)
        lobby = new Lobby(panels, {
          returning,
          setup,
          entry,
          battlefields: (form) => showMenu(true, form),
          checkBuild: updates.check,
          playing: updates.playing,
          voice: (hero) => sound.heroes.select(hero),
          lang: prefs.lang,
          name: prefs.name,
          hero: prefs.hero,
          portrait,
          toast,
          loadout: (id, mode, lane) => meta.loadout(id, mode, lane),
          prep: (id, mode, done, lane) => meta.open('prep', id, done, mode, lane),
          play: (session) => launch(session),
          exit: fromHub ? battlefields : back,
        })
      },
      () => returning?.client.dispose(),
    )
  }
  function solo(options: Options) {
    if (options.mode !== 'aram') return launch(undefined, options)
    updates.playing(true)
    void enter('draft', import('./ui/aram-draft.ts'), ({ AramDraft }) => {
      change('aram-draft', false)
      sound.play(false)
      ranking = new AramDraft(panels, meta, showcase!, options, {
        exit: battlefields,
        play: (draw) => launch(undefined, draw),
        click: () => sound.effects.play('click'),
        voice: (hero) => sound.heroes.select(hero),
      })
    })
  }
  function launch(remote: Session | undefined, options?: Options) {
    if (loading && !remote) return
    updates.playing(true)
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
      async ([{ mountMatch }, session]) => {
        if (armed()) session.setBoost?.(true)
        match = mountMatch({
          host,
          surface: surface!,
          sound,
          session,
          online: !!remote,
          back,
          toast,
          canHear: () => !document.hidden && !lost,
          finish: (frame, gold) => {
            sound.heroes.reset()
            // Profile.finish commits the reward and history synchronously.
            meta.result(
              frame,
              session.id,
              !!options?.ranked,
              back,
              () => {
                if (options?.ranked) draft()
                else if (options?.mode === 'aram') solo({ ...home!.options(), mode: 'aram' })
                else if (options) {
                  // Rematch the actual bot even after a random draw. Returning
                  // to setup leaves the player's Random preference intact.
                  const again = { ...options, seed: home!.options().seed }
                  if (again.mode === 'duel') again.opponent = frame.roster.find((u) => u.id !== session.id)?.hero
                  solo(again)
                } else rooms(remote?.takeParty?.())
              },
              gold,
            )
            updates.playing(false)
          },
        })
        const active = match
        await active.prepare()
        if (match !== active) return
        active.draw(0)
        if (remote?.loaded && !remote.frame.tick) {
          if (!lost) get('loading-message').textContent = tx(
            prefs.lang, '場地就緒，等候其他玩家', 'Arena ready. Waiting for players', '场地就绪，等候其他玩家',
          )
          await remote.loaded()
        }
      },
      () => remote?.dispose(),
    )
  }

  window.addEventListener('keydown', (event) => {
    if (
      event.key !== 'Escape' ||
      event.defaultPrevented ||
      event.repeat ||
      !lobby ||
      document.querySelector('dialog[open]') ||
      document.body.dataset.page !== 'lobby'
    )
      return
    event.preventDefault()
    lobby.back()
  })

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
    const started = performance.now()
    if (surface?.size()) showcase?.reframe()
    pollPads(time)
    if (match) match.draw(dt)
    else if (cast) cast.draw(dt)
    else showcase?.draw(Math.min(dt, 0.075))
    if (match || cast) surface?.sample(raw, performance.now() - started)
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
  requestAnimationFrame(frame)
}

try {
  start()
} catch (e) {
  console.error(e)
  cover.innerHTML =
    '<small>奶蛙榮耀 · Honor of Milky</small><small>請啟用 WebGL 2 後重新整理</small><small>Enable WebGL 2 and reload</small>'
}
