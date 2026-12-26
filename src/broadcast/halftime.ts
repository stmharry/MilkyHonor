import type { Lang } from '../sim/types.ts'
import type { Portrait } from './types.ts'
import type { HistoryList, PartyBoard } from './history.ts'
import { tx } from '../i18n.ts'
import { PartyApi } from './party-api.ts'
import { podium, slideLabel, slides, type Slide } from './podium.ts'
import { BroadcastReport } from './report.ts'
import './halftime.css'
import './podium.css'

type Panel = Slide | 'lobby'

/** The director owns this view for exactly one connected, idle desk. The
 * socket keeps following matches while we browse a report. */
export class Halftime {
  private readonly api: PartyApi
  private readonly stop = new AbortController()
  private readonly shell = document.createElement('div')
  private readonly nav = document.createElement('nav')
  private readonly content = document.createElement('div')
  private readonly message = document.createElement('div')
  private readonly toggle = document.createElement('button')
  private readonly title: HTMLElement
  private readonly original: string
  private readonly t = (tw: string, en: string, cn = tw) => tx(this.lang, tw, en, cn)
  private board?: PartyBoard
  private list?: HistoryList
  private active?: Panel
  private room?: string
  private interval?: number
  private rotation?: number
  private requested?: AbortController
  private report?: BroadcastReport
  private loading = false
  private paused = matchMedia('(prefers-reduced-motion: reduce)').matches
  private stamp = ''

  constructor(
    private readonly host: HTMLElement,
    private readonly desk: HTMLElement,
    private readonly lang: Lang,
    private readonly portrait: Portrait,
    readonly socket: string,
  ) {
    this.api = new PartyApi(socket)
    const t = this.t
    const stage = desk.querySelector<HTMLElement>('.bd-stage')!
    this.title = desk.querySelector('h1')!
    this.original = this.title.textContent!
    this.shell.className = 'bp-show'
    this.shell.hidden = true
    this.nav.className = 'bp-controls'
    this.nav.setAttribute('aria-label', t('聚會戰績', 'Party results', '聚会战绩'))
    for (const tab of ['lobby', ...slides] as const) {
      const button = document.createElement('button')
      button.dataset.party = tab
      button.textContent = tab === 'lobby' ? t('選角', 'Lobby', '选角') : slideLabel(lang, tab)
      button.onclick = () => {
        this.paused = true
        this.show(tab)
      }
      this.nav.append(button)
    }
    this.toggle.dataset.cycle = ''
    this.toggle.onclick = () => {
      this.paused = !this.paused
      this.schedule()
    }
    this.nav.append(this.toggle)
    this.content.className = 'bp-content'
    this.content.addEventListener('click', (e) => {
      const row = e.target instanceof Element && e.target.closest<HTMLButtonElement>('[data-past]')
      if (row && row.dataset.past) void this.open(row, row.dataset.past)
    })
    this.content.addEventListener('focusin', (event) => {
      if (event.target instanceof Element && event.target.matches(':focus-visible')) this.pause()
    })
    this.content.addEventListener('wheel', () => this.pause(), { passive: true })
    this.content.addEventListener('touchmove', () => this.pause(), { passive: true })
    this.message.className = 'bp-message'
    this.message.setAttribute('role', 'status')
    this.shell.append(this.nav, this.content, this.message)
    stage.before(this.shell)
    document.addEventListener(
      'visibilitychange',
      () => {
        this.schedule()
        if (!document.hidden) void this.refresh()
      },
      { signal: this.stop.signal },
    )
    this.interval = window.setInterval(() => void this.refresh(), 20_000)
    void this.refresh()
  }

  update(room?: string) {
    if (this.room === room) return
    this.room = room
    if (this.board) this.show(room ? 'lobby' : this.first())
  }

  private available(): Panel[] {
    const b = this.board!
    const options: Panel[] = []
    if (this.room) options.push('lobby')
    if (b.players.some((p) => p.mvps)) options.push('mvp')
    if (b.players.length) options.push('wins')
    if (b.players.some((p) => p.bestDamage)) options.push('damage')
    if (b.players.some((p) => p.bestKills)) options.push('kills')
    if (b.feats.length) options.push('feats')
    options.push('history')
    return options
  }
  private first() {
    return this.available()[0]
  }
  private pause() {
    if (this.paused) return
    this.paused = true
    this.schedule()
  }
  private schedule() {
    clearTimeout(this.rotation)
    const t = this.t
    this.toggle.textContent = this.paused ? t('輪播', 'Rotate', '轮播') : t('暫停', 'Pause', '暂停')
    this.toggle.setAttribute('aria-pressed', String(!this.paused))
    if (!this.board || this.stop.signal.aborted || this.shell.hidden) return
    const tabs = this.available()
    this.toggle.disabled = tabs.length < 2
    if (this.paused || document.hidden || this.report || this.requested || tabs.length < 2) return
    this.rotation = window.setTimeout(() => {
      this.show(tabs[(tabs.indexOf(this.active!) + 1) % tabs.length])
    }, 8000)
  }

  private async refresh() {
    const signal = this.stop.signal
    if (this.loading || signal.aborted || document.hidden || this.requested || this.report) return
    this.loading = true
    try {
      const [board, history] = await Promise.all([this.api.board(signal), this.api.list(signal)])
      if (signal.aborted || this.report || this.requested) return
      const stamp = board.since + '/' + history.matches.length + '/' + history.matches[0]?.id
      if (this.stamp === stamp) {
        if (this.message.dataset.waiting) this.message.textContent = ''
        delete this.message.dataset.waiting
        return
      }
      this.stamp = stamp
      this.board = board
      this.list = history
      if (!history.matches.length) {
        this.hide()
        return
      }
      this.shell.hidden = false
      this.desk.classList.add('has-party')
      this.show(this.active && this.available().includes(this.active) ? this.active : this.first())
    } catch {
      // Older hosts still serve matches. Keep the original standby desk.
      if (this.board && !signal.aborted && !this.requested && !this.report) {
        this.message.dataset.waiting = '1'
        this.message.textContent = this.t('等待戰績更新', 'Waiting for results', '等待战绩更新')
      }
    } finally {
      this.loading = false
    }
  }

  private show(tab: Panel) {
    if (!this.board || !this.list || this.shell.hidden) return
    this.active = tab
    this.message.textContent = ''
    this.desk.classList.toggle('party-on', tab !== 'lobby')
    this.content.hidden = tab === 'lobby'
    this.title.textContent =
      tab === 'lobby' ? this.original : this.t('今晚聚會戰績榜', 'Party leaderboard', '今晚聚会战绩榜')
    for (const button of this.nav.querySelectorAll<HTMLButtonElement>('[data-party]')) {
      button.hidden = button.dataset.party === 'lobby' && !this.room
      button.setAttribute('aria-pressed', String(button.dataset.party === tab))
    }
    if (tab !== 'lobby') {
      this.content.innerHTML = podium(this.lang, this.portrait, tab, this.board, this.list)
      this.content.scrollTop = 0
    }
    this.schedule()
  }

  private async open(button: HTMLButtonElement, id: string) {
    this.requested?.abort()
    const load = (this.requested = new AbortController())
    this.pause()
    delete this.message.dataset.waiting
    this.message.textContent = this.t('讀取戰報…', 'Opening report…', '读取战报…')
    try {
      const match = await this.api.match(id, load.signal)
      if (load.signal.aborted || this.stop.signal.aborted) return
      this.message.textContent = ''
      const back = () => {
        this.report?.dispose()
        this.report = undefined
        this.desk.inert = false
        this.desk.hidden = false
        if (button.isConnected) button.focus({ preventScroll: true })
        else this.toggle.focus()
        this.schedule()
      }
      this.report = new BroadcastReport(this.host, this.lang, this.portrait, match, back, back, false)
      this.desk.inert = true
      this.desk.hidden = true
      this.host.querySelector<HTMLElement>('[data-report-back]')?.focus({ preventScroll: true })
    } catch {
      if (!load.signal.aborted)
        this.message.textContent = this.t(
          '戰報已下架或主機未連線',
          'Report unavailable or host offline',
          '战报已下架或主机未连接',
        )
    } finally {
      if (this.requested === load) this.requested = undefined
    }
  }

  private hide() {
    clearTimeout(this.rotation)
    this.desk.classList.remove('party-on', 'has-party')
    this.title.textContent = this.original
    this.shell.hidden = true
  }

  dispose() {
    this.stop.abort()
    clearInterval(this.interval)
    this.requested?.abort()
    this.report?.dispose()
    this.desk.inert = false
    this.desk.hidden = false
    this.hide()
    this.shell.remove()
  }
}
