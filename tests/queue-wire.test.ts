import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validate } from '../server/validation.ts'
import type { Room, RoomEvents } from '../src/net/api.ts'
import { Client } from '../src/net/client.ts'
import { decodeCommand, decodeReply, encodeReply, VERSION, type Command, type Reply } from '../src/net/protocol.ts'
import type { QueueCommand, QueueReply } from '../src/net/queue-types.ts'
import { Game } from '../src/sim/game.ts'
import type { PickConfig, Session } from '../src/sim/types.ts'

const pick: PickConfig = { name: 'A', hero: 'frog', lane: 'mid', team: 0, spell: 'flash' }
const code = '0123',
  matchId = 'abcd1234-abcd-abcd-abcd-123456789012'
const join = {
  type: 'queue:join',
  mode: 'ranked',
  primary: 'mid',
  secondary: 'fill',
  allowBots: true,
  pick,
} as const
const ready = { type: 'queue:ready', matchId, accept: true } as const
const badIds = [null, 1234, 'a'.repeat(15), 'a'.repeat(65), 'x/'.repeat(10)]

test('v19 admits queue commands with human picks and rejects extra authority or stale versions', () => {
  assert.equal(VERSION, 19)
  const valid = (command: object) => validate({ v: VERSION, ...command }, new Set<string>())
  const party = { ...join, type: 'queue:party' } as const
  const commands: QueueCommand[] = [
    join,
    { ...join, mode: 'aram', primary: 'fill', allowBots: false },
    party,
    { ...party, code },
    ready,
    { ...ready, matchId: 'a_0-'.repeat(4), accept: false },
    { type: 'queue:start' },
    { type: 'queue:cancel' },
    { type: 'queue:resume' },
  ]
  for (const cmd of commands) {
    assert(valid(cmd))
    for (const extra of [{ v: 17 }, { bot: false }, { accountId: 'other' }, { mmr: 3000 }])
      assert(!valid({ ...cmd, ...extra }))
  }
  for (const entry of [join, party]) {
    for (const patch of [
      { mode: 'classic' },
      { primary: 'carry' },
      { secondary: 'mid' },
      { primary: null },
      { allowBots: 1 },
      { allowBots: undefined },
      { pick: null },
    ])
      assert(!valid({ ...entry, ...patch }))
    for (const patch of [{ bot: false }, { bot: true }, { stars: 1 }, { hero: 'unknown' }, { name: '<>' }])
      assert(!valid({ ...entry, pick: { ...pick, ...patch } }))
  }
  for (const code of [1234, '123', '12345', '000123', 'A0B1', 'abcd', null]) assert(!valid({ ...party, code }))
  const guestKey = 'f'.repeat(32)
  assert(valid({ ...join, mode: 'aram', guestKey }))
  assert(!valid({ ...join, guestKey }))
  assert(!valid({ ...party, mode: 'aram', guestKey: 'invalid' }))
  assert(!valid({ ...join, code }))
  assert(!valid({ ...ready, accept: 1 }))
  for (const matchId of badIds) assert(!valid({ ...ready, matchId }))
  assert(!valid({ type: 'queue:resume', code }))
  assert(!valid({ type: 'queue:found' }))
})

const party: QueueReply = { type: 'queue:party', code, mode: 'aram', leader: false, members: ['A'] }
const status = { type: 'queue:status', mode: 'aram', count: 2, elapsedMs: 20.5, priority: true } as const
const found = {
  type: 'queue:found',
  mode: 'ranked',
  matchId,
  deadline: 1_800_000_000_000,
  remainingMs: 12_000,
  total: 2,
  accepted: 0,
  ready: false,
} as const

test('queue replies reject unknown fields, malformed party data, counters and timers', () => {
  const decode = (value: object) => decodeReply(JSON.stringify(value))
  const replies: QueueReply[] = [
    party,
    status,
    found,
    { ...found, accepted: 2, ready: true },
    { type: 'queue:error', reason: 'cooldown', retryMs: 20_000 },
    { type: 'queue:cancelled' },
  ]
  for (const reply of replies) {
    assert.deepEqual(decodeReply(encodeReply(reply)), reply)
    assert.throws(() => decode({ ...reply, accountId: 'other' }))
  }
  for (const patch of [
    { members: [] },
    { members: Array(6).fill('A') },
    { members: [1] },
    { members: ['<A>'] },
    { leader: 1 },
    { code: '111' },
    { code: 'ABCD' },
    { code: '00001' },
    { code: '123456' },
    { mode: 'duel' },
  ])
    assert.throws(() => decode({ ...party, ...patch }))
  for (const patch of [{ count: -1 }, { count: 1.5 }, { elapsedMs: null }, { priority: false }])
    assert.throws(() => decode({ ...status, ...patch }))
  for (const patch of [
    ...badIds.map((matchId) => ({ matchId })),
    { deadline: 'soon' },
    { remainingMs: 12001 },
    { total: 0 },
    { total: 11 },
    { accepted: -1 },
    { accepted: 3 },
    { ready: true },
    { ready: 0 },
    { mode: 'classic' },
  ])
    assert.throws(() => decode({ ...found, ...patch }))
  assert.throws(() => decode({ type: 'queue:error', reason: 'unknown' }))
  assert.throws(() => decode({ type: 'queue:error', reason: 'offline', retryMs: -1 }))
  assert.throws(() => decode({ type: 'queue:other' }))
})

const room: Room = {
  code,
  mode: 'classic',
  queue: 'ranked',
  matchId,
  round: 1,
  phase: 'match',
  host: 'me',
  banned: [],
  members: [{ ...pick, key: 'me', connected: true, ready: true }],
}

test('player and observer room metadata binds each queue to its map and match ID', () => {
  for (const type of ['room', 'watch']) {
    const read = (patch: object) => decodeReply(JSON.stringify({ type, room: { ...room, ...patch } }))
    const aram = { mode: 'aram', queue: 'aram', draftRemainingMs: 19_999.5, phase: 'lobby' }
    assert.equal(read({}).type, type)
    assert.equal(read(aram).type, type)
    for (const code of ['A0B1', '01234', '00Z9A8'])
      assert.deepEqual(read({ code }), { type, room: { ...room, code } })
    for (const patch of [
      { queue: undefined },
      { queue: 'classic' },
      { mode: 'aram' },
      { matchId: undefined },
      { code: '1' },
      { code: 'ABCd' },
      { code: '1234567' },
      ...badIds.map((matchId) => ({ matchId })),
      { ...aram, draftRemainingMs: -1 },
      { ...aram, draftRemainingMs: '1' },
    ])
      assert.throws(() => read(patch))
  }
})

test('a matched seat transfers synchronously, preserves the opening frame and resumes without boost or rematch', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const sockets: Socket[] = [],
    sent: Command[] = [],
    sessions: Session[] = []
  const updates: QueueReply[] = [],
    events: string[] = []
  class Socket {
    static OPEN = 1
    readyState = 1
    bufferedAmount = 0
    onopen?: () => void
    onclose?: (event: { code: number }) => void
    onmessage?: (event: { data: string | Uint8Array }) => void
    constructor() {
      sockets.push(this)
    }
    send(data: string | Uint8Array) {
      const { v, ...command } = decodeCommand(data)
      assert.equal(v, VERSION)
      sent.push(command)
    }
    close() {
      this.onclose?.({ code: 1006 })
    }
    receive(reply: Reply) {
      this.onmessage?.({ data: encodeReply(reply) })
    }
  }
  const original = globalThis.WebSocket
  globalThis.WebSocket = Socket as unknown as typeof WebSocket
  const lobby: RoomEvents = {
    waitForScene: true,
    error: assert.fail,
    status: (s) => events.push(s),
    room: (r, key) => {
      assert.deepEqual(r, room)
      events.push(key)
    },
    play: (session) => sessions.push(session),
  }
  const client = new Client({
    status() {},
    error: assert.fail,
    play: () => assert.fail('queue received a frame'),
    queue: (message) => updates.push(message),
    room: (r, key) => client.adopt(lobby, r, key),
  })
  t.after(() => {
    client.dispose()
    globalThis.WebSocket = original
  })
  client.connect('wss://room.invalid/ws')
  const ws = sockets[0]
  ws.onopen!()
  client.queue(join)
  ws.receive(found)
  assert.deepEqual(updates, [found])
  client.queue(ready)
  ws.receive({ type: 'room', room, key: 'me' })
  assert.equal(events.length, 0)
  const token = 'a'.repeat(32)
  ws.receive({ type: 'room', room, key: 'me', token, warmup: true })
  assert.deepEqual(events, ['open', 'me'])
  assert.equal(sockets.length, 1)
  assert.deepEqual(sent.slice(), [join, ready])
  const game = new Game({ mode: 'classic', players: [pick], seed: 1 })
  const baseline = { type: 'frame', frame: game.view(0), id: game.players[0], ack: 0 } as const
  ws.receive(baseline)
  const session = sessions[0]
  session.setBoost?.(true)
  const loaded = session.loaded!()
  assert.deepEqual(sent.at(-1), { type: 'loaded', round: 1 })
  const next = { ...baseline, frame: { ...baseline.frame, tick: 1, time: 0.05 } }
  ws.receive(next)
  await loaded
  ws.close()
  t.mock.timers.tick(500)
  const retry = sockets[1]
  retry.onopen!()
  assert.deepEqual(sent.at(-1), { type: 'resume', code, token })
  retry.receive({ type: 'room', room, key: 'me' })
  retry.receive(next)
  assert.equal(session.reconnecting, false)
  retry.receive({ ...next, frame: { ...next.frame, winner: 0 } })
  assert.equal(sessions.length, 1)
  assert.equal(session.frame.winner, 0)
  assert.equal(session.takeParty, undefined)
  client.rematch(lobby)
  assert(!sent.some((c) => c.type === 'boost' || c.type === 'rematch'))
})
