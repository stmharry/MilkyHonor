import { tr, tx } from '../i18n.ts'
import { heroes } from '../sim/heroes.ts'
import { items } from '../sim/items.ts'
import type { Lang, Team, Words } from '../sim/types.ts'
import { clock, escapeText as esc } from '../ui/hud/markup.ts'
import { icon } from '../ui/icons.ts'
import { roles } from '../ui/words.ts'
import { goldChart, legend } from './report-chart.ts'
import { reportLog, type ReportLog } from './report-data.ts'
import type { BroadcastResult, Portrait } from './types.ts'
import './report.css'

type Player = ReportLog['players'][number]
const teams = [0, 1] as const
const number = (n: number) => Number(n).toLocaleString('en-US')
const side = (lang: Lang, team: Team) =>
  team === 0 ? tx(lang, '藍方', 'Blue', '蓝方') : tx(lang, '紅方', 'Red', '红方')
const kda = (p: Player) => [p.kills, p.deaths, p.assists].map(number).join(' / ')

function identity(lang: Lang, portrait: Portrait, p: Player) {
  const hero = heroes[p.hero]
  const heroName = tr(lang, hero.name)
  const name = esc(p.name === hero.name[0] ? heroName : p.name)
  return `<img src="${esc(portrait(p.hero))}" alt=""><div><bdi title="${name}">${name}</bdi>
    <small>${name === heroName ? tr(lang, roles[hero.role]) : heroName}</small></div>`
}

function headline(lang: Lang, portrait: Portrait, log: ReportLog) {
  const star = (team: Team) => {
    const p = log.players.find((player) => player.team === team && player.medal)!
    return `<div class="br-star" data-team="${team}" data-medal="${p.medal}">
      ${identity(lang, portrait, p)}
      <strong>${p.medal}</strong><span>${kda(p)}</span>
    </div>`
  }
  const winner = side(lang, log.winner)
  return `<section class="br-headline">
    ${star(0)}
    <div class="br-final">
      <h2>${icon('ranked', 23)} ${winner}${tx(lang, '勝利', ' wins', '胜利')}</h2>
      <div><b data-team="0">${number(log.kills.blue)}</b>${icon('duel', 21)}<b data-team="1">${number(log.kills.red)}</b></div>
      <time>${clock(log.seconds)}</time>
    </div>
    ${star(1)}
  </section>`
}

const stats = ['damage', 'taken', 'healed', 'earned', 'towers'] as const
const labels: Record<(typeof stats)[number], Words> = {
  damage: ['輸出傷害', 'Damage', '输出伤害'],
  taken: ['承受傷害', 'Taken', '承受伤害'],
  healed: ['治療', 'Healing', '治疗'],
  earned: ['獲得金幣', 'Gold', '获得金币'],
  towers: ['推塔傷害', 'Tower DMG', '推塔伤害'],
}

function scoreboard(lang: Lang, portrait: Portrait, players: Player[]) {
  const max = stats.map((key) => Math.max(1, ...players.map((p) => p[key])))
  const row = (p: Player) => `<tr data-report-player>
    <th scope="row"><div class="br-who">${identity(lang, portrait, p)}<em>${p.medal}</em></div></th>
    <td data-label="K/D/A">${kda(p)}</td>
    ${stats
      .map(
        (key, i) => `<td data-label="${tr(lang, labels[key])}" data-stat="${key}">
      ${number(p[key])}<i style="--value:${(100 * p[key]) / max[i]}%"></i></td>`,
      )
      .join('')}
    <td><div class="br-build">${p.items
      .map((id) =>
        id
          ? `<span data-slot role="img" aria-label="${esc(tr(lang, items[id].name))}" title="${esc(tr(lang, items[id].name))}">${icon('item-' + id, 30)}</span>`
          : '<span data-slot></span>',
      )
      .join('')}</div></td>
  </tr>`

  return `<section class="br-panel br-board">
    <h2>${icon('score', 19)}${tx(lang, '英雄數據', 'Hero statistics', '英雄数据')}</h2>
    <table data-report-stats>
      <thead><tr><th>${tx(lang, '英雄', 'Hero')}</th><th>K/D/A</th>
      ${stats.map((key) => `<th>${tr(lang, labels[key])}</th>`).join('')}
      <th>${tx(lang, '最終裝備', 'Final build', '最终装备')}</th></tr></thead>
      ${teams
        .map(
          (team) => `<tbody data-team="${team}">
        <tr><th scope="rowgroup" colspan="8">${side(lang, team)}</th></tr>
        ${players
          .filter((p) => p.team === team)
          .map(row)
          .join('')}
      </tbody>`,
        )
        .join('')}
    </table>
  </section>`
}

function analysis(lang: Lang, log: ReportLog) {
  const { blue, red, lead } = log.gold.at(-1)!
  const title = tx(lang, '經濟差', 'Gold lead', '经济差')
  const highlights = tx(lang, '賽事回顧', 'Match timeline', '赛事回顾')
  return `<div class="br-analysis">
    <section class="br-panel br-graph">
      <h2>${icon('coin', 19)}${title}
        <strong data-team="${lead === 0 ? 2 : lead > 0 ? 0 : 1}">${lead > 0 ? '+' : ''}${number(lead)}</strong>
      </h2>
      <div class="br-totals">
        <b data-team="0">+ ${side(lang, 0)} · ${number(blue)}</b>
        <b data-team="1">${number(red)} · ${side(lang, 1)} −</b>
      </div>
      <div class="br-plot"></div>
      <div class="br-key">${legend(lang, log.milestones)}</div>
    </section>
    <section class="br-panel br-timeline">
      <h2>${icon('clock', 18)}${highlights}<small>${log.calls.length}</small></h2>
      <ol data-report-timeline tabindex="0" aria-label="${highlights}">
        ${log.calls
          .map((c) => {
            const major = c.priority >= 2 ? 'data-major' : ''
            return `<li data-callout data-team="${Number(c.team)}" tabindex="-1" ${major}>
          <time>${clock(c.time)}</time><div><b>${esc(c.title)}</b><p>${esc(c.body)}</p></div>
        </li>`
          })
          .join('')}
      </ol>
    </section>
  </div>`
}

function download(log: ReportLog) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(log, null, 2)], { type: 'application/json' }))
  link.download = `milky-honor-${new Date().toISOString().replaceAll(':', '-')}.json`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export class BroadcastReport {
  private root = document.createElement('div')
  private resize: ResizeObserver

  constructor(
    host: HTMLElement,
    lang: Lang,
    portrait: Portrait,
    result: BroadcastResult,
    exit: () => void,
    watchNext: () => void,
    autoFollow: boolean,
  ) {
    const log = reportLog(result)
    const root = this.root
    root.className = 'br-report'
    root.dataset.broadcastReport = ''
    root.innerHTML = `<header><div class="br-wrap">
      <h1>${tx(lang, '賽後戰報', 'Match report', '赛后战报')}</h1>
      <span class="br-room">${log.mode === 'duel' ? '1v1' : '5v5'} · #${esc(result.code)}</span>
      ${autoFollow ? `<small data-auto-follow>${tx(lang, '下一場開賽時自動切換', 'Auto-switching when the next match starts', '下一场开赛时自动切换')}</small>` : ''}
      <nav>
        <button data-report-exit>${icon('back', 16)}${tx(lang, '首頁', 'Home', '首页')}</button>
        <button data-report-export>${icon('save', 17)}${tx(lang, '匯出戰報', 'Export report', '导出战报')} <small>JSON</small></button>
        <button data-watch-next>${tx(lang, '觀看下一場', 'Watch next', '观看下一场')}${icon('right', 16)}</button>
      </nav>
    </div></header>
    <main class="br-wrap">${headline(lang, portrait, log)}${analysis(lang, log)}${scoreboard(lang, portrait, log.players)}</main>`
    root.querySelector('[data-report-exit]')!.addEventListener('click', exit)
    root.querySelector('[data-watch-next]')!.addEventListener('click', watchNext)
    root.querySelector('[data-report-export]')!.addEventListener('click', () => download(log))

    const plot = root.querySelector<HTMLElement>('.br-plot')!
    const entries = root.querySelectorAll<HTMLElement>('[data-callout]')
    const jump = (event: Event) => {
      const pin = (event.target as Element).closest('[data-pin]')
      if (!pin) return
      event.preventDefault()
      const milestone = log.milestones[Number(pin.getAttribute('data-index'))]
      const index = log.calls.findIndex((c) => c.id === milestone.id)
      const entry = entries[index < 0 ? log.calls.findIndex((c) => c.time >= milestone.time) : index]
      entry?.focus({ preventScroll: true })
      entry?.scrollIntoView({ block: 'nearest' })
    }
    plot.addEventListener('click', jump)
    plot.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') jump(event)
    })
    host.append(root)
    this.resize = new ResizeObserver(() => {
      plot.innerHTML = goldChart(lang, log, plot.clientWidth, plot.clientHeight)
    })
    this.resize.observe(plot)
  }

  dispose() {
    this.resize.disconnect()
    this.root.remove()
  }
}
