import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/sim/game.ts'
import { HERO_IDS, type Options, type PickConfig } from '../src/sim/types.ts'
import { lineup } from '../src/sim/units.ts'

const player: PickConfig = { hero: 'frog', team: 0, lane: 'mid', spell: 'heal', name: 'Player' }
const solo: Options = { mode: 'duel', players: [player] }

test('either side of a solo Duel can face every hero, including mirrors', () => {
  for (const team of [0, 1] as const) {
    for (const opponent of HERO_IDS) {
      const human = { ...player, team }
      const picks = lineup({ ...solo, players: [human], opponent }, () => 0)
      assert.equal(picks.length, 2)
      assert.deepEqual(picks[0], human)
      assert.equal(picks[1].team, 1 - team)
      assert.equal(picks[1].hero, opponent)
      assert.equal(picks[1].bot, true)
      assert.equal(picks[1].lane, 'mid')
    }
  }
})

test('a fresh seed rerolls a random Duel but keeps a fixed opponent and normal bot setup', () => {
  const options: Options = { ...solo, difficulty: 'hard', seed: 42 }
  const random = new Game(options)
  const fixed = new Game({ ...options, opponent: 'cat' })
  assert.equal(random.world.roster[1].hero, 'cat')
  assert.deepEqual(fixed.world.roster, random.world.roster)
  assert.equal(fixed.random(), random.random())

  const rematch = { ...options, seed: 1234 }
  assert.equal(new Game(rematch).world.roster[1].hero, 'egg')
  assert.equal(new Game({ ...rematch, opponent: 'cat' }).world.roster[1].hero, 'cat')
})

test('unavailable opponents fall back to the legal Duel pool', () => {
  const options: Options = { ...solo, pool: ['frog', 'cat', 'egg'], banned: ['cat'] }
  for (const opponent of ['cat', 'mai', undefined] as const) {
    assert.equal(lineup({ ...options, opponent }, () => 0)[1].hero, 'egg')
  }
  assert.equal(lineup({ ...options, opponent: 'frog' }, () => 0)[1].hero, 'frog')
})

test('an opponent choice has no effect outside a single human Duel', () => {
  const cases: Options[] = [
    { ...solo, mode: 'classic' },
    { ...solo, mode: 'aram' },
    { ...solo, players: [player, { ...player, team: 1, hero: 'egg' }] },
    { ...solo, players: [{ ...player, bot: true }] },
    { ...solo, players: [] },
  ]
  for (const options of cases) {
    assert.deepEqual(lineup({ ...options, opponent: 'mai' }, () => 0), lineup(options, () => 0))
  }
})
