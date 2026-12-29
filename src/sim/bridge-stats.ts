import { has, type Augment } from './augments.ts'
import { heroes } from './heroes.ts'
import { VAMP_CAP } from './items/vamp.ts'
import type { Stats, Unit } from './types.ts'

const hatCount = (u: Unit) => (u.hats ?? 0) * (has(u, 'hatter') ? 2 : 1)
const stacks = (u: Unit, id: Augment) => (has(u, id) ? (u.augmentStacks?.[id] ?? 0) : 0)

// Compare bonus stats in units of Adaptive Force before granting any of it.
export function adaptive(u: Unit, s: Stats): 'ap' | 'ad' {
  const hero = heroes[u.hero!]
  const base = Math.round(hero.ad * (1 + 0.05 * (u.level - 1)))
  const ad = (s.ad - base) / 0.6
  return ad > s.ap || (ad === s.ap && !hero.magic) ? 'ad' : 'ap'
}

// One movement point is 0.01 m/s. Use the finished sheet, including boots,
// runes and percentage bonuses, before transient movement slows or haste.
export function tapBonus(u: Unit, s: Stats): number {
  if (!has(u, 'tapDancer')) return 0
  return Math.max(0, s.speed - heroes[u.hero!].speed) * 100 * 0.003
}

// Flat bonuses feed equipment conversions. Set the melee base reach before
// Sunbow adds its temporary, non-building bonus.
export function hatStats(u: Unit, s: Stats) {
  const hats = hatCount(u)
  const curse = stacks(u, 'curse')
  const duality = stacks(u, 'duality')
  const attacks = Math.min(duality, u.dualityAttacks ?? 0)
  s.ad += 8 * hats + 2 * curse + 6 * (duality - attacks) + 4 * stacks(u, 'scoped')
  s.ap += 12 * hats + 3 * curse + 10 * attacks + 3 * stacks(u, 'evil')
  s.hp += 75 * hats + 18 * curse + 45 * stacks(u, 'tankEngine') + 90 * stacks(u, 'vitality')
  if (has(u, 'celestial')) s.hp += 850
  if (has(u, 'drawSword')) s.range = 2.4
  if (has(u, 'scoped')) s.range += s.range < 4 ? 0.6 : 1.2
}

function movementFactor(u: Unit) {
  let speed = Math.min(0.36, hatCount(u) * 0.012)
  if (has(u, 'drift')) speed += 0.15
  if (has(u, 'giantSlayer')) speed += 0.12
  if (has(u, 'micro')) speed += 0.2
  if (u.buffs.cheer) speed += 0.08
  return 1 + speed
}

const hasteSpeed = (u: Unit, points: number) => has(u, 'withHaste') ? 0.005 * points : 0

// The private portion is applied only to motion, never to a public sheet.
export function extraHasteSpeed(u: Unit, points: number) {
  const extra = hasteSpeed(u, points)
  return extra ? extra * movementFactor(u) : 0
}

// Resolve Eureka after all AP multipliers, including the bot difficulty.
// Only common Skill Haste feeds movement and passive mana regeneration.
export function bridgeHaste(u: Unit, s: Stats) {
  if (has(u, 'micro')) s.haste += 35
  if (has(u, 'overclock')) {
    s.haste += 40
    s.flatCdr += 1
  }
  if (has(u, 'eureka')) s.haste += Math.floor(s.ap / 4)
  s.haste += 2 * stacks(u, 'windup')

  if (has(u, 'drift')) s.tenacity = Math.min(0.8, s.tenacity + 0.2)
  if (u.buffs.cheer) s.interval /= 1.15
  s.speed += hasteSpeed(u, s.haste)
  s.speed += 0.12 * stacks(u, 'tapDancer')
  s.speed *= movementFactor(u)
  s.interval /= 1 + tapBonus(u, s)
}

export function bridgeStats(u: Unit, s: Stats) {
  const symphony = Math.min(12, stacks(u, 'symphony'))
  if (has(u, 'slap') || has(u, 'siege') || has(u, 'symphony') || has(u, 'goliath')) {
    const stat = adaptive(u, s)
    u.adaptiveStat = stat
    const force = 12 * (stacks(u, 'slap') + stacks(u, 'siege')) + 5 * symphony
    s[stat] += force * (stat === 'ad' ? 0.6 : 1)
    if (has(u, 'goliath')) s[stat] *= 1.2
  } else delete u.adaptiveStat

  if (has(u, 'shredder')) {
    s.penetration += 30
    s.magicPen += 30
  }
  if (has(u, 'thorn')) {
    s.armor += 45
    s.mr += 45
  }
  if (has(u, 'bunker')) {
    s.armor *= 1.5
    s.mr *= 1.5
  }

  if (has(u, 'fountain')) s.mp += 400
  if (has(u, 'mindMatter')) {
    s.mp += 250 + 15 * stacks(u, 'mindMatter')
    s.hp += 0.06 * s.mp
  }
  if (has(u, 'colossus')) s.hp *= 1.32
  if (has(u, 'goliath')) s.hp *= 1.38
  if (has(u, 'glassCannon')) s.hp *= 0.72
  if (has(u, 'drawSword')) {
    s.ad *= 1.3
    s.hp *= 1.25
    s.interval /= 1.25
    s.lifesteal += 0.2
  }

  if (has(u, 'surge')) s.crit += 0.3
  if (has(u, 'siphon')) {
    s.crit += 0.2
    s.critDamage += 0.02 * stacks(u, 'siphon')
  }
  if (has(u, 'gauntlet')) s.crit += 0.25 + 0.0004 * s.ap
  s.crit = Math.min(1, s.crit)

  s.interval /= 1 + 0.06 * Math.min(10, stacks(u, 'deft'))
  s.interval /= 1 + 0.04 * symphony
  if (symphony === 12) {
    s.lifesteal += 0.12
    s.spellVamp += 0.12
    s.range += 1
  }
  if (has(u, 'tempo')) s.interval /= 1.55
  if (has(u, 'blood')) {
    s.lifesteal += 0.25
    s.spellVamp += 0.25
    s.regen = 0
  }
  s.lifesteal = Math.min(VAMP_CAP, s.lifesteal)
  s.spellVamp = Math.min(VAMP_CAP, s.spellVamp)
}
