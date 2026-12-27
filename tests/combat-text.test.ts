import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/sim/game.ts'
import { combatText } from '../src/view/field-overlay.ts'

const fixture = () =>
  new Game({
    mode: 'duel',
    players: [
      { hero: 'frog', team: 0, lane: 'mid', name: '', spell: 'flash' },
      { hero: 'mouse', team: 1, lane: 'mid', name: '', spell: 'flash' },
    ],
  })

test('fractional shields, healing and lethal hits always emit positive integers and clean scores', () => {
  const g = fixture()
  const [a, v] = g.world.roster
  v.hp = 35.125
  g.combat.heal(v, v, 8.558333333333334)
  g.combat.shield(v, v, 7.125, 2)
  const hp = v.hp + v.shield
  assert.ok(!Number.isInteger(hp))
  const applied = g.combat.damage(a, v, 1000, { type: 'true' })
  assert.equal(applied, hp)
  assert.equal(v.hp, 0)
  assert.equal(v.shield, 0)
  assert.equal(v.score.deaths, 1)
  assert.equal(a.score.damage, Math.round(hp))
  assert.equal(v.score.taken, a.score.damage)
  assert.equal(v.score.healed, 9)
  const tower = g.world.units.find((u) => u.kind === 'tower' && u.team === 1)!
  tower.hp = 0.125
  g.combat.damage(a, tower, 1000, { type: 'true' })
  assert.equal(tower.hp, 0)
  assert.equal(a.score.towers, 1)
  const events = g.world.events.filter((e) => ['hit', 'heal', 'shield'].includes(e.type))
  assert.deepEqual(
    events.map((e) => e.amount),
    [9, 7, 51, 1],
  )
  for (const e of events) assert.ok(Number.isInteger(e.amount) && e.amount! >= 1)
})

test('tiny shield grants preserve precision, report only added shield and suppress zero events', () => {
  const g = fixture()
  const [a, v] = g.world.roster
  v.hp = 0.1
  g.combat.shield(v, v, 0.2, 3)
  g.combat.damage(a, v, 100, { type: 'true' })
  assert.equal(v.hp, 0)
  assert.equal(a.score.damage, 1)
  a.shield = a.stats.hp * 0.8 - 1.6
  g.combat.shield(a, a, 55, 2)
  g.combat.shield(a, a, 55, 3)
  assert.equal(a.shield, a.stats.hp * 0.8)
  // The second grant added nothing at the cap. It cannot extend the first.
  assert.equal(a.shieldUntil, 2)
  g.combat.effects.expire(a, 2)
  assert.equal(a.shield, 0)
  for (const amount of [0, -5, NaN, Infinity]) {
    g.combat.shield(a, a, amount, 2)
    g.combat.heal(a, a, amount)
  }
  assert.deepEqual(
    g.world.events.filter((e) => e.type === 'shield').map((e) => e.amount),
    [1, 2],
  )
  assert.equal(a.hp, a.stats.hp)
})

test('the field overlay rounds older fractional snapshots and hides invalid amounts', () => {
  assert.equal(combatText(43.68333333333334, false), '44')
  assert.equal(combatText(32.125, true), '+32')
  for (const n of [0.1, 0, -1, NaN, Infinity]) assert.equal(combatText(n, false), '')
})
