import { has } from './augments.ts'
import { BOOST_HASTE, boosted } from './boost.ts'
import type { Context } from './kit.ts'
import type { Slot, Unit } from './types.ts'

// The match-only modifier stays off the replicated stat sheet.
export const commonHaste = (u: Unit) => u.stats.haste + (boosted(u) ? BOOST_HASTE : 0)

// Slot bonuses join the same pool as equipment. Flat seconds come off last.
// The Skills panel uses the same calculation, without rolling a Reload.
export function skillCooldown(u: Unit, slot: Slot, base: number) {
  let points = commonHaste(u)
  if (slot === 2) {
    if (has(u, 'overdrive')) points += 50
    if (has(u, 'axiomSurge')) points += 60
    const floor = Math.min(2, Math.max(1.5, base * 0.1))
    return Math.max(floor, base / (1 + points / 100))
  }
  if (has(u, slot === 0 ? 'breadQ' : 'breadE')) points += 100
  if (has(u, 'dashing')) points += 60
  return Math.max(BASIC_FLOOR, base / (1 + points / 100) - u.stats.flatCdr)
}

export const BASIC_FLOOR = 0.35

// A recast may show its own lockout while the initial cooldown keeps running.
// Reduce both clocks once. An earned refund can make a skill ready immediately.
export function refundSlot({ self: u, now }: Context, slot: Slot, factor: number, flat: number) {
  u.cd[slot] = Math.max(0, u.cd[slot] * factor - flat)
  const key = 'readyAt' + slot
  const remaining = u.state[key] - now
  if (remaining > 0) u.state[key] = now + Math.max(0, remaining * factor - flat)
}

export function refund(c: Context, factor: number, flat = 0, ultimate = false) {
  refundSlot(c, 0, factor, flat)
  refundSlot(c, 1, factor, flat)
  if (ultimate) refundSlot(c, 2, factor, flat)
}
