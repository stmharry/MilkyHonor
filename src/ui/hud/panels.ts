import type { Bridge } from '../../bridge.ts'
import { tr, tx } from '../../i18n.ts'
import { heroes } from '../../sim/heroes.ts'
import { items } from '../../sim/items.ts'
import type { Frame, Unit } from '../../sim/types.ts'
import { icon } from '../icons.ts'
import { lanes } from '../words.ts'
import { displayName, escapeText, label, portrait } from './markup.ts'

export function kda(u: Unit) {
  const s = u.score
  return [s.kills, s.deaths, s.assists].join(' / ')
}

export function skills(b: Bridge) {
  const u = b.me(),
    l = b.lang,
    h = heroes[u.hero!]
  return `<div class="mh-skills">
    <header>${portrait(b, u)}<div><b>${tr(l, h.name)}</b><br>${tr(l, h.title)}</div></header>
    ${[h.passive, ...h.skills]
      .map((sk, i) => {
        const s = h.skills[i - 1]
        return `<section>${icon(h.id + '-' + (i === 0 ? 'p' : i - 1), 46)}
        <div><b>${tr(l, sk.name)}</b>
          <small>${!s ? tx(l, '被動', 'Passive', '被动') : `${icon('clock', 14)}${s.cd}s · ${s.cost} MP`}</small>
          <p>${tr(l, sk.desc)}</p>
        </div></section>`
      })
      .join('')}</div>`
}

export function scoreboard(b: Bridge) {
  const f = b.frame(),
    l = b.lang
  const ready = tx(l, '大招就緒', 'Ultimate ready', '大招就绪')
  return `<div class="mh-board">${[b.team, 1 - b.team]
    .map((team) => {
      return `<section class="mh-side-${team}">
      <header><b>${team === b.team ? tx(l, '我方', 'Allies') : tx(l, '敵方', 'Enemies', '敌方')}</b>
        ${icon('sword', 18)}<span data-kills="${team}"></span>
        ${icon('coin', 18)}<span data-earned="${team}"></span></header>
      ${f.roster
        .filter((u) => u.team === team)
        .map(
          (u) => `
        <div class="mh-player ${u.id === b.id ? 'mh-self' : ''}" data-player="${u.id}">
          <div>${portrait(b, u)}<small></small>${
            team === b.team
              ? `<em data-ult-ready role="img" aria-label="${ready}" title="${ready}"${u.cd[2] <= 0 ? '' : ' hidden'}></em>`
              : ''
          }</div>
          <div><bdi>${displayName(b, u)}</bdi><small>${f.mode === 'classic' ? tr(l, lanes[u.lane]) : tr(l, heroes[u.hero!].name)}${u.bot ? ' · AI' : ''}</small></div>
          <div><strong></strong><small>${icon('coin', 14)}<span></span></small></div>
          <aside></aside>
        </div>`,
        )
        .join('')}
    </section>`
    })
    .join('')}</div>`
}

export function updateScores(panel: HTMLElement, f: Frame, b: Bridge) {
  for (const team of [0, 1]) {
    const total = f.roster.reduce((n, u) => (u.team === team ? n + u.score.earned : n), 0)
    label(panel.querySelector(`[data-kills="${team}"]`)!, f.kills[team])
    label(panel.querySelector(`[data-earned="${team}"]`)!, Math.floor(total))
  }
  for (const u of f.roster) {
    const row = panel.querySelector<HTMLElement>(`[data-player="${u.id}"]`)
    if (!row) continue
    const dead = u.hp <= 0 && u.deadUntil > f.time
    row.classList.toggle('mh-dead', dead)
    const ready = row.querySelector<HTMLElement>('[data-ult-ready]')
    if (ready) {
      const hidden = !(u.team === b.team && u.cd[2] <= 0)
      if (ready.hidden !== hidden) ready.hidden = hidden
    }
    label(row.querySelector('small')!, dead ? Math.ceil(u.deadUntil - f.time) + 's' : u.level)
    label(row.querySelector('strong')!, kda(u))
    label(row.querySelector('span')!, Math.floor(u.score.earned))
    const gear = row.querySelector('aside')!
    const key = u.items.join()
    if (gear.dataset.ids !== key) {
      gear.dataset.ids = key
      gear.innerHTML = Array.from({ length: 6 }, (_, i) => {
        const it = items[u.items[i]]
        return it
          ? `<i title="${escapeText(tr(b.lang, it.name))}">${icon('item-' + it.id, 24)}</i>`
          : '<i></i>'
      }).join('')
    }
  }
}
