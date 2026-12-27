import { has } from './augments.ts'
import { VAMP_CAP } from './items/vamp.ts'
import type { Stats, Unit } from './types.ts'

const hatCount = (u: Unit) => (u.hats ?? 0) * (has(u, 'hatter') ? 2 : 1)

// Flat hat stats feed equipment conversions. Multipliers such as Bunker
// and Colossus then apply to the finished equipment sheet.
export function hatStats(u: Unit, s: Stats) {
  const hats = hatCount(u)
  s.ad += 8 * hats
  s.ap += 12 * hats
  s.hp += 75 * hats
}

export function bridgeStats(u: Unit, s: Stats) {
  let speed = Math.min(0.36, hatCount(u) * 0.012)
  if (has(u, 'shredder')) {
    s.penetration += 30
    s.magicPen += 30
  }
  if (has(u, 'thorn')) {
    s.armor += 45
    s.mr += 45
  }
  if (has(u, 'fountain')) s.mp += 400
  if (has(u, 'drift')) {
    speed += 0.15
    s.tenacity = Math.min(0.8, s.tenacity + 0.2)
  }
  if (has(u, 'colossus')) s.hp *= 1.32
  if (has(u, 'micro')) speed += 0.2
  if (has(u, 'surge')) s.crit = Math.min(1, s.crit + 0.3)
  if (has(u, 'tempo')) s.interval /= 1.55
  if (u.buffs.cheer) {
    s.interval /= 1.15
    speed += 0.08
  }
  if (has(u, 'blood')) {
    s.lifesteal = Math.min(VAMP_CAP, s.lifesteal + 0.25)
    s.spellVamp = Math.min(VAMP_CAP, s.spellVamp + 0.25)
    s.regen = 0
  }
  if (has(u, 'bunker')) {
    s.armor *= 1.5
    s.mr *= 1.5
  }
  s.speed *= 1 + speed
}
