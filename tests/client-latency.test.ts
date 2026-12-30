import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { Snapshots } from '../server/snapshots.ts'
import { Client } from '../src/net/client.ts'
import { decodeCommand, encodeReply, VERSION, type Command, type Reply } from '../src/net/protocol.ts'
import { OnlineSession } from '../src/net/session.ts'
import { arenas } from '../src/sim/maps.ts'
import type { Frame, PickConfig } from '../src/sim/types.ts'
import { addPlayer } from '../src/sim/units.ts'

const pick: PickConfig = { team: 0, hero: 'frog', spell: 'flash', lane: 'mid', name: 'A' }
const move = { move: { x: 1, z: 0 } }

function fixture(t: TestContext, ack = 0) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let now = 1000
  t.mock.method(performance, 'now', () => now)
  function elapse(ms: number) {
    now += ms
    t.mock.timers.tick(ms)
  }

  const units = [addPlayer(1, pick, arenas.duel)]
  function frame(tick: number): Frame {
    return {
      mode: 'duel', winner: null, tick, time: tick / 20, units, roster: units,
      zones: [], walls: [], events: [], shots: [], kills: [0, 0], tyrant: [0, 0], vanguard: [0, 0], runes: [],
    }
  }
  const sockets: Socket[] = []
  class Socket {
    static OPEN = 1
    readyState = 0
    bufferedAmount = 0
    sent: Command[] = []
    onopen?: () => void
    onmessage?: (event: { data: string | Uint8Array }) => void
    onclose?: (event: { code: number }) => void
    constructor() { sockets.push(this) }
    open() {
      this.readyState = Socket.OPEN
      this.onopen?.()
    }
    close(code = 1006) {
      this.readyState = 3
      this.onclose?.({ code })
    }
    send(data: string | Uint8Array) {
      assert.equal(this.readyState, Socket.OPEN)
      const { v, ...command } = decodeCommand(data)
      assert.equal(v, VERSION)
      this.sent.push(command)
    }
    receive(reply: Reply, readMs = 0) {
      const data = encodeReply(reply)
      this.onmessage?.({
        get data() {
          now += readMs
          return data
        },
      })
    }
    baseline(tick: number, ack: number) {
      this.receive({
        type: 'room', key: 'me', token: 'seat',
        room: {
          code: '0123', mode: 'duel', host: 'me', phase: 'match', banned: [],
          members: [{ ...pick, key: 'me', connected: true, ready: true }],
        },
      })
      this.receive({ type: 'frame', id: 1, frame: frame(tick), ack })
    }
    delta(tick: number, ack: number, readMs = 0) {
      const snapshots = new Snapshots()
      snapshots.update(frame(tick - 1))
      this.receive({ type: 'delta', ack, delta: snapshots.update(frame(tick)) }, readMs)
    }
  }
  const original = globalThis.WebSocket
  globalThis.WebSocket = Socket as unknown as typeof WebSocket
  let session!: OnlineSession
  const client = new Client({
    status() {}, room() {}, error: code => assert.fail(code),
    play(s) {
      assert(s instanceof OnlineSession)
      assert(!session, 'resume must retain the existing session')
      session = s
    },
  })
  t.after(() => {
    client.dispose()
    globalThis.WebSocket = original
  })
  client.connect('wss://room.invalid/ws')
  const ws = sockets[0]
  ws.open()
  client.join('0123', pick)
  ws.baseline(0, ack)
  return { ws, session, elapse, sockets, frame }
}

test('input latency ends at message arrival, independent of ping, decoding and render time', t => {
  const { ws, session, elapse, frame } = fixture(t, 23)
  const ping = ws.sent.at(-1)
  assert(ping?.type === 'ping')
  elapse(11)
  session.input(move)
  const sent = ws.sent.at(-1)
  assert(sent?.type === 'input')
  assert.equal(sent.seq, 24)
  elapse(8)
  ws.receive({ type: 'pong', nonce: ping.nonce })
  assert.equal(session.rttMs, 19)
  assert.equal(session.diagnostics().inputAckMs.samples, 0)
  session.advance(0.1)
  elapse(29)
  ws.delta(1, sent.seq, 13)
  const expected = { samples: 1, p50: 37, p95: 37, max: 37 }
  assert.deepEqual(session.diagnostics().inputAckMs, expected)
  elapse(50)
  ws.receive({ type: 'frame', id: 1, frame: frame(2), ack: sent.seq })
  assert.deepEqual(session.diagnostics().inputAckMs, expected)
})

test('sampling follows socket writes and excludes time waiting for coalesced stick turns', t => {
  const { ws, session, elapse } = fixture(t)
  session.input(move)
  for (let tick = 1; tick <= 40; tick++) {
    if (tick > 1) {
      for (let i = 1; i <= 4; i++) {
        const angle = (tick % 2 ? 4 - i : i) * .03
        session.input({ move: { x: Math.cos(angle), z: Math.sin(angle) } })
      }
      elapse(20)
      session.advance(0.05)
    }
    const sent = ws.sent.at(-1)
    assert(sent?.type === 'input')
    elapse(30)
    ws.delta(tick, sent.seq)
  }
  assert.equal(ws.sent.filter(c => c.type === 'input').length, 40)
  const { samples, p50, max } = session.diagnostics().inputAckMs
  assert(samples >= 8 && samples <= 12)
  assert.equal(p50, 30)
  assert.equal(max, 30)
})

function steadyStream(t: TestContext) {
  const stream = fixture(t)
  for (let tick = 1; tick <= 200; tick++) {
    stream.elapse(50)
    stream.ws.delta(tick, 0)
  }
  return stream
}

test('clean 20 Hz deltas narrow the interpolation delay until a skipped snapshot', t => {
  const { ws, session, elapse, frame } = steadyStream(t)
  const clean = session.diagnostics()
  assert.equal(clean.stable, true)
  assert(clean.interpolationMs >= 75 && clean.interpolationMs <= 80)
  elapse(150)
  ws.receive({ type: 'frame', id: 1, frame: frame(203), ack: 0 })
  assert.equal(session.diagnostics().stable, false)
  assert(session.diagnostics().interpolationMs > clean.interpolationMs)
})

test('the live session switches between 16 and 22 ms holds without reordering a queued turn', t => {
  const { ws, session, elapse, frame } = steadyStream(t)
  const sent = () => ws.sent.filter(c => c.type === 'input').map(c => c.seq)
  session.input(move)
  session.input({ move: { x: Math.cos(.05), z: Math.sin(.05) } })
  session.advance(0.015)
  assert.deepEqual(sent(), [1])
  session.advance(0.001)
  assert.deepEqual(sent(), [1, 2])
  session.input({ move: { x: Math.cos(.1), z: Math.sin(.1) } })
  elapse(100)
  ws.receive({ type: 'frame', id: 1, frame: frame(202), ack: 2 })
  session.advance(0.017)
  assert.deepEqual(sent(), [1, 2])
  session.advance(0.006)
  assert.deepEqual(sent(), [1, 2, 3])
  session.input({ move: { x: 0, z: 0 } })
  assert.deepEqual(sent(), [1, 2, 3, 4])
})

test('resume times the fresh stick write and ignores offline input, stale sockets and late replies', t => {
  const { ws, session, elapse, sockets, frame } = steadyStream(t)
  assert.equal(session.diagnostics().stable, true)
  session.input(move)
  ws.close()
  session.input({ move: { x: -1, z: 0 } })
  elapse(500)
  const next = sockets[1]
  next.open()
  assert.equal(next.sent.at(-1)?.type, 'resume')
  next.baseline(210, 1)
  const fresh = next.sent.find(c => c.type === 'input')
  assert(fresh && fresh.seq > 1)
  assert.deepEqual(fresh.input.move, { x: -1, z: 0 })
  assert.equal(session.diagnostics().interpolationMs, 100)
  assert.equal(session.diagnostics().stable, false)
  elapse(12)
  ws.receive({ type: 'frame', id: 1, frame: frame(211), ack: fresh.seq })
  assert.equal(session.frame.tick, 210)
  assert.equal(session.diagnostics().inputAckMs.samples, 0)
  elapse(30)
  next.delta(211, fresh.seq)
  assert.deepEqual(session.diagnostics().inputAckMs, { samples: 1, p50: 42, p95: 42, max: 42 })

  session.dispose()
  const count = next.sent.length
  session.input(move)
  next.delta(212, fresh.seq)
  elapse(3000)
  assert.equal(next.sent.length, count)
  assert.equal(session.frame.tick, 211)
  assert.equal(sockets.length, 2)
})
