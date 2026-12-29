import { has } from '../augments.ts'
import type { Status, Unit } from '../types.ts'
import { dist } from '../math.ts'
import { refresh } from '../units.ts'

// Timed modifiers whose start or expiry changes the displayed stat sheet.
export function modifiesStats(key: Status) {
  return key === 'ramp' || key === 'blue' || key === 'shadow' || key === 'sunbow' || key === 'bloodrage' || key === 'twilight' || key === 'nectar'
}

export function healingReceived(u: Unit, now: number) {
  const wound = u.buffs.grievous
  const recovery = u.items.includes('phoenix') ? 1.1 + .15 * (1 - u.hp / u.stats.hp) : 1
  return recovery * (wound && wound.until > now ? 1 - wound.value : 1)
}

// A single owner per aura prevents stacking. Updating on membership changes
// keeps the combat sheet and wire deltas stable while a formation holds.
const auras = ['polar', 'banner', 'cheer'] as const
export function updateAuras(roster: Unit[]) {
  for (const key of auras) {
    if (key === 'cheer' && !roster[0]?.augments) continue
    const wears = (u: Unit) => u.hp > 0 && (key === 'cheer' ? has(u, 'cheer') : u.items.includes(key))
    if (!roster.some((u) => u.buffs[key] || wears(u))) continue
    const sources = roster.filter(wears)
    for (const u of roster) {
      const current = u.buffs[key]
      if (!sources.length && !current) continue
      const owner = u.hp > 0 ? sources.find((v) => v.team === u.team && dist(u, v) <= 8) : undefined
      if (current?.source === owner?.id) continue
      if (owner) u.buffs[key] = { source: owner.id, value: 1, until: Number.MAX_SAFE_INTEGER }
      else delete u.buffs[key]
      if (!current || !owner) refresh(u)
    }
  }
}
