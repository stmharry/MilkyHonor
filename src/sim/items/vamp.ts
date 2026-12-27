import { has } from '../augments.ts'
import type { Context, Hit } from '../kit.ts'
import { dist } from '../math.ts'
import type { Unit } from '../types.ts'

export const VAMP_CAP = .55

// Barrier and Bloodsipper share one five-second layer. Barrier also covers spells.
export function overhealCap(u: Unit): number {
  if (has(u, 'barrier')) return .15 * u.stats.hp
  return u.items.includes('drinker') ? .10 * u.stats.hp : 0
}

// Resolve primary damage before takedown rewards can change the attacker's
// health, level or AP. Spell vamp applies to physical and magical abilities.
export function vampHit(c: Context, target: Unit, dealt: number, hit: Hit) {
  if (dealt <= 0 || hit.secondary || (!hit.basic && !hit.skill) ||
      target.kind === 'tower' || target.kind === 'crystal') return
  const { self: u, now } = c
  const gear = u.items
  const heroSkill = hit.skill && !hit.basic && target.kind === 'hero'
  const desperate = u.hp < .4 * u.stats.hp && gear.includes('siphon')
  const feast = hit.basic && hit.crit && gear.includes('fang')
  if (heroSkill && gear.includes('nectar')) {
    const prior = u.buffs.nectar
    const stacks = prior && prior.until > now ? prior.value : 0
    if (stacks < 4) c.fx('item-nectar', u, u.r)
    c.buff(u, 'nectar', 4, Math.min(4, stacks + 1))
  }
  if (feast) {
    if ((u.buffs.fang?.until ?? 0) <= now) c.fx('item-fang', u, u.r)
    c.buff(u, 'fang', 1.5, .1)
  }
  if (desperate && !(u.state.siphonFx > now)) {
    u.state.siphonFx = now + .65
    c.fx('item-siphon', u, u.r)
  }
  // Nectar's triggering hit benefits from its newly refreshed stack.
  const base = hit.basic ? u.stats.lifesteal : u.stats.spellVamp
  const rate = Math.min(VAMP_CAP, base + (desperate ? .08 : 0) + (feast ? .08 : 0))
  if (rate > 0) {
    const scale = target.kind === 'hero' ? 1 : .4
    const convert = has(u, 'barrier') || (hit.basic && gear.includes('drinker'))
    c.heal(u, dealt * scale * rate, convert ? 'drinker' : undefined)
  }
  // Keep deadlines on the wearer across target changes and item sales.
  if (heroSkill && gear.includes('cauldron') && (u.state.cauldronAt ?? 0) <= now + 1e-7) {
    u.state.cauldronAt = now + 3
    c.heal(u, 25 + .10 * u.stats.ap)
    c.fx('item-cauldron', u, u.r)
  }
}

export function itemTakedown(c: Context) {
  const { self: u, now } = c
  if (u.hp <= 0 || !u.items.includes('vampblade') || u.state.vampbladeAt > now + 1e-7) return
  u.state.vampbladeAt = now + 3
  c.heal(u, .07 * u.stats.hp)
  c.fx('item-vampblade', u, u.r)
}

export function proximityDrain(c: Context) {
  const u = c.self
  const targets = c.enemies(u, 3.2)
    .filter(t => t.kind === 'hero' && !t.buffs.invulnerable && dist(u, t) <= 3.2 + 1e-7)
    .sort((a, b) => dist(u, a) - dist(u, b) || a.id - b.id)
  const power = 18 + .01 * u.stats.hp
  let dealt = 0
  for (const target of targets.slice(0, 3)) {
    dealt += c.damage(target, power, { type: 'magic', tag: 'item-leechplate', secondary: true })
  }
  if (dealt > 0) {
    c.heal(u, .5 * dealt)
    // Center the pulse on the wearer so it never points to a hidden enemy.
    c.fx('item-leechplate', u, 3.2)
  }
}

export function syncVampGear(u: Unit) {
  if (u.buffs.nectar && !u.items.includes('nectar')) delete u.buffs.nectar
  if (u.buffs.fang && !u.items.includes('fang')) delete u.buffs.fang
  const layer = u.buffs.drinker
  if (layer) {
    const cap = overhealCap(u)
    if (layer.value > cap) {
      u.shield = Math.max(0, u.shield - (layer.value - cap))
      if (cap) u.buffs.drinker = { ...layer, value: cap }
      else delete u.buffs.drinker
    }
  }
  // Losing max HP can also lower the limit for the combined pool.
  u.shield = Math.min(u.shield, .8 * u.stats.hp)
}
