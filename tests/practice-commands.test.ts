import assert from 'node:assert/strict'
import test from 'node:test'
import { validate } from '../server/validation.ts'
import { VERSION } from '../src/net/protocol.ts'
import { Game, LocalSession, STEP } from '../src/sim/game.ts'
import { items } from '../src/sim/items.ts'
import { dist, pos } from '../src/sim/math.ts'
import { HERO_IDS, MODES, type Input, type Options, type PickConfig } from '../src/sim/types.ts'
import { refresh } from '../src/sim/units.ts'

const build = ['grip', 'axe', 'edge', 'heart', 'ferment', 'sky']
const player: PickConfig = {
  name: 'Player', team: 0, hero: 'frog', lane: 'mid', spell: 'cleanse',
  build, runes: ['guard', 'force', 'haste'],
}
const duel: Options = { mode: 'duel', players: [player] }

function sandbox() {
  const session = new LocalSession(duel, 'practice')
  const [hero, dummy] = session.game.world.roster
  const center = { x: session.arena.width / 2, z: session.arena.height / 2 }
  return { session, practice: session.practice!, hero, dummy, center }
}

test('every hero enters practice with the chosen Duel loadout and only an enemy dummy', () => {
  for (const hero of HERO_IDS) {
    const session = new LocalSession({ ...duel, players: [{ ...player, hero }] }, 'practice')
    const { roster, units } = session.game.world
    const [me, dummy] = roster
    assert.ok(session.practice, hero)
    assert.equal(roster.length, 2, hero)
    assert.deepEqual(units, roster, hero)
    assert.equal(me.id, session.id, hero)
    assert.equal(me.hero, hero)
    assert.equal(me.spell, player.spell, hero)
    assert.deepEqual(me.build, build, hero)
    assert.deepEqual(me.runes, player.runes, hero)
    assert.equal(dummy.kind, 'hero', hero)
    assert.notEqual(dummy.team, me.team, hero)
    assert.equal(dummy.dummy, true, hero)
    session.dispose()
  }
})

test('level increases by one and max stops at 15 with refreshed hero stats', () => {
  const { practice, hero } = sandbox()
  const expected = structuredClone(hero)
  for (const [action, level] of [['level', hero.level + 1], ['max', 15], ['level', 15]] as const) {
    practice.command(action)
    expected.level = level
    refresh(expected, true)
    assert.equal(hero.level, level)
    assert.deepEqual(hero.stats, expected.stats)
    assert.equal(hero.hp, expected.hp)
    assert.equal(hero.mp, expected.mp)
  }
})

test('gold grants add 5,000 each and fund a six-slot build with working passive and active effects at center', () => {
  const { session, practice, hero, center } = sandbox()
  assert.ok(dist(hero, center) < 8)
  const start = hero.gold
  practice.command('gold')
  assert.equal(hero.gold, start + 5000)
  practice.command('gold')
  assert.equal(hero.gold, start + 10000)
  const hp = hero.stats.hp
  for (const item of build) session.input({ action: { type: 'buy', item } })
  assert.deepEqual(hero.items, build)
  assert.equal(hero.gold, start + 10000 - build.reduce((sum, id) => sum + items[id].price, 0))
  assert.ok(hero.stats.hp > hp)

  // Ferment heals an idle wearer for more than ordinary regeneration.
  hero.hp = hero.stats.hp / 2
  session.advance(STEP)
  assert.ok(hero.hp > hero.stats.hp * 0.52)
  session.input({ action: { type: 'active' } })
  assert.ok(hero.buffs.reduction)
  assert.ok(hero.activeCd > 0)
})

test('dummy follows the relocated hero on demand and reset restores the hero at center with gear intact', () => {
  const { session, practice, hero, dummy, center } = sandbox()
  practice.command('gold')
  session.input({ action: { type: 'buy', item: 'sky' } })
  const away = { x: center.x / 2, z: center.z }
  Object.assign(hero, away)
  Object.assign(dummy, session.arena.bases[1])
  practice.command('dummy')
  assert.deepEqual(pos(hero), away)
  assert.ok(dist(hero, dummy) >= hero.r + dummy.r && dist(hero, dummy) < 8)

  hero.hp = hero.mp = 1
  hero.cd = [1, 2, 3]
  hero.attackCd = hero.spellCd = hero.healCd = hero.activeCd = 4
  practice.command('reset')
  assert.ok(dist(hero, center) < 8)
  assert.deepEqual(hero.items, ['sky'])
  assert.equal(hero.hp, hero.stats.hp)
  assert.equal(hero.mp, hero.stats.mp)
  assert.deepEqual(hero.cd, [0, 0, 0])
  assert.deepEqual([hero.attackCd, hero.spellCd, hero.healCd, hero.activeCd], [0, 0, 0, 0])
})

test('only a locally requested Duel can enable practice, even with spoofed options', () => {
  for (const mode of MODES) {
    const options = { ...duel, mode }
    const spoofed = { ...options, practice: true }
    const normal = new Game(options).world
    assert.ok(!normal.roster.some(u => u.dummy), mode)
    assert.deepEqual(new Game(spoofed).world, normal, mode)
    const local = new LocalSession(spoofed)
    assert.ok(!local.practice, mode)
    assert.deepEqual(local.game.world, normal, mode)
    if (mode === 'duel') continue
    const requested = new LocalSession(spoofed, 'practice')
    assert.ok(!requested.practice, mode)
    assert.deepEqual(requested.game.world, normal, mode)
  }
})

test('practice commands cannot travel through ordinary local or network input', () => {
  const keys = new Set(Object.keys(items))
  const inputs = [
    { practice: 'gold' },
    { action: { type: 'practice', command: 'max' } },
    { action: { type: 'gold' } },
  ]
  for (const input of inputs) assert.equal(validate({ v: VERSION, type: 'input', seq: 1, input }, keys), false)
  const local = new LocalSession(duel)
  const { session: training, practice } = sandbox()
  assert.ok(!local.practice)
  for (const session of [local, training]) {
    const before = structuredClone(session.game.world)
    for (const input of inputs) session.input(input as Input)
    assert.deepEqual(session.game.world, before)
  }
  const balance = local.game.world.roster[0].gold
  practice.command('gold')
  assert.equal(local.game.world.roster[0].gold, balance)
})
