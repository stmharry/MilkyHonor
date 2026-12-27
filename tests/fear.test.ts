import assert from 'node:assert/strict'
import test from 'node:test'
import { Game, STEP } from '../src/sim/game.ts'
import { dist, len, pos } from '../src/sim/math.ts'
import { addPlayer, refresh, settle, unit } from '../src/sim/units.ts'

function duel() {
  const g = new Game({
    mode: 'duel',
    players: [
      { hero: 'frog', team: 0, lane: 'mid', spell: 'flash', name: 'A' },
      { hero: 'egg', team: 1, lane: 'mid', spell: 'cleanse', name: 'B' },
    ],
  })
  g.world.time = 10
  const [by, target] = g.world.roster
  Object.assign(by, { x: 30, z: 15 })
  Object.assign(target, { x: 32, z: 15 })
  return { g, by, target, c: g.combat.context(by) }
}

test('fear holds the impact center through caster movement, taunt and bot orders', () => {
  const { g, by, target, c } = duel()
  target.recallUntil = c.now + 1
  c.buff(target, 'fear', 1)
  assert.equal(target.recallUntil, 0)
  assert.equal(target.buffs.fear?.source, by.id)
  by.x = 34
  target.bot = true
  g.orders.input(target, { move: { x: -1, z: 0 }, action: { type: 'attack', target: by.id } })
  assert.equal(g.orders.order(target).aim, undefined)
  assert.equal(g.combat.cast(target, { type: 'skill', slot: 0 }), false)
  g.combat.attack(target, by)
  c.buff(target, 'taunt', 1)
  g.orders.tick(target)
  assert.equal(target.attackCd, 0)
  assert.equal(target.moving, true)
  assert.deepEqual(target.dir, { x: 1, z: 0 })
  assert.equal(target.x, 32 + 0.65 * target.stats.speed * STEP)
  assert.equal(target.z, 15)
})

test('an exact overlap produces the same finite unit direction each time', () => {
  function flee() {
    const { g, by, target, c } = duel()
    Object.assign(target, pos(by))
    c.buff(target, 'fear', 1)
    g.orders.tick(target)
    assert.equal(len(target.dir), 1)
    assert.ok(dist(target, by) > 0)
    return pos(target)
  }
  assert.deepEqual(flee(), flee())
})

test('a new fear captures a fresh center, and death clears the effect', () => {
  const { g, by, target, c } = duel()
  c.buff(target, 'fear', 1)
  by.z = 17
  c.buff(target, 'fear', 1)
  by.z = 12
  target.x = 30
  g.orders.tick(target)
  assert.deepEqual(target.dir, { x: 0, z: -1 })
  c.damage(target, target.hp, { type: 'true' })
  assert.equal(target.hp, 0)
  assert.equal(target.buffs.fear, undefined)
  assert.equal(g.combat.fearCenter(target), undefined)
})

test('fear slides along a wall and cannot move rooted, stunned or dead targets', () => {
  const { g, by, target, c } = duel()
  const wall = { id: g.uid(), side: by.team, x: 32.8, z: 15.6, r: 1 - target.r, until: c.now + 1 }
  g.world.walls.push(wall)
  c.buff(target, 'fear', 1)
  g.orders.tick(target)
  assert.ok(target.x > 32 && target.z < 15)
  assert.ok(dist(target, wall) >= target.r + wall.r - 1e-7)
  const at = pos(target)
  for (const status of ['root', 'airborne', 'stun', 'stasis'] as const) {
    c.buff(target, status, 1)
    g.orders.tick(target)
    assert.deepEqual(pos(target), at)
    delete target.buffs[status]
  }
  target.hp = 0
  g.orders.tick(target)
  assert.deepEqual(pos(target), at)
})

test('tenacity shortens fear and Purify clears it before the next stride', () => {
  const { g, target, c } = duel()
  target.items.push('grip')
  refresh(target)
  c.buff(target, 'fear', 2)
  assert.equal(target.buffs.fear?.until, c.now + 1.5)
  g.input(target.id, { action: { type: 'spell' } })
  assert.equal(target.buffs.fear, undefined)
  assert.ok(target.buffs.immune)
  c.buff(target, 'fear', 1)
  assert.equal(target.buffs.fear, undefined)
  g.input(target.id, { move: { x: -1, z: 0 } })
  g.orders.tick(target)
  assert.ok(target.x < 32)
})

test('Bottle prioritizes a feared ally over a weaker patient when aim misses', () => {
  const { g, target, c } = duel()
  const nurse = addPlayer(g.uid(), { hero: 'bottle', team: 1, lane: 'roam', spell: 'heal', name: 'C' }, g.arena)
  Object.assign(nurse, { x: 35, z: 15, hp: 100 })
  g.add(nurse)
  c.buff(target, 'fear', 1)
  assert.ok(g.combat.cast(nurse, { type: 'skill', slot: 0, aim: { x: 40, z: 15 } }))
  assert.equal(target.buffs.fear, undefined)
  assert.ok(target.buffs.immune)
})

test('untargetable, invulnerable, unstoppable, stasis and dead units resist fear', () => {
  const { target, c } = duel()
  for (const status of ['untargetable', 'invulnerable', 'immune', 'stasis'] as const) {
    c.buff(target, status, 1)
    c.buff(target, 'fear', 1)
    assert.equal(target.buffs.fear, undefined, status)
    delete target.buffs[status]
  }
  target.hp = 0
  c.buff(target, 'fear', 1)
  assert.equal(target.buffs.fear, undefined)
})

test('only ordinary camps and lane units flee, never bosses or structures', () => {
  for (const kind of ['tyrant', 'overlord', 'tower', 'melee', 'boar'] as const) {
    const { g, c } = duel()
    g.world.tick = 200
    const u = unit(g.uid(), kind, kind === 'tower' || kind === 'melee' ? 1 : 2, { x: 32, z: 15 })
    settle(u, g.world)
    c.buff(u, 'fear', 1)
    if (kind === 'melee' || kind === 'boar') {
      u.x = 34
      g.add(u)
      g.step()
      assert.ok(u.x > 34, kind)
    }
    const flees = kind === 'boar' || kind === 'melee'
    assert.equal(!!u.buffs.fear, flees, kind)
    assert.equal(u.x > 32, flees, kind)
  }
})

test('Mai’s shake permits steering but blocks new and queued attacks and skills until expiry', () => {
  const { g, by, target, c } = duel()
  g.input(target.id, { action: { type: 'attack', target: by.id } })
  target.state.maiShakeUntil = c.now + 1.6
  g.orders.tick(target)
  assert.equal(target.attackCd, 0)
  g.input(target.id, { move: { x: 0, z: 1 }, action: { type: 'attack', target: by.id } })
  assert.equal(g.orders.order(target).aim, undefined)
  g.orders.tick(target)
  assert.ok(target.z > 15)
  g.combat.attack(target, by)
  assert.equal(target.attackCd, 0)
  assert.equal(g.combat.cast(target, { type: 'skill', slot: 0 }), false)
  g.world.time = target.state.maiShakeUntil
  g.combat.attack(target, by)
  assert.ok(target.attackCd > 0)
  assert.ok(g.combat.cast(target, { type: 'skill', slot: 0 }))
})
