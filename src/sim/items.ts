import type { HeroId, Mode, Stats, Unit } from './types.ts'
import { items, type Item } from './items/catalog.ts'

export { items, itemList, type Item } from './items/catalog.ts'
export { itemHit, itemHurt, itemSave, itemTick, useItem } from './items/effects.ts'

const builds: Record<HeroId, string[]> = {
  frog: ['grip','axe','chin','sky','double','glaive'],
  powder: ['treads','oven','axe','double','foam','shell'],
  bean: ['grip','oven','heart','double','spill','ferment'],
  sigma: ['slippers','chin','axe','hammer','sky','preserve'],
  dog: ['churn','grip','axe','foam','sky','glaive'],
  cat: ['juicer','grip','chin','edge','glaive','preserve'],
  mouse: ['pedals','volt','edge','refill','dawn','preserve'],
  rabbit: ['pedals','sour','chin','edge','dawn','sky'],
  rooster: ['slippers','axe','refill','hammer','glaive','preserve'],
  fish: ['pedals','volt','boba','cap','void','stasis'],
  soy: ['slippers','mask','ice','boba','cap','void'],
  tea: ['yogurt','echo','cap','stasis','void','tome'],
  little: ['slippers','echo','boba','cap','void','tome'],
  egg: ['bucket','grip','heart','double','ferment','shell'],
  veil: ['juicer','slippers','axe','chin','glaive','preserve'],
  bottle: ['bucket','slippers','boba','cap','tome','double'],
  trickster: ['horn','yogurt','mask','ice','echo','void'],
}

// Duel lanes have no jungle or lane partner. Build for clearing the wave and
// surviving trades instead of taking a dedicated economy item to an empty camp.
const duelBuilds: Partial<Record<HeroId, string[]>> = {
  dog: ['treads','axe','chin','foam','sky','glaive'],
  cat: ['axe','grip','chin','edge','refill','preserve'],
  egg: ['oven','treads','foam','heart','double','shell'],
  veil: ['axe','slippers','chin','edge','glaive','preserve'],
  bottle: ['echo','pedals','mask','cap','void','stasis'],
  trickster: ['yogurt','mask','ice','echo','void','double'],
}
export function recommended(h: HeroId, mode:Mode='classic'): string[] {
  return [...(mode==='duel'?duelBuilds[h]??builds[h]:builds[h])]
}

export function jungle(u: Unit) {
  return u.items.some(id => items[id]?.group === 'jungle')
}

export function support(u: Unit) {
  return u.items.some(id => items[id]?.group === 'support')
}

// Round the price of each node, not each transaction. The mouse discount is
// then identical for a direct purchase and every path through the recipe.
function price(item: Item, discount: boolean) {
  return discount ? Math.round(item.price * 97 / 100) : item.price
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
  const uniqueGroup = ['boots','jungle','support'].includes(item.group)
  return !u.items.some((id, i) => !consume.includes(i) && (
    (uniqueGroup && items[id]?.group === item.group) ||
    (item.active && items[id]?.active) ||
    (item.id === 'shell' && id === 'shell')
  ))
}

export function quote(u: Unit, id: string, discount = false): { cost: number; ok: boolean; consume: number[] } {
  const item = typeof id === 'string' && items[id]
  if (!item) return { cost: 0, ok: false, consume: [] }
  const { cost, consume } = recipe(u, item, discount)
  const ok = u.gold >= cost && u.items.length - consume.length < 6 && compatible(u, item, consume)
  return { cost, ok, consume }
}

export function buy(u: Unit, id: string, discount = false): boolean {
  const q = quote(u, id, discount)
  if (!q.ok) return false
  u.gold -= q.cost
  for (const slot of q.consume.sort((a,b) => b-a)) u.items.splice(slot, 1)
  u.items.push(id)
  return true
}

export function sell(u: Unit, index: number): boolean {
  if (!Number.isInteger(index) || index < 0 || index >= u.items.length) return false
  const item = items[u.items[index]]
  if (!item) return false
  u.gold += Math.floor(item.price * .6)
  u.items.splice(index, 1)
  return true
}

export function quickBuy(u: Unit, discount = false): string[] {
  const plan = u.build.length ? u.build : u.hero ? recommended(u.hero) : []
  const owned = [...u.items]
  for (const goal of plan) {
    const id = goal === 'shell' && u.state.shellUses >= 2 ? 'preserve' : goal
    const slot = owned.indexOf(id)
    if (slot >= 0) {
      owned.splice(slot, 1)
      continue
    }
    const item = items[id]
    if (!item) continue
    const { cost, consume, missing } = recipe(u, item, discount)
    if (!compatible(u, item, consume)) continue
    if (u.items.length >= 6 && !consume.length) continue
    if (u.gold >= cost) return [id]
    const offers: string[] = []
    for (const part of missing) {
      if (!offers.includes(part) && quote(u, part, discount).ok) offers.push(part)
      if (offers.length === 2) break
    }
    return offers
  }
  return []
}

export function equip(u: Unit, stats: Stats): void {
  let attackSpeed = 0
  for (const id of u.items) {
    const bonus = items[id]?.bonus
    if (!bonus) continue
    for (const key of Object.keys(bonus) as (keyof typeof bonus)[]) {
      if (key === 'attackSpeed') attackSpeed += bonus[key]!
      else stats[key] += bonus[key]!
    }
  }
  stats.interval /= 1 + attackSpeed
  if (u.items.includes('cap')) stats.ap *= 1.23
  stats.crit = Math.min(1, stats.crit)
  stats.percentPen = Math.min(.45, stats.percentPen)
  stats.percentMagicPen = Math.min(.45, stats.percentMagicPen)
}
