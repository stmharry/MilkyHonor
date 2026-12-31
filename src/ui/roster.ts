import { tr, tx } from '../i18n.ts'
import { prefs } from '../prefs.ts'
import { heroes } from '../sim/heroes.ts'
import { HERO_IDS, LANES, type HeroId, type Lane, type Lang } from '../sim/types.ts'
import { promptBox, skills } from './dialog.ts'
import { icon } from './icons.ts'
import { lanes, portrait, roles } from './words.ts'
import './roster.css'
import './prestige/heroes.css'

export type Filter = Lane | 'all'

export function laneFilters(l: Lang, filter: Filter) {
  const all = ['all', ...LANES] as const
  return (
    '<nav class="roster-filters ui-segmented">' +
    all
      .map(
        (id) =>
          `<button data-filter="${id}" aria-pressed="${id === filter}">${id === 'all' ? tx(l, '全部', 'All', '全部') : icon(id, 18) + tr(l, lanes[id])}</button>`,
      )
      .join('') +
    '</nav>'
  )
}

function filteredHeroes(filter: Filter) {
  return HERO_IDS.filter((id) => filter === 'all' || heroes[id].lanes.includes(filter))
}

function heroCard(l: Lang, id: HeroId, selected: HeroId | undefined, flag = '') {
  const h = heroes[id],
    label = tr(l, h.name)
  return `<button data-card="${id}" title="${label} · ${tr(l, roles[h.role])}" aria-pressed="${selected === id}" style="--aura:${h.color}" ${flag ? 'disabled' : ''}>
      <span><img draggable="false" src="${portrait(id)}" alt="">${icon(h.lanes[0], 19)}${flag ? `<i>${flag}</i>` : ''}</span>
      <strong>${label}</strong></button>`
}

export function heroGrid(
  l: Lang,
  selected: HeroId | undefined,
  filter: Filter,
  banned: readonly HeroId[] = [],
  picked: readonly HeroId[] = [],
  reserved: readonly HeroId[] = [],
) {
  return (
    '<div class="roster-grid">' +
    filteredHeroes(filter)
      .map((id) => {
        const flag = banned.includes(id)
          ? tx(l, '禁用', 'Banned')
          : picked.includes(id)
            ? tx(l, '已選', 'Picked', '已选')
            : reserved.includes(id)
              ? tx(l, '遊走保留', 'Roam only', '游走保留')
              : ''
        return heroCard(l, id, selected, flag)
      })
      .join('') +
    '</div>'
  )
}

/** A fresh pick returns the player directly to their full-size animated model. */
export function roster(pick: (id: HeroId, lane?: Lane) => void) {
  const l = prefs.lang
  const skillLabel = tx(l, '技能', 'Skills')
  let filter: Filter = 'all'
  const panel = promptBox(
    tx(l, '奶氏家族', 'Milky family', '奶氏家族') + ' · ' + HERO_IDS.length,
    laneFilters(l, filter) + '<div class="roster-grid"></div>',
    'family',
  )
  const page = panel.querySelector('section')!
  const grid = page.querySelector('.roster-grid')!
  function draw() {
    grid.innerHTML = filteredHeroes(filter)
      .map((id) => `<div class="roster-entry">
        ${heroCard(l, id, prefs.hero)}
        <button type="button" class="ui-btn ui-btn--ghost" data-roster-skills="${id}" aria-haspopup="dialog"
          aria-label="${tr(l, heroes[id].name)} · ${skillLabel}">${icon('info', 18)}${skillLabel}</button>
      </div>`)
      .join('')
    page.scrollTop = 0
  }
  panel.addEventListener('click', (e) => {
    const button = e.target instanceof Element ? e.target.closest('button') : null
    if (!button) return
    if (button.dataset.filter) {
      filter = button.dataset.filter as Filter
      for (const option of page.querySelectorAll('[data-filter]'))
        option.setAttribute('aria-pressed', String(option === button))
      draw()
    } else if (button.dataset.rosterSkills) {
      skills(button.dataset.rosterSkills as HeroId, button)
    } else if (button.dataset.card) {
      panel.close()
      pick(button.dataset.card as HeroId, filter === 'all' ? undefined : filter)
    }
  })
  draw()
}
