import assert from 'node:assert/strict'
import test from 'node:test'
import type { FoundMatch } from '../server/matched.ts'
import { Queue } from '../server/queue.ts'
import type { Peer } from '../server/rooms.ts'
import type { QueueEntry, QueueReply } from '../src/net/queue-types.ts'
import type { Ranked } from '../src/progression.ts'

class Player implements Peer {
  messages: QueueReply[] = []
  constructor(public accountId?: string) {}
  send(data: string | Uint8Array) {
    assert.equal(typeof data, 'string')
    this.messages.push(JSON.parse(data as string))
  }
  buffered() {
    return 0
  }
  close() {}
  last<T extends QueueReply['type']>(type: T) {
    const msg = this.messages.at(-1)
    assert.equal(msg?.type, type)
    return msg as Extract<QueueReply, { type: T }>
  }
}

const epoch = 1_800_000_000_000
const rank: Ranked = {
  season: 1,
  mmr: 1700,
  stars: 23,
  protection: 50,
  wins: 23,
  losses: 0,
  peakStars: 23,
  streak: 23,
  mvps: 1,
  cooldownUntil: 0,
}
const entry: QueueEntry = {
  mode: 'aram',
  pick: { name: 'Frog', team: 0, hero: 'frog', lane: 'mid', spell: 'flash' },
  primary: 'mid',
  secondary: 'fill',
  allowBots: true,
}
const join = { ...entry, type: 'queue:join' } as const
const ranked = { ...join, mode: 'ranked' } as const
const party = { ...entry, type: 'queue:party' } as const
const ready = (matchId: string, accept = true) => ({ type: 'queue:ready', matchId, accept }) as const

function setup(success = true) {
  const launches: FoundMatch[] = []
  const penalties: [string, number][] = []
  const queue = new Queue({
    launch: (match) => {
      launches.push(match)
      return success
    },
    penalize: (id, until) => penalties.push([id, until]),
    epoch: () => epoch,
  })
  return { queue, launches, penalties }
}

test('ranked admission uses the server record and reserves the identity until handoff', () => {
  const { queue, launches } = setup()
  const guest = new Player()
  const a = new Player('private-account')
  const copy = new Player(a.accountId)
  queue.handle(guest, ranked, 0, rank)
  assert.equal(guest.last('queue:error').reason, 'login')
  queue.handle(a, ranked, 0)
  assert.equal(a.last('queue:error').reason, 'login')
  queue.handle(a, ranked, 0, { ...rank, activeMatchCode: '1234' })
  assert.equal(a.last('queue:error').reason, 'active')
  queue.handle(a, ranked, 0, { ...rank, cooldownUntil: epoch + 100 })
  assert.deepEqual(a.last('queue:error'), { type: 'queue:error', reason: 'cooldown', retryMs: 100 })
  queue.handle(a, { type: 'queue:resume' }, 0)
  assert.equal(queue.linked(a), false)
  queue.handle(a, ranked, 1.25, rank)
  queue.handle(a, join, 2)
  assert.equal(a.last('queue:error').reason, 'busy')
  queue.handle(copy, party, 2)
  assert.equal(copy.last('queue:error').reason, 'busy')
  assert.equal(queue.update(15_001), 15_001.25)
  assert.equal(queue.update(15_001.25), 27_001.25)
  assert.deepEqual(queue.counts(), { ranked: 0, aram: 0 })
  queue.handle(copy, join, 16_000)
  assert.equal(copy.last('queue:error').reason, 'busy')
  const { matchId } = a.last('queue:found')
  queue.handle(a, ready(matchId), 27_001)
  queue.handle(a, ready(matchId), 27_001)
  assert.equal(launches.length, 1)
  assert.equal(launches[0].players[0].accountId, a.accountId)
  assert.equal(launches[0].players[0].mmr, rank.mmr)
  assert.equal(launches[0].players[0].stars, rank.stars)
  assert.doesNotMatch(JSON.stringify(a.messages), /private-account|mmr|stars/)
  assert.equal(queue.linked(a), false)
  assert.equal(queue.update(27_002), Infinity)
})

test('invite codes are mode-specific, leader-only, limited to five and retired at start', () => {
  const { queue, launches } = setup()
  const players = Array.from({ length: 6 }, () => new Player())
  const [leader, next, , , , late] = players
  queue.handle(leader, party, 0)
  const { code } = leader.last('queue:party')
  assert.match(code, /^\d{4}$/)
  const other = new Player('other')
  queue.handle(other, { ...party, mode: 'ranked', code }, 0, rank)
  assert.equal(other.last('queue:error').reason, 'party')
  for (const p of players.slice(1)) queue.handle(p, { ...party, code }, 1)
  assert.equal(late.last('queue:error').reason, 'full')
  assert.equal(queue.linked(late), false)
  assert.equal(next.last('queue:party').leader, false)
  queue.handle(next, { type: 'queue:start' }, 2)
  assert.equal(next.last('queue:error').reason, 'party')
  queue.disconnect(leader, 3)
  assert.equal(next.last('queue:party').leader, true)
  assert.equal(queue.counts().aram, 0)
  assert.equal(queue.update(20_000), Infinity)
  queue.handle(next, { type: 'queue:start' }, 20_000)
  queue.handle(late, { ...party, code }, 20_001)
  assert.equal(late.last('queue:error').reason, 'party')
  assert.equal(next.last('queue:status').count, 4)
  assert.equal(queue.update(29_999), 30_000)
  queue.update(30_000)
  const { matchId } = next.last('queue:found')
  for (const p of players.slice(1, 5)) queue.handle(p, ready(matchId), 30_001)
  assert.equal(launches[0].tickets.length, 1)
  assert.equal(new Set(launches[0].players.map((p) => p.team)).size, 1)
})

test('a second human shortens the wait and each player sees their own ready state', () => {
  const { queue } = setup()
  const a = new Player(),
    b = new Player()
  queue.handle(a, { ...join, allowBots: false }, 0)
  assert.equal(queue.update(9000), Infinity)
  queue.handle(b, join, 9500)
  assert.equal(a.last('queue:status').count, 2)
  assert.equal(queue.update(9999), 10_000)
  assert.equal(queue.update(10_000), 22_000)
  const { matchId } = a.last('queue:found')
  queue.handle(a, ready(matchId), 10_001.5)
  queue.handle(a, ready(matchId), 10_002)
  assert.equal(a.last('queue:found').ready, true)
  assert.deepEqual(b.last('queue:found'), {
    type: 'queue:found',
    matchId,
    mode: 'aram',
    deadline: epoch + 12_000,
    remainingMs: 11_999,
    total: 2,
    accepted: 1,
    ready: false,
  })
  queue.handle(b, ready(matchId, false), 10_004)
  assert.equal(b.last('queue:error').reason, 'declined')
  assert.deepEqual(a.last('queue:status'), {
    type: 'queue:status',
    mode: 'aram',
    elapsedMs: 10_004,
    priority: true,
    count: 1,
  })
  assert.equal(queue.update(10_004), Infinity)
})

test('decline restores accepted players ahead of waiting tickets and ignores stale replies', () => {
  const { queue } = setup()
  // With all arrival times equal, FIFO alone would put a behind all ten waiting players.
  const first = Array.from({ length: 10 }, () => new Player())
  const waiting = Array.from({ length: 10 }, () => new Player())
  for (const p of first) queue.handle(p, join, 0)
  assert.equal(queue.update(0), 12_000)
  const [a, b] = first
  const { matchId } = a.last('queue:found')
  for (const p of waiting) queue.handle(p, join, 0)
  queue.handle(a, ready(matchId), 1)
  queue.handle(b, ready(matchId, false), 2)
  assert.equal(first[2].last('queue:status').priority, undefined)
  assert.equal(a.last('queue:status').priority, true)
  assert.equal(queue.update(2), 10_000)
  const replacement = a.last('queue:found')
  assert.equal(replacement.total, 10)
  assert.notEqual(replacement.matchId, matchId)
  assert.equal(waiting.at(-1)!.last('queue:status').count, 9)
  queue.handle(a, ready(matchId, false), 3)
  assert.equal(a.last('queue:found'), replacement)
})

test('deadline wins a late accept and repeated refusals persist a bounded cooldown across sockets', () => {
  const { queue, penalties, launches } = setup()
  const a = new Player('signed'),
    b = new Player()
  queue.handle(a, join, 0, rank)
  queue.handle(b, { ...join, allowBots: false }, 0)
  queue.update(10_000)
  const { matchId } = a.last('queue:found')
  queue.handle(b, ready(matchId), 21_999)
  queue.handle(a, ready(matchId), 22_000)
  assert.equal(a.last('queue:error').reason, 'expired')
  assert.equal(b.last('queue:status').priority, true)
  assert.equal(queue.update(22_000), Infinity)
  assert.equal(launches.length, 0)
  queue.disconnect(a, 22_001)
  const copy = new Player(a.accountId)
  queue.handle(copy, join, 22_002, rank)
  queue.update(22_002)
  queue.handle(copy, { type: 'queue:cancel' }, 22_003)
  assert.deepEqual(penalties, [['signed', epoch + 20_000]])
  assert.equal(queue.linked(copy), false)
  queue.handle(a, ranked, 42_002.5, rank)
  assert.deepEqual(a.last('queue:error'), { type: 'queue:error', reason: 'cooldown', retryMs: 1 })
  queue.handle(a, ranked, 42_003, rank)
  assert.equal(a.last('queue:status').count, 1)
  queue.disconnect(a, 42_004)
  queue.handle(b, { type: 'queue:cancel' }, 42_005)
  assert.deepEqual(queue.counts(), { aram: 0, ranked: 0 })
})

test('timeout removes only nonresponders and a disconnected party member cannot launch', () => {
  const { queue, launches } = setup()
  const a = new Player(),
    b = new Player(),
    c = new Player()
  queue.handle(a, party, 0)
  queue.handle(b, { ...party, code: a.last('queue:party').code }, 0)
  queue.handle(a, { type: 'queue:start' }, 0)
  queue.handle(c, join, 1)
  queue.update(10_000)
  const { matchId } = a.last('queue:found')
  queue.handle(a, ready(matchId), 10_001)
  queue.handle(b, ready(matchId), 10_002)
  assert.equal(queue.update(22_000), 34_000)
  assert.equal(c.last('queue:error').reason, 'expired')
  assert.equal(queue.linked(c), false)
  assert.equal(a.last('queue:found').total, 2)
  queue.disconnect(b, 22_001)
  assert.equal(queue.linked(b), false)
  assert.equal(a.last('queue:status').priority, true)
  queue.update(22_001)
  queue.handle(a, ready(a.last('queue:found').matchId), 22_002)
  assert.deepEqual(
    launches[0].players.map((p) => p.peer),
    [a],
  )
})

test('identity loss and refused room allocation both release every reserved seat', () => {
  for (const lost of [true, false]) {
    const { queue, launches } = setup(false)
    const a = new Player('a'),
      b = new Player('b')
    queue.handle(a, ranked, 0, rank)
    queue.handle(b, ranked, 0, rank)
    queue.update(10_000)
    const { matchId } = a.last('queue:found')
    queue.handle(a, ready(matchId), 10_001)
    if (lost) a.accountId = undefined
    queue.handle(b, ready(matchId), 10_002)
    assert.equal(launches.length, lost ? 0 : 1)
    for (const p of [a, b]) {
      assert.equal(queue.linked(p), false)
      assert.equal(p.last('queue:error').reason, lost ? 'login' : 'offline')
    }
    assert.equal(queue.update(10_003), Infinity)
    queue.handle(new Player('a'), ranked, 10_004, rank)
    assert.equal(queue.counts().ranked, 1)
  }
})

test('guest repeat refusals survive socket changes without penalizing another player on that LAN', () => {
  const { queue, penalties } = setup()
  const entry = { ...join, guestKey: 'e'.repeat(32) }
  for (const time of [0, 20_000]) {
    const guest = new Player()
    queue.handle(guest, entry, time)
    queue.update(time + 15_000)
    queue.handle(guest, ready(guest.last('queue:found').matchId, false), time + 15_001)
    queue.disconnect(guest, time + 15_002)
  }
  const next = new Player()
  queue.handle(next, entry, 40_000)
  assert.equal(next.last('queue:error').reason, 'cooldown')
  const neighbor = new Player()
  queue.handle(neighbor, { ...entry, guestKey: 'd'.repeat(32) }, 40_000)
  assert.equal(neighbor.last('queue:status').count, 1)
  queue.handle(next, entry, 55_001)
  assert.equal(next.last('queue:status').count, 2)
  assert.deepEqual(penalties, [])
})
