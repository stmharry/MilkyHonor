import { has } from './augments.ts'
import { castGrowth, ready, refund } from './bridge-growth.ts'
import type { Context, Hit } from './kit.ts'
import { dist, pos } from './math.ts'
import type { Slot, Unit, Vec } from './types.ts'

// Haste points scale the remaining cooldown multiplicatively. Work before
// kits store their recast deadlines. The predictor never rolls a refund.
export function bridgeCooldown(c: Context, slot: Slot, roll?: () => number) {
  const u = c.self
  let haste = has(u, 'micro') ? 35 : 0
  if (slot === 2) {
    if (has(u, 'overdrive')) haste += 50
  } else {
    if (has(u, slot === 0 ? 'breadQ' : 'breadE')) haste += 100
    if (has(u, 'dashing')) haste += 60
  }
  u.cd[slot] /= 1 + haste / 100
  if (slot < 2 && has(u, 'reload') && !(u.state['recastUntil' + slot] > c.now) && roll && roll() < 0.3) {
    u.cd[slot] *= 0.3
    c.fx('augment-reload', u, 1.4)
  }
}

// Called only for a paid cast. The kit can miss, repeat or produce delayed
// effects without retriggering cast-only bonuses.
export function bridgeCast(c: Context, slot: Slot, aim: Vec) {
  const { self: u, now } = c
  castGrowth(c)
  if (has(u, 'dashing')) c.buff(u, 'haste', 1.5, 0.28)
  if (has(u, 'rabble') && ready(u, 'rabbleAt', now, 2)) c.heal(u, 0.04 * u.stats.hp)
  if (has(u, 'firstAid') && !(u.state.aidKitAt > now)) {
    const allies = c.allies(u, 5).filter((v) => v.kind === 'hero')
    if (allies.some((v) => v !== u)) {
      u.state.aidKitAt = now + 6
      for (const v of allies) c.shield(v, 0.06 * u.stats.hp, 3)
    }
  }
  if (slot === 2 || !has(u, 'spellwake') || !ready(u, 'wakeAt', now, 2)) return
  const at = pos(aim)
  const power = 80 + 8 * u.level + 0.4 * u.stats.ap
  c.fx('augment-wake', at, 2.6)
  c.after(0.6, () => {
    c.fx('augment-spellwake', at, 2.6)
    for (const v of c.enemies(at, 2.6)) {
      c.damage(v, power, {
        type: 'magic',
        tag: 'augment-spellwake',
        secondary: true,
      })
    }
  })
}

export function bridgeHit(c: Context, target: Unit, dealt: number, hit: Hit, apAtImpact: number) {
  const { self: u, now } = c
  const s = u.state
  if (hit.crit && has(u, 'siphon')) c.heal(u, 0.15 * dealt)
  if (hit.skill && has(u, 'comet') && target.kind === 'hero' && target.hp > 0 && !(s.cometAt > now)) {
    s.cometAt = now + 3
    c.fx('augment-comet', target, 1.6)
    c.damage(target, target.stats.hp * 0.1, {
      type: 'magic',
      tag: 'augment-comet',
      secondary: true,
    })
  }
  if (!hit.basic) return
  if (has(u, 'mysticPunch') && ready(u, 'punchAt', now, 0.4)) refund(c, 0.82, 0, true)
  // Duality gained on this hit starts contributing on the next one.
  if (has(u, 'marksmage') && apAtImpact > 0 && target.hp > 0)
    c.damage(target, 0.55 * apAtImpact, {
      type: 'magic',
      tag: 'augment-marksmage',
      secondary: true,
    })
  if (has(u, 'phantom')) {
    s.phantomHits = ((s.phantomHits ?? 0) + 1) % 3
    if (!s.phantomHits && target.hp > 0) {
      c.fx('augment-phantom', u, 1, target)
      c.damage(target, dealt * 0.75, {
        type: 'true',
        tag: 'augment-phantom',
        secondary: true,
      })
    }
  }
  if (has(u, 'chain') && !(s.chainAt > now)) {
    const nearby = c
      .enemies(target, 5)
      .filter((t) => t !== target && !t.buffs.invulnerable)
      .sort((a, b) => dist(target, a) - dist(target, b) || a.id - b.id)
      .slice(0, 3)
    if (nearby.length) s.chainAt = now + 2
    let link = target
    for (const next of nearby) {
      c.fx('augment-chain', link, 1, next)
      c.damage(next, 80 + 8 * u.level, {
        type: 'magic',
        tag: 'augment-chain',
        secondary: true,
      })
      link = next
    }
  }
}

export function bridgeHurt(c: Context, attacker: Unit, dealt: number) {
  const { self: u, now } = c
  if (has(u, 'bunker') && u.hp < 0.35 * u.stats.hp && !(u.state.bunkerAt > now)) {
    u.state.bunkerAt = now + 24
    c.shield(u, u.stats.hp * 0.25, 5)
  }
  if (has(u, 'frost') && !(u.state.frostAt > now)) {
    u.state.frostAt = now + 8
    c.fx('augment-frost', u, 4)
    for (const target of c.enemies(u, 4)) c.buff(target, 'slow', 2, 0.4)
  }
  if (has(u, 'thorn') && attacker.kind === 'hero' && attacker.hp > 0)
    c.damage(attacker, dealt * 0.18, {
      type: 'true',
      tag: 'augment-thorn',
      secondary: true,
    })
}
