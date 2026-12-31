import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { RecentTeams } from '../server/friends.ts'
import type { FoundMatch } from '../server/matched.ts'
import { Online, type OnlineRooms } from '../server/online.ts'
import { LivePresence } from '../server/presence.ts'
import { Queue } from '../server/queue.ts'
import type { Peer } from '../server/rooms.ts'
import { initialRanked } from '../server/season.ts'
import type { QueueReply } from '../src/net/queue-types.ts'

class Player implements Peer {
  token = 'private-socket-token'
  messages: QueueReply[] = []
  constructor(
    readonly key: string,
    readonly accountId?: string,
  ) {}
  send(data: string | Uint8Array) {
    assert(typeof data === 'string')
    this.messages.push(JSON.parse(data))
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

const start = 1_800_000_000_000
const join = {
  type: 'queue:join',
  mode: 'aram',
  primary: 'mid',
  secondary: 'fill',
  allowBots: true,
  pick: { hero: 'frog', lane: 'mid', team: 0, spell: 'flash', name: 'Frog' },
} as const
const party = { ...join, type: 'queue:party' } as const
const ready = (matchId: string) => ({ type: 'queue:ready', matchId, accept: true }) as const
const peerKey = (peer: Peer) => {
  assert(peer instanceof Player)
  return peer.key
}

function json<T>(state: T): T {
  const encoded = JSON.stringify(state)
  assert.doesNotMatch(encoded, /private-socket-token|messages/)
  return JSON.parse(encoded)
}

function fixture() {
  let now = start
  const clock = () => now
  const launches: FoundMatch[] = []
  const create = () =>
    new Queue({
      epoch: clock,
      launch(match) {
        launches.push(match)
        return true
      },
    })
  function restore(queue: Queue, ...peers: Player[]) {
    const next = create()
    next.importState(json(queue.exportState(peerKey)), (id) => peers.find((p) => p.key === id))
    return next
  }
  return { queue: create(), launches, clock, restore, advance: (ms: number) => (now += ms) }
}

test('tickets, consent, assignments and regroup reservations survive separate lobby restarts', () => {
  const { queue, launches, restore, clock, advance } = fixture()
  const a = new Player('a', 'private-account')
  const b = new Player('b')
  const guestKey = 'e'.repeat(32)
  queue.handle(a, party, clock())
  queue.handle(b, { ...party, guestKey, code: a.last('queue:party').code }, clock())
  queue.handle(a, { type: 'queue:start' }, clock())
  const waiting = restore(queue, a, b)
  assert.equal(waiting.counts().aram, 2)
  const copy = new Player('copy')
  waiting.handle(copy, { ...join, guestKey }, clock())
  assert.equal(copy.last('queue:error').reason, 'busy')
  assert.equal(waiting.update(advance(9999)), start + 10_000)
  waiting.update(advance(1))
  const { matchId, deadline } = a.last('queue:found')
  waiting.handle(a, ready(matchId), advance(1))

  const lead = new Player('a', a.accountId)
  const guest = new Player('b')
  const found = restore(waiting, lead, guest)
  assert.equal(found.update(advance(11_998)), deadline)
  assert.equal(found.presence(guest), 'queue')
  const duplicate = new Player('duplicate', lead.accountId)
  found.handle(duplicate, join, clock())
  assert.equal(duplicate.last('queue:error').reason, 'busy')
  found.handle(guest, ready(matchId), clock())
  assert.deepEqual(
    launches.map((m) => m.matchId),
    [matchId],
  )
  assert.deepEqual(
    launches[0].players.map((p) => [p.peer, p.team, p.lane]),
    [
      [lead, 0, 'clash'],
      [guest, 0, 'mid'],
    ],
  )
  assert.equal(launches[0].tickets[0].party, true)
  assert.equal(guest.last('queue:found').remainingMs, 1)
  assert.doesNotMatch(JSON.stringify(guest.messages), /private-account|guestKey|invitation/)

  const terminal = restore(found)
  terminal.complete(matchId)
  const regroup = { ...party, regroup: matchId }
  terminal.handle(lead, regroup, clock())
  const next = restore(terminal, lead)
  next.handle(guest, { ...regroup, guestKey }, clock())
  assert.equal(guest.last('queue:party').leader, false)
  assert.equal(lead.last('queue:party').members.length, 2)
  assert.equal(next.update(clock()), clock() + 600_000)
  next.complete(matchId)
  assert.equal(next.update(advance(600_000)), Infinity)
})

test('ready deadlines, repeated refusals and cooldowns retain account, guest and socket scopes', () => {
  for (const kind of ['account', 'guest', 'socket']) {
    const f = fixture()
    let queue = f.queue
    const entry = kind === 'guest' ? { ...join, guestKey: 'c'.repeat(32) } : join
    const player = () => new Player('socket', kind === 'account' ? 'account' : undefined)
    let peer = player()
    for (const reason of ['expired', 'cooldown']) {
      queue.handle(peer, entry, f.clock())
      queue.update(f.advance(15_000))
      const reconnected = player()
      queue = f.restore(queue, reconnected)
      queue.update(f.advance(12_000))
      assert.equal(reconnected.last('queue:error').reason, reason)
      peer = player()
      queue = f.restore(queue, peer)
    }
    queue.handle(peer, entry, f.advance(19_999))
    assert.deepEqual(peer.last('queue:error'), { type: 'queue:error', reason: 'cooldown', retryMs: 1 })
    queue.handle(peer, entry, f.advance(1))
    assert.equal(peer.last('queue:status').count, 1)
  }
})

test('a missing or revoked peer frees its reservation and invalidates the old ready check', () => {
  const { queue, launches, restore, clock, advance } = fixture()
  const a = new Player('a', 'alice')
  const b = new Player('b', 'bob')
  const c = new Player('c', 'carol')
  for (const p of [a, b, c]) queue.handle(p, { ...join, allowBots: false }, clock())
  queue.update(advance(10_000))
  const { matchId } = a.last('queue:found')
  queue.handle(a, ready(matchId), clock())
  const revoked = new Player('b')
  const next = restore(queue, a, revoked)
  assert.equal(next.linked(revoked), false)
  assert.equal(a.last('queue:status').priority, true)
  assert.equal(next.update(clock()), Infinity)
  next.handle(a, ready(matchId), clock())
  assert.equal(launches.length, 0)
  next.handle(b, join, clock())
  next.handle(c, join, clock())
  assert.equal(next.counts().aram, 3)

  advance(12_000)
  const expired = restore(queue, a, b)
  assert.equal(b.last('queue:error').reason, 'expired')
  assert.equal(expired.counts().aram, 1)
  assert.equal(a.last('queue:status').priority, true)
})

test('presence restores leases and private membership keys, with explicit socket registration', () => {
  const { queue, clock, advance, restore } = fixture()
  const a = new Player('a', 'alice')
  const b = new Player('b', 'bob')
  let roomKey: string | symbol = randomUUID()
  const rooms = {
    presence: () => undefined,
    invitation: (peer: Peer) =>
      peer.accountId === 'bob'
        ? {
            key: roomKey,
            destination: { kind: 'room', code: '1234', mode: 'duel', token: 'private' } as const,
          }
        : undefined,
  }
  const live = new LivePresence(rooms, queue, clock)
  live.connect(a)
  live.connect(b)
  assert.deepEqual(live.destination('bob'), { kind: 'room', code: '1234', mode: 'duel' })
  live.pulse('friend')
  queue.handle(a, party, clock())
  const { key, destination } = queue.invitation(a)!
  assert.equal(live.invite('alice', 'friend', 'party', destination.code), undefined)
  assert.equal(live.invite('bob', 'friend', 'room', '1234'), undefined)
  const mutual = new Set(['alice', 'bob'])
  const name = (id: string) => (id === 'alice' ? 'Frog' : 'Rabbit')
  const invites = live.inbox('friend', mutual, name)
  assert.equal(invites.length, 2)
  for (const secret of [key, roomKey, 'private']) assert(!JSON.stringify(invites).includes(secret))

  const lead = new Player('a', 'alice')
  const next = new LivePresence(rooms, restore(queue, lead), clock)
  next.importState(json(live.exportState(peerKey)), () => undefined)
  assert.equal(next.status('alice'), 'offline')
  next.connect(lead)
  next.connect(b)
  assert.equal(next.status('alice'), 'lobby')
  assert.deepEqual(next.inbox('friend', mutual, name), invites)
  assert.equal(next.invite('alice', 'friend', 'party', destination.code), 'already_sent')
  advance(24_999)
  assert.equal(next.status('friend'), 'online')
  advance(1)
  assert.equal(next.status('friend'), 'offline')
  roomKey = randomUUID()
  assert.equal(next.resolve('friend', invites[0].id, mutual, name), undefined)
  assert.deepEqual(next.resolve('friend', invites[1].id, mutual, name), invites[1])
  assert.deepEqual(next.inbox('friend', mutual, name), [])
  roomKey = Symbol()
  next.pulse('friend')
  assert.equal(next.invite('bob', 'friend', 'room', '1234'), undefined)
  assert.deepEqual(json(next.exportState()).pending, [])
})

test('terminal summaries keep only verified ally suggestions and retain the original expiry', async () => {
  const { clock, advance } = fixture()
  const teams = new RecentTeams(clock)
  teams.recordSeats('round', [
    { seat: 1, team: 0, account: 'owner' },
    { seat: 2, team: 0, account: 'ally' },
    { seat: 3, team: 1, account: 'enemy' },
    { seat: 4, team: 0, account: 'enemy' },
    { seat: 5, team: 0, account: 'known' },
  ])
  const recent = new RecentTeams(clock)
  recent.importState(json(teams.exportState()))
  const directory = { friends: async () => ['known'], handleFor: () => 'Frog' }
  const requests = { setFriend: async (id: string, other: string) => id === 'owner' && other === 'ally' }
  const list = [{ seat: 2, name: 'Frog' }]
  assert.deepEqual(await recent.suggestions(directory, 'owner', 'round'), list)
  assert.deepEqual(await recent.suggestions(directory, 'outsider', 'round'), [])
  assert.equal(await recent.add(requests, 'owner', 'round', 2), true)
  assert.equal(await recent.add(requests, 'owner', 'round', 3), false)
  advance(30 * 60_000 - 1)
  recent.recordSeats('round', teams.exportState().results[0][1].players)
  assert.deepEqual(await recent.suggestions(directory, 'owner', 'round'), list)
  advance(1)
  assert.deepEqual(await recent.suggestions(directory, 'owner', 'round'), [])
  assert.equal(await recent.add(requests, 'owner', 'round', 2), false)
})

test('asynchronous ranked admission uses the injected clock after the account read', async () => {
  let now = start
  const rooms: OnlineRooms = {
    activeMatch: () => undefined,
    launch: () => undefined,
    reconnectRanked: () => false,
    linked: () => false,
    presence: () => undefined,
    invitation: () => undefined,
  }
  const read = async () => ({ profile: null, revision: 1, updatedAt: now, ranked: initialRanked() })
  const peer = new Player('a', 'account')
  let refresh!: () => void
  const admitted = new Promise<void>((resolve) => (refresh = resolve))
  const clock = () => now
  const online = new Online(
    rooms,
    { read, setActive: read, settle: read, penalize: read },
    refresh,
    clock,
    clock,
  )
  online.handle(peer, { ...join, mode: 'ranked' }, now)
  now += 250
  await admitted
  assert.equal(online.queue.update(now), now + 15_000)
})
