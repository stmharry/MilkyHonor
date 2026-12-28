import assert from 'node:assert/strict'
import test from 'node:test'
import { matchmake, nextPop } from '../server/matchmaker.ts'
import type { Entrant, Pop, Ticket } from '../server/matched.ts'
import { LANES } from '../src/sim/types.ts'

function ticket(size = 1, since = 0, options: Partial<Entrant> = {}): Ticket {
  const members = Array.from({ length: size }, (): Entrant => ({
    mode: 'ranked',
    peer: { send() {}, close() {}, buffered: () => 0 },
    pick: { name: 'Player', team: 1, lane: 'mid', hero: 'frog', spell: 'flash' },
    primary: 'fill',
    secondary: 'fill',
    allowBots: true,
    mmr: 1000,
    stars: 0,
    ...options,
  }))
  return { members, since }
}

function checkSeats(pop: Pop) {
  assert.equal(new Set(pop.players.map((p) => p.team + p.lane)).size, pop.players.length)
  for (const { members } of pop.tickets) {
    const assignments = members.map((member) => pop.players.find((p) => p.peer === member.peer)!)
    assert.ok(assignments.every((p) => p.team === assignments[0].team))
    for (const [i, { lane, team, ...original }] of assignments.entries()) {
      assert.ok(LANES.includes(lane))
      assert.deepEqual(original, members[i])
    }
  }
}

test('ten mixed-rank solos pop immediately with even totals and all primaries, without mutating picks', () => {
  const queue = LANES.flatMap((primary, i) =>
    [-1, 1].map((sign) => ticket(1, 100, { primary, mmr: 1000 + sign * i * 200, stars: 16 + sign * i * 4 })),
  )
  queue.forEach((t) => Object.freeze(t.members[0].pick))
  const input = Object.freeze(queue.slice())
  assert.equal(nextPop(input, 100), 100)
  const pop = matchmake(input, 100)!
  assert.equal(pop.mode, 'ranked')
  assert.equal(pop.difficulty, 'hard')
  assert.equal(pop.players.length, 10)
  checkSeats(pop)
  assert.ok(pop.players.every((p) => p.lane === p.primary))
  for (const side of [0, 1]) {
    const team = pop.players.filter((p) => p.team === side)
    assert.equal(team.length, 5)
    assert.equal(
      team.reduce((sum, p) => sum + p.mmr, 0),
      5000,
    )
    assert.equal(
      team.reduce((sum, p) => sum + p.stars, 0),
      80,
    )
  }
  assert.deepEqual(matchmake(input, 100), pop)
})

test('solo grace is 15 seconds, humans only waits indefinitely, a late join uses the oldest clock', () => {
  const first = ticket(1, 750)
  assert.equal(nextPop([], 750), Infinity)
  assert.equal(nextPop([first], 750), 15_750)
  assert.equal(matchmake([first], 15_749), undefined)
  assert.equal(matchmake([first], 15_750)!.difficulty, 'easy')
  first.members[0].allowBots = false
  assert.equal(nextPop([first], 20_000), Infinity)
  assert.equal(matchmake([first], 20_000), undefined)
  const second = ticket(1, 20_000, { stars: 10 })
  assert.equal(nextPop([second, first], 20_000), 20_000)
  const pop = matchmake([second, first], 20_000)!
  assert.equal(pop.difficulty, 'normal')
  assert.deepEqual(pop.tickets, [first, second])
  assert.deepEqual(
    pop.players.map((p) => p.team),
    [0, 1],
  )
})

test('modes wait independently and a duo alone counts as two humans for the 10 second grace', () => {
  const solo = ticket()
  const pair = ticket(2, 500, { mode: 'aram', allowBots: false })
  const queue = [solo, pair]
  assert.equal(nextPop(queue, 500), 10_500)
  assert.equal(matchmake(queue, 10_499), undefined)
  const pop = matchmake(queue, 10_500)!
  assert.equal(pop.mode, 'aram')
  assert.deepEqual(pop.tickets, [pair])
  checkSeats(pop)
  assert.equal(matchmake(queue, 15_000)!.mode, 'ranked')
})

test('nine humans wait the full grace even when a priority party joins late', () => {
  const first = ticket(3, 125)
  const late = { ...ticket(4, 10_000), priority: true }
  const queue = [first, ticket(2, 150), late]
  assert.equal(nextPop(queue, 10_000), 10_125)
  assert.equal(matchmake(queue, 10_124), undefined)
  const pop = matchmake(queue, 10_125)!
  assert.equal(pop.tickets[0], late)
  assert.equal(pop.players.length, 9)
  assert.equal(pop.players.filter((p) => p.team === 0).length, 4)
  checkSeats(pop)
})

test('incompatible parties wait for grace or compatible seats, with ARAM lane IDs independent of preferences', () => {
  const options = { mode: 'aram', primary: 'roam', secondary: 'mid' } as const
  const queue = [ticket(4, 0, options), ticket(4, 1, options), ticket(2, 2, options)]
  assert.equal(nextPop(queue, 2), 10_000)
  assert.equal(matchmake(queue, 9999), undefined)
  assert.equal(matchmake(queue, 10_000)!.players.length, 8)
  queue.push(ticket(1, 3, options), ticket(1, 4, options))
  assert.equal(nextPop(queue, 4), 4)
  const pop = matchmake(queue, 4)!
  assert.equal(pop.players.length, 10)
  assert.ok(!pop.tickets.includes(queue[2]))
  checkSeats(pop)
  for (const side of [0, 1])
    assert.deepEqual(
      pop.players.filter((p) => p.team === side).map((p) => p.lane),
      LANES,
    )
})

test('headcount beats rating, then MMR and stars break ties before lane requests', () => {
  const queue = [0, 1, 3, 4].map((stars) => ticket(1, 0, { stars, primary: stars % 4 ? 'mid' : 'farm' }))
  const team = (pop: Pop) => pop.players.filter((p) => p.team === 0).map((p) => p.stars)
  assert.deepEqual(team(matchmake(queue, 10_000)!), [0, 4])
  queue[0].members[0].mmr = 3000
  queue[3].members[0].mmr = 1500
  assert.deepEqual(team(matchmake(queue, 10_000)!), [0, 3])
})

test('ranked parties optimize primary, then secondary preferences and leave free seats for fill', () => {
  const party = ticket(5)
  const [a, b, c, d] = party.members
  a.primary = b.primary = 'mid'
  a.secondary = 'roam'
  b.secondary = 'farm'
  c.primary = 'farm'
  d.primary = 'jungle'
  const pop = matchmake([party], 10_000)!
  checkSeats(pop)
  assert.deepEqual(
    pop.players.map((p) => p.lane),
    ['roam', 'mid', 'farm', 'jungle', 'clash'],
  )
})

test('returned tickets go first, FIFO within priority, and a busy queue retains ticket identity', () => {
  const queue = Array.from({ length: 256 }, (_, i) => ticket(1, i))
  queue[250].priority = queue[253].priority = true
  const pop = matchmake(queue.slice().reverse(), 300)!
  const expected = [queue[250], queue[253], ...queue.slice(0, 8)]
  assert.equal(pop.tickets.length, expected.length)
  expected.forEach((t, i) => assert.equal(pop.tickets[i], t))
})
