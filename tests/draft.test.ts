import { test } from 'node:test'
import assert from 'node:assert/strict'
import { draftBans, matchSeats, rankPicks } from '../src/meta/draft.ts'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { HERO_IDS, LANES, type PickConfig } from '../src/sim/types.ts'

test('each possible ban preserves ten unique picks, all feasible flex picks and every lane', () => {
  for (const [i, removed] of HERO_IDS.entries()) {
    const seed = i * 13579
    const preferred = HERO_IDS[(i + 1) % HERO_IDS.length]
    const bans = draftBans(seed, removed, preferred)
    assert.deepEqual(bans, draftBans(seed, removed, preferred))
    assert.equal(new Set(bans).size, 2)
    assert.ok(!bans.includes(preferred))
    for (const hero of HERO_IDS)
      for (const lane of heroes[hero].lanes) {
        const result = matchSeats(seed, bans, hero, lane)
        if (bans.includes(hero)) {
          assert.equal(result, undefined)
          continue
        }
        if (!result) {
          assert.ok(removed === 'bottle' || removed === 'egg')
          assert.equal(hero, 'trickster')
          assert.equal(lane, 'mid')
          assert.ok(matchSeats(seed, bans, hero, 'roam'))
          continue
        }
        assert.ok(result)
        assert.deepEqual(result[0], { hero, lane, team: 0 })
        assert.equal(new Set(result.map((p) => p.hero)).size, 10)
        for (const team of [0, 1])
          assert.deepEqual(new Set(result.filter((p) => p.team === team).map((p) => p.lane)), new Set(LANES))
        for (const p of result) {
          assert.ok(!bans.includes(p.hero))
          assert.ok(heroes[p.hero].lanes.includes(p.lane))
        }
      }
  }
})

test('ranked starts from the locked hero, spell, equipment, arcana and cosmetics, then fills nine AI seats', () => {
  const me: PickConfig = {
    hero: 'fish',
    team: 0,
    lane: 'mid',
    name: '小王',
    spell: 'execute',
    build: ['void', 'echo', 'mask', 'tome', 'stasis', 'cap'],
    runes: ['magic', 'health', 'haste'],
    skin: 'ink',
    head: 'exam',
    face: 'bandage',
    back: 'sticker',
  }
  const bans = draftBans(43, 'tea', me.hero)
  const players = rankPicks(43, bans, me)
  assert.deepEqual(players, rankPicks(43, bans, me))
  assert.notDeepEqual(players, rankPicks(150, bans, me))
  const game = new Game({ mode: 'classic', seed: 43, ranked: true, banned: bans, players })
  assert.equal(game.world.roster.filter((u) => u.bot).length, 9)
  const [u] = game.world.roster
  for (const key of ['hero', 'lane', 'spell', 'name', 'build', 'runes', 'skin', 'head', 'face', 'back'] as const)
    assert.deepEqual(u[key], me[key])
  assert.ok(!u.bot)
  assert.ok(players.filter((p) => p.lane === 'jungle').every((p) => p.spell === 'smite'))
  assert.throws(() => rankPicks(43, bans, { ...me, hero: 'tea' }))
  assert.throws(() => rankPicks(43, bans, { ...me, lane: 'clash' }))
})
