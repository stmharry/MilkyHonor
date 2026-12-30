import { paintLoadout } from '../bridge-art.ts'
import type { Bridge } from '../../bridge.ts'
import { tr, tx } from '../../i18n.ts'
import { ratings, type Award } from '../../meta/performance.ts'
import { skillCooldown } from '../../sim/cooldowns.ts'
import { heroes } from '../../sim/heroes.ts'
import { items } from '../../sim/items.ts'
import { ARAM_FIRST_SHRINE, ARAM_SHRINE_COOLDOWN, PRACTICE_CD } from '../../sim/rules.ts'
import type { Frame, Lang, Unit } from '../../sim/types.ts'
import { awardBadges } from '../awards.ts'
import { icon } from '../icons.ts'
import { lanes } from '../words.ts'
import { statText } from '../stat-text.ts'
import { bindStats, liveStats } from './live-stats.ts'
import { bindBounty, bountyBadge } from './events.ts'
import { displayName, escapeText, label, portrait } from './markup.ts'

export function kda(u: Unit) {
  const s = u.score
  return [s.kills, s.deaths, s.assists].join(' / ')
}

export function skills(b: Bridge) {
  const u = b.me(),
    l = b.lang,
    h = heroes[u.hero!]
  const guide =
    b.mode === 'aram'
      ? tx(
          l,
          `無法回城，基地不提供額外回復。綠色祭壇在第 ${ARAM_FIRST_SHRINE} 秒出現，可為你和附近隊友回復生命與魔力，使用後 ${ARAM_SHRINE_COOLDOWN} 秒重生。`,
          `No recall or bonus healing at base. Green shrines restore health and mana to you and nearby allies. They appear at ${ARAM_FIRST_SHRINE}s and return ${ARAM_SHRINE_COOLDOWN}s after use.`,
          `无法回城，基地不提供额外回复。绿色祭坛在第 ${ARAM_FIRST_SHRINE} 秒出现，可为你和附近队友回复生命与法力，使用后 ${ARAM_SHRINE_COOLDOWN} 秒重生。`,
        )
      : ''
  return `<div class="mh-skills">
    <header>${portrait(b, u)}<div><b>${tr(l, h.name)}</b><br>${tr(l, h.title)}</div></header>
    ${liveStats(l, 'info')}
    ${guide ? `<p class="mh-shrine-guide">${statText(guide)}</p>` : ''}
    ${[h.passive, ...h.skills]
      .map((sk, i) => {
        const s = h.skills[i - 1]
        return `<section>${icon(h.id + '-' + (i === 0 ? 'p' : i - 1), 46)}
        <div><b>${tr(l, sk.name)}</b>
          <small>${!s ? tx(l, '被動', 'Passive', '被动') : `${icon('clock', 14)}<span data-skill-cd="${i - 1}" data-stat="haste" class="ui-stat-text"></span> · ${statText(`${b.practice?.zeroCd ? 0 : s.cost} MP`)}`}</small>
          <p>${statText(tr(l, sk.desc))}</p>
        </div></section>`
      })
      .join('')}</div>`
}

// Keep the three fresh-cast times live while the sheet is open. Recasts
// and random refunds change the active wheel, not these baseline times.
export function bindSkills(root: HTMLElement, free = false) {
  const stats = bindStats(root)
  const slots = ([0, 1, 2] as const).map(slot => ({
    slot, node: root.querySelector<HTMLElement>(`[data-skill-cd="${slot}"]`)!, last: NaN,
  }))
  return (u: Unit) => {
    stats(u.stats)
    for (const cell of slots) {
      const { slot } = cell
      const seconds = free ? PRACTICE_CD : skillCooldown(u, slot, heroes[u.hero!].skills[slot].cd)
      if (seconds === cell.last) continue
      cell.last = seconds
      label(cell.node, Number(seconds.toFixed(2)) + 's')
    }
  }
}

export function scoreboard(b: Bridge) {
  const f = b.frame(),
    l = b.lang
  const ready = tx(l, '大招就緒', 'Ultimate ready', '大招就绪')
  const kit = b.practice
    ? '<aside></aside>'
    : `<div class="mh-score-kit"><aside></aside><span class="mh-score-awards" role="group" aria-label="${tx(l, '即時評分', 'Live rating', '实时评分')}"></span></div>`
  const enemy = 1 - b.team
  const balance = (stat: 'earned' | 'kills', glyph: 'coin' | 'sword', title: string) =>
    `<div class="mh-balance" role="group" aria-label="${title}">
      <span class="mh-side-${b.team}" data-${stat}="${b.team}"></span>
      <i aria-hidden="true" data-balance="${stat}"></i>${icon(glyph, 16)}
      <span class="mh-side-${enemy}" data-${stat}="${enemy}"></span>
    </div>`
  return `<div class="mh-board" style="--ally:var(--ui-${b.team ? 'red' : 'blue'});--enemy:var(--ui-${b.team ? 'blue' : 'red'})">
    <header class="mh-totals">
      <strong>${tx(l, '我方', 'Allies')}</strong>
      ${balance('kills', 'sword', tx(l, '擊殺', 'Kills', '击杀'))}
      ${balance('earned', 'coin', tx(l, '經濟', 'Gold', '经济'))}
      <strong>${tx(l, '敵方', 'Enemies', '敌方')}</strong>
    </header>
    ${[b.team, enemy]
      .map((team) => {
        return `<section class="mh-side-${team}">
      <b class="mh-team-heading">${team === b.team ? tx(l, '我方', 'Allies') : tx(l, '敵方', 'Enemies', '敌方')}</b>
      ${f.roster
        .filter((u) => u.team === team)
        .map(
          (u) => `
        <div class="mh-player ${u.id === b.id ? 'mh-self' : ''}" data-player="${Number(u.id)}">
          <div>${portrait(b, u)}<small></small>${
            team === b.team
              ? `<em data-ult-ready role="img" aria-label="${ready}" title="${ready}"${u.cd[2] <= 0 ? '' : ' hidden'}></em>`
              : ''
          }</div>
          <div>
            <div class="mh-identity"><bdi id="mh-name-${Number(u.id)}">${displayName(b, u)}</bdi>${bountyBadge}</div>
            <small>${u.dummy ? u.stats.hp + ' HP' : f.mode === 'classic' ? tr(l, lanes[u.lane]) : tr(l, heroes[u.hero!].name)}${u.bot ? ' · AI' : ''}</small>
          </div>
          <div><strong></strong><small>${icon('coin', 14)}<span data-player-gold></span></small></div>
          ${kit}
          ${f.mode === 'aram' ? `<button class="ma-loadout" aria-expanded="false" aria-controls="ma-bonuses" aria-describedby="mh-name-${Number(u.id)}"></button>` : ''}
        </div>`,
        )
        .join('')}
    </section>`
      })
      .join('')}</div>${f.mode === 'aram' ? '<div id="ma-bonuses" hidden><bdi></bdi><span></span></div>' : ''}`
}

function bindAwards(row: HTMLElement, lang: Lang) {
  const slot = row.querySelector<HTMLElement>('.mh-score-awards')
  if (!slot) return
  let previous: Award | undefined
  return (award?: Award) => {
    if (
      award?.rating === previous?.rating &&
      award?.medal === previous?.medal &&
      award?.winner === previous?.winner &&
      award?.medals[0] === previous?.medals[0] &&
      award?.medals[1] === previous?.medals[1]
    )
      return
    previous = award && { ...award, medals: award.medals.slice(0, 2) }
    slot.innerHTML = previous ? awardBadges(lang, previous, 'tiny') : ''
  }
}

/** Resolve stable slots once when opening a board. A rematch binds a fresh roster. */
export function bindScores(panel: HTMLElement, b: Bridge) {
  const meter = (stat: 'earned' | 'kills') => {
    const bar = panel.querySelector<HTMLElement>(`[data-balance="${stat}"]`)!
    let left = -1,
      right = -1
    return (blue: number, red: number) => {
      const a = b.team === 0 ? blue : red
      const other = b.team === 0 ? red : blue
      if (a === left && other === right) return
      left = a
      right = other
      bar.classList.toggle('mh-empty', !left && !right)
      bar.style.setProperty('--share', ((left / (left + right || 1)) * 100).toFixed(2) + '%')
    }
  }
  const kills = meter('kills')
  const goldSplit = meter('earned')
  // A phone has no hover. Keep one public loadout pinned while the ten rows
  // continue updating and scrolling independently of the caption.
  const details = b.mode === 'aram' ? panel.querySelector<HTMLElement>('#ma-bonuses') : null
  const caption = details?.querySelector('span')
  let selected: HTMLButtonElement | undefined
  let previousCaption: string | undefined
  const paintCaption = () => {
    if (!selected || !caption || selected.title === previousCaption) return
    previousCaption = selected.title
    caption.innerHTML = statText(previousCaption)
  }
  const headers = [0, 1].map((team) => ({
    kills: panel.querySelector<HTMLElement>(`[data-kills="${team}"]`)!,
    earned: panel.querySelector<HTMLElement>(`[data-earned="${team}"]`)!,
  }))
  const rows = new Map(
    b.frame().roster.map((u) => {
      const row = panel.querySelector<HTMLElement>(`[data-player="${Number(u.id)}"]`)!
      const growth = row.querySelector<HTMLButtonElement>('.ma-loadout')
      if (growth && details && caption) {
        growth.addEventListener('click', () => {
          selected?.setAttribute('aria-expanded', 'false')
          selected = selected === growth ? undefined : growth
          details.hidden = !selected
          if (selected) {
            selected.setAttribute('aria-expanded', 'true')
            details.querySelector('bdi')!.textContent = row.querySelector('bdi')!.textContent
            paintCaption()
          }
        })
      }
      return [
        u.id,
        {
          row,
          ready: row.querySelector<HTMLElement>('[data-ult-ready]'),
          level: row.querySelector('small')!,
          kdaText: row.querySelector('strong')!,
          gold: row.querySelector<HTMLElement>('[data-player-gold]')!,
          bounty: bindBounty(row, b.lang),
          awards: bindAwards(row, b.lang),
          gear: row.querySelector('aside')!,
          growth,
        },
      ]
    }),
  )
  return (f: Frame) => {
    const awards = b.practice ? undefined : ratings(f)
    let blue = 0,
      red = 0
    for (const u of f.roster) {
      if (u.team === 0) blue += u.score.earned
      else if (u.team === 1) red += u.score.earned
      const nodes = rows.get(u.id)
      if (!nodes) continue
      const { row, ready, level, kdaText, gold, gear } = nodes
      const dead = u.hp <= 0 && u.deadUntil > f.time
      row.classList.toggle('mh-dead', dead)
      if (ready) {
        const hidden = !(u.team === b.team && u.cd[2] <= 0)
        if (ready.hidden !== hidden) ready.hidden = hidden
      }
      label(level, dead ? Math.ceil(u.deadUntil - f.time) + 's' : u.level)
      label(kdaText, kda(u))
      label(gold, Math.floor(u.score.earned))
      nodes.bounty(u)
      nodes.awards?.(awards?.get(u.id))
      if (nodes.growth) paintLoadout(nodes.growth, u, b.lang)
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
    paintCaption()
    label(headers[0].kills, f.kills[0])
    label(headers[1].kills, f.kills[1])
    label(headers[0].earned, Math.floor(blue))
    label(headers[1].earned, Math.floor(red))
    kills(f.kills[0], f.kills[1])
    goldSplit(Math.floor(blue), Math.floor(red))
  }
}
