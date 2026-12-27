import { tr, tx } from '../../i18n.ts'
import { itemList, type Item } from '../../sim/items/catalog.ts'
import type { Lang, Words } from '../../sim/types.ts'

// The order in this table is also the D-pad order. No icon fonts or
// external references are needed on the offline match screen.
const marks = {
  vamp: [
    '#ff6479',
    ['吸血／技能吸血', 'Lifesteal / spell vamp', '吸血／技能吸血'],
    '<path d="M12 1C10 6 4 10 4 15a8 8 0 0 0 16 0c0-5-6-9-8-14Z"/><path fill="#7b173b" d="m6 14 2-1 2 6 2-5 3-1 1 5 2-6 1 3q-2 7-7 7-5 0-6-8Z"/><path d="m7 13 4 1-1 6Zm10 0-4 1 1 6Z" fill="#fff7df"/>',
  ],
  ad: [
    '#ffd6a0',
    ['物攻', 'Attack damage', '物攻'],
    '<path d="m8 13 10-11 4-1-1 5-10 10Z"/><path fill="#c77255" d="m10 14 11-12-1 4-9 10Z"/><path fill="#ffb747" d="m5 11 8 8-2 1-3-2-4 5-3-3 5-5-2-2Z"/>',
  ],
  as: [
    '#ffdc59',
    ['攻速', 'Attack speed', '攻速'],
    '<path d="M14 1H9L4 13h6L7 23l13-14h-8Z"/><path fill="#fff9c4" d="m12 9 2-8H9L6 9Z"/><path d="m17 3 5-1-3 5h-3ZM2 16h5l-4 4Z"/>',
  ],
  crit: [
    '#ffa25d',
    ['暴擊', 'Critical chance', '暴击'],
    '<path d="m13 0 2 8 7-4-4 7 6 3-8 1 3 8-7-6-6 6 1-8-7 1 6-5-5-6 8 3Z"/><path fill="#fff5aa" d="m12 6 1 5 5 2-6 1-2 4-1-6-2-2 4 1Z"/>',
  ],
  ap: [
    '#d0a0ff',
    ['法強', 'Ability power', '法强'],
    '<circle cx="12" cy="10" r="8"/><path fill="#64399a" d="m12 3 5 7-5 7-5-7Z"/><path fill="#fff5ff" d="m12 4 1 5 3 1-3 1-1 4-1-4-3-1 3-1Z"/><path d="M2 12q10 14 20 0l-2 6-6 2 1 3H9l1-3-6-2Z"/>',
  ],
  haste: [
    '#ffd58d',
    ['技能急速', 'Skill haste', '技能急速'],
    '<path d="M4 2h16v3H4Zm0 17h16v3H4Z"/><path fill="none" stroke="currentColor" stroke-width="2" d="M6 4Q6 10 12 12Q18 14 18 20M18 4Q18 10 12 12Q6 14 6 20"/><path fill="#fff2b9" d="M8 7h8l-4 5ZM7 19l5-4 5 4Z"/>',
  ],
  hp: [
    '#ff8c9a',
    ['生命', 'Max health', '生命'],
    '<path d="M12 22 3 13C-4 5 6-2 12 6c6-8 16-1 9 7Z"/><path fill="#fff8e9" d="M10.5 8h3v3H17v3h-3.5v3h-3v-3H7v-3h3.5Z"/>',
  ],
  armor: [
    '#80ccff',
    ['護甲', 'Armor', '护甲'],
    '<path d="M12 1q4 3 10 3l-1 9q-1 6-9 10-8-4-9-10L2 4q6 0 10-3Z"/><path fill="#30598e" d="M12 4v15q6-3 6-7l1-5q-5-1-7-3Z"/><path fill="#cbf5ff" d="M6 7q3 0 6-3l-2 4-3 6Z"/>',
  ],
  mr: [
    '#c7b2ff',
    ['魔防', 'Magic resist', '魔防'],
    '<path d="m12 1 9 5-2 10-7 7-7-7L3 6Z"/><path fill="#534796" d="m12 4 6 4-1 6-5 6-5-6-1-6Z"/><path fill="#fff9e1" d="m12 5 1 5 4 1-4 2-1 5-1-5-4-2 4-1Z"/>',
  ],
  speed: [
    '#76edc3',
    ['移速', 'Move speed', '移速'],
    '<path d="M10 4h8l-1 9q6 2 6 6H6l4-8Z"/><path fill="#dffff5" d="M2 2q9 1 12 7l-2 4-7-1 4-2Q4 9 2 6l6 1Q3 6 2 2ZM4 20h19v2H3Z"/>',
  ],
} satisfies Record<string, [string, Words, string]>

export type Attribute = keyof typeof marks
export const attributes = Object.keys(marks) as Attribute[]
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
  return tr(lang, marks[attr][1])
}
function svg(a: Attribute) {
  return (
    '<svg viewBox="0 0 24 24" aria-hidden="true" width="23" height="23" fill="currentColor" style="color:' +
    marks[a][0] +
    '">' +
    marks[a][2] +
    '</svg>'
  )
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
    attributes.map((a) => filter(a, attrLabel(l, a), svg(a))).join('') +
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
  return (
    '<em class="mh-stat" title="' +
    name +
    '" aria-label="' +
    name +
    ' ' +
    stat(item, a) +
    '">' +
    svg(a) +
    stat(item, a) +
    '</em>'
  )
}
