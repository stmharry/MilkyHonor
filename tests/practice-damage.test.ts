import assert from 'node:assert/strict'
import test from 'node:test'
import { skillCooldown } from '../src/sim/cooldowns.ts'
import { LocalSession, STEP } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'

function training() {
  const session = new LocalSession({
    mode: 'duel',
    players: [{ hero: 'frog', team: 0, lane: 'mid', name: 'Player', spell: 'flash' }],
  }, 'practice')
  const { combat, world } = session.game
  const [hero, dummy] = world.roster
  assert.equal(dummy.dummy, true)
  const practice = session.practice!
  function advance(ticks: number) {
    for (let i = 0; i < ticks; i++) session.advance(STEP)
  }
  return { combat, world, hero, dummy, practice, advance }
}

test('practice defense reduces physical and magic hits and starts a fresh measurement', () => {
  const { combat, hero, dummy, practice } = training()
  for (const [defense, expected] of [[0, 300], [100, 150], [200, 100]] as const) {
    practice.command(defense)
    assert.equal(practice.defense, defense)
    assert.equal(dummy.hp, dummy.stats.hp)
    assert.equal(practice.meter.total, 0)
    assert.equal(combat.damage(hero, dummy, 300), expected)
    assert.equal(practice.meter.type, 'physical')
    assert.equal(practice.meter.last, expected)
    assert.equal(combat.damage(hero, dummy, 300, { type: 'magic' }), expected)
    assert.equal(practice.meter.type, 'magic')
    assert.equal(practice.meter.last, expected)
    assert.equal(practice.meter.total, 2 * expected)
  }
})

test('armor shred affects only physical damage and invulnerability blocks even true damage', () => {
  const { combat, hero, dummy, practice } = training()
  practice.command(200)
  combat.apply(hero, dummy, 'armorShred', 2, 0.5)
  assert.equal(combat.damage(hero, dummy, 300), 150)
  assert.equal(combat.damage(hero, dummy, 300, { type: 'magic' }), 100)
  assert.equal(combat.damage(hero, dummy, 300, { type: 'true' }), 300)
  assert.equal(practice.meter.type, 'true')
  assert.equal(practice.meter.last, 300)
  assert.equal(practice.meter.total, 550)

  const hp = dummy.hp
  combat.apply(dummy, dummy, 'invulnerable', 1)
  assert.equal(combat.damage(hero, dummy, 99, { type: 'true' }), 0)
  assert.equal(dummy.hp, hp)
  assert.equal(practice.meter.last, 300)
  assert.equal(practice.meter.total, 550)
})

test('repeated overkill counts each full rounded hit once without killing the dummy', () => {
  const { combat, world, hero, dummy, practice } = training()
  const amounts: number[] = []
  for (const extra of [10.4, 20.6, 30.5]) {
    const raw = dummy.stats.hp + extra
    combat.damage(hero, dummy, raw, { type: 'true' })
    amounts.push(Math.round(raw))
    const hits = world.events.filter(e => e.type === 'hit' && e.target === dummy.id)
    assert.deepEqual(hits.map(e => e.amount), amounts)
    assert.equal(practice.meter.last, amounts.at(-1))
    assert.equal(practice.meter.total, amounts.reduce((sum, n) => sum + n, 0))
    assert.ok(dummy.hp > 0)
  }
  assert.deepEqual(world.kills, [0, 0])
  assert.equal(dummy.score.deaths, 0)
})

test('the dummy refills and clears the meter three seconds after the most recent hit', () => {
  const { combat, hero, dummy, practice, advance } = training()
  combat.damage(hero, dummy, 100, { type: 'true' })
  advance(1 / STEP)
  combat.damage(hero, dummy, 50, { type: 'true' })
  assert.ok(practice.meter.dps > 0)
  advance(3 / STEP - 1)
  assert.ok(dummy.hp < dummy.stats.hp)
  assert.equal(practice.meter.total, 150)
  advance(1)
  assert.equal(dummy.hp, dummy.stats.hp)
  assert.equal(practice.meter.total, 0)
  assert.equal(practice.meter.last, 0)
  assert.equal(practice.meter.dps, 0)

  combat.damage(hero, dummy, 42, { type: 'true' })
  assert.equal(practice.meter.total, 42)
  practice.command('dummy')
  assert.equal(dummy.hp, dummy.stats.hp)
  assert.equal(practice.meter.total, 0)
})

test('Zero CD gives free casts every 0.25s, then restores normal haste, flat reduction and mana cost', () => {
  const { combat, hero, practice, advance } = training()
  const skill = heroes.frog.skills[0]
  const cast = () => combat.cast(hero, { type: 'skill', slot: 0 })
  if (practice.zeroCd) practice.command('zeroCd')
  combat.apply(hero, hero, 'blue', 20, 25)
  assert.ok(hero.stats.haste > 0 && hero.stats.flatCdr > 0)
  const normal = skillCooldown(hero, 0, skill.cd)
  const mana = hero.mp
  assert.ok(cast())
  assert.equal(hero.cd[0], normal)
  assert.equal(hero.mp, mana - skill.cost)
  advance(Math.ceil(normal / STEP))

  practice.command('zeroCd')
  assert.equal(practice.zeroCd, true)
  assert.ok(cast())
  assert.equal(hero.cd[0], 0.25)
  assert.equal(hero.mp, hero.stats.mp)
  advance(0.25 / STEP - 1)
  assert.equal(cast(), false)
  advance(1)
  assert.ok(cast())
  assert.equal(hero.mp, hero.stats.mp)
  advance(0.25 / STEP)

  practice.command('zeroCd')
  assert.equal(practice.zeroCd, false)
  const before = hero.mp
  assert.ok(cast())
  assert.equal(hero.cd[0], normal)
  assert.equal(hero.mp, before - skill.cost)
})
