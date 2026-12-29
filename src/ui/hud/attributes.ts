import { tr, tx } from '../../i18n.ts'
import { itemList, type Item } from '../../sim/items/catalog.ts'
import type { Lang, Words } from '../../sim/types.ts'
import { statIcon, type StatTone } from '../stat-icons.ts'

// The order in this table is also the D-pad order.
const labels = {
  vamp: ['吸血／技能吸血', 'Lifesteal / spell vamp', '吸血／技能吸血'],
  ad: ['物攻', 'Attack damage', '物攻'],
  as: ['攻速', 'Attack speed', '攻速'],
  crit: ['暴擊', 'Critical chance', '暴击'],
  ap: ['法強', 'Ability power', '法强'],
  haste: ['技能急速', 'Skill haste', '技能急速'],
  hp: ['生命', 'Max health', '生命'],
  armor: ['護甲', 'Armor', '护甲'],
  mr: ['魔防', 'Magic resist', '魔防'],
  speed: ['移速', 'Move speed', '移速'],
} satisfies Record<string, Words>

export type Attribute = keyof typeof labels
export const attributes = Object.keys(labels) as Attribute[]
const completed = itemList.filter((item) => item.group !== 'parts' && item.parts.length > 0)
export function value(item: Item, attr: Attribute) {
  const b = item.bonus
  return attr === 'vamp'
    ? Math.max(b.lifesteal ?? 0, b.spellVamp ?? 0)
    : (b[attr === 'as' ? 'attackSpeed' : attr] ?? 0)
}
export function matching(active: readonly Attribute[]) {
  const by = active.at(-1)
  const list = completed.filter((item) => active.every((a) => value(item, a) > 0))
  // Stable ties keep the familiar catalogue order.
  if (by) list.sort((a, b) => value(b, by) - value(a, by))
  return list
}
export function stat(item: Item, attr: Attribute) {
  const n = value(item, attr)
  return ['vamp', 'haste', 'crit', 'as'].includes(attr) ? '+' + Math.round(n * 100) + '%' : '+' + n
}
export function attrLabel(lang: Lang, attr: Attribute) {
  return tr(lang, labels[attr])
}
function attrTone(a: Attribute): StatTone {
  return a === 'speed' ? 'ms' : a
}
export function attributeBar(l: Lang) {
  const all = tx(l, '清除篩選', 'Clear filters', '清除筛选')
  const title = tx(l, '依裝備屬性篩選', 'Filter by item stats', '按装备属性筛选')
  const filter = (key: string, name: string, icon: string) =>
    '<button data-attr="' +
    key +
    '" title="' +
    name +
    '" aria-label="' +
    name +
    '" aria-pressed="false">' +
    icon +
    '</button>'
  return (
    '<div class="mh-attributes" role="group" aria-label="' +
    title +
    '">' +
    attributes.map((a) => filter(a, attrLabel(l, a), statIcon(attrTone(a), 23))).join('') +
    filter(
      'clear',
      all,
      '<svg viewBox="0 0 24 24" aria-hidden="true" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 5H20M7 10H14M10 15H11M16 14L22 20M16 20L22 14"/></svg>',
    ) +
    '</div>'
  )
}
export function attrTag(l: Lang, item: Item, a: Attribute) {
  const name = attrLabel(l, a)
  const tone = attrTone(a)
  const amount = stat(item, a)
  return `<em class="mh-stat" data-stat="${tone}" title="${name}" aria-label="${name} ${amount}">${statIcon(tone)}${amount}</em>`
}
