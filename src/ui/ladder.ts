import { tr, tx } from '../i18n.ts'
import { progress, ranks, tier } from '../meta/profile.ts'
import type { Ladder, LadderRow } from '../progression.ts'
import { heroes } from '../sim/heroes.ts'
import { HERO_IDS } from '../sim/types.ts'
import { escapeText as esc } from './hud/markup.ts'
import { icon } from './icons.ts'
import { nickname } from './lobby/address.ts'
import type { LadderOptions } from './queue-contract.ts'
import './ladder.css'

const percent = new Intl.NumberFormat('en-US', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

function standings({ season, top, me }: Ladder, { lang, portrait }: LadderOptions) {
  const t = (tw: string, en: string, cn = tw) => tx(lang, tw, en, cn)
  const title = t(`第 ${season} 賽季 · 前 50 名`, `Season ${season} · Top 50`, `第 ${season} 赛季 · 前 50 名`)
  const placement = me ? '#' + me.position : t('尚未上榜', 'Unranked')
  const summary = `<div class="ladder-summary">
    <strong>${icon('ranked', 20)} ${esc(title)}</strong>
    <span>${t('我的名次', 'Your rank')} <b>${esc(placement)}</b></span>
  </div>`
  if (!top.length)
    return (
      summary +
      `<p class="ladder-state" role="status">
    ${t('本賽季還沒有人上榜', 'No ranked games yet this season', '本赛季还没有人上榜')}</p>`
    )

  function row({ position, name, avatar, stars, wins, losses, mvps }: LadderRow) {
    const counts = [position, stars, wins, losses, mvps]
    if (!HERO_IDS.includes(avatar) || !counts.every((n) => Number.isSafeInteger(n) && n >= 0))
      throw new Error('Invalid ladder row')
    const hero = esc(tr(lang, heroes[avatar].name))
    const nick = nickname(name)
    const player = nick && !/[@＠]/u.test(nick) ? esc(nick) : hero
    const mine = position === me?.position
    const rate = wins + losses ? percent.format(wins / (wins + losses)) : '—'
    return `<tr${mine ? ' aria-current="true"' : ''}>
      <td><span class="ladder-place" data-place="${position}">${position}</span></td>
      <th scope="row"><div class="ladder-player">
        <img src="${esc(portrait(avatar))}" alt="${hero}" draggable="false">
        <bdi title="${player}">${player}</bdi>${mine ? `<small>${t('我', 'You')}</small>` : ''}
      </div></th>
      <td>${tr(lang, ranks[tier(stars)])} <b>${progress(stars)}★</b></td>
      <td>${rate}</td><td>${mvps}</td>
    </tr>`
  }

  const leaders = top.slice(0, 50)
  const outside = me && !leaders.some((entry) => entry.position === me.position)
  return (
    summary +
    `<div class="ladder-scroll" tabindex="0" role="region" aria-label="${esc(title)}">
    <table aria-label="${esc(title)}">
      <thead><tr>
        <th scope="col">${t('名次', 'Rank')}</th><th scope="col">${t('玩家', 'Player')}</th>
        <th scope="col">${t('段位', 'Tier')}</th><th scope="col">${t('勝率', 'Win rate', '胜率')}</th>
        <th scope="col">MVP</th>
      </tr></thead>
      <tbody>${leaders.map(row).join('')}</tbody>
      ${outside ? `<tfoot>${row(me)}</tfoot>` : ''}
    </table>
  </div>`
  )
}

export function mountLadder(host: HTMLElement, options: LadderOptions): () => void {
  const { lang } = options
  const view = host.ownerDocument.createElement('div')
  view.className = 'season-ladder'
  host.replaceChildren(view)
  let disposed = false
  async function refresh() {
    view.innerHTML = `<p class="ladder-state" role="status">${tx(lang, '載入天梯榜中…', 'Loading leaderboard…', '载入天梯榜中…')}</p>`
    try {
      const ladder = await options.load()
      if (!disposed) view.innerHTML = standings(ladder, options)
    } catch {
      if (disposed) return
      view.innerHTML = `<div class="ladder-state">
        <p role="alert">${tx(lang, '無法載入天梯榜', 'Couldn’t load the leaderboard', '无法载入天梯榜')}</p>
        <button type="button" class="ui-btn ui-btn--secondary">${tx(lang, '重試', 'Retry', '重试')}</button>
      </div>`
      view.querySelector('button')!.onclick = refresh
    }
  }
  void refresh()
  return () => {
    disposed = true
    view.remove()
  }
}
