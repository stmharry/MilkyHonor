import assert from 'node:assert/strict'
import test from 'node:test'
import type { Augment } from '../src/sim/augments.ts'
import { Game } from '../src/sim/game.ts'
import type { HeroId, PickConfig, Unit } from '../src/sim/types.ts'
import { refresh, unit } from '../src/sim/units.ts'

function match(mode: 'classic' | 'aram', items: string[], cards: Augment[] = [], hero: HeroId = 'frog') {
  const pick: PickConfig = { hero, team: 0, lane: 'mid', name: 'One', spell: 'flash' }
  const g = new Game({ mode, players: [pick, { ...pick, team: 1, name: 'Two', hero: 'cat' }] })
  const w = g.world
  for (const player of w.roster) g.setBot(player.id, false)
  w.tick = 160
  w.time = 8
  const [u, v] = w.roster
  Object.assign(u, { x: g.arena.width / 2, z: g.arena.height / 2 })
  Object.assign(v, { x: u.x + 2, z: u.z })
  u.items = items
  if (mode === 'aram') {
    u.augments = cards
    delete u.offer
  }
  refresh(u, true)
  const step = (ticks: number) => {
    for (let i = 0; i < ticks; i++) g.step()
  }
  return { g, w, u, v, step, c: g.combat.context(u) }
}

function cooldowns(u: Unit, q: number, e: number, r: number) {
  for (const [i, expected] of [q, e, r].entries())
    assert.ok(Math.abs(u.cd[i] - expected) < 1e-7, `slot ${i}: ${u.cd[i]} vs ${expected}`)
}

test('Axe stacks on heroes and monsters, refreshes at 40 and expires five seconds after the last skill hit', () => {
  const { w, u, v, c, step } = match('classic', ['axe'])
  const camp = w.units.find((t) => t.kind === 'boar')!
  const base = u.stats.haste
  for (const [i, target] of [v, camp, v, camp, v].entries()) {
    assert(c.damage(target, 10, { skill: true }) > 0)
    assert.equal(u.buffs.ramp?.value, (i + 1) * 8)
    assert.equal(u.stats.haste, base + (i + 1) * 8)
  }
  step(20)
  c.damage(camp, 10, { skill: true })
  assert.equal(u.buffs.ramp?.until, w.time + 5)
  step(99)
  assert.equal(u.stats.haste, base + 40)
  c.damage(v, 10, { basic: true })
  c.damage(v, 10, { skill: true, secondary: true })
  step(1)
  assert.equal(u.buffs.ramp, undefined)
  assert.equal(u.stats.haste, base)
  c.damage(v, 10, { skill: true })
  assert.equal(u.stats.haste, base + 8)
})

test('selling Axe immediately clears its ramp and buying it back starts empty', () => {
  const { g, u, v, c } = match('classic', ['axe'])
  const base = u.stats.haste
  c.damage(v, 10, { skill: true })
  assert.equal(u.stats.haste, base + 8)
  g.input(u.id, { action: { type: 'sell', index: 0 } })
  assert.deepEqual(u.items, [])
  assert.equal(u.buffs.ramp, undefined)
  assert.equal(u.stats.haste, 0)
  u.gold = 5000
  g.input(u.id, { action: { type: 'buy', item: 'axe' } })
  assert.deepEqual(u.items, ['axe'])
  assert.equal(u.stats.haste, base)
})

test('Axe and Windup ignore basics, secondary skill damage and minions, and Windup excludes clones', () => {
  const { g, u, v, c } = match('aram', ['axe'], ['windup'])
  const base = u.stats.haste
  const minion = unit(g.uid(), 'melee', 1, v)
  g.add(minion)
  assert(c.damage(minion, 10, { skill: true }) > 0)
  assert(c.damage(v, 10, { basic: true }) > 0)
  assert(c.damage(v, 10, { skill: true, secondary: true }) > 0)
  assert.equal(u.buffs.ramp, undefined)
  assert.equal(u.augmentStacks?.windup ?? 0, 0)
  assert.equal(u.stats.haste, base)
  const clone = g.combat.context(v).clone(v, 1)
  assert(c.damage(clone, 10, { skill: true }) > 0)
  assert.equal(u.augmentStacks?.windup ?? 0, 0)
})

test('each Frog jab stacks Axe and Windup once despite Mask damage, and only Windup survives respawn', () => {
  const { g, w, u, v, step } = match('aram', ['axe', 'mask'], ['windup'])
  const base = u.stats.haste
  assert(g.combat.cast(u, { type: 'skill', slot: 0, aim: v }))
  assert(w.events.some((e) => e.type === 'hit' && e.tag === 'item-mask'))
  for (let hits = 1; hits <= 3; hits++) {
    if (hits > 1) step(3)
    assert.equal(u.augmentStacks?.windup, hits)
    assert.equal(u.buffs.ramp?.value, hits * 8)
    assert.equal(u.stats.haste, base + hits * 10)
  }
  g.combat.damage(v, u, u.hp + 1, { type: 'true' })
  assert.equal(u.hp, 0)
  step(Math.ceil((u.deadUntil - w.time) * 20) + 1)
  assert(u.hp > 0)
  assert.equal(u.buffs.ramp, undefined)
  assert.equal(u.augmentStacks?.windup, 3)
  assert.equal(u.stats.haste, base + 6)
})

for (const crit of [false, true]) {
  test(`Dawn refunds only Q and E by ${crit ? 1 : 0.6}s on a ${crit ? 'critical' : 'normal'} basic`, () => {
    const { g, w, u, v, c } = match('classic', ['dawn', 'sour'])
    u.cd = [4, 9, 18]
    c.damage(v, 10, { skill: true, crit: true })
    c.damage(v, 10, { basic: true, secondary: true })
    cooldowns(u, 4, 9, 18)
    g.random = () => (crit ? 0 : 0.99)
    g.combat.attack(u, v)
    assert(w.events.some((e) => e.type === 'hit' && e.tag === 'item-sour'))
    cooldowns(u, crit ? 3 : 3.4, crit ? 8 : 8.4, 18)
  })
}

test('Dawn shortens the original Q deadline even while Rabbit can hop again', () => {
  const { g, w, u, v, c, step } = match('classic', ['dawn'], [], 'rabbit')
  const hop = () => g.combat.cast(u, { type: 'skill', slot: 0, aim: v })
  assert(hop())
  const due = u.state.readyAt0
  step(10)
  assert.equal(u.cd[0], 0)
  c.damage(v, 10, { basic: true, crit: true })
  assert(hop())
  cooldowns(u, due - 1 - w.time, 0, 0)
})

test('Mystic Punch refunds 1.25s per basic across all three slots and never goes below zero', () => {
  const { u, v, c } = match('aram', [], ['mysticPunch'])
  u.cd = [5, 10, 0.5]
  c.damage(v, 10, { skill: true })
  c.damage(v, 10, { basic: true, secondary: true })
  cooldowns(u, 5, 10, 0.5)
  c.damage(v, 10, { basic: true })
  cooldowns(u, 3.75, 8.75, 0)
})

test('Dawn and Mystic Punch stack once on a critical basic with secondary item damage', () => {
  const { g, w, u, v } = match('aram', ['dawn', 'sour'], ['mysticPunch'])
  u.cd = [0.4, 10, 20]
  g.random = () => 0
  g.combat.attack(u, v)
  assert(w.events.some((e) => e.type === 'hit' && e.tag === 'item-sour'))
  cooldowns(u, 0, 7.75, 18.75)
})

for (const assist of [false, true]) {
  test(`Axiom Surge refunds 10s of R only on ${assist ? 'an assist' : 'a kill'}`, () => {
    const { g, w, u, v, c } = match('aram', [], ['axiomSurge'])
    const ally = w.roster.find((t) => t.team === u.team && t !== u)!
    u.cd = [5, 10, 17]
    c.damage(v, 10, { skill: true })
    cooldowns(u, 5, 10, 17)
    g.combat.damage(assist ? ally : u, v, v.hp + 1, { type: 'true' })
    assert.equal(assist ? u.score.assists : u.score.kills, 1)
    cooldowns(u, 5, 10, 7)
    const next = w.roster.find((t) => t.team === v.team && t !== v)!
    c.damage(next, next.hp + 1, { type: 'true' })
    cooldowns(u, 5, 10, 0)
  })
}
