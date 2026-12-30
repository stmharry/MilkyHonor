import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { Client } from '../src/net/client.ts'
import { Watch } from '../src/net/watch.ts'
import type { Room } from '../src/net/api.ts'
import { decodeCommand, encodeReply, VERSION, type Command, type Reply } from '../src/net/protocol.ts'
import { arenas } from '../src/sim/maps.ts'
import { addPlayer } from '../src/sim/units.ts'
import type { Frame, PickConfig, Session } from '../src/sim/types.ts'

const url = 'wss://room.invalid/ws'
const pick: PickConfig = { team: 0, hero: 'frog', spell: 'flash', lane: 'mid', name: 'A' }
const code = '0123', token = 'a'.repeat(32)
const room: Room = {
  code, mode: 'duel', phase: 'match', host: 'me', banned: [],
  members: [{ ...pick, key: 'me', connected: true, ready: true }],
}

function frame(tick: number): Frame {
  const units = [addPlayer(1, pick, arenas.duel)]
  return {
    mode: 'duel', winner: null, tick, time: tick / 20, units, roster: units, zones: [], walls: [],
    events: [], shots: [], kills: [0, 0], tyrant: [0, 0], vanguard: [0, 0], runes: [],
  }
}

function fixture(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 })
  t.mock.method(performance, 'now', () => Date.now())
  const tick = (ms: number) => t.mock.timers.tick(ms)
  const doc = Object.assign(new EventTarget(), { hidden: false })
  const win = Object.assign(new EventTarget(), { setTimeout, clearTimeout })
  const visible = (show: boolean) => {
    doc.hidden = !show
    doc.dispatchEvent(new Event('visibilitychange'))
  }
  const show = () => win.dispatchEvent(new Event('pageshow'))
  const hide = () => win.dispatchEvent(new Event('pagehide'))
  const sockets: Socket[] = []
  class Socket {
    static OPEN = 1
    readyState = 0
    bufferedAmount = 0
    sent: Command[] = []
    onopen?: () => void
    onclose?: (e: { code: number }) => void
    onmessage?: (e: { data: string | Uint8Array }) => void
    constructor() { sockets.push(this) }
    open() {
      this.readyState = Socket.OPEN
      this.onopen?.()
    }
    close() {
      this.readyState = 3
      this.onclose?.({ code: 1006 })
    }
    send(data: string | Uint8Array) {
      assert.equal(this.readyState, Socket.OPEN)
      const { v, ...command } = decodeCommand(data)
      assert.equal(v, VERSION)
      this.sent.push(command)
    }
    receive(reply: Reply) {
      this.onmessage?.({ data: encodeReply(reply) })
    }
    ping() {
      const last = this.sent.at(-1)
      assert(last?.type === 'ping' && Number.isSafeInteger(last.nonce) && last.nonce >= 0)
      return last.nonce
    }
    baseline(tick: number) {
      this.receive({ type: 'room', room, key: 'me', token })
      this.receive({ type: 'frame', id: 1, ack: 0, frame: frame(tick) })
    }
    broadcast(tick: number) {
      this.receive({ type: 'broadcast', code, frame: frame(tick), timeline: { gold: [], events: [] } })
    }
  }
  for (const [key, value] of Object.entries({ document: doc, window: win, WebSocket: Socket })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  const statuses: string[] = [], sessions: Session[] = [], played: number[] = []
  const events = { error: assert.fail, status: (s: string) => statuses.push(s) }
  function join() {
    const client = new Client({ ...events, room() {}, play: s => sessions.push(s) })
    client.connect(url)
    const ws = sockets[0]
    ws.open()
    client.join(code, pick)
    return { client, ws }
  }
  function tv(delay: 0 | 10) {
    const watch = new Watch(url, code, delay, {
      ...events, watch() {}, play: (_, f) => played.push(f.tick),
    })
    const ws = sockets[0]
    ws.open()
    ws.receive({ type: 'watch', room, delay, auto: false })
    return { watch, ws }
  }
  return { tick, visible, show, hide, sockets, statuses, sessions, played, join, tv }
}

test('return probes once without replacing a pending RTT sample or its regular timer', t => {
  const { join, sessions, tick, visible, show, sockets } = fixture(t)
  const { client, ws } = join()
  ws.baseline(20)
  const normal = ws.ping()
  visible(false)
  show()
  assert.equal(ws.ping(), normal)
  tick(50)
  visible(true)
  const wake = ws.ping()
  assert.notEqual(wake, normal)
  show()
  assert.equal(ws.ping(), wake)
  tick(10)
  ws.receive({ type: 'pong', nonce: wake })
  assert.equal(sessions[0].rttMs, undefined)
  show() // Safari can deliver pageshow even after the first probe has completed.
  tick(5)
  ws.receive({ type: 'pong', nonce: normal })
  assert.equal(sessions[0].rttMs, 65)
  tick(1935)
  assert.notEqual(ws.ping(), wake)
  assert.equal(ws.sent.filter(c => c.type === 'ping').length, 3)
  assert.equal(sockets.length, 1)
  client.dispose()
})

test('a suspended seat needs a fresh pong and resumes once without replaying clicks or actions', t => {
  const { join, sessions, statuses, tick, show, sockets } = fixture(t)
  const { client, ws } = join()
  ws.baseline(20)
  const stale = ws.onclose!
  const normal = ws.ping()
  sessions[0].input({ go: { x: 3, z: 4 } })
  sessions[0].input({ action: { type: 'attack' } })
  show()
  ws.receive({ type: 'pong', nonce: normal })
  ws.receive({ type: 'alive' })
  show()
  tick(1500)
  assert.equal(sessions[0].reconnecting, true)
  stale({ code: 1006 })
  show()
  tick(500)
  assert.equal(sockets.length, 2)
  const next = sockets[1]
  next.open()
  show()
  assert.deepEqual(next.sent, [{ type: 'resume', code, token }])
  next.baseline(80)
  assert.equal(sessions.length, 1)
  assert.equal(sessions[0].frame.tick, 80)
  assert.equal(sessions[0].reconnecting, false)
  assert.deepEqual(next.sent.flatMap(c => c.type === 'input' ? [c.input] : []), [{ move: { x: 0, z: 0 } }])
  tick(3000)
  assert.deepEqual(statuses, ['connecting', 'open', 'retrying', 'open'])
  client.dispose()
})

test('lobby probes require a seat, respect hide, leave and dispose, and never stack with close', t => {
  const { join, statuses, show, visible, tick, sockets } = fixture(t)
  const { client, ws } = join()
  show()
  assert.equal(ws.sent.length, 1)
  ws.receive({ type: 'room', key: 'me', token, room: { ...room, phase: 'lobby' } })
  tick(2000)
  show()
  ws.ping()
  visible(false)
  tick(3000)
  assert.equal(ws.readyState, 1)
  visible(true)
  ws.close()
  tick(500)
  const next = sockets[1]
  next.open()
  assert.deepEqual(next.sent, [{ type: 'resume', code, token }])
  next.receive({ type: 'room', key: 'me', room: { ...room, phase: 'lobby' } })
  show()
  next.ping()
  client.leave()
  show()
  tick(3000)
  assert.equal(next.readyState, 1)
  assert.equal(next.sent.at(-1)?.type, 'leave')
  client.dispose()
  show()
  tick(30_000)
  assert.deepEqual(statuses, ['connecting', 'open', 'retrying', 'open'])
  assert.equal(sockets.length, 2)
})

test('a seated lobby tolerates pagehide, then resumes a silent socket even without a close event', t => {
  const { join, show, hide, tick, sockets } = fixture(t)
  const { client, ws } = join()
  ws.receive({ type: 'room', key: 'me', token, room: { ...room, phase: 'lobby' } })
  show()
  ws.receive({ type: 'pong', nonce: ws.ping() })
  tick(2000)
  show()
  hide()
  tick(2000)
  assert.equal(ws.readyState, 1)
  show()
  tick(1500)
  tick(500)
  assert.equal(sockets.length, 2)
  sockets[1].open()
  assert.deepEqual(sockets[1].sent, [{ type: 'resume', code, token }])
  client.dispose()
})

test('a quiet queue waits for the server heartbeat and closes a stale search without replaying it', t => {
  const { statuses, sockets, show, tick, visible } = fixture(t)
  const client = new Client({ status: s => statuses.push(s), error: assert.fail, room() {}, play() {} })
  client.connect(url)
  const ws = sockets[0]
  ws.open()
  client.queue({ type: 'queue:join', mode: 'aram', pick, primary: 'fill', secondary: 'fill', allowBots: true })
  ws.receive({ type: 'queue:status', mode: 'aram', count: 1, elapsedMs: 0 })
  show()
  tick(10_000)
  ws.receive({ type: 'alive' })
  tick(2000)
  assert.equal(ws.readyState, 1)
  visible(false)
  tick(12_000)
  visible(true)
  show()
  tick(2000)
  assert.deepEqual(statuses, ['connecting', 'open', 'closed'])
  assert.deepEqual(ws.sent.map(c => c.type), ['queue:join'])
  assert.equal(sockets.length, 1)
  client.dispose()
})

for (const delay of [0, 10] as const) {
  test('TV preserves healthy playback and resubscribes once after a stall, delay ' + delay, t => {
    const { tv, sockets, played, tick, visible, show } = fixture(t)
    const { watch, ws } = tv(delay)
    const subscription = { type: 'spectate', code, delay }
    show()
    tick(9500)
    ws.broadcast(0)
    show()
    tick(5000)
    ws.broadcast(1)
    visible(true)
    tick(100)
    ws.broadcast(3)
    tick(2000)
    assert.equal(sockets.length, 1)
    assert.deepEqual(ws.sent, [subscription])
    const stale = ws.onmessage!
    show()
    visible(true)
    ws.receive({ type: 'alive' })
    tick(1500)
    tick(500)
    const next = sockets[1]
    next.open()
    assert.deepEqual(next.sent, [subscription])
    next.receive({ type: 'watch', room, delay, auto: false })
    next.broadcast(50)
    stale({ data: encodeReply({ type: 'alive' }) })
    assert.deepEqual(played, [0, 1, 3, 50])
    show()
    watch.dispose()
    visible(true)
    tick(30_000)
    assert.equal(sockets.length, 2)
  })
}
