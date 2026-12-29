import type { Item } from '../src/sim/items/catalog.ts'

type Stat = keyof Item['bonus']
const statsOf = (item: Item) => Object.keys(item.bonus) as Stat[]

// Price a percentage as a fraction in code. docs/item-balance.md shows gold per percentage point.
// Use starter prices for the primary stats. The remaining cost of Kettle, Drill, Hammer
// and Void after those stats are paid for sets the MP and penetration planning rates.
// Keep these reference values fixed when repricing an item to avoid a circular check.
export const units = {
  ad: 250 / 12,
  ap: 240 / 19,
  hp: 240 / 130,
  armor: 235 / 15,
  mr: 235 / 15,
  speed: 225 / 0.28,
  attackSpeed: 220 / 0.09,
  crit: 275 / 0.08,
  lifesteal: 300 / 0.05,
  spellVamp: 300 / 0.05,
  haste: 250 / 8,
}
// Finished gear (including boots) uses Spring's 625 gold budget for 25 points.
export const finishedHastePrice = 625 / 25
const flatPen = (635 - 15 * units.ad - 0.11 * units.attackSpeed) / 6
export const unitPrices = {
  ...units,
  mp: (640 - 23 * units.ap - 10 * units.haste) / 90,
  penetration: flatPen,
  magicPen: flatPen,
  percentPen: (1660 - 58 * units.ad - 0.11 * units.attackSpeed) / 0.35,
  percentMagicPen: (1680 - 88 * units.ap - 195 * units.hp) / 0.36,
} satisfies Partial<Record<Stat, number>>

export const isSustain = (i: Item) => Boolean(i.bonus.lifesteal || i.bonus.spellVamp)

export function priceSheet(catalog: Item[]) {
  const index = new Map(catalog.map((i) => [i.id, i]))
  const prices: Partial<Record<Stat, number>> = unitPrices
  return catalog.map((item) => {
    const parts = item.parts.map((id) => {
      const part = index.get(id)
      if (!part) throw new Error(item.id + ' has an unknown part ' + id)
      return part
    })
    const needs: Item['bonus'] = {}
    const ignored: Item['bonus'] = {}
    const losses: Item['bonus'] = {}
    for (const p of parts) for (const stat of statsOf(p)) needs[stat] = (needs[stat] ?? 0) + p.bonus[stat]!
    for (const stat of Object.keys(needs) as Stat[]) {
      const delta = needs[stat]! - (item.bonus[stat] ?? 0)
      if (delta > 1e-7) losses[stat] = delta
    }
    let raw = 0
    for (const stat of statsOf(item)) {
      const price = stat === 'haste' && item.group !== 'parts' ? finishedHastePrice : prices[stat]
      if (price === undefined) ignored[stat] = item.bonus[stat]
      else raw += price * item.bonus[stat]!
    }
    const fee = item.price - parts.reduce((n, p) => n + p.price, 0)
    const tier =
      item.id === 'empty'
        ? 'spent'
        : !parts.length
          ? 'base'
          : item.group === 'parts'
            ? 'mid'
            : item.group === 'boots'
              ? 'shoes'
              : 'final'
    const sustain =
      (item.bonus.lifesteal ?? 0) * units.lifesteal + (item.bonus.spellVamp ?? 0) * units.spellVamp
    return {
      ...item,
      fee,
      tier,
      losses,
      ignored,
      raw,
      efficiency: item.price ? raw / item.price : 0,
      combat: item.price ? (raw - sustain) / item.price : 0,
    }
  })
}
