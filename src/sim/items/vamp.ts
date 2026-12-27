import { has } from '../augments.ts'
import type { Context, Hit } from '../kit.ts'
import { dist } from '../math.ts'
import type { Unit } from '../types.ts'

export const VAMP_CAP = .85

// Resolve primary damage before takedown rewards can change the attacker's
// health, level or AP. Spell vamp applies to physical and magical abilities.
export function vampHit(c: Context, target: Unit, dealt: number, hit: Hit) {
  if (!hit.basic && !hit.skill) return
  const { self: u, now } = c
  const gear = u.items
  const skill = hit.skill && !hit.basic && target.kind === 'hero'
  const desperate = u.hp < .4 * u.stats.hp && gear.includes('siphon')
  const feast = hit.crit && gear.includes('fang')
  if (skill && gear.includes('nectar')) {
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
  const base = hit.basic ? u.stats.lifesteal : u.stats.spellVamp
  const rate = Math.min(VAMP_CAP, base + (desperate ? .15 : 0) + (feast ? .12 : 0))
  if (rate > 0) {
    const scale = target.kind === 'hero' || target.kind === 'clone' ? 1 : .55
    c.heal(u, dealt * scale * rate, has(u, 'barrier') || (hit.basic && gear.includes('drinker')) ? 'drinker' : undefined)
  }
  if (skill && gear.includes('cauldron')) {
    const key = 'cauldronTo' + target.id
    if (u.state[key] > now) return
    u.state[key] = now + 3
    c.heal(u, 40 + .18 * u.stats.ap)
    c.fx('item-cauldron', u, u.r)
  }
}

export function itemTakedown(c: Context) {
  const u = c.self
  if (u.hp <= 0 || !u.items.includes('vampblade')) return
  c.heal(u, .14 * u.stats.hp)
  c.fx('item-vampblade', u, u.r)
}

export function proximityDrain(c: Context) {
  const u = c.self
  const targets = c.enemies(u, 3.2)
    .filter(t => t.kind === 'hero' && !t.buffs.invulnerable && dist(u, t) <= 3.2 + 1e-7)
    .sort((a, b) => dist(u, a) - dist(u, b) || a.id - b.id)
  const power = 24 + .015 * u.stats.hp
  let dealt = 0
  for (const target of targets.slice(0, 3)) {
    dealt += c.damage(target, power, { type: 'magic', tag: 'item-leechplate', secondary: true })
  }
  if (dealt > 0) {
    c.heal(u, .8 * dealt)
    // Center the pulse on the wearer so it never points to a hidden enemy.
    c.fx('item-leechplate', u, 3.2)
  }
}

// The HUD shows one pool. Only its Bloodsipper portion has a separate
// five-second lifetime. Spend whichever portion will expire first.
export function absorbShield(u: Unit, amount: number) {
  const layer = u.buffs.drinker
  u.shield -= amount
  if (!layer) return
  layer.value = layer.until <= u.shieldUntil
    ? Math.max(0, layer.value - amount)
    : Math.min(layer.value, u.shield)
  if (!layer.value) delete u.buffs.drinker
}

export function expireShield(u: Unit, now: number) {
  const layer = u.buffs.drinker
  if (layer && layer.until <= now + 1e-7) {
    u.shield = Math.max(0, u.shield - layer.value)
    delete u.buffs.drinker
  }
  if (u.shieldUntil <= now) u.shield = u.buffs.drinker?.value ?? 0
}

export function syncVampGear(u: Unit) {
  if (u.buffs.nectar && !u.items.includes('nectar')) delete u.buffs.nectar
  if (u.buffs.fang && !u.items.includes('fang')) delete u.buffs.fang
  const layer = u.buffs.drinker
  if (!layer) return
  const cap = has(u, 'barrier') || u.items.includes('drinker') ? .15 * u.stats.hp : 0
  if (layer.value <= cap) return
  u.shield = Math.max(0, u.shield - (layer.value - cap))
  if (cap) u.buffs.drinker = { ...layer, value: cap }
  else delete u.buffs.drinker
}
