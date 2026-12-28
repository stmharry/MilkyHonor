import type { Ranked, RankedChange } from '../progression.ts'
import { SLOTS } from '../sim/types.ts'
import type { Save } from './profile.ts'

/** Overlay the host's ledger, keeping a concurrently edited build and any legal outfit. */
export function entitled(save: Save, authority: Pick<Save, 'owned' | 'coins'>): Save {
  const copy = structuredClone(save)
  copy.coins = authority.coins
  copy.owned = [...authority.owned]
  for (const gear of Object.values(copy.heroes)) {
    if (!gear) continue
    if (gear.skin && !copy.owned.includes(gear.skin)) gear.skin = 'classic'
    for (const slot of SLOTS) {
      const item = gear[slot]
      if (item && !copy.owned.includes(item)) delete gear[slot]
    }
  }
  return copy
}

function count(n: number, upper = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(n) && n >= 0 && n <= upper
}

export function isRanked(value: unknown): value is Ranked {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const r = value as Ranked
  return (
    r.season === 1 &&
    count(r.stars) &&
    count(r.protection, 100) &&
    count(r.mmr, 5000) &&
    count(r.wins) &&
    count(r.losses) &&
    count(r.peakStars) &&
    count(r.mvps) &&
    count(r.streak) &&
    count(r.cooldownUntil) &&
    (r.activeMatchCode === undefined ||
      (typeof r.activeMatchCode === 'string' && /^\d{4}$/.test(r.activeMatchCode)))
  )
}

export function isChange(value: unknown): value is RankedChange {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const r = value as RankedChange
  return (
    typeof r.id === 'string' &&
    /^[\w-]{16,64}$/.test(r.id) &&
    [-1, 0, 1].includes(r.delta) &&
    typeof r.protected === 'boolean' &&
    typeof r.afk === 'boolean' &&
    count(r.bonus, 35)
  )
}
