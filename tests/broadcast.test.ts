import { initialBroadcastState } from '../src/broadcast/types.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import { Rooms, type Peer } from '../server/rooms.ts'
import { Tape } from '../server/tape.ts'
import { addresses, discover, type Adapters } from '../server/lan.ts'
import { validate } from '../server/validation.ts'
import { createGameServer } from '../server/index.ts'
import { VERSION, encodeCommand, encodeReply, decodeReply, expand, type Reply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import type { Frame, PickConfig } from '../src/sim/types.ts'

const pick: PickConfig = {
  hero: 'frog',
  team: 0,
  spell: 'flash',
  name: 'Milk',
  lane: 'clash',
  build: ['knife'],
  runes: ['force'],
}
function peer() {
  const replies: Reply[] = []
  let buffered = 0
  const socket: Peer = { send: (s) => replies.push(decodeReply(s)), buffered: () => buffered, close() {} }
  return { socket, replies, pause: (pause: boolean) => (buffered = pause ? 250_000 : 0) }
}

test('discovery prefers physical LAN, emits a single Bonjour suffix and keeps virtual fallback', () => {
  const info = (address: string, internal = false) => ({ address, internal, family: 'IPv4' as const })
  const net: Adapters = {
    veth50: [info('172.18.0.1')],
    lo0: [info('127.0.0.1', true)],
    utun1: [info('100.64.0.5')],
    en5: [info('10.16.0.8')],
    en0: [info('192.168.0.4'), info('169.254.0.1')],
    en3: [info('192.168.0.4'), info('172.25.1.4')],
    docker0: [info('172.17.0.1')],
  }
  const result = discover(7865, [], net, 'Kettle.local')
  assert.equal(result.primary, '192.168.0.4')
  assert.deepEqual(result.urls, [
    'http://192.168.0.4:7865/',
    'http://10.16.0.8:7865/',
    'http://172.25.1.4:7865/',
  ])
  assert.equal(result.hostname, 'Kettle.local')
  assert.deepEqual(addresses({ utun1: net.utun1 }), ['100.64.0.5'])
  assert.equal(discover(123, [], {}, 'Host').primary, '127.0.0.1')
})

test('HTTP discovery reports only public summaries of open rooms and the actual service port', async (t) => {
  const game = createGameServer()
  game.server.listen(0, '127.0.0.1')
  await once(game.server, 'listening')
  t.after(() => game.close())
  const addr = game.server.address()
  assert(addr && typeof addr !== 'string')
  const url = '127.0.0.1:' + addr.port
  const client = new WebSocket('ws://' + url + '/ws')
  client.binaryType = 'arraybuffer'
  await once(client, 'open')
  const answer = once(client, 'message')
  client.send(encodeCommand({ type: 'create', mode: 'duel', pick }))
  const room = decodeReply((await answer)[0].data)
  assert.equal(room.type, 'room')
  assert(room.token)
  const res = await fetch('http://' + url + '/lan')
  assert.equal(res.headers.get('cache-control'), 'no-store')
  const info = await res.json()
  assert.equal(info.port, addr.port)
  assert.deepEqual(info.rooms, [{ code: room.room.code, mode: 'duel', phase: 'lobby', players: 1 }])
  assert.equal(JSON.stringify(info).includes(room.token), false)
  client.close()
})

test('spectators can pin canonical room codes with either broadcast delay', () => {
  const valid = (fields: object) => validate({ v: VERSION, type: 'spectate', ...fields }, new Set())
  for (const code of [undefined, '0000', '0027', 'A0B1', '12345', '00A27Z'])
    for (const delay of [undefined, 0, 10]) assert(valid({ code, delay }))
  for (const fields of [
    { delay: 1 },
    { delay: -10 },
    { delay: '0' },
    { delay: null },
    { code: 1 },
    { code: '1234567' },
    { code: 'abcd' },
    { code: 'AB-1' },
    { code: '' },
    { input: {} },
    { team: 0 },
  ])
    assert(!valid(fields))
})

// Protocol 19 captures for room 0042, an empty Duel at tick 0, then tick 2 with the same timeline seed.
const broadcasts = [
  Uint8Array.of(6, 19, 42, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 42, 0, 0),
  Uint8Array.of(7, 19, 42, 2, 66, 0, 1, 1, 42, 0, 0),
]

function broadcastFixture(bytes: Uint8Array) {
  const baseline = decodeReply(bytes)
  assert(baseline.type === (bytes[0] === 6 ? 'broadcast' : 'broadcast-delta'))
  const packet = (...field: number[]) => Uint8Array.of(bytes[0], 19, ...field, ...bytes.subarray(3))
  // 144, 78 is the base-128 encoding of 10000.
  const extended = (code: string) => packet(144, 78, code.length, ...new TextEncoder().encode(code))
  return { baseline, packet, extended }
}

test('TV frames and deltas preserve v19 numeric bytes and round-trip extended rooms exactly', () => {
  for (const bytes of broadcasts) {
    const { baseline, packet, extended } = broadcastFixture(bytes)
    assert.equal(baseline.code, '0042')
    const roundTrip = (code: string, expected: Uint8Array) => {
      const reply = { ...baseline, code }
      assert.deepEqual(encodeReply(reply), expected)
      assert.deepEqual(decodeReply(expected), reply)
    }
    roundTrip('0000', packet(0))
    roundTrip('0042', bytes)
    roundTrip('0127', packet(127))
    roundTrip('0128', packet(128, 1))
    roundTrip('9999', packet(143, 78))
    for (const code of ['000A', 'ABCD', '00000', '00042', '10000', 'A0B1Z', '000042', '00Z9A8'])
      roundTrip(code, extended(code))
  }
})

test('both TV packet types reject malformed or noncanonical room fields', () => {
  for (const bytes of broadcasts) {
    const { baseline, packet, extended } = broadcastFixture(bytes)
    for (const code of ['', 'ABC', 'ABC-1', 'abcD', 'AB 12', '1234567']) {
      assert.throws(() => encodeReply({ ...baseline, code }))
      assert.throws(() => decodeReply(extended(code)))
    }
    for (const code of ['0000', '0042', '9999']) assert.throws(() => decodeReply(extended(code)))
    assert.throws(() => decodeReply(packet(145, 78))) // Unknown escape.
    assert.throws(() => decodeReply(packet(144, 78, 4, 65, 66, 67, 255)))
    assert.throws(() => decodeReply(Uint8Array.of(bytes[0], 19, 144, 78, 6, 65, 66)))
  }
})

test('spectators see live bans, never occupy seats, never control a hero and do not change bot fill', () => {
  let engine!: Game
  const rooms = new Rooms((options) => (engine = new Game(options)))
  const host = peer(),
    desk = peer(),
    live = peer()
  rooms.handle(desk.socket, { type: 'spectate' }, 0)
  rooms.handle(host.socket, { type: 'create', mode: 'classic', pick }, 0)
  const code = rooms.directory()[0].code
  assert.equal(rooms.handle(host.socket, { type: 'spectate' }, 0), 'invalid')
  assert.equal(rooms.handle(desk.socket, { type: 'join', code, pick }, 0), 'invalid')
  assert.equal(rooms.handle(desk.socket, { type: 'input', seq: 1, input: { move: { x: 1, z: 0 } } }, 0), 'invalid')
  assert.equal(rooms.handle(desk.socket, { type: 'start' }, 0), 'invalid')
  assert.equal(rooms.handle(desk.socket, { type: 'ban', hero: 'tea' }, 0), 'invalid')
  rooms.handle(host.socket, { type: 'ban', hero: 'tea' }, 0)
  rooms.update(1)
  const casting = desk.replies.at(-1)
  assert(casting?.type === 'watch')
  assert.equal(casting.delay, 0)
  assert.deepEqual(casting.room?.banned, ['tea'])
  assert.equal(casting.room?.members.length, 1)
  assert(!JSON.stringify(casting).match(/token|build|runes/))
  rooms.handle(host.socket, { type: 'start' }, 1)
  rooms.update(201)
  assert.equal(engine.world.roster.length, 10)
  assert.equal(engine.world.roster.filter((u) => u.bot).length, 9)
  assert(!engine.world.roster.some((u) => u.hero === 'tea'))
  rooms.handle(live.socket, { type: 'spectate', code, delay: 0 }, 202)
  const f = live.replies.at(-1)
  assert(f?.type === 'broadcast')
  assert.equal(f.frame.tick, 4)
  assert.equal(f.frame.roster.filter((u) => u.x >= 0).length, 10)
  assert.equal(rooms.directory()[0].players, 1)
  assert(desk.replies.some((r) => r.type === 'broadcast'))
  assert.equal(
    rooms.handle(live.socket, { type: 'input', seq: 1, input: { action: { type: 'buy', item: 'knife' } } }, 203),
    'invalid',
  )
  rooms.handle(host.socket, { type: 'leave' }, 204)
  assert(engine.world.roster.every((u) => u.bot))
  rooms.update(301)
  assert.equal(rooms.directory().length, 1)
  rooms.disconnect(live.socket, 302)
  rooms.disconnect(desk.socket, 303)
  rooms.update(401)
  assert.equal(rooms.directory().length, 1)
  const newTV = peer()
  assert.equal(rooms.handle(newTV.socket, { type: 'spectate', code, delay: 0 }, 402), undefined)
  assert.equal(newTV.replies.at(-1)?.type, 'broadcast')
  rooms.update(501)
  rooms.disconnect(newTV.socket, 502)
  rooms.update(13_000)
  assert.equal(rooms.directory().length, 0)
})

test('delayed snapshots, timeline, live lobby, mid-join, rebase and the odd final tick obey a ten second gate', () => {
  const game = new Game({ mode: 'duel', players: [pick], seed: 4 })
  const w = game.world
  const rooms = new Rooms(() => game)
  const host = peer(),
    delayed = peer(),
    late = peer(),
    live = peer()
  const finish = 273
  game.step = () => {
    w.tick++
    w.time = w.tick / 20
    w.roster[0].x = w.tick / 10
    w.roster[0].score.earned = w.tick * 10
    if (w.tick === 104) game.event('kill', w.roster[0], w.roster[1], { target: 2, first: true, multi: 1 })
    if (w.tick === 222) game.event('tower', w.roster[0], w.roster[1], { target: 3, tag: 'tower' })
    if (w.tick === finish) {
      w.winner = 0
      game.event('end', w.roster[0], w.roster[1], { target: 4 })
    }
  }
  rooms.handle(host.socket, { type: 'create', mode: 'duel', pick }, 0)
  const code = rooms.directory()[0].code
  rooms.handle(delayed.socket, { type: 'spectate', code, delay: 10 }, 0)
  rooms.handle(live.socket, { type: 'spectate', code, delay: 0 }, 0)
  rooms.handle(host.socket, { type: 'start' }, 0)
  let prev: Frame | undefined
  let terminal = -1
  const seen: number[] = []
  for (let tick = 0; tick <= finish + 202; tick++) {
    if (tick === 235) delayed.pause(true)
    if (tick === 245) delayed.pause(false)
    rooms.update(tick * 50)
    if (tick === 234) {
      rooms.handle(late.socket, { type: 'spectate', code, delay: 10 }, tick * 50)
      const start = late.replies.at(-1)
      assert(start?.type === 'broadcast')
      assert.equal(start.frame.tick, tick - 200)
      assert.deepEqual(start.timeline.events, [])
      assert.deepEqual(
        start.timeline.gold.map((g) => g.time),
        [0],
      )
    }
    if (tick === finish) {
      const final = live.replies.at(-1)
      assert(final?.type === 'broadcast-delta' && final.delta.winner === 0)
      rooms.handle(host.socket, { type: 'leave' }, tick * 50)
    }
    for (const packet of delayed.replies.splice(0)) {
      if (packet.type === 'watch') {
        assert.notEqual(packet.room?.phase, 'finished')
        continue
      }
      assert(packet.type === 'broadcast' || packet.type === 'broadcast-delta')
      const timeline = packet.type === 'broadcast' ? packet.timeline : packet.add
      prev = packet.type === 'broadcast' ? packet.frame : expand(prev!, packet.delta)
      assert(prev.time * 20 <= tick - 200 + 1e-8)
      if (prev.tick) assert.equal(prev.roster[0].x, prev.tick / 10)
      for (const g of timeline?.gold ?? []) assert(g.time <= prev.time)
      for (const e of timeline?.events ?? []) {
        assert(e.time <= prev.time)
        seen.push(e.id)
      }
      if (prev.winner !== null) {
        assert.equal(terminal, -1)
        terminal = tick
      }
    }
    if (tick < 200) assert.equal(prev, undefined)
    if (tick === 200) assert.equal(prev?.tick, 0)
    if (tick === 245) assert.equal(prev?.tick, 44)
  }
  assert.equal(terminal, finish + 200)
  assert.deepEqual(seen, [1, 2, 3])
  assert.equal(prev?.winner, 0)
  assert.equal(prev?.tick, finish)
})

test('a stalled simulation releases nothing early and the ring discards old frames', () => {
  const w = new Game({ mode: 'duel', players: [pick] }).world
  const tape = new Tape()
  tape.capture(w, 0)
  assert.equal(tape.at(10, 500_000), undefined)
  for (let tick = 2; tick <= 820; tick += 2) {
    w.tick = tick
    w.time = tick / 20
    tape.capture(w, tick * 50)
    assert(tape.length <= 103)
    if (tick >= 200) assert.equal(tape.at(10, 900_000)?.frame.tick, tick - 200)
  }
  assert.equal(tape.at(0, 41_000)?.frame.tick, 820)
})

test('auto-follow changes rooms only after the old final, while a pinned observer stays on its game', () => {
  let game!: Game
  const rooms = new Rooms((opts) => (game = new Game(opts)))
  const host = peer(),
    next = peer(),
    auto = peer(),
    fixed = peer()
  rooms.handle(auto.socket, { type: 'spectate', delay: 0 }, 0)
  rooms.handle(host.socket, { type: 'create', pick, mode: 'duel' }, 0)
  rooms.handle(host.socket, { type: 'start' }, 0)
  const code = rooms.directory()[0].code
  rooms.update(0)
  rooms.handle(fixed.socket, { type: 'spectate', delay: 0, code }, 0)
  game.step = () => {
    game.world.tick++
    game.world.time = 0.05
    game.world.winner = 1
  }
  rooms.update(50)
  rooms.handle(next.socket, { type: 'create', pick, mode: 'classic' }, 60)
  rooms.handle(next.socket, { type: 'start' }, 60)
  const second = rooms.directory()[1].code
  rooms.update(70)
  assert.equal(auto.replies.filter((r) => r.type === 'broadcast').length, 1)
  rooms.update(5100)
  const latest = auto.replies.at(-1)
  assert(latest?.type === 'broadcast' && latest.code === second)
  assert(!fixed.replies.some((r) => 'code' in r && r.code === second))
})

for (const delay of [0, 10] as const)
  test('auto-follow returns to an older live room after the newer final at delay ' + delay, () => {
    const matches: Game[] = []
    const rooms = new Rooms(opts => {
      const game = new Game(opts)
      matches.push(game)
      return game
    })
    const auto = peer(), fixed = peer()
    for (const at of [0, 100]) {
      const host = peer()
      rooms.handle(host.socket, { type: 'create', pick, mode: 'duel' }, at)
      rooms.handle(host.socket, { type: 'start' }, at)
      rooms.update(at)
    }
    const [older, newer] = rooms.directory()
    rooms.handle(auto.socket, { type: 'spectate', delay }, 100)
    rooms.handle(fixed.socket, { type: 'spectate', code: newer.code, delay }, 100)
    matches[1].step = () => {
      matches[1].world.tick++
      matches[1].world.time = 0.05
      matches[1].world.winner = 1
    }
    const finalAt = 150 + delay * 1000
    for (let at = 150; at < finalAt + 5000; at += 50) rooms.update(at)
    const result = auto.replies.at(-1)
    assert(result?.type === 'broadcast-delta' && result.code === newer.code && result.delta.winner === 1)
    rooms.update(finalAt + 5000)
    const live = auto.replies.at(-1)
    assert(live?.type === 'broadcast' && live.code === older.code && live.frame.winner === null)
    assert.equal(live.frame.tick, matches[0].world.tick - delay * 20 - matches[0].world.tick % 2)
    assert(!fixed.replies.some(r => 'code' in r && r.code === older.code))
  })

test('fresh TV connections start live with voice on and do not inherit a previous viewer’s choices', () => {
  const first = initialBroadcastState()
  first.delay = 10
  first.voice = false
  const next = initialBroadcastState()
  assert.equal(next.delay, 0)
  assert.equal(next.voice, true)
})
