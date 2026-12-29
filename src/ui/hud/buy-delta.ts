import { buy } from '../../sim/items.ts'
import { arenas } from '../../sim/maps.ts'
import { canShop } from '../../sim/rules.ts'
import type { Stats, Unit } from '../../sim/types.ts'
import { refresh } from '../../sim/units.ts'

/** Net change in the hero's stat sheet, with interval expressed as attacks per second. */
export function buyDelta(u: Unit, id: string): Partial<Stats> {
  if (u.kind !== 'hero' || !u.hero || (u.hats !== undefined && !canShop(arenas.aram, u))) return {}

  // Player snapshots round stats. Rebuild both sheets at the same precision.
  // refresh also updates buffs, shields and adaptive force on the working copy.
  const preview = structuredClone(u)
  refresh(preview)
  const before = preview.stats
  preview.gold = Number.MAX_SAFE_INTEGER
  if (!buy(preview, id)) return {}
  refresh(preview)

  const after = preview.stats
  const delta: Partial<Stats> = {}
  for (const key of Object.keys(after) as (keyof Stats)[]) {
    const change = key === 'interval' ? 1 / after.interval - 1 / before.interval : after[key] - before[key]
    // Combining components can change the summation order of fractional bonuses.
    if (Number.isFinite(change) && Math.abs(change) > 1e-10) delta[key] = change
  }
  return delta
}
