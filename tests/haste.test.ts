import assert from 'node:assert/strict'
import test from 'node:test'
import { skillCooldown } from '../src/sim/cooldowns.ts'
import { Game, STEP } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import type { HeroId, Mode, Slot } from '../src/sim/types.ts'
import { refresh } from '../src/sim/units.ts'

const slots = [0, 1, 2] as const
const skills = heroes.frog.skills
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} vs ${expected}`)

function match(mode: Mode, hero: HeroId = 'frog') {
  const g = new Game({
    mode,
    players: [
      { team: 0, name: 'One', hero, lane: 'mid', spell: 'flash' },
      { team: 1, name: 'Two', hero: 'cat', lane: 'mid', spell: 'flash' },
    ],
  })
  for (const player of g.world.roster) g.setBot(player.id, false)
  const [u] = g.world.roster
  g.world.time = 8
  g.world.tick = g.world.time / STEP
  u.x = g.arena.width / 2
  u.z = g.arena.height / 2
  if (mode === 'aram') {
    delete u.offer
    u.level = 15
  }
  function cast(slot: Slot) {
    assert.ok(g.combat.cast(u, { type: 'skill', slot, aim: { x: u.x + 1, z: u.z } }))
    return u.cd[slot]
  }
  return { g, u, cast }
}

for (const [haste, divisor] of [[0, 1], [100, 2], [300, 4], [500, 6]]) {
  test(`Duel casts divide all base cooldowns by ${divisor} at ${haste} Skill Haste`, () => {
    for (const slot of slots) {
      const { u, cast } = match('duel')
      u.stats.haste = haste
      near(cast(slot), skills[slot].cd / divisor)
    }
  })

  test(`only global haste scales base mana regeneration at ${haste} Skill Haste`, () => {
    const { g, u } = match('aram')
    u.augments = ['breadQ', 'windup', 'axiomSurge', 'dashing']
    u.augmentStacks = { windup: haste / 2 }
    refresh(u, true)
    assert.equal(u.stats.haste, haste)
    u.mp = 0
    for (let i = 0; i < 1 / STEP; i++) g.step()
    near(u.mp, 5.5 * (1 + 0.005 * haste))
  })
}

test('ARAM adds slot haste before division and subtracts Overclock and Chalice seconds only from Q/E', () => {
  for (const slot of slots) {
    const { u, cast } = match('aram')
    u.augments = ['breadE', 'windup', 'axiomSurge', 'overclock']
    u.augmentStacks = { windup: 25 }
    u.items = ['chalice']
    refresh(u, true)
    assert.equal(u.stats.haste, 125)
    near(u.stats.flatCdr, 1.5)
    const divisor = [2.25, 3.25, 2.85][slot]
    near(cast(slot), skills[slot].cd / divisor - (slot === 2 ? 0 : 1.5))
  }
})

test('Classic stacks Chalice haste twice, its flat reduction once and Blue Buff separately', () => {
  for (const slot of slots) {
    const { g, u, cast } = match('classic')
    u.items = ['chalice', 'chalice']
    u.runes = ['haste']
    refresh(u, true)
    assert.equal(u.stats.haste, 78)
    near(u.stats.flatCdr, 0.5)
    const blue = g.world.units.find(v => v.kind === 'blue')!
    g.combat.damage(u, blue, blue.hp + 1, { type: 'true' })
    assert.equal(u.stats.haste, 103)
    near(u.stats.flatCdr, 0.9)
    near(cast(slot), skills[slot].cd / 2.03 - (slot === 2 ? 0 : 0.9))
  }
})

test('extreme haste floors Q/E even after flat reductions and caps regenerated mana at the pool', () => {
  for (const slot of [0, 1] as const) {
    const { g, u, cast } = match('aram')
    u.augments = ['breadE', 'windup', 'axiomSurge', 'overclock']
    u.augmentStacks = { windup: 500_000 }
    refresh(u, true)
    assert.equal(u.stats.haste, 1_000_040)
    near(cast(slot), 0.35)
    g.step()
    assert.equal(u.mp, u.stats.mp)
  }
})

test('the ultimate floor is 10% of base cooldown bounded to 1.5–2 seconds', () => {
  const { u, cast } = match('duel')
  u.stats.haste = 1_000_000
  near(cast(2), 2)
  // Use synthetic base times without mutating the shared hero catalog.
  near(skillCooldown(u, 2, 12), 1.5)
  near(skillCooldown(u, 2, 18), 1.8)
})

test('Reload respects the fresh floor and never rolls a second time on a recast', () => {
  const { g, u, cast } = match('aram', 'rabbit')
  u.augments = ['reload', 'windup', 'axiomSurge', 'overclock']
  u.augmentStacks = { windup: 1_000 }
  refresh(u, true)
  let rolls = 0
  g.random = () => { rolls++; return 0 }
  near(cast(0), 0.35)
  assert.equal(rolls, 1)
  near(u.state.readyAt0, g.world.time + 0.35)
  for (let i = 0; i < 7; i++) g.step()
  const prior = rolls
  near(cast(0), 0)
  assert.equal(rolls, prior)
  assert.equal(u.state.readyAt0, undefined)
  assert.equal(u.state.recastUntil0, undefined)
})

test('an exhausted Rabbit relay restarts cleanly when R becomes ready before its five-second window closes', () => {
  const { g, u, cast } = match('aram', 'rabbit')
  u.augments = ['breadE', 'windup', 'axiomSurge', 'overclock']
  u.augmentStacks = { windup: 1_000 }
  refresh(u, true)
  for (const [remaining, ticks] of [[2, 12], [1, 12], [0, 16]]) {
    near(cast(2), ticks * STEP)
    assert.equal(u.state.rabbitDashes, remaining)
    for (let i = 0; i < ticks; i++) g.step()
  }
  near(cast(2), 0.6)
  assert.equal(u.state.rabbitDashes, 2)
  near(u.state.readyAt2, g.world.time + 2)
  near(u.state.recastUntil2, g.world.time + 5)
})

test('a refund between delayed jabs permits another cast without collapsing the cast lockout or its hit windows', () => {
  const { g, u, cast } = match('aram')
  const v = g.world.roster[1]
  Object.assign(v, { x: u.x + 2, z: u.z })
  u.augments = ['breadQ', 'windup', 'evil', 'mysticPunch']
  u.augmentStacks = { windup: 1_000 }
  refresh(u, true)
  near(cast(0), 0.35)
  g.combat.damage(u, v, 1, { basic: true })
  near(u.cd[0], 0)
  assert.equal(g.combat.cast(u, { type: 'skill', slot: 0 }), false)
  for (let i = 0; i < 3; i++) g.step()
  near(cast(0), 0.35)
  for (let i = 0; i < 6; i++) g.step()
  assert.equal(u.augmentStacks?.windup, 1_006)
  assert.equal(u.augmentStacks?.evil, 2)
  near(u.cd[0], 0.05)
})

test('a takeover bot with extreme haste and live opponents stays bounded on the 20 Hz clock', () => {
  const { g, u } = match('aram')
  const v = g.world.roster[1]
  Object.assign(v, { x: u.x + 1.8, z: u.z })
  u.augments = ['breadQ', 'windup', 'axiomSurge', 'overclock']
  u.augmentStacks = { windup: 1_000 }
  refresh(u, true)
  g.setBot(u.id, true)
  let last = u.lastCastAt
  let casts = 0
  for (let tick = 0; tick < 60; tick++) {
    g.step()
    assert(u.cd.every(n => n >= 0 && Number.isFinite(n)))
    assert(u.mp >= 0 && u.mp <= u.stats.mp)
    if (last === u.lastCastAt) continue
    assert(u.lastCastAt - last >= 0.14)
    last = u.lastCastAt
    casts++
  }
  assert(casts > 0 && casts <= 20)
})

test('fogged opponents cannot infer Blue or Axe stacks from cooldowns on the public sheet', () => {
  const { g, u } = match('classic')
  u.items = ['axe', 'chalice']
  refresh(u, true)
  const base = u.stats
  g.combat.apply(u, u, 'blue', 10, 25)
  g.combat.apply(u, u, 'ramp', 5, 24)
  assert.equal(u.stats.haste, base.haste + 49)
  near(u.stats.flatCdr, 0.9)
  const hidden = g.view(1).roster.find(row => row.id === u.id)!
  assert.equal(hidden.x, -1)
  assert.equal(hidden.stats.haste, base.haste)
  near(hidden.stats.flatCdr, 0.5)
})
