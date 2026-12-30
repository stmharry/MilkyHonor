import { takeAuthReturn } from './auth-return.ts'
import type { Broadcast } from './broadcast/index.ts'
import { tr, tx } from './i18n.ts'
import { InstallOffer } from './install-offer.ts'
import { downloading, loadingProgress, type Loading, type Route } from './loading.ts'
import type { Meta } from './meta/index.ts'
import type { LobbyOptions, PartyReturn, RoomSetup } from './net/api.ts'
import type { QueueMode } from './net/queue-types.ts'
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
import { returningParty, takeJoin } from './ui/lobby/share.ts'
import type { Matchmaking, QueueLaunch } from './ui/matchmaking.ts'
import { portrait } from './ui/words.ts'
import { Sound } from './view/audio.ts'
import { FramePacer } from './view/frame-pacer.ts'
import type { Showcase } from './view/showcase.ts'
import type { Surface } from './view/surface.ts'
import './ui/system.css'
import './ui/awards.css'
import './ui/mastery.css'
import './ui/fields.css'
import './ui/orient.css'
import { installFields } from './ui/fields.ts'
import { orient } from './ui/orient.ts'
import { watchWakeLock } from './ui/wake-lock.ts'
import { guardTaps } from './ui/touch.ts'
import './home.css'

// A login grant is for this navigation only. Consume the hash before
// background updates, room routing, or any shared links see it.
let loginReturn = takeAuthReturn(location, history)
const invite = takeJoin(new URL(location.href), history)
const rankedCode = returningParty(loginReturn)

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
guardTaps(get('scene'))
const menu = get('menu'),
  host = get('match'),
  panels = get('panels'),
  cover = get('loading')

function meter(id: string) {
  const element = get(id)
  const value = element.querySelector('.load-value')!
  return (percent: number) => {
    if (element.getAttribute('aria-valuenow') === String(percent)) return
    element.setAttribute('aria-valuenow', String(percent))
    element.style.setProperty('--fill', String(percent / 100))
    value.textContent = percent + '%'
  }
}
const loadingMeter = meter('loading-progress')
const updateMeter = meter('update-progress')

// Yield a paint before synchronous WebGL work and before lifting the cover.
function painted() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))
}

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
  downloading,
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
function updateNotice(status: UpdateNotice, percent = 0) {
  const bar = get('update-notice')
  const button = get('update-reload')
  const progress = get('update-progress')
  clearTimeout(noticeTimer)
  if (status === 'none' && bar.dataset.status === 'downloading' && progress.ariaValueNow === '100') {
    noticeTimer = window.setTimeout(() => {
      bar.hidden = true
      bar.dataset.status = 'none'
      progress.hidden = true
    }, 220)
    return
  }
  bar.hidden = status === 'none'
  bar.dataset.status = status
  progress.hidden = status !== 'downloading'
  if (status === 'none') return
  const text = tr(prefs.lang, notices[status])
  if (get('update-text').textContent !== text) get('update-text').textContent = text
  button.hidden = status === 'queued' || status === 'downloading'
  if (status === 'downloading') return updateMeter(percent)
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
  // A TV invitation may sit on the standings all evening. Only pull in
  // Three.js and allocate its drawing buffer for a stage or live field.
  const query = new URL(location.href).searchParams
  const tv = milestone >= 5 && query.get('spectate') === '1'
  // The browser may offer installation while the player chunk is still loading.
  const install = new InstallOffer()
  installFields()
  watchWakeLock()
  orient(tv, (queued) => {
    cancelQueue()
    if (!queued) back()
  })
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
  const pollPads = watchPads(toast, () => sound.unlock())
  let home: Home | undefined
  let meta: Meta
  let showcase: Showcase | undefined
  let match: ReturnType<typeof import('./match.ts').mountMatch> | undefined
  let lobby: Lobby | undefined
  let queue: Matchmaking | undefined
  let accountReady: Promise<void> | undefined
  let refreshSeat: (() => void) | undefined
  let queueRequest = 0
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
  let presented = 0
  const pacer = new FramePacer()
  function resetClock() {
    previous = presented = 0
    pacer.reset()
  }
  let subtitle = ''
  const fonts = Promise.allSettled([
    document.fonts.load('15px Cloudrise', '繁對抗閃現'),
    document.fonts.load('32px Daybreak', '奶蛙榮耀'),
  ])
  let glyphs: Promise<unknown> | undefined

  function splash() {
    cover.hidden = !lost && !loading
    if (cover.hidden) return
    get('loading-progress').hidden = lost
    const text = lost ? tx(prefs.lang, '正在恢復畫面…', 'Restoring graphics…', '正在恢复画面…') : subtitle
    if (get('loading-message').textContent !== text) get('loading-message').textContent = text
  }

  // A live room can start while its player is still opening the loadout.
  // Only the latest transition may mount a panel or dismiss the splash.
  async function enter<T>(
    next: Route,
    load: Promise<T>,
    mount: (result: T, progress: Loading) => void | Promise<void>,
    cancel?: () => void,
  ) {
    const key = ++transition
    loading = true
    const progress = loadingProgress(next, prefs.lang, (percent, label) => {
      if (key !== transition) return
      loadingMeter(percent)
      subtitle = label
      if (!lost && get('loading-message').textContent !== label) get('loading-message').textContent = label
    })
    splash()
    let installed = false
    try {
      const result = await load
      if (key !== transition) return
      progress.modulesReady()
      // Fetch in parallel, but a slow module must not consume the font timeout.
      glyphs ??= Promise.race([fonts, new Promise((resolve) => setTimeout(resolve, 1800))])
      await glyphs
      if (key !== transition) return
      progress.fontsReady()
      await painted()
      if (key !== transition) return
      const mounted = mount(result, progress)
      if (mounted) await mounted
      installed = true
      if (key !== transition) return
      if (!progress.battle) {
        progress.mounted()
        // Wardrobe moves the hero from Home to a side stage while the frame loop is paused.
        const wardrobe = next === 'panel' && document.body.dataset.page === 'wardrobe'
        if (next === 'home' || next === 'draft' || wardrobe) {
          await showcase?.prepare()
          if (key !== transition) return
          showcase?.draw(1 / 60)
        } else if (next === 'broadcast') cast?.draw(0)
        // DOM-only routes must also get a frame before reporting success.
        await painted()
      }
      if (key !== transition) return
      progress.finish()
      await painted()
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
        get('loading-progress').hidden = true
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
        resetClock()
        splash()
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
    const load = Promise.all([player, thenRoom ? import('./ui/lobby.ts') : undefined])
    void enter(thenRoom ? 'lobby' : 'home', load, ([{ Home, Meta, Showcase, Surface, startSocial, bindInvitations }, room]) => {
      const display = renderer(Surface)
      const stage = (showcase = new Showcase(display, get('spot')))
      meta = new Meta(
        panels,
        portrait,
        (id, look) => stage.show(id, look),
        (mount) => {
          void enter('panel', import('./meta/screens.ts'), ({ Panels }) => mount(Panels))
        },
        stage,
      )
      home = new Home(menu, display, stage, sound, meta, {
        install,
        play: solo,
        practice: (options) => {
          cancelQueue()
          launch(undefined, options, undefined, 'practice')
        },
        rooms: (setup) => rooms(undefined, setup),
        checkBuild: updates.check,
        spectate: () => spectate(false),
        draft,
        queue: findMatch,
        resume: () => findMatch('ranked', false, true),
        onlineStars: () => meta.season,
        meta: (tab) => {
          const fromHub = home!.inHub
          home!.hide()
          document.body.dataset.page = tab
          stage.reframe()
          meta.open(tab, prefs.hero, fromHub ? battlefields : back, prefs.mode, prefs.lane)
        },
      })
      const result = loginReturn
      loginReturn = undefined
      bindInvitations((offer) => {
        if (offer.kind === 'party') {
          void findMatch(offer.mode, true, false, { acceptedInvite: offer.code })
        } else {
          cancelQueue()
          void enter('lobby', import('./ui/lobby.ts'), ({ Lobby }) =>
            mountRoom(Lobby, { friendInvite: offer }))
        }
      }, toast)
      startSocial()
      accountReady = Promise.resolve(meta.startAccount(result))
      refreshSeat = meta.observeSeat((active) => home?.reconnect(active))
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && document.body.dataset.page === 'home') refreshSeat?.()
      })
      home.offline = offlineReady
      if (room) {
        meta.lang = prefs.lang
        mountRoom(room.Lobby, { inviteCode: invite?.code })
      } else {
        home.draw()
        const party = invite?.party ?? (rankedCode ? 'ranked' : undefined)
        if (party) {
          // Wait for the session check before offering an existing player guest controls.
          const request = queueRequest
          void accountReady.then(() => {
            if (request !== queueRequest || document.body.dataset.page !== 'home') return
            void findMatch(party, true, false, { inviteCode: invite?.code ?? rankedCode })
          })
        } else if (result) meta.onLoginReturn(() => home?.openSettings('account'))
      }
    })
  }

  function back() {
    showMenu(false)
  }

  function battlefields() {
    showMenu(true)
  }

  function showMenu(hub: boolean, create = false) {
    transition++
    cleanup()
    updates.playing(false)
    sound.play(false)
    if (!home) return players()
    if (hub) home.hub(create)
    else {
      home.draw()
      refreshSeat?.()
    }
    loading = false
    splash()
  }

  function change(page: string, hideStage = true) {
    cancelQueue()
    cleanup()
    home?.hide()
    document.body.dataset.page = page
    if (hideStage) {
      showcase?.hide()
      surface?.gl.clear()
    }
  }

  function cancelQueue() {
    queueRequest++
    queue?.stop()
  }

  async function findMatch(mode: QueueMode, party = false, resume = false, launch?: QueueLaunch) {
    const key = ++queueRequest
    try {
      const { Matchmaking } = await import('./ui/matchmaking.ts')
      if (key !== queueRequest || !home) return
      queue ??= new Matchmaking({
        lane: () => home!.lane,
        pick: (queue, lane) => ({
          ...meta.loadout(prefs.hero, queue === 'ranked' ? 'classic' : 'aram', lane),
          name: prefs.name, hero: prefs.hero, lane, spell: prefs.spell, team: 0,
        }),
        practice: draft,
        refresh: () => refreshSeat?.(),
        chime: () => sound.effects.play('draw'),
        toast,
        check: updates.check,
        enter: (Lobby, returning) => {
          // Adopt the occupied connection before the next socket message.
          transition++
          loading = false
          splash()
          for (const el of document.querySelectorAll<HTMLDialogElement>('dialog[open]:not(.rotate-view)')) el.close()
          updates.playing(true)
          mountRoom(Lobby, { returning })
        },
      })
      queue.open(mode, party, resume, launch)
    } catch {
      cancelQueue()
      toast(tx(prefs.lang, '配對載入失敗', 'Could not load matchmaking', '匹配加载失败'))
    }
  }

  function draft() {
    cancelQueue()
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
    cancelQueue()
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
  function rooms(returning?: PartyReturn, setup?: RoomSetup) {
    if (milestone < 5) return
    cancelQueue()
    void enter(
      'lobby',
      import('./ui/lobby.ts'),
      ({ Lobby }) => mountRoom(Lobby, { returning, setup }),
      () => returning?.client.dispose(),
    )
  }
  function mountRoom(
    Room: typeof Lobby,
    launchRoom: Pick<LobbyOptions, 'returning' | 'setup' | 'inviteCode' | 'friendInvite'>,
  ) {
    const { returning } = launchRoom
    const fromHub = !returning?.matched && home?.inHub
    change('lobby')
    sound.play(false)
    lobby = new Room(panels, {
      ...launchRoom,
      chime: () => sound.effects.play('draw'),
      identityReady: accountReady,
      battlefields: () => showMenu(true, true),
      checkBuild: updates.check,
      playing: updates.playing,
      voice: (hero) => sound.heroes.select(hero),
      lang: prefs.lang,
      hero: prefs.hero,
      portrait,
      toast,
      loadout: (id, mode, lane) => meta.loadout(id, mode, lane),
      prep: (id, mode, done, lane) => meta.open('prep', id, done, mode, lane),
      quickLook: (id, done) => meta.quickLook(id, done),
      closeLook: () => meta.closeLook(),
      play: (session) => launch(session, undefined, returning?.matched),
      exit: fromHub ? battlefields : back,
    })
  }
  function solo(options: Options) {
    cancelQueue()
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
  function launch(
    remote: Session | undefined,
    options?: Options,
    matched?: PartyReturn['matched'],
    variant?: 'practice',
  ) {
    if (loading && !remote) return
    updates.playing(true)
    change('battle')
    sound.play(true)
    const hero = remote?.frame.roster.find((u) => u.id === remote.id)?.hero ?? options?.players[0]?.hero
    if (hero) sound.heroes.preload(hero)
    const game = remote
      ? Promise.resolve(remote)
      : import('./sim/game.ts').then(({ LocalSession }) => new LocalSession(options!, variant))
    let clearLineup: (() => void) | undefined
    void enter(
      remote?.arena.mode ?? options!.mode,
      Promise.all([import('./match.ts'), game]),
      async ([{ mountMatch, showLineup }, session], loading) => {
        clearLineup = showLineup(cover, session)
        if (!matched && !session.practice && armed()) session.setBoost?.(true)
        match = mountMatch({
          loading,
          host,
          panels,
          surface: surface!,
          sound,
          session,
          online: !!remote,
          back,
          toast,
          canHear: () => !document.hidden && !lost,
          finish: (frame, gold, playAgain) => {
            // Training has no victory condition and is never a settlement source.
            if (session.practice) return back()
            sound.heroes.reset()
            // The report is safe to browse upright once live controls are released.
            document.body.dataset.page = 'result'
            updates.playing(false)
            // Matched games have no private lobby to return to.
            meta.result(
              frame,
              session.id,
              !!options?.ranked,
              back,
              () => {
                if (matched?.room.queue) {
                  back()
                  const { queue, matchId, regroup } = matched.room
                  void findMatch(queue, !!regroup, false, {
                    choices: matched.choices,
                    regroup: regroup ? matchId : undefined,
                  })
                } else if (options?.ranked) draft()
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
              !!remote && !remote.externalRoom,
              matched?.room.queue === 'ranked' ? matched.room.matchId : undefined,
              !!matched?.room.queue,
              playAgain,
              remote?.resultKey,
              remote?.honors,
            )
          },
        })
        const active = match
        await active.prepare()
        if (match !== active) return
        await painted()
        if (match !== active) return
        active.draw(0)
        if (match !== active) return
        if (remote?.loaded && !remote.frame.tick) {
          loading.waiting()
          await remote.loaded()
        }
      },
      () => remote?.dispose(),
    ).finally(() => clearLineup?.())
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
      resetClock()
      return
    }
    if (time <= previous) return
    const raw = previous ? (time - previous) / 1000 : 1 / 60
    previous = time
    const started = performance.now()
    pollPads(time)
    match?.advance(Math.min(0.2, raw))
    if (loading || !pacer.present(time, prefs.fpsCap)) return
    const interval = presented ? (time - presented) / 1000 : raw
    presented = time
    const dt = Math.min(0.2, interval)
    if (surface?.size()) showcase?.reframe()
    if (match) {
      if (!match.draw(dt)) return // Do not train Auto on a frozen frame.
    } else if (cast) cast.draw(dt)
    else showcase?.draw(Math.min(dt, 0.075))
    if (match || cast) surface?.sample(interval, performance.now() - started, prefs.fpsCap)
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
  document.addEventListener('visibilitychange', resetClock)
  window.addEventListener('pageshow', resetClock)
  window.addEventListener('pagehide', resetClock)
  document.documentElement.lang = prefs.lang === 'tw' ? 'zh-Hant' : prefs.lang === 'cn' ? 'zh-Hans' : 'en'
  sound.play(false)
  if (tv) spectate(true)
  else players(milestone >= 5 && (query.has('room') || (!!invite && !invite.party)))
  requestAnimationFrame(frame)
}

try {
  start()
} catch (e) {
  console.error(e)
  cover.innerHTML =
    '<small>奶蛙榮耀 · Honor of Naiwa</small><small>請啟用 WebGL 2 後重新整理</small><small>Enable WebGL 2 and reload</small>'
}
