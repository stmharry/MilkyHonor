import { tr, tx } from '../i18n.ts'
import { augments, capName, type Augment } from '../sim/augments.ts'
import { tapBonus } from '../sim/bridge-stats.ts'
import type { Lang, Unit } from '../sim/types.ts'
import { extraSigils } from './bridge-sigils.ts'

// A single path per sigil keeps the same artwork legible on the stat rows.
const sigils: Record<Augment, string> = {
  ...extraSigils,
  goose: 'M21 6h-4a3 3 0 1 0-5 2q4 6-4 5L3 10q0 10 9 10 8 0 6-8l-1-6M5 16l5 1M15 5h.1',
  thorn: 'M4 5l8-3 8 3v7q-1 6-8 10-7-4-8-10zM12 17V8l-4 4m4-4 4 4M2 3l3 4m17-4-3 4',
  frost:
    'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11l3-2-1-4M20 13l-3 2 1 4M4 13l3 2-1 4M20 11l-3-2 1-4',
  fountain: 'M12 2Q0 15 9 20a7 7 0 0 0 10-6Q19 11 12 2ZM9 14q0 3 3 3M2 6l3 3m17-3-2 3',
  shredder: 'M3 3l7 2 9 10-4 4L5 9zM12 21l9-9m-4 5 5 5M14 3v4m4 0 3-3',
  drift: 'M3 4h15l-6 6h8l-12 11 3-8H4l5-5H2m1 9h3M2 21h3',
  cheer: 'M3 10h5l10-6v14L8 14H3zM7 14l2 6h4l-3-5M21 8v6',
  colossus: 'M6 6h12v12H6zM3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M9 10h.2m5.6 0h.2m-6 4h6',
  micro: 'M3 8l5-5M3 3l5 5m13 0-5-5m5 0-5 5M3 16l5 5m-5 0 5-5m13 0-5 5m5 0-5-5M10 10h4v4h-4z',
  bomber: 'M10 7q-5 1-6 9 0 6 7 6t7-6q-1-7-6-9Zm2 0 1-4 3-1m2 4 3-2m-2 4 3 1M8 16l2-3 1 3 2-2',
  surge: 'M12 1l2 7 7-4-4 7 6 3-8 1-1 7-4-6-8 4 5-8-5-5 8 2z',
  overdrive: 'M4 13l8-10 8 10-8-5zM4 21l8-10 8 10-8-5z',
  chain: 'M3 6h6v6H3zM15 12h6v6h-6zM9 9h5l-4 6h5M6 2V1m12 21v1',
  barrier: 'M12 2 3 5v6q0 6 9 11 9-5 9-11V5zM8 12h8m-4-4v8',
  last: 'M12 21 4 13Q-2 3 8 4l4 4 4-4q10-1 4 9zM3 12h6l2-3 2 7 2-4h6',
  tempo: 'M2 17l5-6-5-6m7 12 5-6-5-6m7 12 5-6-5-6',
  hatter: 'M3 18q9 4 18 0M7 17 4 5q8-3 16 0l-3 12M7 13h10M12 6v5M10 8h4',
  blood: 'M20 16A10 10 0 0 1 8 3a10 10 0 1 0 12 13ZM16 3q-6 7 0 8 6-1 0-8Z',
  reload: 'M4 8a9 9 0 1 1 0 8M4 3v6h6M14 7l-4 6h5l-3 4',
  phantom: 'M4 4h4l8 9-3 3-9-8zM10 19l9-9m-4 5 6 6M11 3l8 8M3 12l8 8',
  comet: 'M12 10l9-8-4 12M4 9l8-6M2 15l6-6a7 7 0 1 1-6 6Zm4 1 3 2 2-4',
  refill: 'M4 8h12l-1 12H5zM16 10q8 0 3 5l-3 1M8 5V2m4 3V2M7 14h6m-3-3v6',
  bunker: 'M4 4h16v16H4zM8 12a4 4 0 1 1 8 0 4 4 0 0 1-8 0ZM12 8V6m0 12v-2M6 12h2m8 0h2',
}

export function sigil(id: Augment) {
  return `<svg class="ma-sigil" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${sigils[id]}"/></svg>`
}

export function capIcon() {
  return `<svg viewBox="0 0 40 40" class="ma-cappa" aria-hidden="true">
    <path fill="#472f57" stroke="#ffdb85" stroke-width="2" d="M8 8Q20 1 32 8l-3 20H11Z"/>
    <path fill="#8d61bc" d="M10 8q11-5 19-1l-4 16H13z"/>
    <path fill="#ffd368" d="M10 20q10 3 20 0l-1 7H11Z"/>
    <ellipse cx="20" cy="29" rx="18" ry="6" fill="#37223c" stroke="#ffdb85" stroke-width="2"/>
    <path fill="#55f3c0" d="m20 18 5 6-5 6-5-6z"/><path fill="#fff9ca" d="m29 1 2 5 6 2-6 2-2 5-2-5-6-2 6-2z"/>
    <path stroke="#caa3fe" stroke-linecap="round" stroke-width="2.2" d="m14 10 1 6"/></svg>`
}

// These public values can change the bonus without changing the stack count.
function bonusInput(id: Augment, u: Unit) {
  switch (id) {
    case 'slap':
    case 'siege':
    case 'symphony':
      return u.adaptiveStat === 'ad' ? 0.6 : 1
    case 'mindMatter':
      return u.stats.mp
    case 'duality':
      return u.dualityAttacks ?? 0
    case 'tapDancer':
      return tapBonus(u, u.stats) * 100
    case 'conduit':
      return 12 + 2 * u.level + 0.07 * u.stats.ap
    default:
      return 0
  }
}

// Use the direct gain for a stack, leaving mixed gains like Curse neutral.
function stackStat(id: Augment, count: number, value: number) {
  switch (id) {
    case 'slap':
    case 'siege':
    case 'symphony':
      return value === 1 ? 'ap' : 'ad'
    case 'duality':
      return value === 0 ? 'ad' : value === count ? 'ap' : undefined
    case 'deft':
      return 'as'
    case 'tankEngine':
    case 'vitality':
      return 'hp'
    case 'mindMatter':
      return 'mp'
    case 'evil':
    case 'conduit':
      return 'ap'
    case 'siphon':
      return 'crit'
    case 'scoped':
      return 'ad'
    case 'tapDancer':
      return 'ms'
    case 'windup':
      return 'haste'
  }
}

function bonus(id: Augment, n: number, value: number, l: Lang) {
  const stat = (amount: number, label: string, suffix = '') => {
    const gain = '+' + Number(amount.toFixed(2)) + suffix
    return l === 'en' ? gain + ' ' + label : label + ' ' + gain
  }
  const ad = (amount: number) => stat(amount, tx(l, '物攻', 'AD'))
  const ap = (amount: number) => stat(amount, tx(l, '法強', 'AP', '法强'))
  const hp = (amount: number) => stat(amount, tx(l, '生命', 'HP'))
  const speed = (percent: number) => stat(percent, tx(l, '攻速', 'attack speed'), '%')
  const force = (amount: number) => (value === 1 ? ap(amount) : ad(amount * value))
  switch (id) {
    case 'slap':
    case 'siege':
      return force(12 * n)
    case 'deft':
      return speed(6 * n)
    case 'tankEngine':
      return hp(45 * n) + ' · ' + stat(Math.min(30, 1.5 * n), tx(l, '體型', 'size', '体型'), '%')
    case 'mindMatter':
      return stat(15 * n, tx(l, '法力', 'MP')) + ' · ' + hp(value * 0.06)
    case 'evil':
      return ap(3 * n)
    case 'windup':
      return stat(2 * n, tx(l, '技能急速', 'Skill Haste'))
    case 'duality':
      return ad(6 * (n - value)) + ' · ' + ap(10 * value)
    case 'siphon':
      return stat(2 * n, tx(l, '暴擊傷害', 'crit damage', '暴击伤害'), '%')
    case 'scoped':
      return ad(4 * n)
    case 'vitality':
      return hp(90 * n)
    case 'tapDancer':
      return stat(12 * n, tx(l, '移速', 'move speed')) + ' · ' + speed(value)
    case 'symphony':
      return (
        speed(4 * n) +
        ' · ' +
        force(5 * n) +
        (n === 12 ? tx(l, ' · 全能吸血 +12% · 射程 +1', ' · +12% omnivamp · +1 range') : '')
      )
    case 'curse':
      return ad(2 * n) + ' · ' + ap(3 * n) + ' · ' + hp(18 * n)
    case 'conduit': {
      const damage = Number((n * value).toFixed(2))
      const refund = Number((n * 0.12).toFixed(2))
      return tx(
        l,
        `每秒 ${damage} 魔法傷害 · Q/E 冷卻 −${refund} 秒`,
        `${damage} magic damage/s · Q/E −${refund}s`,
        `每秒 ${damage} 魔法伤害 · Q/E 冷却 −${refund} 秒`,
      )
    }
    default:
      return ''
  }
}

function badge(node: HTMLElement, id: Augment) {
  const icon = node.ownerDocument.createElement('span')
  icon.setAttribute('role', 'img')
  icon.dataset.card = id
  icon.dataset.rank = augments[id].rank
  icon.innerHTML = sigil(id)
  const counter = node.ownerDocument.createElement('b')
  counter.className = 'ma-stack'
  return { id, icon, counter, count: -1, value: 0, caption: '' }
}

type Row = {
  cards: ReturnType<typeof badge>[]
  caps?: HTMLElement
  hats?: number
  lang?: Lang
}
const rows = new WeakMap<HTMLElement, Row>()

function describe(node: HTMLElement, text: string) {
  node.title = text
  node.setAttribute('aria-label', text)
}

function paint(node: HTMLElement | null, u: Unit, l: Lang, live: boolean) {
  if (!node) return
  const ids = u.augments
  let row = rows.get(node)
  if (!ids) {
    if (row) {
      rows.delete(node)
      node.replaceChildren()
      delete node.dataset.kit
      describe(node, '')
    }
    return
  }
  // Only a change of cards rebuilds the row. A temporary stack can expire
  // and reappear in its original order without replacing a neighbor's sigil.
  if (!row || row.cards.length !== ids.length || row.cards.some((card, i) => card.id !== ids[i])) {
    node.replaceChildren()
    row = { cards: ids.map((id) => badge(node, id)) }
    rows.set(node, row)
    if (!live) {
      const cap = node.ownerDocument.createElement('span')
      cap.innerHTML = capIcon()
      row.caps = node.ownerDocument.createElement('b')
      cap.append(row.caps)
      node.append(cap, ...row.cards.map((card) => card.icon))
    }
  }
  const translated = row.lang !== l
  let changed = translated
  row.lang = l
  if (row.caps && row.hats !== (u.hats ?? 0)) {
    row.hats = u.hats ?? 0
    row.caps.textContent = '×' + row.hats
    node.dataset.kit = row.hats + '|' + ids.join()
    changed = true
  }
  let visible = 0
  for (const card of row.cards) {
    const { id, icon, counter } = card
    const count = u.augmentStacks?.[id] ?? 0
    const value = count > 0 ? bonusInput(id, u) : 0
    if (translated || count !== card.count || value !== card.value) {
      const gain = count > 0 ? bonus(id, count, value, l) : ''
      const name = tr(l, augments[id].name)
      if (gain) {
        const stat = stackStat(id, count, value)
        if (counter.dataset.stat !== stat) {
          if (stat) counter.dataset.stat = stat
          else delete counter.dataset.stat
        }
      }
      if (gain && count !== card.count) {
        const text = '×' + count
        if (!live && counter.textContent?.length !== text.length) {
          counter.style.setProperty('--count-scale', String(Math.min(1, 2.8 / text.length)))
        }
        counter.textContent = text
        if (card.count <= 0) {
          icon.append(counter)
          if (live) node.insertBefore(icon, node.children[visible] ?? null)
        }
      } else if (!gain && card.count > 0) {
        counter.remove()
        if (live) icon.remove()
      }
      card.count = count
      card.value = value
      card.caption = gain ? `${name} ×${count} · ${gain}` : live ? '' : name
      describe(icon, card.caption + ' · ' + tr(l, augments[id].desc))
      changed = true
    }
    if (card.caption) visible++
  }
  if (changed) {
    const captions = row.cards.map((card) => card.caption).filter(Boolean)
    if (row.caps) captions.unshift(tr(l, capName) + ' ×' + row.hats)
    describe(node, captions.join(' · '))
  }
}

export function paintLoadout(node: HTMLElement | null, u: Unit, l: Lang) {
  paint(node, u, l, false)
}

export function paintStacks(node: HTMLElement | null, u: Unit, l: Lang) {
  paint(node, u, l, true)
}
