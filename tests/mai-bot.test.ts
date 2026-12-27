import assert from 'node:assert/strict'
import test from 'node:test'
import { ability, utility, type Fight } from '../src/sim/bots/abilities.ts'
import { shouldActivate } from '../src/sim/bots/equipment.ts'
import { arenas, inBrush } from '../src/sim/maps.ts'
import { dist, pos } from '../src/sim/math.ts'
import { addPlayer, unit } from '../src/sim/units.ts'

const arena = arenas.duel

function fight(x = 8, z = 15) {
  const u = addPlayer(1, { hero: 'mai', name: 'Mai', team: 0, lane: 'mid', spell: 'cleanse', bot: true }, arena)
  Object.assign(u, { x, z })
  const foe = unit(2, 'hero', 1, { x: x + 4, z })
  const ctx: Fight = {
    u, foe, target: foe, friends: [u], danger: false, retreat: false, escape: arena.bases[0],
    difficulty: 'hard', safe: () => true,
    f: {
      mode: 'duel', time: 30, tick: 600, winner: null, units: [u, foe], roster: [u, foe],
      walls: [], zones: [], shots: [], events: [], kills: [0, 0], runes: [], vanguard: [0, 0], tyrant: [0, 0],
    },
  }
  return { ctx, u, foe }
}

test('Mai leads a moving finisher with Ripper and clears jungle camps without spending fear', () => {
  const { ctx, u, foe } = fight()
  foe.hp *= .2
  foe.moving = true
  foe.dir = { x: 0, z: 1 }
  const rip = ability(ctx)
  assert.equal(rip?.slot, 0)
  assert.ok(rip?.aim && rip.aim.z > foe.z)
  ctx.target = unit(3, 'boar', 2, { x: u.x + 2, z: u.z })
  ctx.foe = undefined
  ctx.f.units = [u, ctx.target]
  assert.equal(ability(ctx)?.slot, 0)
  u.cd[0] = 3
  assert.equal(ability(ctx), undefined)
})

test('Mai angles into brush without losing the target and honors unsafe ground and walls', () => {
  const { ctx, u, foe } = fight(29)
  assert.equal(inBrush(arena, u), -1)
  assert.equal(inBrush(arena, foe), -1)
  const dash = ability(ctx)
  assert.equal(dash?.slot, 1)
  assert.ok(dash?.aim && inBrush(arena, dash.aim) >= 0)
  assert.ok(dist(u, dash.aim) <= 5.2 && dist(foe, dash.aim) <= 3.8)
  ctx.safe = at => at.z === u.z
  assert.deepEqual(ability(ctx)?.aim, pos(foe))
  ctx.f.walls.push({ x: u.x + 2, z: u.z, r: 1, id: 5, side: 1, until: 31 })
  assert.equal(ability(ctx), undefined)
})

test('equally safe flanks follow the bot’s preferred side, while easy bots skip the maneuver', () => {
  const { ctx, u } = fight()
  ctx.safe = at => Math.abs(at.z - u.z) > 1
  for (const side of [-1, 1]) {
    ctx.side = side
    const dash = ability(ctx)
    assert.ok(dash?.slot === 1 && dash.aim && Math.sign(dash.aim.z - u.z) === side)
  }
  ctx.difficulty = 'easy'
  assert.equal(ability(ctx), undefined)
})

test('only brush or its two-second grace reaches a distant enemy with fear', () => {
  const { ctx, u, foe } = fight()
  foe.x = u.x + 8.7
  assert.equal(ability(ctx), undefined)
  u.state.maiBrush = ctx.f.time - 1.9
  assert.equal(ability(ctx)?.slot, 1)
  ctx.f.time += .2
  assert.equal(ability(ctx), undefined)

  // Cross the upper Duel patch with both endpoints outside the grass.
  Object.assign(u, { x: 25.3, z: 8 })
  Object.assign(foe, { x: u.x - 8.7, z: u.z })
  const crossing = ability(ctx)
  assert.ok(crossing?.slot === 1 && crossing.aim)
  assert.equal(inBrush(arena, u), -1)
  assert.equal(inBrush(arena, crossing.aim), -1)
  assert.ok(dist(crossing.aim, foe) > 3.1 && dist(crossing.aim, foe) <= 3.8)
})

test('Mai fears a diver away from a carry, then takes the escape route on retreat', () => {
  const { ctx, u, foe } = fight(12)
  const ally = unit(3, 'hero', 0, { x: foe.x - 2, z: foe.z })
  ally.stats.range = 7
  ctx.f.units.push(ally)
  ctx.friends.push(ally)
  const peel = ability(ctx)
  assert.equal(peel?.slot, 1)
  assert.ok(peel?.aim && ally.x < peel.aim.x && peel.aim.x < foe.x)
  ctx.retreat = true
  const escape = ability(ctx)
  assert.ok(escape?.slot === 1 && escape.aim && escape.aim.x < u.x)
  ctx.safe = () => false
  assert.equal(ability(ctx), undefined)
})

test('Cyclone needs visible opponents, and Bush Stink can split a pair during its cooldown', () => {
  const { ctx, u, foe } = fight()
  const other = unit(3, 'hero', 1, { x: foe.x, z: foe.z + 4 })
  ctx.f.roster.push(other)
  assert.notEqual(ability(ctx)?.slot, 2)
  ctx.f.units.push(other)
  u.cd[2] = 6
  const dash = ability(ctx)
  assert.equal(dash?.slot, 1)
  assert.ok(dash?.aim && dist(dash.aim, foe) <= 3.1 && dist(dash.aim, other) <= 3.1)
  other.x = u.x + 1
  u.cd[2] = 0
  const spin = ability(ctx)
  assert.equal(spin?.slot, 2)
  assert.deepEqual(spin?.aim, pos(u))
  other.buffs.stasis = { until: 31, value: 0, source: other.id }
  assert.notEqual(ability(ctx)?.slot, 2)
  u.hp *= .4
  u.lastHitAt = ctx.f.time - .2
  assert.equal(ability(ctx)?.slot, 2)
})

test('fear prompts Cleanse and blocks an otherwise available item active', () => {
  const { ctx, u, foe } = fight()
  u.items = ['horn']
  assert.equal(shouldActivate(ctx, arena), true)
  u.buffs.fear = { until: 31, value: 0, source: foe.id }
  assert.equal(shouldActivate(ctx, arena), false)
  assert.deepEqual(utility(ctx), { type: 'spell' })
})
