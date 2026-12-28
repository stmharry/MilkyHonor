import assert from 'node:assert/strict'
import test from 'node:test'
import { stature, type Augment } from '../src/sim/augments.ts'
import { Game } from '../src/sim/game.ts'
import type { PickConfig, Unit } from '../src/sim/types.ts'
import { award, canSiege, refresh, unit } from '../src/sim/units.ts'

function give(u: Unit, ...cards: Augment[]) {
  u.augments = cards
  delete u.offer
  refresh(u, true)
}

function match(...cards: Augment[]) {
  const pick: PickConfig = { team: 0, lane: 'mid', name: 'Mouse', hero: 'mouse', spell: 'flash' }
  const g = new Game({
    mode: 'aram',
    players: [pick, { ...pick, team: 1, hero: 'frog' }, { ...pick, hero: 'frog' }, { ...pick, team: 1 }],
  })
  for (const hero of g.world.roster) g.setBot(hero.id, false)
  const [u, v, ally, other] = g.world.roster
  give(u, ...cards)
  const tick = (steps: number) => {
    for (let i = 0; i < steps; i++) g.step()
  }
  return { g, u, v, ally, other, tick, c: g.combat.context(u) }
}

const basic = { type: 'true', basic: true } as const
const skill = { type: 'true', skill: true } as const
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`)
const stacks = (u: Unit, expected: Partial<Record<Augment, number>>) =>
  assert.deepEqual({ ...u.augmentStacks }, expected)

test('Slap only rewards applied immobilizations and locks each enemy hero for three seconds', () => {
  const { g, u, v, ally, other, c, tick } = match('slap')
  c.buff(ally, 'root', 1)
  c.buff(unit(g.uid(), 'melee', 1, v), 'stun', 1)
  c.buff(v, 'slow', 1)
  g.combat.context(v).buff(v, 'immune', 0.1)
  c.buff(v, 'airborne', 1)
  stacks(u, {})
  tick(2)
  c.buff(v, 'stun', 1)
  c.buff(other, 'root', 1)
  tick(59)
  c.buff(v, 'airborne', 1)
  stacks(u, { slap: 2 })
  tick(1)
  c.buff(v, 'airborne', 1)
  stacks(u, { slap: 3 })
})

test('Evil tracks overlapping casts, while Mind to Matter and Curse each throttle across targets', () => {
  const { g, u, v, other, c, tick } = match('evil', 'mindMatter', 'curse', 'duality')
  c.damage(unit(g.uid(), 'melee', 1, v), 20, skill)
  stacks(u, {})
  // Two heroes stay inside both Mouse's rain (six waves, 0.5s apart) and the Q cone.
  Object.assign(u, { x: 44, z: 16 })
  Object.assign(v, { x: 49, z: 15 })
  Object.assign(other, { x: 49, z: 17 })
  const aim = { x: 49, z: 16 }
  assert(g.combat.cast(u, { type: 'skill', slot: 2, aim }))
  stacks(u, { evil: 1, mindMatter: 1, curse: 1, duality: 1 })
  tick(5)
  assert(g.combat.cast(u, { type: 'skill', slot: 0, aim }))
  tick(24)
  stacks(u, { evil: 2, mindMatter: 1, curse: 1, duality: 2 })
  tick(1)
  stacks(u, { evil: 3, mindMatter: 1, curse: 1, duality: 2 })
  tick(10)
  stacks(u, { evil: 3, mindMatter: 2, curse: 2, duality: 2 })
})

test('Deft and Symphony cap at 10 and 12, capped hits refresh them and Tap Dancer keeps growing', () => {
  const { g, u, v, c, tick } = match('deft', 'symphony', 'tapDancer')
  const { range, speed, interval } = u.stats
  c.damage(unit(g.uid(), 'melee', 1, v), 10, basic)
  stacks(u, { tapDancer: 1 })
  c.damage(v, 10, skill)
  for (let i = 0; i < 10; i++) c.damage(v, 10, basic)
  stacks(u, { deft: 10, symphony: 11, tapDancer: 11 })
  near(u.stats.range, range)
  c.damage(v, 10, basic)
  near(u.stats.range, range + 1)
  tick(20)
  u.hp /= 2
  const before = u.hp
  c.damage(v, 100, basic)
  near(u.hp - before, 12)
  tick(99)
  stacks(u, { deft: 10, symphony: 12, tapDancer: 13 })
  tick(1)
  stacks(u, { symphony: 12 })
  near(u.stats.speed, speed)
  tick(19)
  near(u.stats.range, range + 1)
  tick(1)
  stacks(u, {})
  near(u.stats.range, range)
  near(u.stats.interval, interval)
})

test('Duality counts successful casts even on a miss and refreshes both sources for six seconds', () => {
  const { g, u, v, c, tick } = match('duality')
  const { ad, ap } = u.stats
  const cast = () => g.combat.cast(u, { type: 'skill', slot: 0 })
  assert(cast())
  assert(!cast())
  stacks(u, { duality: 1 })
  near(u.stats.ad, ad + 6)
  tick(20)
  for (let i = 0; i < 15; i++) c.damage(v, 10, basic)
  tick(119)
  stacks(u, { duality: 16 })
  assert.equal(u.dualityAttacks, 15)
  near(u.stats.ap, ap + 150)
  near(u.stats.ad, ad + 6)
  tick(1)
  stacks(u, {})
  assert.equal(u.dualityAttacks ?? 0, 0)
  near(u.stats.ap, ap)
  near(u.stats.ad, ad)
})

test('Death clears combat stacks immediately but earned mana survives respawn', () => {
  const { g, u, v, c, tick } = match('deft', 'duality', 'tapDancer', 'mindMatter')
  const { mp } = u.stats
  c.damage(v, 10, basic)
  stacks(u, { deft: 1, duality: 1, tapDancer: 1 })
  c.damage(v, 10, skill)
  stacks(u, { deft: 1, duality: 1, tapDancer: 1, mindMatter: 1 })
  g.combat.damage(v, u, 99999)
  stacks(u, { mindMatter: 1 })
  assert.equal(u.dualityAttacks ?? 0, 0)
  tick(Math.ceil(u.deadUntil * 20))
  assert(u.hp > 0)
  stacks(u, { mindMatter: 1 })
  near(u.stats.mp, mp + 15)
})

test('Tank Engine banks five seconds per exchange, counting incoming and outgoing hero damage', () => {
  const { g, u, v, c, tick } = match('tankEngine')
  c.damage(v, 10, basic)
  tick(140)
  g.combat.damage(v, u, 10, basic)
  tick(140)
  stacks(u, {})
  c.damage(v, 10, skill)
  tick(38)
  stacks(u, {})
  tick(4)
  stacks(u, { tankEngine: 1 })
})

test('Tank Engine keeps earning health from takedowns after reaching the size cap', () => {
  const { u, v, other, c } = match('tankEngine')
  award(u, 0, 20000)
  u.augmentStacks = { tankEngine: 19 }
  refresh(u, true)
  const { hp } = u.stats
  near(stature(u), 1.285)
  c.damage(v, 99999)
  near(stature(u), 1.3)
  c.damage(other, 99999)
  stacks(u, { tankEngine: 21 })
  near(stature(u), 1.3)
  near(u.stats.hp, hp + 90)
})

test('Kills and assists each grant one stack and a Vitality heal to participants only', () => {
  const cards = ['siphon', 'scoped', 'vitality', 'tankEngine'] as const
  const { g, u, v, ally, c } = match(...cards)
  const idle = g.world.roster.find((h) => h.team === u.team && h !== u && h !== ally)!
  give(ally, ...cards)
  give(idle, ...cards)
  for (const h of [u, ally, idle]) h.hp *= 0.4
  const { hp, ad, critDamage } = u.stats
  g.combat.damage(ally, v, 10)
  c.damage(v, 99999)
  assert.equal(u.score.kills, 1)
  assert.equal(ally.score.assists, 1)
  for (const h of [u, ally]) {
    stacks(h, { siphon: 1, scoped: 1, vitality: 1, tankEngine: 1 })
    near(h.hp / h.stats.hp, 0.52)
  }
  stacks(idle, {})
  near(idle.hp / idle.stats.hp, 0.4)
  near(u.stats.hp, hp + 135)
  near(u.stats.ad, ad + 4)
  near(u.stats.critDamage, critDamage + 0.02)
})

test('Siphon heals crits and Curse awards three extra stacks per takedown during its lockout', () => {
  const { g, u, v, ally, c } = match('siphon', 'curse')
  give(ally, 'curse')
  u.hp /= 2
  const hp = u.hp / u.stats.hp
  c.damage(v, 100, basic)
  near(u.hp / u.stats.hp, hp)
  const before = u.hp
  c.damage(v, 100, { ...basic, crit: true })
  near(u.hp - before, 15)
  g.combat.damage(ally, v, 10, skill)
  c.damage(v, 99999, basic)
  stacks(u, { curse: 4, siphon: 1 })
  stacks(ally, { curse: 4 })
})

test('Conduit burns tick independently four times and refund only Q and E, once per layer per tick', () => {
  const { u, v, c, tick } = match('conduit')
  u.cd = [10, 11, 12]
  c.damage(v, 10, basic)
  stacks(u, {})
  c.damage(v, 10, skill)
  tick(10)
  c.damage(v, 10, skill)
  stacks(u, { conduit: 2 })
  const hp = v.hp
  const burn = Math.round(((12 + 2 * u.level + 0.07 * u.stats.ap) * 100) / (100 + v.stats.mr))
  tick(9)
  near(v.hp, hp)
  tick(1)
  near(v.hp, hp - burn)
  near(u.cd[0], 9 - 0.12)
  tick(59)
  stacks(u, { conduit: 2 })
  tick(1)
  stacks(u, { conduit: 1 })
  near(v.hp, hp - 7 * burn)
  tick(10)
  stacks(u, {})
  near(v.hp, hp - 8 * burn)
  near(u.cd[0], 10 - 4.5 - 8 * 0.12)
  near(u.cd[1], 11 - 4.5 - 8 * 0.12)
  near(u.cd[2], 12 - 4.5)
})

test('Conduit drops layers on target death without interrupting other burns', () => {
  const { g, u, v, other, ally, c, tick } = match('conduit')
  for (let i = 0; i < 13; i++) c.damage(v, 1, skill)
  c.damage(other, 1, skill)
  stacks(u, { conduit: 14 })
  g.combat.damage(ally, v, 99999)
  u.cd[0] = 10
  tick(20)
  stacks(u, { conduit: 1 })
  near(u.cd[0], 9 - 0.12)
})

test('Siege boosts turret hits and credits every owner on the destroying team, excluding the crystal', () => {
  const { g, u, v, ally, c } = match('siege')
  give(v, 'siege')
  const outer = g.world.units.find((t) => t.team === v.team && t.kind === 'tower' && canSiege(g.world, t))!
  const normal = g.combat.damage(ally, outer, 400, basic)
  assert(normal > 0)
  assert.equal(c.damage(outer, 400, basic), normal * 1.25)
  stacks(u, {})
  g.combat.damage(ally, outer, 99999, basic)
  stacks(u, { siege: 1 })
  give(ally, 'siege')
  const inner = g.world.units.find((t) => t.team === v.team && t.kind === 'tower' && t.hp > 0)!
  c.damage(inner, 99999, basic)
  const crystal = g.world.units.find((t) => t.team === v.team && t.kind === 'crystal')!
  c.damage(crystal, 99999, basic)
  assert.equal(g.world.winner, u.team)
  stacks(u, { siege: 2 })
  stacks(ally, { siege: 1 })
  stacks(v, {})
})
