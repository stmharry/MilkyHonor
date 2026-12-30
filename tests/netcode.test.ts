import test from 'node:test'
import assert from 'node:assert/strict'
import { Rooms, type Peer } from '../server/rooms.ts'
import { Snapshots } from '../server/snapshots.ts'
import { validate } from '../server/validation.ts'
import { InputLatency } from '../src/net/input-latency.ts'
import { decodeReply, encodeReply, expand, VERSION, type Reply } from '../src/net/protocol.ts'
import { OnlineSession } from '../src/net/session.ts'
import { Game } from '../src/sim/game.ts'
import { dist } from '../src/sim/math.ts'
import { openingGate } from '../src/sim/rules.ts'
import type { Frame, Input, PickConfig } from '../src/sim/types.ts'

const blue: PickConfig = { team: 0, lane: 'mid', name: 'Blue', hero: 'frog', spell: 'flash' }
const red: PickConfig = { team: 1, lane: 'mid', name: 'Red', hero: 'fish', spell: 'heal' }
const forward = { move: { x: 1, z: 0 } }
const stop = { move: { x: 0, z: 0 } }

function afterOpening(game: Game) {
  while (game.world.time < openingGate(game.world.mode)) game.step()
  return game
}

test('v17 requires positive safe integer sequences and never accepts a forged acknowledgement', () => {
  const valid = (extra: Record<string, unknown>) =>
    validate({ type: 'input', v: VERSION, input: forward, ...extra }, new Set())
  assert(valid({ seq: 1 }))
  for (const seq of [undefined, 0, -1, NaN, Infinity, 0.2, '1', Number.MAX_SAFE_INTEGER + 1])
    assert(!valid({ seq }))
  assert(!valid({ seq: 2, ack: 1 }))
  assert(!valid({ seq: 3, v: 1 }))
})

test('input latency samples actual writes across gaps and drains each cumulative ack once', () => {
  const latency = new InputLatency()
  // Only writes 1, 5 and 9 are sampled, even though every sequence is divisible by four.
  for (let i = 1; i <= 9; i++) {
    latency.sent(i * 4, i * 10)
    latency.sent(i * 4, i * 10 + 1)
  }
  latency.acknowledge(32, 100)
  assert.deepEqual(latency.snapshot(), { samples: 2, p50: 50, p95: 90, max: 90 })
  latency.acknowledge(32, 110)
  latency.acknowledge(20, 120)
  latency.acknowledge(36, 150)
  latency.acknowledge(36, 200)
  assert.deepEqual(latency.snapshot(), { samples: 3, p50: 60, p95: 90, max: 90 })
})

test('input latency ignores invalid sequences and clocks and resets pending and completed samples', () => {
  const latency = new InputLatency()
  const empty = { samples: 0, p50: 0, p95: 0, max: 0 }
  const invalid = [0, -1, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1]
  for (const seq of invalid) latency.sent(seq, 1)
  for (const time of [-1, NaN, Infinity]) latency.sent(1, time)
  latency.sent(1, 10)
  for (const ack of invalid) latency.acknowledge(ack, 20)
  for (const time of [-1, NaN, Infinity, 9]) latency.acknowledge(1, time)
  assert.deepEqual(latency.snapshot(), empty)
  latency.acknowledge(1, 25)
  assert.deepEqual(latency.snapshot(), { samples: 1, p50: 15, p95: 15, max: 15 })
  for (let seq = 2; seq <= 5; seq++) latency.sent(seq, 30)
  latency.reset()
  assert.deepEqual(latency.snapshot(), empty)
  latency.sent(1, 0)
  latency.acknowledge(1, 0)
  latency.acknowledge(5, 60)
  assert.deepEqual(latency.snapshot(), { samples: 1, p50: 0, p95: 0, max: 0 })
})

test('input latency bounds stalled writes and reports nearest ranks for the last 128 samples', () => {
  const latency = new InputLatency()
  for (let seq = 1; seq <= 300; seq++) latency.sent(seq, seq)
  latency.acknowledge(44, 300)
  assert.equal(latency.snapshot().samples, 0)
  latency.acknowledge(300, 300)
  assert.equal(latency.snapshot().samples, 64)
  assert.equal(latency.snapshot().max, 255)

  latency.reset()
  for (let i = 0; i < 160; i++) {
    const now = i * 200
    for (let j = 1; j <= 4; j++) latency.sent(i * 4 + j, now)
    latency.acknowledge(i * 4 + 4, now + 160 - i)
  }
  assert.deepEqual(latency.snapshot(), { samples: 128, p50: 64, p95: 122, max: 128 })
})

test('per-seat cumulative ack follows the applied command prefix, never the receive queue', () => {
  const a: Reply[] = [],
    b: Reply[] = []
  const peer = (out: Reply[]): Peer => ({
    send: (data) => out.push(decodeReply(data)),
    buffered: () => 0,
    close() {},
  })
  const first = peer(a),
    second = peer(b)
  const actions: Input[] = []
  const rooms = new Rooms((opts) => {
    const game = new Game({ ...opts, seed: 265 })
    game.input = (_, cmd) => actions.push(cmd)
    return game
  })
  rooms.handle(first, { type: 'create', mode: 'classic', pick: blue }, 0)
  rooms.handle(
    second,
    { type: 'join', code: rooms.directory()[0].code, pick: { ...blue, lane: 'farm', hero: 'rabbit' } },
    0,
  )
  rooms.handle(second, { type: 'ready', ready: true }, 0)
  rooms.handle(first, { type: 'start' }, 0)
  const send = (seq: number, input: Input) => rooms.handle(first, { type: 'input', seq, input }, 5)
  const buy: Input = { action: { type: 'buy', item: 'knife' } }
  send(1, { move: { x: 0, z: 1 } })
  send(2, forward)
  send(3, buy)
  send(3, buy)
  send(2, stop)
  send(4, stop)
  send(5, buy)
  assert.deepEqual(actions, [])
  const ack = (out: Reply[]) => {
    const m = out.at(-1)!
    assert(m.type === 'delta' || m.type === 'frame')
    return m.ack
  }
  assert.equal(ack(a), 0)
  rooms.update(50)
  assert.equal(ack(a), 5)
  assert.equal(ack(b), 0)
  assert.deepEqual(actions, [forward, buy, stop, buy])
  rooms.update(100)
  assert.equal(ack(a), 5)
  assert.equal(ack(b), 0)
  assert.deepEqual(actions, [forward, buy, stop, buy])
  send(5, buy)
  rooms.update(150)
  assert.equal(actions.length, 4)
})

test('real 20 Hz seat, 10 ms Wi-Fi and ordered 125 ms bursts: 60 Hz held movement never reverses', () => {
  let now = 0,
    sentDeltas = 0
  const wire: { at: number; reply: Reply }[] = []
  const uplink: { at: number; seq: number; input: Input }[] = []
  const peer: Peer = {
    buffered: () => 0,
    close() {},
    send: (data) => {
      const reply = decodeReply(data)
      if (reply.type !== 'frame' && reply.type !== 'delta') return
      const lag = reply.type === 'delta' && ++sentDeltas % 11 === 3 ? 135 : 10
      // TCP preserves order, so several packets can land in one animation frame.
      wire.push({ at: Math.max(now + lag, wire.at(-1)?.at ?? 0), reply })
    },
  }
  let game!: Game
  const rooms = new Rooms((o) => (game = afterOpening(new Game({ ...o, seed: 37 }))))
  rooms.handle(peer, { type: 'create', mode: 'duel', pick: blue }, 0)
  rooms.handle(peer, { type: 'start' }, 0)
  const hello = wire.shift()!.reply
  assert(hello.type === 'frame')
  let delivered = hello.frame.tick
  const seat = new OnlineSession(
    hello.id,
    hello.frame,
    (input, seq) => {
      const at = Math.max(now + (seq % 9 === 4 ? 135 : 10), uplink.at(-1)?.at ?? 0)
      uplink.push({ at, seq, input })
    },
    () => {},
  )
  const me = () => seat.frame.roster[0]
  const start = me().x
  let prev = start,
    largest = 0,
    smallest = Infinity,
    batched = 0
  const advance = (frame: number) => {
    now = (frame * 1000) / 60
    while (uplink.length && uplink[0].at <= now) {
      const { input, seq } = uplink.shift()!
      rooms.handle(peer, { type: 'input', seq, input }, now)
    }
    rooms.update(now)
    let deliveredNow = 0
    while (wire.length && wire[0].at <= now) {
      const packet = wire.shift()!.reply
      assert(packet.type === 'delta')
      assert.equal(packet.delta.tick, ++delivered)
      seat.patch(packet.delta, packet.ack)
      deliveredNow++
    }
    if (deliveredNow > 1) batched++
    seat.advance(1 / 60)
  }
  for (let f = 1; f <= 226; f++) {
    if (f % 7 === 1) seat.input(forward)
    advance(f)
    const dx = me().x - prev
    assert(dx >= 0, `backstep at render ${f}: ${dx}`)
    largest = Math.max(largest, dx)
    smallest = Math.min(smallest, dx)
    prev = me().x
  }
  assert(batched >= 4)
  assert(me().x > start + 16)
  assert(smallest > 0.04 && largest < 0.15, `range ${smallest}...${largest}`)
  seat.input(stop)
  assert.deepEqual(uplink.at(-1)?.input, stop)
  for (let f = 227; f <= 282; f++) advance(f)
  assert(dist(me(), game.world.roster[0]) < 0.012)
  assert(!me().moving)
})

test('immediate edges, click replay, command bounds, death, immobilization, blink, resume and stalls', () => {
  const game = afterOpening(new Game({ mode: 'duel', players: [blue, red] }))
  const fresh = () => structuredClone(game.view(0))
  const sent: { cmd: Input; seq: number }[] = []
  const a = new OnlineSession(
    1,
    fresh(),
    (cmd, seq) => sent.push({ cmd, seq }),
    () => {},
  )
  const me = () => a.frame.roster[0]
  const x = me().x
  a.input(forward)
  a.input(stop)
  a.input({ action: { type: 'heal' } })
  assert.deepEqual(
    sent.map((m) => m.seq),
    [1, 2, 3],
  )
  assert.deepEqual(sent[1].cmd, stop)
  a.advance(0.1)
  assert.equal(me().x, x)
  a.input({ go: { x: x + 2, z: 15 } })
  a.advance(0.05)
  assert(me().x > x)
  const clicked = me().x
  a.receive(fresh(), 3)
  a.advance(0.05)
  assert(me().x > clicked)
  a.advance(0.3)
  assert(me().x - x <= me().stats.speed * 0.24 + 0.01)
  const stopped = me().x
  a.advance(1)
  assert.equal(me().x, stopped)
  for (let i = 0; i < 500; i++) a.input(forward)
  assert(a['pending'].length <= 96)
  a.resume()
  assert.deepEqual(sent.at(-1)!.cmd, forward)
  assert.equal(sent.at(-1)!.seq, 505)
  assert.equal(a['pending'].length, 1)
  const hero = game.world.roster[0]
  hero.buffs.stun = { source: 2, value: 1, until: game.world.time + 8 }
  for (let i = 0; i < 12; i++) {
    a.receive(fresh(), 505)
    a.advance(0.05)
  }
  assert(dist(me(), hero) < 0.001)
  delete hero.buffs.stun
  hero.x += 5
  a.receive(fresh(), 505)
  assert.equal(me().x, hero.x)
  hero.hp = 0
  a.receive(fresh(), 505)
  a.advance(0.1)
  hero.hp = 100
  a.receive(fresh(), 505)
  a.advance(0.1)
  assert.equal(me().x, hero.x)
  a.dispose()
  a.input(forward)
  // The 500 repeated samples all affect prediction but only the leading one
  // and a fresh resume edge cross the wire. Dispose drops the trailing send.
  assert.deepEqual(
    sent.map((m) => m.seq),
    [1, 2, 3, 4, 5, 505],
  )
})

test('compact immutable snapshots round-trip spawn, fog, nested changes, packed scoreboard and tape rows', () => {
  const match = new Game({ mode: 'classic', players: [blue, red], seed: 7 })
  const snapshots = new Snapshots()
  const w = match.world
  const u = w.roster[0]
  u.x = 12.123456789
  u.hp = 0.0001
  u.score.damage = 33.1533333
  u.buffs.slow = { until: 0.1, source: 2, value: 0.4 }
  snapshots.update(w)
  const initial = snapshots.current!
  const prior = JSON.stringify(initial)
  const raw = encodeReply({ type: 'frame', id: 1, ack: 0, frame: initial })
  assert.deepEqual(
    JSON.parse(raw).frame.roster,
    w.roster.map((u) => u.id),
  )
  const msg = decodeReply(raw)
  assert(msg.type === 'frame')
  assert.deepEqual(msg.frame, initial)
  assert.equal(msg.frame.roster[0].x, 12.12)
  assert(msg.frame.roster[0].hp > 0)
  assert.equal(u.x, 12.123456789)
  assert.equal(u.hp, 0.0001)
  let previous = msg.frame
  u.hp = 1234
  for (let i = 0; i < 145; i++) {
    match.step()
    const d = snapshots.update(w)
    const patch = JSON.parse(JSON.stringify(d))
    previous = expand(previous, patch)
    assert(previous.roster.every((row) => row === previous.units.find((u) => u.id === row.id)))
    if (i % 17 === 0) assert.deepEqual(previous, snapshots.current)
  }
  assert.equal(JSON.stringify(initial), prior)
})

test('two-player 5v5 room delivers 20 updates per second and sub-2500-byte median deltas', (t) => {
  let baseline: Frame | undefined
  const sizes: number[] = []
  const a: Peer = {
    buffered: () => 0,
    close() {},
    send: (data) => {
      const m = decodeReply(data)
      if (m.type === 'frame') baseline = m.frame
      if (m.type !== 'delta') return
      assert.equal(m.delta.tick, baseline!.tick + 1)
      baseline = expand(baseline!, m.delta)
      sizes.push(Buffer.byteLength(data))
    },
  }
  const b: Peer = { ...a, send() {} }
  const rooms = new Rooms((o) => new Game({ ...o, seed: 157 }))
  rooms.handle(a, { type: 'create', mode: 'classic', pick: blue }, 0)
  rooms.handle(b, { type: 'join', code: rooms.directory()[0].code, pick: red }, 0)
  rooms.handle(b, { type: 'ready', ready: true }, 0)
  rooms.handle(a, { type: 'start' }, 0)
  for (const p of [a, b]) rooms.handle(p, { type: 'input', seq: 1, input: { go: { x: 56, z: 56 } } }, 0)
  for (let tick = 1; tick <= 640; tick++) rooms.update(tick * 50)
  assert.equal(sizes.length, 640)
  assert.equal((baseline as Frame | undefined)?.time, 32)
  sizes.sort((a, b) => a - b)
  t.diagnostic('32 seconds, 640 deltas. Median ' + sizes[320] + ' B, p95 ' + sizes[608] + ' B')
  assert(sizes[320] < 2500)
})

test('confirmed voice cues see each network snapshot during a long paint, and stop after detach', () => {
  const g = new Game({ mode: 'duel', players: [blue, red] })
  const id = g.players[0]
  const client = new OnlineSession(id, g.view(0), () => {}, () => {})
  const ticks: number[] = []
  let firstCast: number | undefined
  client.onSnapshot = (frame, self) => {
    assert.equal(self.id, id)
    ticks.push(frame.tick)
    if (frame.events.some((e) => e.source === id && e.type === 'cast' && e.slot === 2))
      firstCast ??= frame.tick
  }
  client.input({action: {type: 'skill', slot: 2}})
  assert.equal(ticks.length, 0)
  g.input(id, {action: {type: 'skill', slot: 2}})
  for (let i = 0; i < 12; i++) {
    g.step()
    client.receive(g.view(0), 1)
  }
  client.advance(0.03)
  assert.equal(firstCast, 1)
  assert.equal(ticks.length, 12)
  client.detach()
  g.step()
  client.receive(g.view(0), 1)
  assert.equal(ticks.length, 12)
})
