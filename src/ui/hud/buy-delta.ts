import { buy, swap } from '../../sim/items.ts'
import { arenas } from '../../sim/maps.ts'
import { canShop } from '../../sim/rules.ts'
import type { Stats, Unit } from '../../sim/types.ts'
import { refresh } from '../../sim/units.ts'

/** Net change for a purchase or atomic swap, with interval expressed as attacks per second. */
export function buyDelta(u: Unit, id: string, replace?: { index: number; from: string }): Partial<Stats> {
  if (u.kind !== 'hero' || !u.hero || (u.hats !== undefined && !canShop(arenas.aram, u))) return {}

  // Player snapshots round stats. Rebuild both sheets at the same precision.
  // refresh also updates buffs, shields and adaptive force on the working copy.
  const preview = structuredClone(u)
  refresh(preview)
  const before = preview.stats
  preview.gold = 2 ** 52 // Leave room for the sale credit.
  const accepted = replace ? swap(preview, replace.index, replace.from, id) : buy(preview, id)
  if (!accepted) return {}

  // Aura membership normally updates on the next tick. Only project the
  // wearer's change here, preserving any aura already supplied by an ally.
  if ((id === 'polar' || id === 'banner') && preview.hp > 0)
    preview.buffs[id] ??= { source: preview.id, value: 1, until: Number.MAX_SAFE_INTEGER }
  const sold = replace?.from
  if ((sold === 'polar' || sold === 'banner') && preview.buffs[sold]?.source === preview.id)
    delete preview.buffs[sold]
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
