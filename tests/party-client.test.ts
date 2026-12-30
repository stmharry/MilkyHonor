import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import type { Room, RoomEvents } from '../src/net/api.ts'
import { Snapshots } from '../server/snapshots.ts'
import { Client } from '../src/net/client.ts'
import { decodeCommand, encodeReply, VERSION, type Command, type Reply } from '../src/net/protocol.ts'
import { arenas } from '../src/sim/maps.ts'
import type { Frame, PickConfig, Session } from '../src/sim/types.ts'
import { addPlayer } from '../src/sim/units.ts'

const pick: PickConfig = { team: 0, hero: 'frog', spell: 'flash', lane: 'mid', name: 'A' }
const seat = { code: '0123', token: 'memory-only' }
const url = 'wss://room.invalid/ws'

function frame(winner: Frame['winner'] = null): Frame {
  const units = [addPlayer(1, pick, arenas.duel)]
  return {
    mode: 'duel', winner, tick: 0, time: 0, units, roster: units,
    zones: [], walls: [], events: [], shots: [], kills: [0, 0], tyrant: [0, 0], vanguard: [0, 0], runes: [],
  }
}

function observer() {
  const sessions: Session[] = [], rooms: Room[] = [], statuses: string[] = [], errors: string[] = []
  const events: RoomEvents = {
    status: s => statuses.push(s),
    error: code => errors.push(code),
    room: room => rooms.push(room),
    play: session => sessions.push(session),
  }
  return { events, sessions, rooms, statuses, errors }
}

function fixture(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let now = 10
  t.mock.method(performance, 'now', () => now)
  const tick = (ms: number) => {
    now += ms
    t.mock.timers.tick(ms)
  }
  const sockets: Socket[] = []
  class Socket {
    static OPEN = 1
    readyState = 0
    bufferedAmount = 0
    sent: Command[] = []
    onopen?: () => void
    onmessage?: (e: { data: string | Uint8Array }) => void
    onclose?: (e: { code: number }) => void
    constructor(address: string) {
      assert.equal(address, url)
      sockets.push(this)
    }
    open() {
      this.readyState = Socket.OPEN
      this.onopen?.()
    }
    send(data: string | Uint8Array) {
      const { v, ...command } = decodeCommand(data)
      assert.equal(v, VERSION)
      this.sent.push(command)
    }
    close(code = 1006) {
      this.readyState = 3
      this.onclose?.({ code })
    }
    receive(reply: Reply) {
      this.onmessage?.({ data: encodeReply(reply) })
    }
    room(phase: Room['phase'], pending = false) {
      const members = [{ ...pick, key: 'me', connected: true, ready: false, pending }]
      this.receive({
        type: 'room', key: 'me', token: seat.token,
        room: { code: seat.code, mode: 'duel', host: 'me', phase, banned: [], members },
      })
    }
    baseline(winner: Frame['winner'] = null, ack = 0) {
      this.receive({ type: 'frame', id: 1, frame: frame(winner), ack })
    }
    probe() {
      const command = this.sent.at(-1)
      assert(command?.type === 'ping')
      assert(Number.isSafeInteger(command.nonce) && command.nonce >= 0)
      return command.nonce
    }
  }
  const original = globalThis.WebSocket
  globalThis.WebSocket = Socket as unknown as typeof WebSocket
  const first = observer()
  const client = new Client(first.events)
  t.after(() => {
    client.dispose()
    globalThis.WebSocket = original
  })
  client.connect(url)
  const ws = sockets[0]
  ws.open()
  client.join(seat.code, pick)
  ws.room('lobby')
  ws.sent.length = 0
  function resume() {
    const count = sockets.length
    tick(500)
    assert.equal(sockets.length, count + 1)
    const next = sockets[count]
    next.open()
    assert.deepEqual(next.sent, [{ type: 'resume', ...seat }])
    return next
  }
  return { client, ws, sockets, first, tick, resume }
}

test('party controls send commands with the selected turn and optional loadout', t => {
  const { client, ws } = fixture(t)
  const rules = { difficulty: 'hard', draft: true } as const
  client.configure(rules)
  client.choose(0, 'powder')
  client.choose(3, pick.hero, pick)
  client.swap()
  client.host('kick','other')
  client.host('transfer','other')
  client.host('shuffle')
  client.host('nudge')
  assert.deepEqual(ws.sent, [
    { type: 'rules', rules },
    { type: 'draft', turn: 0, hero: 'powder' },
    { type: 'draft', turn: 3, hero: pick.hero, pick },
    { type: 'swap' },
    { type: 'kick', key: 'other' },
    { type: 'transfer', key: 'other' },
    { type: 'shuffle' },
    { type: 'nudge' },
  ])
})

test('only the terminal snapshot permits one handoff, with fresh feedback and sequence on the same socket', t => {
  const { client, ws, first, sockets, tick } = fixture(t)
  ws.baseline(null, 71)
  const old = first.sessions[0]
  old.input({ action: { type: 'recall' } })
  assert.equal(old.feedback?.cues.length, 1)
  ws.room('finished')
  assert(!old.takeParty)
  const snapshots = new Snapshots()
  snapshots.update(frame())
  const delta = snapshots.update({ ...frame(0), tick: 1, time: 0.05 })
  ws.receive({ type: 'delta', delta, ack: 72 })
  assert.equal(old.feedback?.cues.length, 0)
  const take = first.sessions[0].takeParty
  assert(take)
  ws.sent.length = 0
  ws.room('lobby', true)
  ws.baseline()
  tick(4000)
  assert.equal(old.frame.winner, 0)
  assert.equal(ws.sent.length, 0)
  const party = take()
  assert(party)
  assert.deepEqual(party, { client, url, code: seat.code, name: pick.name, mode: 'duel' })
  assert.equal(take(), undefined)
  assert(old.disconnected)
  const next = observer()
  party.client.rematch(next.events)
  old.dispose()
  ws.room('lobby', true)
  assert.equal(next.rooms.length, 0)
  assert.deepEqual(ws.sent, [{ type: 'rematch' }])
  ws.room('lobby')
  ws.room('match')
  ws.baseline()
  const fresh = next.sessions[0]
  assert.notEqual(fresh.feedback, old.feedback)
  fresh.input({ move: { x: 1, z: 0 } })
  assert.deepEqual(ws.sent.at(-1), { type: 'input', seq: 1, input: { move: { x: 1, z: 0 } } })
  assert.equal(first.sessions.length, 1)
  assert.equal(first.rooms.length, 2)
  assert.equal(next.rooms.length, 2)
  assert.equal(sockets.length, 1)
  fresh.dispose()
  assert.deepEqual(ws.sent.at(-1), { type: 'leave' })
  assert.equal(ws.readyState, 3)
})

for (const state of ['finished', 'pending', 'accepted'] as const) {
  test(`resume during rematch when the seat is ${state}`, t => {
    const { ws, first, resume } = fixture(t)
    ws.baseline()
    ws.baseline(1, 23)
    const next = observer()
    const party = first.sessions[0].takeParty!()!
    if (state === 'finished') ws.close()
    party.client.rematch(next.events)
    if (state !== 'finished') ws.close()
    const retry = resume()
    retry.room(state === 'finished' ? 'finished' : 'lobby', state === 'pending')
    if (state !== 'accepted') {
      retry.baseline(1, 23)
      assert.equal(next.sessions.length, 0)
      assert.equal(next.rooms.length, 0)
      retry.room('lobby')
    }
    assert.equal(retry.sent.filter(c => c.type === 'rematch').length, state === 'accepted' ? 0 : 1)
    assert.equal(next.statuses.at(-1), 'open')
    assert.equal(next.rooms.length, 1)
    retry.room('match')
    retry.baseline()
    assert.equal(next.sessions.length, 1)
    assert.equal(next.sessions[0].frame.winner, null)
    assert.equal(first.sessions.length, 1)
  })
}

test('a player who missed the ending can receive it after the lobby resets acknowledgements', t => {
  const { ws, first, resume } = fixture(t)
  ws.baseline(null, 29)
  ws.close()
  const retry = resume()
  retry.room('lobby', true)
  retry.baseline(0, 0)
  assert.equal(first.sessions.length, 1)
  const old = first.sessions[0]
  assert.equal(old.frame.winner, 0)
  assert.equal(retry.sent.length, 1)
  const take = old.takeParty
  assert(take)
  retry.receive({ type: 'error', code: 'expired' })
  assert.equal(take(), undefined)
  assert(old.disconnected)
  assert.deepEqual(first.errors, ['expired'])
})

test('a retry in settlement keeps the final frame and never volunteers for another round', t => {
  const { ws, first, resume } = fixture(t)
  ws.baseline(1, 7)
  const old = first.sessions[0]
  ws.close()
  const retry = resume()
  retry.room('lobby', true)
  retry.baseline(1, 0)
  assert.equal(first.sessions.length, 1)
  assert.equal(retry.sent.length, 1)
  old.takeParty!()!.client.rematch(observer().events)
  assert.deepEqual(retry.sent.at(-1), { type: 'rematch' })
})

test('a team update before the baseline enables the gate and later reclaim edges reach the HUD', t => {
  const { first, ws } = fixture(t)
  const units = [
    addPlayer(1, pick, arenas.classic),
    addPlayer(2, { ...pick, name: 'B', hero: 'soy', lane: 'farm' }, arenas.classic),
  ]
  const team: Extract<Reply, {type: 'team'}> = { type: 'team', round: 1, humans: [1, 2], takeovers: [], availableAt: 360 }
  ws.receive(team)
  ws.receive({ type: 'frame', id: 1, ack: 0, frame: { ...frame(), mode: 'classic', units, roster: units } })
  const play = first.sessions[0].teamPlay!
  assert.equal(play.availableAt, 360)
  assert.equal(ws.sent[0]?.type, 'ping')
  ws.sent.length = 0
  play.surrender(true)
  assert.equal(ws.sent.length, 0)
  const notices: unknown[] = []
  play.onChange = (...args) => notices.push(args)
  ws.receive({ ...team, takeovers: [2], availableAt: 0 })
  play.surrender(true)
  assert.deepEqual(ws.sent, [{ type: 'surrender', round: 1, yes: true }])
  ws.receive(team)
  assert.deepEqual(notices, [[2, 'away'], [2, 'back']])
  assert.equal(play.availableAt, 360)
})

test('seat confirmation restores likes on Results and never resends the last like', t => {
  const { ws, first, resume } = fixture(t)
  const other = addPlayer(2, { ...pick, team: 1, hero: 'soy', name: 'Bob' }, arenas.duel)
  const result = frame(0)
  result.units.push(other)
  const players = [{ id: 1, likes: 0, liked: false }, { id: 2, likes: 0, liked: false }]
  ws.receive({ type: 'honors', round: 1, players })
  ws.receive({ type: 'frame', frame: result, id: 1, ack: 0 })
  const session = first.sessions[0]
  assert.ok(session.honors)
  assert.equal(session.honors.players.length, 2)
  ws.close()
  const next = resume()
  session.honors.like(2)
  assert.equal(next.sent.length, 1)
  next.room('lobby', true)
  next.receive({ type: 'honors', round: 1, players })
  session.honors.like(2)
  assert.deepEqual(next.sent.at(-1), { type: 'like', round: 1, target: 2 })
  players[1] = { ...players[1], likes: 1, liked: true }
  next.receive({ type: 'honors', round: 1, players, from: 1, to: 2 })
  session.honors.like(2)
  assert.equal(next.sent.length, 2)
  assert.equal(session.frame.winner, 0)
})

test('ping measures only the outstanding probe, refreshes under input, and stops when detached', t => {
  const { client, ws, tick, first } = fixture(t)
  tick(2000)
  assert.equal(ws.sent.length, 0)
  ws.baseline()
  const session = first.sessions[0]
  const nonce = ws.probe()
  assert.equal(session.rttMs, undefined)
  tick(31)
  ws.receive({ type: 'pong', nonce: nonce + 1 })
  assert.equal(session.rttMs, undefined)
  ws.receive({ type: 'pong', nonce })
  assert.equal(session.rttMs, 31)
  tick(69)
  ws.receive({ type: 'pong', nonce })
  assert.equal(session.rttMs, 31)
  for (let n = 0; n < 19; n++) {
    session.input({ move: { x: n % 2 ? -1 : 1, z: 0 } })
    tick(100)
  }
  assert.equal(ws.sent.filter(c => c.type === 'input').length, 19)
  const missed = ws.probe()
  assert.notEqual(missed, nonce)
  tick(2000)
  const latest = ws.probe()
  ws.receive({ type: 'pong', nonce: missed })
  assert.equal(session.rttMs, undefined)
  tick(12)
  ws.receive({ type: 'pong', nonce: latest })
  assert.equal(session.rttMs, 12)
  const count = ws.sent.length
  ws.bufferedAmount = 70_000
  tick(1988)
  assert.equal(ws.sent.length, count)
  assert.equal(ws.readyState, 1)
  ws.bufferedAmount = 0
  client.leave()
  tick(6000)
  assert.equal(session.rttMs, undefined)
  assert.equal(ws.sent.length, count + 1)
  assert.deepEqual(ws.sent.at(-1), { type: 'leave' })
})

test('an active reconnect restarts probes on the same session and revocation ends ownership', t => {
  const { ws, tick, first, resume, sockets } = fixture(t)
  ws.baseline()
  const old = ws.probe()
  const session = first.sessions[0]
  assert.equal(session.reconnecting, false)
  ws.close()
  assert.equal(session.reconnecting, true)
  const retry = resume()
  retry.room('match')
  assert.equal(session.reconnecting, true, 'room acknowledgement alone cannot resume a seat')
  retry.baseline()
  assert.equal(session.reconnecting, false)
  assert.equal(first.sessions.length, 1)
  const current = retry.probe()
  retry.receive({ type: 'pong', nonce: old })
  assert.equal(session.rttMs, undefined)
  tick(14)
  retry.receive({ type: 'pong', nonce: current })
  assert.equal(session.rttMs, 14)
  retry.close(4001)
  tick(4000)
  assert.equal(session.rttMs, undefined)
  assert(session.disconnected)
  assert.equal(session.reconnecting, false)
  assert.equal(session.takeParty, undefined)
  assert.equal(first.statuses.at(-1), 'closed')
  assert.equal(sockets.length, 2)
})
