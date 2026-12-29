import { CAPPA_COST } from './augments.ts'
import type { Frame, Side, Stats, Unit } from './types.ts'
import { items, type Item } from './items/catalog.ts'
import { recommended } from './items/presets.ts'
import { VAMP_CAP } from './items/vamp.ts'

export { items, itemList, type Item } from './items/catalog.ts'
export { itemHit, itemHurt, itemSave, itemTick, useItem } from './items/effects.ts'

export { buildPresets, recommended } from './items/presets.ts'

export function jungle(u: Unit) {
  return u.items.some((id) => items[id]?.group === 'jungle')
}

export function support(u: Unit) {
  return u.items.some((id) => items[id]?.group === 'support')
}

// Only one living wearer can protect a team's farmer income. The Classic
// roam seat takes priority. In ARAM lanes are just spawn slots, so use the
// stable roster order. A lone laner still receives ordinary solo income.
export function designatedSupport(w: Pick<Frame, 'roster' | 'mode'>, team: Side): Unit | undefined {
  if (w.mode === 'duel' || team === 2) return
  let first: Unit | undefined
  for (const u of w.roster) {
    if (u.team !== team || u.hp <= 0 || !support(u)) continue
    if (w.mode === 'classic' && u.lane === 'roam') return u
    first ??= u
  }
  return first
}

// Round the price of each node, not each transaction. The mouse discount is
// then identical for a direct purchase and every path through the recipe.
function price(item: Item, discount: boolean) {
  return discount ? Math.round((item.price * 97) / 100) : item.price
}

// Each branch stops at its first owned component. Missing nodes are listed
// parent first, so quick buy prefers finishing a combine over buying a leaf.
function recipe(u: Unit, item: Item, discount: boolean) {
  const consume: number[] = []
  const missing: string[] = []
  let cost = price(item, discount)
  function visit(id: string) {
    const slot = u.items.findIndex((held, i) => held === id && !consume.includes(i))
    if (slot >= 0) {
      consume.push(slot)
      cost -= price(items[id], discount)
    } else {
      missing.push(id)
      items[id].parts.forEach(visit)
    }
  }
  item.parts.forEach(visit)
  return { cost, consume, missing }
}

// One pair of boots, one item per role group and one shared active button.
// A starter which is being upgraded doesn't count against these limits.
function compatible(u: Unit, item: Item, consume: number[]) {
  if (item.id === 'empty' || (item.id === 'shell' && u.state.shellUses >= 2)) return false
  const uniqueGroup = ['boots', 'jungle', 'support'].includes(item.group)
  return !u.items.some(
    (id, i) =>
      !consume.includes(i) &&
      ((uniqueGroup && items[id]?.group === item.group) ||
        (item.active && items[id]?.active) ||
        (item.id === 'shell' && id === 'shell')),
  )
}

export function quote(
  u: Unit,
  id: string,
  discount = false,
): { cost: number; ok: boolean; consume: number[] } {
  if (id === 'cappa' && u.hats !== undefined && u.kind === 'hero')
    return { cost: CAPPA_COST, ok: u.gold >= CAPPA_COST, consume: [] }
  const item = typeof id === 'string' && Object.hasOwn(items, id) && items[id]
  if (!item) return { cost: 0, ok: false, consume: [] }
  const { cost, consume } = recipe(u, item, discount)
  const ok = u.gold >= cost && u.items.length - consume.length < 6 && compatible(u, item, consume)
  return { cost, ok, consume }
}

export function buy(u: Unit, id: string, discount = false): boolean {
  const q = quote(u, id, discount)
  if (!q.ok) return false
  u.gold -= q.cost
  if (id === 'cappa') {
    u.hats!++
    return true
  }
  for (const slot of q.consume.sort((a, b) => b - a)) u.items.splice(slot, 1)
  u.items.push(id)
  return true
}

export function sell(u: Unit, index: number): boolean {
  if (!Number.isInteger(index) || index < 0 || index >= u.items.length) return false
  const item = items[u.items[index]]
  if (!item) return false
  u.gold += Math.floor(item.price * 0.6)
  u.items.splice(index, 1)
  return true
}

// Price and execute against the same projected inventory. If a queued command
// arrives after another purchase, the expected ID protects the newly filled slot.
export const replacements = ['preserve', 'shell', 'bloodrage', 'stasis'] as const
function exchange(u: Unit, index: number, id: string, discount: boolean) {
  if (u.items.length !== 6 || !replacements.some((key) => key === id) || u.items.includes(id)) return
  const projected = { ...u, items: [...u.items] }
  if (!sell(projected, index)) return
  const credit = projected.gold - u.gold
  const q = quote(projected, id, discount)
  const cost = q.cost - credit
  if (q.ok) {
    const position = index - q.consume.filter((i) => i < index).length
    for (const i of q.consume.sort((a, b) => b - a)) projected.items.splice(i, 1)
    projected.items.splice(position, 0, id)
  }
  return { ok: q.ok, cost, credit, inventory: projected.items }
}

export function swapQuote(u: Unit, index: number, id: string, discount = false) {
  const { ok, cost, credit } = exchange(u, index, id, discount) ?? { ok: false, cost: 0, credit: 0 }
  return { ok, cost, credit }
}

export function swap(u: Unit, index: number, from: string, id: string, discount = false) {
  if (!from || u.items[index] !== from) return false
  const q = exchange(u, index, id, discount)
  if (!q?.ok) return false
  u.gold -= q.cost
  u.items = q.inventory
  return true
}

// Orders are a per-match UI preference. Ownership and purchasing power always
// come from the simulation (or the latest authoritative team snapshot).
export function preorders(u: Unit, prior: readonly string[], toggle?: string) {
  const eligible = (id: string) =>
    Object.hasOwn(items, id) &&
    id !== 'empty' &&
    !(id === 'shell' && u.state.shellUses >= 2) &&
    !u.items.includes(id)
  const next = [...new Set(prior.filter(eligible))].slice(0, 2)
  if (!toggle || !eligible(toggle)) return next
  const index = next.indexOf(toggle)
  if (index !== -1) next.splice(index, 1)
  else next[Math.min(next.length, 1)] = toggle // retain first priority when replacing the second
  return next
}

// Match inventory multiplicities to their planned slots in purchase order.
export function buildSteps(u: Unit) {
  const plan = u.build.length ? u.build : u.hero ? recommended(u.hero) : []
  const owned = [...u.items]
  // Keep deliberate repeats, but never add another Preserver merely
  // because the player used up an Eggshell in a custom build.
  const steps = u.state.shellUses >= 2 && plan.includes('preserve') ? plan.filter(id => id !== 'shell') : plan
  return steps.map((goal) => {
    const id = goal === 'shell' && u.state.shellUses >= 2 ? 'preserve' : goal
    const slot = owned.indexOf(id)
    if (slot >= 0) owned.splice(slot, 1)
    return { id, owned: slot >= 0 }
  })
}

type Offer = { ids: string[]; order?: string }

export function quickOffer(u: Unit, discount = false, orders: readonly string[] = []): Offer {
  const offer = (id: string): string[] | undefined => {
    if (!Object.hasOwn(items, id)) return
    const item = items[id]
    const { cost, consume, missing } = recipe(u, item, discount)
    if (!compatible(u, item, consume) || (u.items.length >= 6 && !consume.length)) return
    if (u.gold >= cost) return [id]
    const parts: string[] = []
    for (const part of missing) {
      if (!parts.includes(part) && quote(u, part, discount).ok) parts.push(part)
      if (parts.length === 2) break
    }
    return parts
  }
  // Skip blocked or unaffordable orders, without consuming queue slots.
  // Preserve ordinary build order once neither order has a valid offer.
  const pending = orders.length ? preorders(u, orders) : orders
  for (const id of pending) {
    const ids = offer(id)
    if (ids?.length) return { ids, order: id }
  }
  for (const step of buildSteps(u)) {
    if (step.owned || pending.includes(step.id)) continue
    const ids = offer(step.id)
    if (ids) return { ids }
  }
  if (u.hats !== undefined && u.items.length === 6 && quote(u, 'cappa').ok &&
      u.items.every(id => items[id]?.group !== 'parts' && items[id]?.parts.length > 0)) return { ids: ['cappa'] }
  return { ids: [] }
}

export function quickBuy(u: Unit, discount = false, orders: readonly string[] = []): string[] {
  return quickOffer(u, discount, orders).ids
}

export function equip(u: Unit, stats: Stats): void {
  let attackSpeed = 0
  let critBonus = 0
  for (const id of u.items) {
    const bonus = items[id]?.bonus
    if (!bonus) continue
    for (const key of Object.keys(bonus) as (keyof typeof bonus)[]) {
      if (key === 'attackSpeed') attackSpeed += bonus[key]!
      else if (key === 'critDamage') critBonus = Math.max(critBonus, bonus[key]!)
      else stats[key] += bonus[key]!
    }
  }
  stats.critDamage += critBonus
  if (u.items.includes('cap')) stats.ap *= 1.23
  // Rebuild from the base sheet whenever a timed stat changes. No stacked
  // multipliers or permanent stats after a level-up, purchase or respawn.
  if (u.buffs.sunbow) stats.range += u.buffs.sunbow.value
  if (u.buffs.bloodrage) stats.ad += u.buffs.bloodrage.value
  if (u.buffs.twilight) stats.magicPen += 4 * u.buffs.twilight.value
  if (u.buffs.nectar && u.items.includes('nectar')) stats.spellVamp += .02 * u.buffs.nectar.value
  if (u.buffs.shadow) attackSpeed += u.buffs.shadow.value
  if (u.items.includes('chalice')) stats.flatCdr += .5
  if (u.buffs.blue) {
    stats.haste += 25
    stats.flatCdr += .4
  }
  if (u.buffs.ramp && u.items.includes('axe')) stats.haste += u.buffs.ramp.value
  if (u.buffs.polar) {
    attackSpeed += .15
    stats.haste += 15
  }
  if (u.buffs.banner) {
    stats.armor += 18
    stats.mr += 18
  }
  if (u.items.includes('prophecy')) {
    const guard = Math.min(65, stats.ap * .14)
    stats.armor += guard
    stats.mr += guard
  }
  if (u.items.includes('wardblade')) stats.mr += Math.min(70, stats.ad * .35)
  stats.interval /= 1 + attackSpeed
  stats.crit = Math.min(1, stats.crit)
  stats.lifesteal = Math.min(VAMP_CAP, stats.lifesteal)
  stats.spellVamp = Math.min(VAMP_CAP, stats.spellVamp)
  stats.percentPen = Math.min(0.45, stats.percentPen)
  stats.percentMagicPen = Math.min(0.45, stats.percentMagicPen)
}
