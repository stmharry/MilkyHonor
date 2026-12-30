import assert from 'node:assert/strict'
import test from 'node:test'
import { ratings, type Medal } from '../src/meta/performance.ts'
import { report } from '../src/meta/report.ts'
import { HERO_IDS, type Frame, type Mode, type Score, type Team, type Unit } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'

function hero(id: number, team: Team, stats: Partial<Score> = {}) {
  const player = unit(id, 'hero', team, { x: -1, z: -1 })
  player.hero = HERO_IDS[id - 1]
  Object.assign(player.score, stats)
  return player
}

function finish(mode: Mode, winner: Team, roster: Unit[]): Frame {
  const kills: [number, number] = [0, 0]
  for (const p of roster) if (p.team !== 2) kills[p.team] += p.score.kills
  return {
    mode, winner, roster, kills, time: 600, tick: 12000,
    units: [], walls: [], zones: [], shots: [], events: [], runes: [], vanguard: [0, 0], tyrant: [0, 0],
  }
}

function evaluate(frame: Frame) {
  const before = structuredClone(frame)
  const awards = ratings(frame)
  assert.deepEqual(frame, before)
  assert.deepEqual(new Set(awards.keys()), new Set(frame.roster.map((p) => p.id)))
  for (const [id, award] of awards) {
    assert.ok(award.rating >= 0 && award.rating <= 16, `rating for ${id}: ${award.rating}`)
    assert.ok(Number.isInteger(award.rating * 10), `precision for ${id}: ${award.rating}`)
    assert.ok(award.medals.length <= 2)
    assert.equal(new Set(award.medals).size, award.medals.length)
    if (frame.mode !== 'duel') assert.equal(award.winner, false)
  }
  return awards
}

test('team ties go to the lowest IDs in either roster order, including an empty scoreboard', () => {
  for (const kills of [0, 3]) {
    const stats = { kills, deaths: kills }
    const frame = finish('classic', 1, [
      hero(9, 1, stats), hero(7, 0, stats), hero(4, 1, stats), hero(2, 0, stats),
    ])
    const awards = evaluate(frame)
    for (const [id, award] of awards) {
      assert.equal(award.medal, id === 4 ? 'MVP' : id === 2 ? 'SVP' : '')
      assert.deepEqual(award.medals, [])
    }
    assert.deepEqual(evaluate({ ...frame, roster: [...frame.roster].reverse() }), awards)
  }
})

test('ARAM awards each side’s highest performer even when the losing side dominates', () => {
  const frame = finish('aram', 0, [
    hero(2, 1, { deaths: 3 }), hero(1, 0, { deaths: 30 }),
    hero(8, 1, { kills: 30, damage: 180000, taken: 65000, healed: 50000, towers: 8000 }),
    hero(7, 0, { kills: 3, damage: 12234.5, taken: 4500 }),
  ])
  const awards = evaluate(frame)
  assert.equal(awards.get(7)!.medal, 'MVP')
  assert.equal(awards.get(8)!.medal, 'SVP')
  assert.equal(awards.get(1)!.medal, '')
  assert.equal(awards.get(2)!.medal, '')
  assert.deepEqual(evaluate({ ...frame, roster: [...frame.roster].reverse() }), awards)
})

test('ratings reward KDA, kill participation, damage dealt and taken, healing and tower damage', () => {
  function rating(stats: Partial<Score>, alliedKills = 10) {
    const me = hero(1, 0, { kills: 2, assists: 2, deaths: 4, ...stats })
    const ally = hero(2, 0, { kills: alliedKills, damage: 16000, taken: 20000, healed: 8000, towers: 4000 })
    return evaluate(finish('classic', 0, [me, ally, hero(3, 1, { kills: 4 })])).get(me.id)!.rating
  }
  const base = rating({})
  assert.ok(rating({ kills: 8 }, 4) > base, 'more kills')
  assert.ok(rating({ assists: 8 }) > base, 'more assists')
  assert.ok(rating({ deaths: 1 }) > base, 'same participation with fewer deaths')
  assert.ok(rating({}, 2) > base, 'same KDA with a larger share of team kills')
  for (const stat of ['damage', 'taken', 'healed', 'towers'] as const) {
    assert.ok(rating({ [stat]: 12000 }) > base, stat)
  }
})

test('positive stat leaders earn badges across both teams, one recipient per category', () => {
  const frame = finish('classic', 1, [
    hero(1, 0, { damage: 32000, taken: 8000, kills: 9, deaths: 3 }),
    hero(2, 1, { damage: 12000, taken: 40000, kills: 10, deaths: 2 }),
    hero(3, 1, { towers: 7500, assists: 3, deaths: 7 }),
    hero(4, 0, { towers: 2500, assists: 9, deaths: 7 }),
  ])
  const awards = evaluate(frame)
  for (const [id, medal] of [[1, 'damage'], [2, 'tank'], [3, 'tower'], [4, 'assist']] as const) {
    assert.deepEqual(awards.get(id)!.medals, [medal])
  }
})

test('highlight bits credit only the hero who earned each event', () => {
  const frame = finish('aram', 0, [
    hero(1, 0, { kills: 1, highlights: 1 }),
    hero(2, 1, { kills: 5, highlights: 2 }),
    hero(3, 0, { kills: 9, deaths: 1, highlights: 4 }),
    hero(4, 1, { kills: 10 }),
  ])
  const awards = evaluate(frame)
  assert.deepEqual(awards.get(1)!.medals, ['first'])
  assert.deepEqual(awards.get(2)!.medals, ['ace'])
  assert.deepEqual(awards.get(3)!.medals, ['legendary'])
  assert.deepEqual(awards.get(4)!.medals, [])
})

test('deathless high participation earns Unkillable, and a tied rating prefers fewer deaths before seat order', () => {
  const frame = finish('classic', 0, [
    hero(1, 0, { kills: 4, assists: 4, deaths: 2 }),
    hero(2, 0, { kills: 4, assists: 4 }),
    hero(3, 1, { taken: 9000, deaths: 8 }),
  ])
  const a = evaluate(frame)
  assert.equal(a.get(1)!.rating, a.get(2)!.rating)
  assert.equal(a.get(2)!.medal, 'MVP')
  assert.deepEqual(a.get(2)!.medals, ['tank', 'assist'])
  assert.deepEqual(a.get(3)!.medals, ['tank'])
  frame.winner = null
  for (const row of evaluate(frame).values()) assert.equal(row.medal, '')
})

test('a player with several qualifying events and stats keeps two distinct earned badges', () => {
  const leader = hero(1, 0, { kills: 12, highlights: 1 | 2 | 4, damage: 42000 })
  const awards = evaluate(finish('classic', 0, [leader, hero(2, 1, { deaths: 12 })]))
  const earned = new Set<Medal>(['first', 'ace', 'legendary', 'damage'])
  const badges = awards.get(leader.id)!.medals
  assert.equal(badges.length, 2)
  assert.ok(badges.every((badge) => earned.has(badge)))
})

test('Duel marks only the winning player, with no team or individual medals', () => {
  const blue = hero(1, 0, { kills: 9, damage: 24000, highlights: 1 | 4 })
  const red = hero(2, 1, { towers: 6300, deaths: 9 })
  for (const winner of [0, 1] as const) {
    const awards = evaluate(finish('duel', winner, [red, blue]))
    for (const player of [red, blue]) {
      const award = awards.get(player.id)!
      assert.equal(award.winner, player.team === winner)
      assert.equal(award.medal, '')
      assert.deepEqual(award.medals, [])
    }
  }
})

test('the final report includes roster awards and equipment even with no visible units', () => {
  const me = hero(4, 1, { kills: 2, damage: 12345, highlights: 1 })
  me.items = ['axe', 'treads']
  me.augments = ['goose']
  me.level = 6
  const frame = finish('aram', 1, [hero(2, 0, { deaths: 2 }), me])
  const awards = evaluate(frame)
  const before = structuredClone(frame)
  const result = report(frame, me.id)!
  assert.deepEqual(frame, before)
  assert.equal(result.players.length, awards.size)
  for (const { id, rating, medal, medals, winner } of result.players) {
    assert.deepEqual({ rating, medal, medals, winner }, awards.get(id))
  }
  assert.deepEqual(result.me.items, me.items)
  assert.deepEqual(result.me.augments, me.augments)
  assert.equal(result.me.level, me.level)
})
