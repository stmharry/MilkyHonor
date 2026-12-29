import { tr } from '../i18n.ts'
import { itemBonusLines, type Item } from '../sim/items/catalog.ts'
import type { Lang } from '../sim/types.ts'
import { escapeText } from './hud/markup.ts'
import { statIcon, statTone } from './stat-icons.ts'
import { statText } from './stat-text.ts'

export function itemDetails(item: Item, l: Lang): string {
  const chips = itemBonusLines(item.bonus).map(
    ({ key, text }) =>
      `<span class="ui-stat-chip" data-stat="${statTone(key)}">${statIcon(statTone(key))}${escapeText(tr(l, text))}</span>`,
  )
  const effect = item.effect && tr(l, item.effect)
  return (
    (chips.length ? `<div class="ui-stat-chips">${chips.join('')}</div>` : '') +
    (effect ? `<p class="ui-item-effect">${statText(effect)}</p>` : '')
  )
}
