import { refund } from '../cooldowns.ts'
import type { Context, Hit } from '../kit.ts'
import type { Unit } from '../types.ts'
import { items } from './catalog.ts'
import { bonusHit } from './onhit.ts'
import { survivalTick, useNewActive } from './survival.ts'
import { proximityDrain } from './vamp.ts'

// Deadlines live on the wearer, so selling and rebuying cannot reset them.
function ready(u: Unit, key: string, now: number, seconds: number) {
  if (u.state[key] > now) return false
  u.state[key] = now + seconds
  return true
}

export function useItem(c: Context): boolean {
  const u = c.self
  if (u.hp <= 0 || u.activeCd > 0 || (u.buffs.stasis?.until ?? 0) > c.now) return false
  const id = u.items.find(key => items[key]?.active)
  let radius = u.r
  switch (id) {
    case 'sky':
      u.activeCd = 55
      c.buff(u, 'reduction', 3, .4)
      break
    case 'stasis':
      u.activeCd = 65
      c.buff(u, 'stasis', 1.5)
      break
    case 'horn':
    case 'bucket':
      u.activeCd = id === 'horn' ? 35 : 45
      radius = 8
      // allies() measures center distance and includes the wearer and clones.
      for (const ally of c.allies(u, radius)) {
        if (ally.kind !== 'hero') continue
        if (id === 'horn') c.buff(ally, 'haste', 3, .35)
        else c.shield(ally, 150 + u.stats.hp * .06, 3)
      }
      break
    default: return !!id && useNewActive(c, id)
  }
  c.fx('item-' + id, u, radius)
  return true
}

export function itemTick(c: Context): void {
  const { self: u, now } = c
  if (u.hp <= 0 || (u.buffs.stasis?.until ?? 0) > now) return
  survivalTick(c)
  if (u.items.includes('leechplate') && ready(u, 'leechplateAt', now, 1)) proximityDrain(c)
  if (u.items.includes('sprint') && !u.buffs.sprint && now - (u.state.heroCombatAt ?? 0) >= 4 - 1e-7)
    c.buff(u, 'sprint', 3600, .18)
  if (u.items.includes('ferment') && u.hp < u.stats.hp && now - u.lastHitAt >= 6 &&
      ready(u, 'fermentAt', now, 1)) c.heal(u, u.stats.hp * .03)
  if (u.items.includes('oven') && ready(u, 'ovenAt', now, 1)) {
    const base = 18 + u.stats.hp * .01
    for (const t of c.enemies(u, 2.7)) {
      const amount = t.kind === 'hero' || t.kind === 'clone' ? base : base * 1.5
      c.damage(t, amount, { type: 'magic', tag: 'item-oven', secondary: true })
    }
  }
}

function structure(u: Unit) {
  return u.kind === 'tower' || u.kind === 'crystal'
}

export function itemHit(c: Context, target: Unit, amount: number, hit: Hit): void {
  if (hit.secondary || amount <= 0 || structure(target)) return
  const { self: u, now } = c
  const gear = u.items
  // Resolve the finisher before any other item can push HP across the threshold.
  if (gear.includes('glaive') && target.hp > 0 && target.hp < target.stats.hp * .4) {
    c.damage(target, amount * .2, { type: 'true', tag: 'item-glaive', secondary: true })
  }
  bonusHit(c, target, amount, hit)
  const { ad, ap } = u.stats

  if (hit.basic) {
    if (gear.includes('dawn')) refund(c, 1, hit.crit ? 1 : .6)
    if (gear.includes('volt')) {
      u.state.volt = ((u.state.volt ?? 0) + 1) % 3
      if (!u.state.volt) {
        const others = c.enemies(target, 3.5).filter(t => t.id !== target.id).slice(0, 2)
        for (const t of [target, ...others]) {
          if (t.hp <= 0) continue
          c.damage(t, 55 + ad * .25, { type: 'magic', tag: 'item-volt', secondary: true })
          c.fx('item-volt', u, .3, t)
        }
      }
    }
    if (target.hp > 0 && gear.includes('chin') && u.lastCastAt >= 0 && now - u.lastCastAt <= 4 &&
        u.state.chinCast !== u.lastCastAt && ready(u, 'chinAt', now, 2)) {
      u.state.chinCast = u.lastCastAt
      c.damage(target, ad * .65, { type: 'physical', tag: 'item-chin', secondary: true })
    }
    if (gear.includes('sour') && target.hp > 0) {
      c.damage(target, Math.min(160, target.hp * .05), { type: 'physical', tag: 'item-sour', secondary: true })
    }
    return
  }

  if (!hit.skill) return
  if (gear.includes('axe') && (target.kind === 'hero' || target.team === 2)) {
    const ramp = u.buffs.ramp
    const current = ramp && ramp.until > now ? ramp.value : 0
    c.buff(u, 'ramp', 5, Math.min(40, current + 8))
  }
  if (gear.includes('echo') && ready(u, 'echoAt', now, 5)) {
    c.fx('item-echo', target, 2.8)
    for (const t of c.enemies(target, 2.8)) {
      c.damage(t, 62 + ap * .28, { type: 'magic', tag: 'item-echo', secondary: true })
    }
  }
  if (target.hp <= 0) return
  // Keep per-target cooldowns on the victim. Minion waves don't leave IDs on the attacker.
  if (gear.includes('mask') && ready(target, 'maskFrom' + u.id, now, 4)) {
    c.damage(target, Math.min(220, target.stats.hp * .06), { type: 'magic', tag: 'item-mask', secondary: true })
  }
  if (gear.includes('ice') && target.hp > 0) {
    const fresh = (target.buffs.slow?.until ?? 0) <= now
    c.buff(target, 'slow', 1.2, .22)
    // A refresh or a resisted slow should not ring like a new freeze.
    if (fresh && (target.buffs.slow?.until ?? 0) > now) c.fx('item-ice', target, target.r)
  }
}

export function itemHurt(c: Context, by: Unit, amount: number, hit: Hit): void {
  const { self: u, now } = c
  if (hit.secondary || amount <= 0 || u.hp <= 0) return
  const gear = u.items
  if (gear.includes('heart') && ready(u, 'heartAt', now, 6)) {
    c.fx('item-heart', u, 3.5)
    for (const t of c.enemies(u, 3.5)) c.buff(t, 'slow', 2, .3)
  }
  if (gear.includes('foam')) {
    c.buff(u, 'haste', 2, .09)
    c.buff(u, 'empower', 2, .09)
  }
  if (gear.includes('double') && hit.type === 'magic' && ready(u, 'doubleAt', now, 14)) {
    c.shield(u, u.stats.hp * .1, 4)
  }
  if (structure(by) || by.hp <= 0) return
  if (gear.includes('spill') && hit.basic) {
    c.buff(by, 'slow', 1.5, .2)
    c.buff(by, 'weaken', 1.5, .1)
  }
  if (gear.includes('mirror') && (hit.type ?? 'physical') === 'physical') {
    c.damage(by, amount * .24, { type: 'magic', tag: 'item-mirror', secondary: true })
  }
}

export function itemSave(c: Context): boolean {
  const { self: u, now } = c
  if (u.items.includes('preserve') && ready(u, 'preserveAt', now, 95)) {
    u.hp = 1
    c.buff(u, 'invulnerable', 1)
    c.fx('item-preserve', u, 1)
    return true
  }
  const slot = u.items.indexOf('shell')
  if (slot < 0 || u.state.shellUses >= 2 || !ready(u, 'shellAt', now, 80)) return false
  u.state.shellUses = (u.state.shellUses ?? 0) + 1
  if (u.state.shellUses === 2) u.items[slot] = 'empty'
  u.hp = u.stats.hp * .35
  c.buff(u, 'invulnerable', 1.5)
  c.fx('item-shell', u, 1.5)
  return true
}
