import type { Context, Hit } from '../kit.ts'
import type { Unit } from '../types.ts'

function spendCast(c: Context, id: string) {
  const { items, lastCastAt, state } = c.self
  if (!items.includes(id) || lastCastAt < 0 || lastCastAt > c.now || c.now - lastCastAt > 4 ||
      state[id + 'Cast'] === lastCastAt || state[id + 'At'] > c.now) return false
  state[id + 'Cast'] = lastCastAt
  state[id + 'At'] = c.now + 2
  return true
}

function dawnlight(c: Context) {
  const { self: u, now } = c
  if (u.state.dawnlightAt > now) return
  u.state.dawnlightAt = now + 10
  let lowest: Unit | undefined
  for (const ally of c.allies(u, 8)) {
    if (ally === u || ally.kind !== 'hero') continue
    if (!lowest || ally.hp / ally.stats.hp < lowest.hp / lowest.stats.hp) lowest = ally
  }
  const shield = 100 + .06 * u.stats.hp
  c.shield(u, shield, 3)
  if (lowest) c.shield(lowest, shield, 3)
  c.fx('item-dawnlight', u, u.r, lowest)
}

function blaze(c: Context, target: Unit) {
  const u = c.self
  // Refresh the count without postponing the next tick. Store it on the victim
  // so a wearer farming successive waves never accumulates victim IDs.
  const { state } = target
  const targetLife = target.score.deaths
  const ticks = 'blazingFrom' + u.id
  const life = 'blazingLife' + u.id
  const running = state[ticks] > 0 && state[life] === u.score.deaths
  state[ticks] = 3
  if (running) return
  // after() cancels on source death, so a new life must start its own timer.
  state[life] = u.score.deaths
  c.fx('item-blazing', target, target.r)
  function tick() {
    if (target.state !== state || state[life] !== u.score.deaths) return
    // Instant revivals keep the state object but grant invulnerability.
    if (u.hp > 0 && target.hp > 0 && target.score.deaths === targetLife && !target.buffs.invulnerable) {
      const rate = target.kind === 'hero' || target.kind === 'clone' ? .01 : .015
      c.damage(target, rate * u.stats.hp, { type: 'true', tag: 'item-blazing', secondary: true })
      if (--state[ticks] > 0 && target.hp > 0 && !target.buffs.invulnerable) {
        c.after(1, tick)
        return
      }
    }
    delete state[ticks]
    delete state[life]
  }
  c.after(1, tick)
}

export function bonusHit(c: Context, target: Unit, amount: number, hit: Hit): void {
  const { self: u, now } = c
  const gear = u.items
  if (!gear.length || u.hp <= 0 || hit.secondary || amount <= 0 || target.team === u.team ||
      target.kind === 'tower' || target.kind === 'crystal') return

  if (hit.crit && gear.includes('shadow')) {
    if ((u.buffs.shadow?.until ?? 0) <= now) c.fx('item-shadow', u, u.r)
    c.buff(u, 'shadow', 2, .25)
  }
  if (target.kind === 'hero') {
    if (gear.includes('twilight')) {
      const prior = u.buffs.twilight
      const stacks = prior && prior.until > now ? prior.value : 0
      if (!stacks) c.fx('item-twilight', u, u.r)
      c.buff(u, 'twilight', 4, Math.min(stacks + 1, 8))
    }
    if (gear.includes('dawnlight')) dawnlight(c)
  }
  if (target.hp > 0) {
    const punish = gear.includes('punish')
    if (punish || (hit.skill && gear.includes('venom'))) {
      if ((target.buffs.grievous?.until ?? 0) <= now) {
        c.fx(punish ? 'item-punish' : 'item-venom', target, target.r)
      }
      c.buff(target, 'grievous', 2.5, .4)
    }
    if (gear.includes('blazing') && !target.buffs.invulnerable) blaze(c, target)
  }

  if (!hit.basic) return
  const { ad, ap } = u.stats
  if (gear.includes('frostspear') && target.hp > 0) {
    // A kit can apply its own slow before damage. Direct hits may omit the snapshot.
    if (hit.preSlowed ?? ((target.buffs.slow?.until ?? 0) > now)) {
      c.damage(target, .25 * ad, { type: 'physical', tag: 'item-frostspear', secondary: true })
    } else c.fx('item-frostspear', target, target.r)
    if (target.hp > 0) c.buff(target, 'slow', 1.2, .18)
  }
  if (gear.includes('goldblade') && target.hp > 0) {
    c.fx('item-goldblade', u, .3, target)
    c.damage(target, 20 + .25 * ap, { type: 'magic', tag: 'item-goldblade', secondary: true })
  }
  if (target.hp > 0 && spendCast(c, 'lich')) {
    c.fx('item-lich', u, .3, target)
    c.damage(target, 45 + .5 * ap, { type: 'magic', tag: 'item-lich', secondary: true })
  }
  if (spendCast(c, 'frostgrip')) {
    c.fx('item-frostgrip', target, 2.8)
    for (const t of c.enemies(target, 2.8)) {
      c.damage(t, 60 + .3 * ad, { type: 'physical', tag: 'item-frostgrip', secondary: true })
      if (t.hp > 0) c.buff(t, 'slow', 1.5, .25)
    }
  }
  if (spendCast(c, 'runeblade')) {
    c.fx('item-runeblade', target, 2.5)
    for (const t of c.enemies(target, 2.5)) {
      c.damage(t, 35 + .35 * ap, { type: 'magic', tag: 'item-runeblade', secondary: true })
    }
  }
}
