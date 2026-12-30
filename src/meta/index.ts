import { account } from './account.ts'
import type { Frame, HeroId, Lane, Lang, Look, Mode } from '../sim/types.ts'
import { tr } from '../i18n.ts'
import { Profile, progress, ranks, tier } from './profile.ts'
import type { Panels, Tab } from './panels.ts'
import type { GoldPoint } from '../broadcast/types.ts'
import type { MatchHonors } from '../net/team-play.ts'
import { quickLook } from '../ui/quick-look.ts'
import { openGift } from '../ui/social.ts'
import '../ui/result-social.css'

export class Meta {
  private profile = new Profile()
  private panel?: Panels
  private drawer?: HTMLDialogElement
  private showingResult = false
  private language: Lang = 'tw'

  constructor(
    private host: HTMLElement,
    private portrait: (id: HeroId) => string,
    private preview: (id: HeroId, look: Look) => void,
    private load: (mount: (panels: typeof Panels) => void) => void,
    private stageControls: {
      rotate(radians: number): void
      salute(): void
      previewVFX?(): void
      previewRecall?(): void
      showLook?(host: HTMLElement, id: HeroId, look: Look): void
      closeLook?(): void
    },
  ) {}

  startAccount(loginReturn?: string) {
    return account.start(this.profile, loginReturn)
  }
  get season() {
    return account.ranked
  }
  observeSeat(update: (active: boolean) => void) {
    let generation = 0
    const refresh = () => {
      const key = ++generation
      const user = account.state.user
      if (!user) return update(false)
      if (!account.canPollRanked) return
      void account.rankedStatus().then(
        (status) => {
          if (key === generation && account.state.user?.id === user.id) update(!!status.activeMatchCode)
        },
        () => { /* A transient outage must not erase an existing reconnect offer. */ },
      )
    }
    let previous: string | undefined
    let available = false
    account.subscribe(({ user }) => {
      if (user?.id === previous && available === account.canPollRanked) return
      previous = user?.id
      available = account.canPollRanked
      refresh()
    })
    return refresh
  }
  onLoginReturn(showAccount: () => void) {
    // A callback opens either naming or the account panel, never two dialogs.
    const stop = account.subscribe(({ phase }) => {
      if (phase === 'signing-in') return
      queueMicrotask(() => {
        stop()
        if (document.body.dataset.page !== 'home' || document.querySelector('dialog[open]')) return
        if (!account.state.needsHandle || account.state.phase === 'error') showAccount()
      })
    })
  }
  get lang() {
    return this.language
  }
  set lang(value: Lang) {
    this.language = value
    this.panel?.render()
  }
  get coins() {
    return this.profile.save.coins
  }
  get protection() {
    return this.profile.save.protection
  }
  rank() {
    const { stars } = this.profile.save
    return tr(this.lang, ranks[tier(stars)]) + ' ' + progress(stars) + '★'
  }
  loadout(id: HeroId, mode: Mode = 'classic', lane?: Lane) {
    return this.profile.loadout(id, mode, lane)
  }
  get owned() {
    return this.profile.save.owned.slice()
  }
  get tier() {
    return tier(this.profile.save.stars)
  }

  quickLook(id: HeroId, done: () => void) {
    if (this.drawer || this.panel) return
    const stage = document.body.dataset.page === 'lobby' ? this.stageControls : undefined
    const dialog = quickLook(id, this.lang, this.profile, stage?.showLook?.bind(stage))
    this.drawer = dialog
    dialog.addEventListener('close', () => {
      // A draft or room can leave the screen before the browser dispatches close.
      if (this.drawer !== dialog) return
      stage?.closeLook?.()
      this.drawer = undefined
      done()
    }, { once: true })
  }

  closeLook() {
    this.stageControls.closeLook?.()
    this.drawer?.close()
    this.drawer = undefined
  }

  private show(
    tab: Tab | 'result',
    hero: HeroId,
    close: () => void,
    receipt?: ReturnType<Profile['finish']>,
    rematch?: () => void,
    mode: Mode = 'classic',
    lane?: Lane,
    queued?: boolean,
    honors?: MatchHonors,
  ) {
    this.dispose()
    const exit = (next: () => void) => () => {
      this.dispose()
      next()
    }
    this.showingResult = tab === 'result'
    this.load((Panels) => {
      this.panel = new Panels(
        this.host,
        this.profile,
        () => this.lang,
        this.portrait,
        this.preview,
        tab,
        hero,
        exit(close),
        receipt,
        rematch && exit(rematch),
        mode,
        lane ? { hero, lane } : undefined,
        this.stageControls,
        queued,
        openGift,
        honors,
      )
      this.panel.mount()
    })
  }
  open(tab: Tab, hero: HeroId, close: () => void, mode: Mode = 'classic', lane?: Lane) {
    this.show(tab, hero, close, undefined, undefined, mode, lane)
  }
  result(
    frame: Frame,
    id: number,
    ranked: boolean,
    close: () => void,
    rematch: () => void,
    gold?: readonly GoldPoint[],
    remote = false,
    onlineId?: string,
    queued?: boolean,
    playAgain = false,
    resultKey?: string,
    honors?: MatchHonors,
  ) {
    // LAN can deliver the terminal scoreboard again as a fresh object while the modal is open.
    if (this.showingResult) return
    const receipt = this.profile.finish(frame, id, ranked, onlineId)
    if (!receipt) {
      close()
      return
    }
    if (resultKey) receipt.resultKey = resultKey
    account.afterMatch(receipt, remote, frame)
    if (playAgain) return rematch()
    this.show('result', receipt.me.hero, close, { ...receipt, gold }, rematch, frame.mode, undefined, queued, honors)
  }

  dispose() {
    this.closeLook()
    this.panel?.dispose()
    this.panel = undefined
    this.showingResult = false
  }
}
