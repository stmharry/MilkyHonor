import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { syncBuiltinESMExports } from 'node:module'
import test from 'node:test'
import type { FoundMatch } from '../server/matched.ts'
import { Queue } from '../server/queue.ts'
import type { Peer } from '../server/rooms.ts'
import { initialRanked } from '../server/season.ts'
import { validate } from '../server/validation.ts'
import { VERSION } from '../src/net/protocol.ts'
import type { QueueEntry, QueueReply } from '../src/net/queue-types.ts'

class Player implements Peer {
  messages: QueueReply[] = []
  constructor(
    public accountId?: string,
    public guestKey?: string,
  ) {}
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

const rank = initialRanked()
const party = {
  type: 'queue:party',
  mode: 'ranked',
  primary: 'mid',
  secondary: 'roam',
  allowBots: true,
  pick: { name: 'Same', team: 0, hero: 'frog', lane: 'mid', spell: 'flash' },
} as const
const aram = { ...party, mode: 'aram' } as const
const start = { type: 'queue:start' } as const
const ready = (matchId: string, accept = true) => ({ type: 'queue:ready', matchId, accept }) as const

function setup(success = true) {
  const launches: FoundMatch[] = []
  const clock = { epoch: 1_800_000_000_000 }
  const queue = new Queue({
    epoch: () => clock.epoch,
    launch(match) {
      launches.push(match)
      return success
    },
  })
  function gather(players: Player[], entry: QueueEntry = party) {
    let code: string | undefined
    for (const player of players) {
      queue.handle(player, { ...entry, type: 'queue:party', code, guestKey: player.guestKey }, 0, rank)
      code = player.last('queue:party').code
    }
    queue.handle(players[0], start, 0)
  }
  function accept(players: Player[], now = 15_000) {
    queue.update(now)
    const { matchId } = players[0].last('queue:found')
    for (const p of players) queue.handle(p, ready(matchId), now + 1)
    return matchId
  }
  return { queue, launches, gather, accept, clock }
}

test('only a party command can supply a match ID in place of an invite', () => {
  const regroup = 'abc12345-1234-1234-1234-123456789abc'
  const valid = (patch: object) => validate({ v: VERSION, ...party, regroup, ...patch }, new Set())
  assert(valid({}))
  assert(valid({ ...aram, guestKey: 'a'.repeat(32) }))
  for (const value of ['1234', '', null, 1, 'a'.repeat(65), 'x/'.repeat(10)])
    assert(!valid({ regroup: value }))
  for (const patch of [{ type: 'queue:join' }, { code: '1234' }, { primary: 'roam' }, { allowBots: 1 }])
    assert(!valid(patch))
})

test('only opted-in members of the same ticket gather after completion, with normal ranked admission', () => {
  const { queue, gather, accept, launches, clock } = setup()
  const [a, b, c, d, solo] = ['a', 'b', 'c', 'd', 'solo'].map((id) => new Player(id))
  const choice = { ...party, primary: 'farm', allowBots: false } as const
  gather([a, b], choice)
  gather([c, d])
  queue.handle(solo, { ...party, type: 'queue:join' }, 0, rank)
  const regroup = accept([a, b, c, d, solo])
  assert.deepEqual(
    launches[0].tickets.map((t) => t.party),
    [true, true, undefined],
  )
  const command = { ...choice, regroup }
  const first = new Player('b')
  queue.handle(first, command, 16_000, rank)
  assert.equal(first.last('queue:error').reason, 'party')
  queue.complete(regroup)
  assert.deepEqual(queue.counts(), { ranked: 0, aram: 0 })
  for (const p of [a, b, c, d, solo]) assert(!queue.linked(p))
  for (const id of ['solo', 'stranger']) {
    const p = new Player(id)
    queue.handle(p, command, 16_000, rank)
    assert.equal(p.last('queue:error').reason, 'party')
  }
  queue.handle(first, { ...aram, regroup }, 16_000, rank)
  assert.equal(first.last('queue:error').reason, 'party')
  queue.handle(first, command, 16_000, { ...rank, activeMatchCode: '1234' })
  assert.equal(first.last('queue:error').reason, 'active')
  queue.handle(first, command, 16_000, { ...rank, cooldownUntil: clock.epoch + 100 })
  assert.equal(first.last('queue:error').reason, 'cooldown')
  queue.handle(first, command, 16_000, rank)
  const group = first.last('queue:party')
  assert.equal(group.leader, true)
  assert.deepEqual(group.members, ['Same'])
  const duplicate = new Player('b')
  queue.handle(duplicate, command, 16_000, rank)
  assert.equal(duplicate.last('queue:error').reason, 'busy')
  const other = new Player('c')
  queue.handle(other, command, 16_000, rank)
  assert.notEqual(other.last('queue:party').code, group.code)
  const second = new Player('a')
  queue.handle(second, command, 16_001, rank)
  assert.equal(second.last('queue:party').code, group.code)
  assert.equal(second.last('queue:party').leader, false)
  assert.deepEqual(first.last('queue:party').members, ['Same', 'Same'])
  assert.deepEqual(other.last('queue:party').members, ['Same'])
  assert.equal(queue.counts().ranked, 0)
  queue.handle(second, start, 16_002)
  assert.equal(second.last('queue:error').reason, 'party')
  queue.handle(first, start, 16_003)
  accept([first, second], 27_000)
  const members = launches[1].tickets[0].members
  assert.deepEqual(
    members.map((m) => [m.accountId, m.primary, m.secondary, m.allowBots]),
    [
      ['b', 'farm', 'roam', false],
      ['a', 'farm', 'roam', false],
    ],
  )
})

test('ARAM uses the guest tab key only for unsigned seats and still accepts ordinary invites', () => {
  const { queue, gather, accept } = setup()
  const key = 'a'.repeat(32)
  const ignored = 'b'.repeat(32)
  const players = [new Player(undefined, key), new Player('signed', ignored), new Player()]
  gather(players, aram)
  const regroup = accept(players)
  queue.complete(regroup)
  const command = { ...aram, regroup }
  for (const p of [new Player(), new Player(undefined, ignored), new Player('stranger', key)]) {
    queue.handle(p, { ...command, guestKey: p.guestKey }, 16_000)
    assert.equal(p.last('queue:error').reason, 'party')
  }
  const first = new Player()
  queue.handle(first, { ...command, guestKey: key }, 16_001)
  const { code } = first.last('queue:party')
  for (const join of [command, { ...aram, code }]) {
    const duplicate = new Player()
    queue.handle(duplicate, { ...join, guestKey: key }, 16_002)
    assert.equal(duplicate.last('queue:error').reason, 'busy')
  }
  const signed = new Player('signed')
  queue.handle(signed, command, 16_003)
  assert.equal(signed.last('queue:party').code, code)
  queue.handle(new Player(), { ...aram, code }, 16_004)
  assert.equal(first.last('queue:party').members.length, 3)
  assert(!JSON.stringify(first.messages).includes(key))
  queue.disconnect(first, 16_005)
  assert(signed.last('queue:party').leader)
})

test('guest-only ARAM parties have a full ten minutes from completion even after a long match', () => {
  const { queue, gather, accept, clock } = setup()
  const players = ['a', 'b'].map((key) => new Player(undefined, key.repeat(32)))
  gather(players, aram)
  const regroup = accept(players)
  clock.epoch += 2 * 60 * 60_000 - 1
  queue.complete(regroup)
  clock.epoch += 10 * 60_000 - 1
  assert.equal(queue.update(16_000), 16_001)
  for (const [index, { guestKey }] of players.entries()) {
    const next = new Player()
    queue.handle(next, { ...aram, guestKey, regroup }, 16_000)
    assert.equal(next.last('queue:party').members.length, index + 1)
  }
  clock.epoch++
  assert.equal(queue.update(16_001), Infinity)
})

test('a declined check preserves the party marker only for survivors of the successful launch', () => {
  const { queue, gather, accept, launches } = setup()
  const [a, b, c] = ['a', 'b', 'c'].map((id) => new Player(id))
  gather([a, b, c])
  queue.update(10_000)
  const declined = a.last('queue:found').matchId
  queue.handle(a, ready(declined), 10_001)
  queue.handle(c, ready(declined, false), 10_002)
  const regroup = accept([a, b])
  assert(launches[0].tickets[0].party)
  assert(launches[0].tickets[0].priority)
  queue.complete(declined)
  queue.complete(regroup)
  queue.handle(a, { ...party, regroup: declined }, 16_000, rank)
  assert.equal(a.last('queue:error').reason, 'party')
  queue.handle(c, { ...party, regroup }, 16_000, rank)
  assert.equal(c.last('queue:error').reason, 'party')
  queue.handle(new Player('b'), { ...party, regroup }, 16_000, rank)
  queue.handle(a, { ...party, regroup }, 16_000, rank)
  assert.equal(a.last('queue:party').members.length, 2)
})

test('late clicks cannot reopen a searching party or follow its recycled invite', (t) => {
  const mock = t.mock.method(crypto, 'randomInt', () => 1234)
  syncBuiltinESMExports()
  t.after(() => {
    mock.mock.restore()
    syncBuiltinESMExports()
  })
  const { queue, gather, accept } = setup()
  const players = [new Player('a'), new Player('b')]
  gather(players)
  const regroup = accept(players)
  queue.complete(regroup)
  const first = new Player('a')
  queue.handle(first, { ...party, regroup }, 16_000, rank)
  const { code } = first.last('queue:party')
  queue.handle(first, start, 16_001)
  const late = new Player('b')
  queue.handle(late, { ...party, regroup }, 16_002, rank)
  assert.equal(late.last('queue:error').reason, 'party')
  const stranger = new Player('stranger')
  queue.handle(stranger, party, 16_003, rank)
  assert.equal(stranger.last('queue:party').code, code)
  queue.handle(late, { ...party, regroup }, 16_004, rank)
  assert.equal(late.last('queue:error').reason, 'party')
  assert.equal(stranger.last('queue:party').members.length, 1)
  assert.equal(queue.counts().ranked, 1)
})

test('failed launches, abandoned matches and expired results cannot be revived by completion', () => {
  for (const scenario of ['failure', 'abandoned', 'expired']) {
    const { queue, gather, accept, clock } = setup(scenario !== 'failure')
    const players = [new Player('a'), new Player('b')]
    gather(players)
    const regroup = accept(players)
    if (scenario === 'abandoned') clock.epoch += 2 * 60 * 60_000
    queue.complete(regroup)
    if (scenario === 'expired') {
      clock.epoch += 10 * 60_000 - 1
      queue.handle(players[0], { ...party, regroup }, 16_000, rank)
      assert(players[0].last('queue:party').leader)
      queue.complete(regroup)
      clock.epoch++
    }
    const late = new Player('b')
    queue.handle(late, { ...party, regroup }, 16_001, rank)
    assert.equal(late.last('queue:error').reason, 'party')
    assert.equal(queue.update(16_002), Infinity)
  }
})
