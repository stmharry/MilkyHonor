import { tr, tx } from '../../i18n.ts'
import { VAMP_CAP } from '../../sim/items/vamp.ts'
import type { Lang, Stats, Words } from '../../sim/types.ts'
import { statIcon, statTone } from '../stat-icons.ts'
import { attrLabel } from './attributes.ts'
import { escapeText, label } from './markup.ts'

const core = ['ad', 'ap', 'armor', 'mr', 'interval', 'crit', 'haste', 'speed'] as const
const secondary = [
  'lifesteal',
  'spellVamp',
  'penetration',
  'percentPen',
  'magicPen',
  'percentMagicPen',
  'tenacity',
  'hp',
] as const
const shopExtras = ['mp', 'critDamage', 'flatCdr'] as const
type Core = (typeof core)[number]
type Key = Core | (typeof secondary)[number] | (typeof shopExtras)[number]
type Layout = 'info' | 'mini' | 'shop'

const names: Record<Key, Words> = {
  ad: ['物攻', 'AD', '物攻'],
  ap: ['法強', 'AP', '法强'],
  armor: ['護甲', 'Armor', '护甲'],
  mr: ['魔防', 'MR', '魔防'],
  interval: ['攻速', 'AS', '攻速'],
  crit: ['暴擊', 'Crit', '暴击'],
  haste: ['技能急速', 'Skill Haste', '技能急速'],
  speed: ['移速', 'MS', '移速'],
  lifesteal: ['普攻吸血', 'Lifesteal', '普攻吸血'],
  spellVamp: ['技能吸血', 'Spell vamp', '技能吸血'],
  penetration: ['物穿', 'Armor pen', '物穿'],
  percentPen: ['物穿', 'Armor pen', '物穿'],
  magicPen: ['法穿', 'Magic pen', '法穿'],
  percentMagicPen: ['法穿', 'Magic pen', '法穿'],
  tenacity: ['韌性', 'Tenacity', '韧性'],
  hp: ['最大生命', 'Max HP', '最大生命'],
  mp: ['最大法力', 'Max MP', '最大法力'],
  critDamage: ['暴擊傷害', 'Crit dmg', '暴击伤害'],
  flatCdr: ['Q/E 冷卻', 'Q/E CD', 'Q/E 冷却'],
}

function isCore(key: Key): key is Core {
  return (core as readonly Key[]).includes(key)
}

const percentage = new Set<Key>([
  'crit',
  'critDamage',
  'lifesteal',
  'spellVamp',
  'percentPen',
  'percentMagicPen',
  'tenacity',
])

// Stats.interval is seconds per attack. The sheet and the preview both
// report attacks per second, never an interval reduction or a gear bonus.
function amount(key: Key, n: number, showCdr = false) {
  if (key === 'haste') {
    const points = Math.round(n)
    if (!showCdr) return String(points)
    const percent = Math.round((100 * points) / (100 + points))
    return `${points} (${percent === 100 ? '>99' : percent}%)`
  }
  if (key === 'flatCdr') return n.toFixed(1) + 's'
  // A capped or converted bonus may be smaller than one display increment.
  if (percentage.has(key)) return n > 0 && n < 0.0005 ? '<0.1%' : Math.round(n * 1000) / 10 + '%'
  if (key === 'interval' || key === 'speed') return n > 0 && n < 0.005 ? '<0.01' : n.toFixed(2)
  return n > 0 && n < 0.05 ? '<0.1' : String(Math.round(n * 10) / 10)
}

function cell(l: Lang, key: Key, layout: Layout) {
  const tone = key === 'flatCdr' ? 'haste' : statTone(key)
  const main = isCore(key)
  const name = tr(l, names[key])
  const title =
    main && key !== 'haste'
      ? key === 'interval'
        ? tx(l, '每秒攻擊次數', 'Attacks per second', '每秒攻击次数')
        : attrLabel(l, key)
      : name
  const cap = layout === 'info' && tone === 'vamp' ? ' / ' + amount(key, VAMP_CAP) : ''
  const heading = statIcon(tone) + `<span class="mh-stat-name">${escapeText(name)}</span>`
  return `<div class="mh-live-cell" data-stat="${tone}" data-live-stat="${key}" title="${escapeText(title)}"${main ? '' : ' hidden'}>
    ${layout === 'shop' ? `<span class="mh-stat-heading">${heading}</span>` : heading}
    <span class="mh-stat-value"></span>${cap}
    ${layout === 'shop' ? '<span class="mh-stat-delta" hidden></span>' : ''}
  </div>`
}

function flatBadge(l: Lang) {
  const title = tx(
    l,
    '技能急速後的固定冷卻縮減',
    'Flat cooldown reduction after Skill Haste',
    '技能急速后的固定冷却缩减',
  )
  return `<div class="mh-live-cell mh-stat-value" data-stat="haste" data-flat-cdr title="${title}" hidden></div>`
}

export function liveStats(l: Lang, layout: Layout) {
  const title =
    layout === 'shop'
      ? tx(l, '目前屬性與購買後變化', 'Current stats and net change on purchase', '当前属性与购买后变化')
      : tx(l, '英雄屬性', 'Hero stats', '英雄属性')
  const row = (keys: readonly Key[]) => keys.map((key) => cell(l, key, layout)).join('')
  const body =
    layout === 'shop'
      ? row(core) + row(secondary) + row(shopExtras)
      : `<div class="mh-stat-grid">${row(core)}</div>` +
        (layout === 'info' ? `<div class="mh-stat-extra">${flatBadge(l)}${row(secondary)}</div>` : '')
  return `<div class="mh-${layout}-stats" role="group" aria-label="${title}">${body}</div>`
}

// Hold references only while this view is mounted. Replacing even one row
// would interrupt a native scroll or leave a pointer over the wrong target.
export function bindStats(root: HTMLElement) {
  // Only Skills shows the percentage and the separate post-Haste reduction.
  const flat = root.querySelector<HTMLElement>('[data-flat-cdr]')
  let lastFlat = NaN
  const cells = Array.from(root.querySelectorAll<HTMLElement>('[data-live-stat]'), (node) => {
    const key = node.dataset.liveStat as Key
    return {
      node,
      key,
      main: isCore(key),
      value: node.querySelector<HTMLElement>('.mh-stat-value')!,
      pill: node.querySelector<HTMLElement>('.mh-stat-delta'),
      last: NaN,
      change: 0,
    }
  })
  return (stats: Stats, delta?: Partial<Stats>) => {
    if (flat && lastFlat !== stats.flatCdr) {
      lastFlat = stats.flatCdr
      const active = lastFlat > 0
      if (flat.hidden === active) flat.hidden = !active
      if (active) label(flat, `−${lastFlat.toFixed(1)}s Q/E`)
    }
    for (const cell of cells) {
      const { node, key, value, pill } = cell
      const current = stats[key]
      const change = delta?.[key] ?? 0
      if (cell.last === current && cell.change === change) continue
      cell.last = current
      cell.change = change
      const hide = !cell.main && !current && !change
      if (hide !== node.hidden) node.hidden = hide
      if (!hide) {
        const prefix = key === 'flatCdr' && current ? '−' : ''
        label(value, prefix + amount(key, key === 'interval' ? 1 / current : current, !!flat))
      }
      if (pill) {
        pill.hidden = !change
        if (change) {
          pill.classList.toggle('mh-loss', change < 0)
          // A larger flat reduction is beneficial but shortens the timer.
          const increase = key === 'flatCdr' ? change < 0 : change > 0
          label(pill, (increase ? '+' : '−') + amount(key, Math.abs(change)))
        }
      }
    }
  }
}
