import assert from 'node:assert/strict'
import test from 'node:test'
import { stature, type Augment } from '../src/sim/augments.ts'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { moveSpeed } from '../src/sim/motion.ts'
import type { HeroId, PickConfig, Slot, Unit } from '../src/sim/types.ts'
import { canSiege, refresh, unit } from '../src/sim/units.ts'

function match(hero: HeroId = 'frog') {
  const pick: PickConfig = {
    team: 0,
    lane: 'mid',
    name: 'One',
    hero,
    spell: 'flash',
  }
  const g = new Game({
    mode: 'aram',
    seed: 808,
    players: [pick, { ...pick, team: 1, name: 'Two', hero: 'cat' }],
  })
  const w = g.world
  for (const player of w.roster) g.setBot(player.id, false)
  // Start in the open lane after the gate. Deadlines must be relative to a nonzero clock.
  w.tick = 160
  w.time = 8
  const [u, v] = w.roster
  const [ally, far] = w.roster.filter((p) => p.team === u.team && p !== u)
  Object.assign(u, { x: g.arena.width / 2, z: g.arena.height / 2 })
  const cast = (slot: Slot, aim = { x: u.x, z: u.z }) =>
    assert(g.combat.cast(u, { type: 'skill', slot, aim }))
  function step(ticks: number) {
    for (let i = 0; i < ticks; i++) g.step()
  }
  return { g, w, u, v, ally, far, cast, step }
}

function give(u: Unit, ...cards: Augment[]) {
  u.augments = cards
  delete u.offer
  refresh(u, true)
}

const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' vs ' + expected)

test('Bread and Overdrive add slot Haste to the same pool as Timer and Micro', () => {
  for (const [card, slot] of [
    ['breadQ', 0],
    ['breadE', 1],
  ] as const) {
    for (const i of [0, 1, 2] as const) {
      const { u, cast } = match()
      u.items = ['timer']
      give(u, card, 'micro', 'overdrive')
      assert.equal(u.stats.haste, 43)
      cast(i)
      const slotHaste = i === slot ? 100 : i === 2 ? 50 : 0
      near(u.cd[i], heroes.frog.skills[i].cd / (1 + (43 + slotHaste) / 100))
    }
  }
})

test('Bread and Executioner shorten the original Rabbit Q deadline through a real second hop', () => {
  const { g, w, u, v, cast, step } = match('rabbit')
  give(u, 'breadQ', 'exec')
  cast(0)
  const due = w.time + heroes.rabbit.skills[0].cd / 2
  near(u.state.readyAt0, due)
  near(u.cd[0], 0.35)
  step(10)
  u.cd[1] = 8
  u.cd[2] = 20
  g.combat.damage(u, v, v.hp + 1, { type: 'true', basic: true })
  assert.equal(u.score.kills, 1)
  const remaining = (due - w.time) * 0.65
  near(u.state.readyAt0, w.time + remaining)
  near(u.cd[1], 5.2)
  near(u.cd[2], 20)
  cast(0)
  near(u.cd[0], remaining)
})

test('Executioner checks pre-hit hero HP, skips secondary damage and refunds assists too', () => {
  const { g, u, v, ally } = match()
  give(u, 'exec')
  v.stats.armor = 100
  v.hp = v.stats.hp * 0.45
  assert.equal(g.combat.damage(u, v, 200, { basic: true }), 100)
  assert.equal(g.combat.damage(u, v, 200, { skill: true }), 118)
  assert.equal(g.combat.damage(u, v, 200, { secondary: true }), 100)
  const minion = unit(g.uid(), 'melee', 1, v)
  minion.hp = minion.stats.hp * 0.4
  g.add(minion)
  assert.equal(g.combat.damage(u, minion, 125, { basic: true }), 100)
  u.cd = [4, 8, 20]
  g.combat.damage(ally, v, v.hp + 1, { type: 'true' })
  assert.equal(u.score.assists, 1)
  assert.deepEqual(u.cd, [2.6, 5.2, 20])
})

test('First Aid boosts outgoing heals and shields without amplifying incoming ones', () => {
  const { g, u, ally } = match()
  give(u, 'firstAid')
  for (const [by, target, expected] of [
    [u, ally, 125],
    [ally, u, 100],
  ] as const) {
    target.hp -= 300
    const before = target.hp
    g.combat.heal(by, target, 100)
    g.combat.shield(by, target, 100, 1)
    near(target.hp - before, expected)
    near(target.shield, expected)
  }
})

test('First Aid needs a nearby teammate, shields for three seconds and recharges after six', () => {
  const { u, v, ally, far, cast, step } = match()
  give(u, 'firstAid')
  Object.assign(v, { x: u.x, z: u.z + 3 })
  Object.assign(far, { x: u.x - 5.1, z: u.z })
  cast(0)
  assert.equal(u.shield, 0)
  step(10)
  Object.assign(ally, { x: u.x + 4.9, z: u.z })
  cast(1)
  const shield = u.stats.hp * 0.06 * 1.25
  near(u.shield, shield)
  near(ally.shield, shield)
  assert.equal(far.shield, 0)
  assert.equal(v.shield, 0)
  step(59)
  near(ally.shield, shield)
  step(1)
  assert.equal(ally.shield, 0)
  cast(2)
  assert.equal(u.shield, 0)
  step(60)
  cast(0)
  near(ally.shield, shield)
})

test('Siege boosts only turrets and preserves backdoor protection and tower order', () => {
  const { g, w, u } = match()
  give(u, 'siege')
  const towers = w.units.filter((v) => v.team === 1 && v.kind === 'tower')
  const outer = towers.find((v) => canSiege(w, v))!
  const inner = towers.find((v) => !canSiege(w, v))!
  const crystal = w.units.find((v) => v.team === 1 && v.kind === 'crystal')!
  // Normalize each building to 200 damage after armor but before protection.
  const hit = (v: Unit) => g.combat.damage(u, v, 2 * (100 + v.stats.armor), { basic: true })
  assert.equal(hit(inner), 0)
  assert.equal(hit(outer), 35)
  const escort = unit(g.uid(), 'melee', 0, outer)
  g.add(escort)
  assert.equal(hit(outer), 250)
  for (const tower of towers) tower.hp = 0
  Object.assign(escort, { x: crystal.x, z: crystal.z })
  assert.equal(hit(crystal), 200)
})

test('Giant Slayer scales by maximum health difference up to double, regardless of current HP', () => {
  const { g, w, u, v } = match()
  const speed = moveSpeed(u, w.time)
  give(u, 'giantSlayer')
  near(moveSpeed(u, w.time), speed * 1.12)
  near(stature(u), 0.85)
  u.hp /= 2
  v.stats.mr = 100
  for (const [ratio, damage] of [
    [0.8, 100],
    [1, 100],
    [1.5, 114],
    [2, 128],
    [3, 128],
  ]) {
    v.stats.hp = ratio * u.stats.hp
    v.hp = 500
    assert.equal(g.combat.damage(u, v, 200, { type: 'magic', skill: true }), damage)
  }
  const minion = unit(g.uid(), 'melee', 1, v)
  minion.stats.hp = 2 * u.stats.hp
  g.add(minion)
  assert.equal(g.combat.damage(u, minion, 125, { basic: true }), 100)
})

test('Spellwake detonates at Q aim after 0.6s, shares the E cooldown and respects MR and radius', () => {
  const { w, u, v, cast, step } = match()
  give(u, 'spellwake')
  u.stats.ap = 200
  const aim = { x: u.x + 4, z: u.z }
  // Both enemies are clear of the jab line. Only one is in the blast.
  const far = w.roster.find((p) => p.team === v.team && p !== v)!
  Object.assign(v, { x: aim.x, z: aim.z + 2.4 })
  Object.assign(far, { x: aim.x, z: aim.z - 3.2 })
  v.stats.mr = 100
  const damage = (80 + 8 * u.level + 0.4 * u.stats.ap) / 2
  const hp = v.hp
  cast(0, aim)
  step(11)
  near(v.hp, hp)
  step(1)
  near(v.hp, hp - damage)
  near(far.hp, far.stats.hp)
  cast(1, aim)
  step(28)
  near(v.hp, hp - damage)
  u.cd[1] = 0
  cast(1, aim)
  step(12)
  near(v.hp, hp - 2 * damage)
})

test('Spellwake ignores an ultimate even with an enemy at the landing point', () => {
  const { u, v, cast, step } = match('rabbit')
  give(u, 'spellwake')
  Object.assign(v, { x: u.x + 3, z: u.z })
  cast(2, { x: v.x, z: v.z })
  step(13)
  near(v.hp, v.stats.hp)
})

test('Rabble heals for 4% of max HP on successful casts with one shared two-second cooldown', () => {
  const { g, w, u, cast, step } = match()
  give(u, 'rabble')
  u.lastHitAt = w.time
  u.hp = u.stats.hp / 2
  cast(0)
  near(u.hp, u.stats.hp * 0.54)
  step(20)
  cast(1)
  near(u.hp, u.stats.hp * 0.54)
  step(20)
  assert(!g.combat.cast(u, { type: 'skill', slot: 0 }))
  near(u.hp, u.stats.hp * 0.54)
  cast(2)
  near(u.hp, u.stats.hp * 0.58)
})

test('Marksmage adds a magic hit to a physical basic through distinct defenses and a shield', () => {
  const { g, u, v } = match()
  give(u, 'marksmage')
  Object.assign(u.stats, { ad: 100, ap: 200 })
  Object.assign(v.stats, { armor: 300, mr: 120 })
  Object.assign(v, { x: u.x + 2, z: u.z })
  g.combat.shield(v, v, 40, 3)
  const hp = v.hp
  g.combat.attack(u, v)
  // 25 physical + 50 magic, of which 40 goes into the shield.
  near(v.shield, 0)
  near(hp - v.hp, 35)
  near(u.score.damage, 75)
  g.combat.damage(u, v, 100, { skill: true })
  near(hp - v.hp, 60)
})

test('Duality supplies AP to the next Marksmage attack, never the one that earned it', () => {
  const { g, u, v } = match()
  give(u, 'duality', 'marksmage')
  Object.assign(v.stats, { armor: 0, mr: 0 })
  const before = v.hp
  g.combat.damage(u, v, 100, { basic: true })
  near(before - v.hp, 100)
  near(u.stats.ap, 10)
  g.combat.damage(u, v, 100, { basic: true })
  near(before - v.hp, 200 + Math.round(10 * 0.55))
  near(u.stats.ap, 20)
})

test('Eureka tracks Duality AP as basics land and the temporary stacks expire', () => {
  const { g, u, v, step } = match()
  give(u, 'duality', 'eureka', 'micro')
  assert.equal(u.stats.haste, 35)
  g.combat.damage(u, v, 20, { basic: true })
  assert.equal(u.stats.haste, 37)
  g.combat.damage(u, v, 20, { basic: true })
  assert.equal(u.stats.haste, 40)
  step(120)
  assert.equal(u.stats.ap, 0)
  assert.equal(u.stats.haste, 35)
})

test('Draw Your Sword keeps immediate strikes even with a temporary reach bonus', () => {
  const { g, u, v } = match('rabbit')
  u.items = ['sunbow']
  u.buffs.sunbow = { source: u.id, until: 99, value: 1.8 }
  give(u, 'drawSword')
  Object.assign(v, { x: u.x + 4, z: u.z })
  const hp = v.hp
  assert(u.stats.range > 4)
  g.combat.attack(u, v)
  assert(v.hp < hp)
  assert.equal(g.world.shots.length, 0)
})

test('Siphon improves spell crit damage and heals once for the combined amount', () => {
  const { g, u, v } = match()
  u.augmentStacks = { siphon: 5 }
  give(u, 'siphon', 'gauntlet')
  v.stats.mr = 0
  u.hp = 100
  g.random = () => 0
  near(g.combat.damage(u, v, 100, { type: 'magic', skill: true }), 165)
  near(u.hp, 100 + 0.15 * 165)
})

test('Celestial trades 8% of outgoing damage for 850 HP', () => {
  const { g, u, v } = match()
  const hp = u.stats.hp
  give(u, 'celestial')
  near(u.stats.hp, hp + 850)
  v.stats.armor = 100
  assert.equal(g.combat.damage(u, v, 200, { basic: true }), 92)
  assert.equal(g.combat.damage(v, u, 100 + u.stats.armor, { basic: true }), 100)
})

test('Mystic Punch refunds 1.25s on all three skills per basic, stopping at zero', () => {
  const { g, u, v, step } = match()
  give(u, 'mysticPunch')
  u.cd = [2, 10, 20]
  Object.assign(v, { x: u.x + 2, z: u.z })
  g.combat.damage(u, v, 20, { skill: true })
  g.combat.damage(u, v, 20, { basic: true, secondary: true })
  assert.deepEqual(u.cd, [2, 10, 20])
  g.combat.attack(u, v)
  assert.deepEqual(u.cd, [0.75, 8.75, 18.75])
  step(8)
  g.combat.damage(u, v, 20, { basic: true })
  near(u.cd[0], 0)
  near(u.cd[1], 7.1)
  near(u.cd[2], 17.1)
})

test('Mystic Punch also refunds the ultimate behind Rabbit’s relay window', () => {
  const { g, w, u, v, cast, step } = match('rabbit')
  give(u, 'mysticPunch')
  cast(2)
  step(20)
  const remaining = u.state.readyAt2 - w.time
  g.combat.damage(u, v, 40, { basic: true })
  near(u.state.readyAt2, w.time + remaining - 1.25)
  step(80)
  near(u.cd[2], remaining - 1.25 - 4)
})

test('Gauntlet scales crit chance with AP and crits primary skills for 155% before MR', () => {
  const { g, w, u, v } = match()
  u.hats = 25
  give(u, 'gauntlet')
  near(u.stats.ap, 300)
  near(u.stats.crit, 0.37)
  v.stats.mr = 100
  const hit = (secondary = false) => g.combat.damage(u, v, 200, { type: 'magic', skill: true, secondary })
  g.random = () => 0.369
  assert.equal(hit(), 155)
  assert(w.events.some((e) => e.type === 'hit' && e.crit && e.target === v.id))
  assert.equal(hit(true), 100)
  g.random = () => 0.371
  assert.equal(hit(), 100)
  u.hats = 200
  refresh(u)
  near(u.stats.crit, 1)
  g.random = () => 0.999
  assert.equal(hit(), 155)
})

test('Glass Cannon converts 15% of amplified damage to true before defenses and shield absorption', () => {
  const { g, u, v } = match()
  const hp = u.stats.hp
  give(u, 'glassCannon')
  near(u.stats.hp, hp * 0.72)
  Object.assign(v.stats, { armor: 200, mr: 50 })
  g.combat.shield(v, v, 100, 3)
  const before = v.hp
  // Of the amplified 660, only 561 is subject to armor or MR.
  g.combat.damage(u, v, 500, { basic: true })
  near(v.shield, 0)
  near(before - v.hp, 99 + 561 / 3 - 100)
  g.combat.damage(u, v, 500, { skill: true, type: 'magic' })
  near(u.score.damage, 99 + 561 / 3 + 99 + 561 / 1.5)
  near(before - v.hp, u.score.damage - 100)
})

test('Dashing adds 60 haste to Q and E and a 1.5-second movement burst on every slot', () => {
  for (const slot of [0, 1, 2] as const) {
    const { w, u, cast, step } = match()
    give(u, 'dashing')
    const speed = moveSpeed(u, w.time)
    cast(slot)
    near(u.cd[slot], heroes.frog.skills[slot].cd / (slot === 2 ? 1 : 1.6))
    step(29)
    near(moveSpeed(u, w.time), speed * 1.28)
    step(1)
    near(moveSpeed(u, w.time), speed)
  }
})
