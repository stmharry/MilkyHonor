import type { Unit } from './types.ts'

// Match-owned objects are the identity. A clone, snapshot, or the same id in
// another match must never inherit the player's switch.
const active = new WeakSet<Unit>()
export const BOOST_HASTE = 30

export function setBoost(hero: Unit, enabled: boolean) {
  if (enabled) active.add(hero)
  else active.delete(hero)
}

export function boosted(hero: Unit): boolean {
  return hero.kind === 'hero' && !hero.bot && active.has(hero)
}

export function income(hero: Unit, gold: number) {
  gold = Math.round(gold > 0 && boosted(hero) ? gold * 1.25 : gold)
  hero.gold += gold
  hero.score.earned += gold
}
