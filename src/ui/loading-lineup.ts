import type { MasteryLevel } from '../career.ts'
import { tr, tx } from '../i18n.ts'
import { heroes } from '../sim/heroes.ts'
import type { Frame, Lang, Unit } from '../sim/types.ts'
import { escapeText as esc } from './hud/markup.ts'
import { masteryCrest } from './mastery.ts'
import { portrait } from './words.ts'
import './loading-lineup.css'

export function loadingLineup(
  cover: HTMLElement,
  lang: Lang,
  frame: Frame,
  me: number,
  levels: ReadonlyMap<number, MasteryLevel>,
): () => void {
  // The public scoreboard includes opponents who haven't entered vision yet.
  const team = frame.roster.find((u) => u.id === me)?.team ?? 0
  function seat(u: Unit) {
    if (!u.hero || u.dummy) return ''
    const names = heroes[u.hero].name
    const hero = esc(tr(lang, names))
    const name = !u.name || u.name === names[0] ? hero : esc(u.name)
    const level = levels.get(u.id)
    const badge = u.bot ? '<span class="lineup-ai">AI</span>' : level ? masteryCrest(lang, level) : ''
    return `<div data-loading-seat="${u.id}"${u.id === me ? ' aria-current="true"' : ''}>
      <span class="lineup-face"><img src="${esc(portrait(u.hero))}" alt="${hero}" draggable="false" decoding="async">${badge}</span>
      <bdi title="${name}">${name}</bdi>
    </div>`
  }
  function side(ally: boolean) {
    const label = ally ? tx(lang, '我方', 'Allies') : tx(lang, '敵方', 'Enemies', '敌方')
    const players = frame.roster.filter((u) => (u.team === team) === ally)
    return `<section><h2>${label}</h2>${players.map(seat).join('')}</section>`
  }

  const root = cover.ownerDocument.createElement('div')
  root.dataset.loadingLineup = frame.mode
  root.innerHTML = side(true) + side(false)
  cover.querySelector('[data-loading-lineup]')?.remove()
  cover.dataset.hasLineup = ''
  cover.insertBefore(root, cover.querySelector('#loading-progress'))
  return () => {
    if (root.parentNode !== cover) return
    root.remove()
    delete cover.dataset.hasLineup
  }
}
