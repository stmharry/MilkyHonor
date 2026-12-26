import assert from 'node:assert/strict'
import test from 'node:test'
import { leaderboard } from '../server/leaderboard.ts'
import type { Moment, SavedMatch, SavedPlayer } from '../src/broadcast/history.ts'

const now = new Date(2026, 6, 12, 21).getTime()

function seat(name: string, values: Partial<SavedPlayer> = {}): SavedPlayer {
  return {
    name,
    human: true,
    team: 0,
    medal: '',
    hero: 'frog',
    kills: 0,
    deaths: 0,
    assists: 0,
    damage: 0,
    taken: 0,
    healed: 0,
    earned: 0,
    towers: 0,
    items: [],
    ...values,
  }
}

function match(id: string, endedAt: number, players: SavedPlayer[] = [], moments: Moment[] = []): SavedMatch {
  return {
    id,
    endedAt,
    mode: 'classic',
    winner: 0,
    seconds: 600,
    kills: { blue: 0, red: 0 },
    gold: [],
    milestones: [],
    players,
    moments,
  }
}

function kill(time: number, actor: number | null, multi: number): Moment {
  return { id: time, time, actor, multi, kind: 'kill', team: 0, victim: null, first: false, ace: false, steal: false }
}

test('the local party crosses midnight, excludes future games and rolls over at exactly 04:00', () => {
  const since = new Date(2026, 11, 31, 4).getTime()
  const midnight = new Date(2027, 0, 1).getTime()
  const until = new Date(2027, 0, 1, 4).getTime()
  const matches = [
    match('previous', since - 1),
    match('start', since),
    match('midnight', midnight),
    match('late', until - 1),
    match('next', until),
    match('future', until + 1),
  ]
  assert.deepEqual(leaderboard(matches, midnight), { since, until, games: 2, players: [], feats: [] })
  assert.equal(leaderboard(matches, until - 1).games, 3)
  assert.deepEqual(leaderboard(matches, until), {
    since: until,
    until: new Date(2027, 0, 2, 4).getTime(),
    games: 1,
    players: [],
    feats: [],
  })
})

test('local 04:00 cutoffs follow both daylight saving changes', () => {
  const previous = process.env.TZ
  try {
    process.env.TZ = 'America/New_York'
    for (const [month, day, hours] of [[2, 8, 23], [10, 1, 25]]) {
      const { since, until } = leaderboard([], new Date(2026, month, day, 3, 30).getTime())
      assert.equal(since, new Date(2026, month, day - 1, 4).getTime())
      assert.equal(until, new Date(2026, month, day, 4).getTime())
      assert.equal(until - since, hours * 3_600_000)
    }
  } finally {
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  }
})

test('normalized names combine MVP and SVP totals and keep the latest display name and tied records', () => {
  const old = match('old', now - 2, [
    seat(' JoSé ', { medal: 'MVP', kills: 8, deaths: 2, assists: 4, damage: 990 }),
  ], [kill(90, 0, 3)])
  const middle = match('middle', now - 1, [
    seat('josé', { team: 1, medal: 'SVP', kills: 4, deaths: 3, assists: 7, damage: 990 }),
  ])
  const last = match('last', now, [seat(' JOSE\u0301 ', { hero: 'cat', kills: 8, damage: 10 })])
  const matches = [old, last, middle, structuredClone(old)]
  const original = structuredClone(matches)
  const board = leaderboard(matches, now)
  assert.equal(board.games, 3)
  assert.deepEqual(board.players, [{
    name: 'JOSÉ',
    hero: 'cat',
    games: 3,
    wins: 2,
    mvps: 1,
    svps: 1,
    kills: 20,
    deaths: 5,
    assists: 11,
    damage: 1990,
    bestKills: 8,
    bestDamage: 990,
    bestMulti: 3,
    pentas: 0,
    lastMatch: 'last',
    killsMatch: 'last',
    damageMatch: 'middle',
  }])
  assert.deepEqual(board.feats, [
    { matchId: 'old', endedAt: now - 2, at: 90, name: 'JOSÉ', hero: 'frog', multi: 3 },
  ])
  assert.deepEqual(leaderboard([...matches].reverse(), now), board)
  assert.deepEqual(matches, original)
})

test('bots and ambiguous humans have no results or feats, but their games still count', () => {
  const bot = seat('Bea', { human: false, medal: 'MVP', kills: 99 })
  const shared = match('shared', now, [
    bot,
    seat(' Straße ', { kills: 10 }),
    seat('STRASSE', { team: 1, medal: 'SVP' }),
    seat('bea', { kills: 2 }),
  ], [kill(5, 0, 7), kill(10, 1, 5), kill(20, 2, 4), kill(30, 3, 2)])
  const solo = match('solo', now - 1, [seat('Straße', { kills: 1 })])
  const bots = match('bots', now - 2, [bot], [kill(30, 0, 5)])
  const board = leaderboard([solo, shared, bots], now)
  assert.equal(board.games, 3)
  assert.deepEqual(board.players.map((p) => [p.name, p.games, p.kills, p.mvps, p.svps]), [
    ['bea', 1, 2, 0, 0],
    ['Straße', 1, 1, 0, 0],
  ])
  assert.deepEqual(board.feats.map((f) => f.name), ['bea'])
})

test('only each chain peak counts, including interleaved actors, resets, repeats and 5+ kills', () => {
  const game = match('chains', now, [seat('A'), seat('B')], [
    kill(1, 0, 1),
    kill(2, 0, 2),
    kill(3, 1, 2),
    kill(4, 0, 3),
    kill(5, 0, 4),
    kill(6, 1, 3),
    kill(7, 0, 5),
    kill(7, 0, 5),
    kill(8, 0, 6),
    kill(9, null, 7),
    { ...kill(10, 0, 8), kind: 'tower' },
    kill(30, 0, 1),
    kill(32, 0, 2),
    kill(33, 0, 3),
    kill(34, 0, 4),
    kill(35, 0, 5),
    kill(50, 1, 1),
    kill(51, 1, 2),
    kill(52, 1, 3),
  ])
  const board = leaderboard([game], now)
  assert.deepEqual(board.players.map((p) => [p.name, p.bestMulti, p.pentas]), [['A', 6, 2], ['B', 3, 0]])
  assert.deepEqual(board.feats.map((f) => [f.name, f.multi, f.at]), [
    ['A', 6, 8],
    ['A', 5, 35],
    ['B', 3, 52],
    ['B', 3, 6],
  ])
})

test('MVPs rank ahead of wins and tied games have deterministic links and feats', () => {
  const matches = [
    match('z', now, [seat('Zed', { medal: 'MVP' }), seat('Ben'), seat('Ann')], [kill(10, 1, 2)]),
    match('a', now, [seat('BEN'), seat('Ann')], [kill(10, 0, 2)]),
    match('b', now - 1, [seat('Dee')]),
  ]
  const board = leaderboard(matches, now)
  assert.deepEqual(board.players.map((p) => p.name), ['Zed', 'Ann', 'BEN', 'Dee'])
  assert.equal(board.players[2].lastMatch, 'a')
  assert.deepEqual(board.feats.map((f) => f.matchId), ['a', 'z'])
  assert.deepEqual(leaderboard([...matches].reverse(), now), board)
})

test('the 100 best feats favor streak length then recency, without capping personal totals', () => {
  const matches = Array.from({ length: 102 }, (_, i) =>
    match(String(i), now - i, [seat('Ash')], [kill(20, 0, i === 101 ? 6 : 5)]),
  )
  const { players, feats } = leaderboard(matches, now)
  assert.equal(players[0].pentas, 102)
  assert.equal(feats.length, 100)
  assert.equal(feats[0].matchId, '101')
  assert.equal(feats[1].matchId, '0')
  assert.equal(feats.at(-1)?.matchId, '98')
})
