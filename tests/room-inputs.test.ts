import assert from 'node:assert/strict'
import test from 'node:test'
import { Rooms, type Peer } from '../server/rooms.ts'
import { roomTimer } from '../server/timer.ts'
import { decodeReply, type Reply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { items } from '../src/sim/items.ts'
import { openingGate } from '../src/sim/rules.ts'
import type { Action, Input, PickConfig } from '../src/sim/types.ts'

const pick: PickConfig = { name: 'Blue', team: 0, hero: 'frog', spell: 'flash', lane: 'mid' }
const skill: Action = { type: 'skill', slot: 0 }
const knife: Action = { type: 'buy', item: 'knife' }

function peer() {
  const replies: Reply[] = []
  const socket: Peer = { send: (data) => replies.push(decodeReply(data)), buffered: () => 0, close() {} }
  function ack() {
    const msg = replies.at(-1)
    assert(msg?.type === 'frame' || msg?.type === 'delta')
    return msg.ack
  }
  return { socket, replies, ack }
}

function duel() {
  const blue = peer(),
    red = peer()
  let game!: Game
  const rooms = new Rooms((opts) => {
    game = new Game({ ...opts, seed: 13 })
    while (game.world.time < openingGate(game.world.mode)) game.step()
    return game
  })
  rooms.handle(blue.socket, { type: 'create', mode: 'duel', pick }, 0)
  const code = rooms.directory()[0].code
  rooms.handle(red.socket, { type: 'join', code, pick: { ...pick, team: 1, hero: 'fish' } }, 0)
  rooms.handle(red.socket, { type: 'ready', ready: true }, 0)
  rooms.handle(blue.socket, { type: 'start' }, 0)
  const [me, enemy] = game.world.roster
  me.x = 30
  enemy.x = 32
  const send = (seq: number, input: Input) => rooms.handle(blue.socket, { type: 'input', seq, input }, 1)
  return { rooms, game, code, blue, red, me, enemy, send }
}

test('a basic order and a cast in either order resolve on the first real step', () => {
  for (const type of ['attack', 'last', 'push'] as const) {
    for (const first of [true, false]) {
      const { rooms, game, blue, me, enemy, send } = duel()
      const basic: Action = { type, target: enemy.id }
      send(1, { action: first ? basic : skill })
      send(2, { action: first ? skill : basic })
      assert.equal(rooms.update(49.99), 50)
      assert.equal(blue.ack(), 0)
      assert.equal(rooms.update(50), 100)
      assert.equal(blue.ack(), 2)
      assert(me.cd[0] > 0 && me.attackCd > 0)
      assert.deepEqual(
        game.world.events
          .filter((e) => e.source === me.id && (e.type === 'cast' || e.type === 'attack'))
          .map((e) => e.type),
        ['cast', 'attack'],
      )
    }
  }
})

test('held attacks never defer a spell, heal, item or recall, or undo recall in the same step', () => {
  for (const type of ['spell', 'heal', 'active', 'recall'] as const) {
    for (const first of [true, false]) {
      const { rooms, game, blue, me, send } = duel()
      me.hp = 600
      me.gold = items.sky.price
      send(1, { action: { type: 'buy', item: 'sky' } })
      send(2, { action: { type: first ? type : 'attack' } })
      send(3, { action: { type: first ? 'attack' : type } })
      rooms.update(50)
      assert.equal(blue.ack(), 3)
      if (type === 'spell') assert(me.spellCd > 0 && me.x > 34)
      if (type === 'heal') assert(me.healCd > 0 && me.hp > 900)
      if (type === 'active') assert(me.activeCd > 0 && me.buffs.reduction)
      if (type === 'recall') assert(me.recallUntil > game.world.time + 3 && !me.attackCd)
    }
  }
})

test('a second cast defers its suffix one tick, then buffers without delaying movement', () => {
  const { rooms, game, blue, red, me, enemy, send } = duel()
  const price = items.knife.price
  me.gold = price
  send(1, { action: knife })
  send(2, { action: { type: 'lock', target: enemy.id } })
  send(3, { action: { type: 'attack' } })
  send(4, { action: { type: 'sell', index: 0 } })
  send(5, { action: skill })
  send(6, { action: knife }) // sale proceeds alone cannot buy it back
  send(7, { move: { x: 0, z: 0 } })
  send(8, { action: { type: 'heal' } })
  send(9, { action: { type: 'lock', target: 0 } })
  send(10, { move: { x: 1, z: 0 } })
  rooms.update(50)
  assert.equal(blue.ack(), 7)
  assert.equal(red.ack(), 0)
  assert.equal(me.gold, Math.floor(price * 0.6))
  assert.deepEqual(me.items, [])
  assert.equal(me.state.lock, enemy.id)
  assert(me.attackCd > 0 && me.cd[0] > 0 && !me.healCd && !me.moving)
  rooms.update(100)
  assert.equal(blue.ack(), 10)
  assert.equal(me.state.lock, 0)
  assert.equal(game.orders.queued(me)?.type, 'heal')
  assert(!me.healCd && me.moving)
  rooms.update(150)
  assert(!me.healCd, 'the attack at 50 ms is still winding up')
  rooms.update(200)
  assert.equal(game.orders.queued(me), undefined)
  assert(me.healCd > 0 && me.moving)
})

test('bounded bursts reserve cast capacity, coalesce movement and validate targets against fog', () => {
  const { rooms, blue, me, enemy, send } = duel()
  enemy.x = 60
  for (let seq = 1; seq <= 4; seq++) assert.equal(send(seq, { action: { type: 'attack' } }), undefined)
  assert.equal(send(5, { action: { type: 'push' } }), undefined)
  assert.equal(send(6, { action: { ...skill, target: enemy.id } }), undefined)
  for (let seq = 7; seq <= 100; seq++) send(seq, { move: { x: seq === 100 ? 1 : -1, z: 0 } })
  for (let seq = 101; seq <= 103; seq++) assert.equal(send(seq, { action: { type: 'heal' } }), undefined)
  assert.equal(send(104, { action: { type: 'spell' } }), 'rate')
  rooms.update(50)
  assert.equal(blue.ack(), 100)
  assert(me.x > 30 && !me.cd[0] && !me.healCd)
  rooms.update(100)
  assert.equal(blue.ack(), 101)
  assert(me.healCd > 0)
  rooms.update(200)
  assert.equal(blue.ack(), 103)
})

test('a late burst of held attacks is bounded and acknowledged without losing a stick release', () => {
  const { rooms, game, blue, me, send } = duel()
  const orders: Input[] = []
  const input = game.input.bind(game)
  game.input = (id, cmd) => {
    orders.push(cmd)
    input(id, cmd)
  }
  for (let seq = 1; seq <= 20; seq++) assert.equal(send(seq, { action: { type: 'attack' } }), undefined)
  rooms.update(50)
  assert.equal(blue.ack(), 20)
  assert.equal(orders.length, 4)
  assert(me.attackCd > 0)
  for (let seq = 21; seq <= 40; seq++) {
    assert.equal(send(seq, { action: { type: 'attack' }, move: { x: seq === 40 ? 0 : 1, z: 0 } }), undefined)
  }
  rooms.update(100)
  assert.equal(blue.ack(), 40)
  assert.deepEqual(orders.at(-1)?.move, { x: 0, z: 0 })
  assert.equal(orders.filter(o => o.action).length, 8)
})

test('room diagnostics measure each due deadline and count only ticks discarded after catch-up', () => {
  const { rooms, game } = duel()
  const start = game.world.tick
  assert.equal(rooms.update(49.75), 50)
  assert.equal(rooms.diagnostics().tickLateMs.samples, 0)
  assert.equal(rooms.update(50), 100)
  assert.equal(rooms.update(400), 450)
  assert.equal(game.world.tick, start + 5)
  // Lateness is 0, 300, 250, 200 and 150 ms. The 300, 350 and 400 ms steps were dropped.
  const report = rooms.diagnostics()
  assert.equal(report.tickLateMs.samples, 5)
  assert.equal(report.tickLateMs.p50, 200)
  assert.equal(report.tickLateMs.max, 300)
  assert.equal(report.skippedTicks, 3)
  assert.equal(rooms.update(649.75), 650)
  assert.equal(rooms.diagnostics().skippedTicks, 3)
  assert.equal(rooms.update(900.75), 950.75)
  assert.equal(rooms.diagnostics().skippedTicks, 5)

  const empty = { samples: 0, p50: 0, p95: 0, max: 0 }
  assert.deepEqual(new Rooms((opts) => new Game(opts)).diagnostics(), {
    tickLateMs: empty,
    snapshotMs: empty,
    backlogBytes: empty,
    skippedFrames: 0,
    skippedTicks: 0,
  })
})

test('room diagnostics sample the whole fanout from the first snapshot and bound normal traffic', (t) => {
  let clock = 0
  t.mock.method(performance, 'now', () => clock)
  const { rooms, blue, red } = duel()
  const first = rooms.diagnostics()
  assert.equal(first.snapshotMs.samples, 1)
  assert.equal(first.backlogBytes.samples, 2)
  for (const { socket } of [blue, red]) {
    socket.buffered = () => {
      clock += 1
      return 123
    }
    socket.send = () => {
      clock += 2
    }
  }
  for (let i = 1; i <= 130; i++) rooms.update(i * 50)
  const report = rooms.diagnostics()
  assert.equal(report.tickLateMs.samples, 128)
  assert(report.snapshotMs.samples > 1 && report.snapshotMs.samples < 65)
  assert.equal(report.snapshotMs.max, 6)
  assert.equal(report.backlogBytes.samples, 2 * report.snapshotMs.samples)
  assert.equal(report.backlogBytes.max, 123)
  assert.equal(report.skippedFrames, 0)
})

test('room diagnostics read each backlog once, count every suppressed player frame and bypass finals', () => {
  const { rooms, game, blue, red } = duel()
  const limit = 64 * 1024
  let reads = 0
  let redBytes = limit - 1
  blue.socket.buffered = () => {
    reads++
    return limit
  }
  red.socket.buffered = () => {
    reads++
    return redBytes
  }
  const before = blue.replies.length
  rooms.update(50)
  assert.equal(blue.replies.length, before)
  assert.equal(red.replies.at(-1)?.type, 'delta')
  assert.equal(rooms.diagnostics().backlogBytes.max, limit)
  assert.equal(rooms.diagnostics().skippedFrames, 1)
  redBytes = limit + 1
  rooms.update(150)
  assert.equal(reads, 6)
  assert.equal(rooms.diagnostics().backlogBytes.max, limit + 1)
  assert.equal(rooms.diagnostics().skippedFrames, 5)
  game.step = () => {
    game.world.tick++
    game.world.winner = 0
  }
  rooms.update(1000)
  assert.equal(reads, 6)
  // Both seats missed a tick. The terminal frame must bypass backpressure
  // and rebase each reader even when there will be no subsequent update.
  for (const seat of [blue, red]) {
    const final = seat.replies.at(-1)
    assert(final?.type === 'frame')
    assert.equal(final.frame.winner, 0)
    assert.equal(final.frame.tick, game.world.tick)
  }
  assert.equal(rooms.diagnostics().skippedFrames, 5)
  assert.equal(rooms.diagnostics().skippedTicks, 0)
})

test('one deadline timer handles early wakes, replacement, idle and shutdown', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let now = 0.25,
    next = Infinity
  const calls: number[] = []
  const timer = roomTimer(
    (at) => {
      calls.push(at)
      return next
    },
    () => now,
  )
  timer.refresh()
  t.mock.timers.tick(10000)
  assert.deepEqual(calls, [0.25])
  next = 500.25
  timer.refresh()
  next = 50.5
  timer.refresh()
  now = 50.49
  t.mock.timers.tick(51)
  assert.equal(calls.length, 3)
  now = 50.6
  next = 100.5
  t.mock.timers.tick(1)
  assert.equal(calls.at(-1), now)
  timer.close()
  timer.refresh()
  now = 1000
  t.mock.timers.tick(1000)
  assert.equal(calls.length, 4)
})

test('event loop delay records actual wake overshoot, bounded across late, early and cancelled timers', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let now = 0,
    next = 15.5
  const timer = roomTimer(() => next, () => now)
  const stats = () => timer.diagnostics().eventLoopDelayMs
  timer.refresh()
  // The first wait rounds down to 15 ms and needs a second wake.
  now = 15.25
  t.mock.timers.tick(15)
  assert.deepEqual(stats(), { samples: 1, p50: 0.25, p95: 0.25, max: 0.25 })
  now = 40
  next = now + 50
  t.mock.timers.tick(1)
  assert.deepEqual(stats(), { samples: 2, p50: 0.25, p95: 23.75, max: 23.75 })
  for (let i = 0; i < 128; i++) {
    now = next + 3
    next = now + 50
    t.mock.timers.tick(50)
  }
  const expected = { samples: 128, p50: 3, p95: 3, max: 3 }
  assert.deepEqual(stats(), expected)
  next = Infinity
  timer.refresh()
  now += 1000
  t.mock.timers.tick(1000)
  assert.deepEqual(stats(), expected)
  timer.close()
})

test('room deadlines track lobby reservations, reconnect, staggered matches and capped catch-up', () => {
  const games: Game[] = []
  const rooms = new Rooms((opts) => {
    const game = new Game(opts)
    games.push(game)
    return game
  })
  const a = peer(),
    b = peer()
  assert.equal(rooms.update(0), Infinity)
  rooms.handle(a.socket, { type: 'create', mode: 'duel', pick }, 0)
  const owner = a.replies[0]
  assert(owner.type === 'room' && owner.token)
  assert.equal(rooms.update(0), 1800000)
  rooms.disconnect(a.socket, 1)
  assert.equal(rooms.update(1), 20001)
  rooms.handle(a.socket, { type: 'resume', code: owner.room.code, token: owner.token }, 5)
  assert.equal(rooms.update(5), 1800000)
  rooms.handle(a.socket, { type: 'start' }, 5.25)
  rooms.handle(b.socket, { type: 'create', mode: 'duel', pick }, 10)
  rooms.handle(b.socket, { type: 'start' }, 10.75)
  assert.equal(rooms.update(11), 55.25)
  assert.equal(rooms.update(55.25), 60.75)
  assert.equal(rooms.update(60.75), 105.25)
  assert.equal(rooms.update(4000), 4050)
  assert.deepEqual(
    games.map((g) => g.world.tick),
    [5, 5],
  )
})

test('the timer continues the delayed TV tail after everyone leaves and sleeps after the report', () => {
  const { rooms, game, blue, red, code } = duel()
  const tv = peer()
  rooms.handle(tv.socket, { type: 'spectate', code, delay: 10 }, 1)
  game.step = () => {
    game.world.tick++
    game.world.time = game.world.tick / 20
    game.world.winner = 0
  }
  const end = 50.25
  const first = rooms.update(end)
  assert.equal(first, end + 50)
  rooms.disconnect(blue.socket, end, true)
  rooms.disconnect(red.socket, end, true)
  let due = rooms.update(first + 0.8)
  assert.equal(due, end + 150)
  while (due < end + 10000) {
    const next = rooms.update(due)
    assert(next > due && next <= end + 10000)
    due = next
  }
  assert.equal(due, end + 10000)
  assert.equal(tv.replies.at(-1)?.type, 'broadcast')
  const followAt = rooms.update(due)
  const final = tv.replies.at(-1)
  assert(final?.type === 'broadcast-delta' && final.delta.winner === 0)
  assert.equal(followAt, due + 5000)
  assert.equal(rooms.update(followAt), end + 60000)
  assert.equal(rooms.update(end + 60000), Infinity)
})
