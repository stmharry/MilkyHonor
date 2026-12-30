import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Audience, type BoothListener } from '../server/audience.ts'
import { Rooms, type Peer } from '../server/rooms.ts'
import { Tape } from '../server/tape.ts'
import { decodeReply, type Reply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import type { EventType, PickConfig } from '../src/sim/types.ts'

const pick: PickConfig = { hero: 'frog', team: 0, spell: 'flash', name: 'Milk', lane: 'mid', build: ['knife'] }
const ip = '127.0.0.1'
const code = '0012'

function viewer() {
  const replies: Reply[] = []
  let blocked = false
  const peer: Peer = {
    ip, send: data => replies.push(decodeReply(data)), buffered: () => blocked ? 256_000 : 0, close() {},
  }
  function key() {
    const watch = replies.filter(r => r.type === 'watch').at(-1)
    assert(watch?.booth)
    assert.match(watch.booth, /^[\w-]{32}$/)
    return watch.booth
  }
  function visible() {
    const last = replies.at(-1)
    return last?.type === 'broadcast' ? last.frame.tick : last?.type === 'broadcast-delta' ? last.delta.tick : -1
  }
  return { peer, replies, key, visible, block(value: boolean) { blocked = value } }
}

function mark(game: Game, tick: number, event?: EventType) {
  const w = game.world
  w.tick = tick
  w.time = tick / 20
  w.roster[0].x = tick / 10
  if (event === 'end') w.winner = 0
  if (event) game.event(event, w.roster[0], w.roster[1], { tag: event === 'objective' ? 'tyrant' : undefined })
}

function match() {
  let game!: Game
  const rooms = new Rooms(opts => (game = new Game(opts)))
  const host = viewer(), tv = viewer()
  rooms.handle(host.peer, { type: 'create', mode: 'duel', pick }, 0)
  const code = rooms.directory()[0].code
  rooms.handle(tv.peer, { type: 'spectate', code, delay: 10 }, 0)
  assert(!('booth' in tv.replies[0]))
  rooms.handle(host.peer, { type: 'start' }, 0)
  rooms.update(0)
  return { rooms, host, tv, code, game }
}

test('sparse captures keep a predecessor and dense fights keep the entire stepped delay', () => {
  const g = new Game({ mode: 'duel', players: [pick] })
  const sparse = new Tape()
  for (const tick of [0, 2, 16, 206, 207]) {
    mark(g, tick)
    sparse.capture(g.world, tick * 50)
  }
  assert.equal(sparse.last?.frame.tick, 206)
  assert.equal(sparse.at(10, 999_999)?.frame.tick, 2)
  assert.equal(sparse.ahead(999_999)?.frame.tick, 16)
  assert.equal(sparse.length, 3)
  const dense = new Tape()
  for (let tick = 0; tick <= 500; ++tick) {
    g.world.events.length = 0
    mark(g, tick, 'kill')
    dense.capture(g.world, tick * 50)
    assert.equal(dense.length, Math.min(201, tick + 1))
    assert.equal(dense.ahead(999_999)?.frame.tick, tick >= 190 ? tick - 190 : undefined)
    assert.equal(dense.at(10, 999_999)?.frame.tick, tick >= 200 ? tick - 200 : undefined)
  }
})

test('odd highlights air live immediately and preview privately ten stepped ticks before delivery', () => {
  const { rooms, tv, host, game, code } = match()
  const live = viewer()
  rooms.handle(live.peer, { type: 'spectate', code }, 0)
  assert(!('booth' in live.replies[0]))
  assert(!host.replies.some(r => 'booth' in r))
  const events = new Map<number, EventType>([[11, 'kill'], [13, 'hit'], [15, 'tower'], [19, 'objective']])
  const previews: unknown[] = [], releases: number[][] = []
  assert(rooms.followBooth(tv.key(), ip, {
    preview(frame, add) {
      previews.push([game.world.tick, frame.tick, frame.roster[0].x, frame.roster[0].build, add.events.map(e => e.type)])
    },
    release(tick) { releases.push([game.world.tick, tick, tv.visible()]) },
    detach() {},
  }))
  game.step = () => mark(game, game.world.tick + 1, events.get(game.world.tick + 1))
  for (let tick = 1; tick <= 220; ++tick) {
    rooms.update(tick * 50)
    rooms.update(tick * 50 + 5)
    assert.equal(live.visible(), [11, 15, 19].includes(tick) ? tick : tick - tick % 2)
    const visible = tick - 200
    assert.equal(tv.visible(), visible < 0 ? -1 : [11, 15, 19].includes(visible) ? visible : visible - visible % 2)
    const packet = tv.replies.at(-1)!
    if (packet.type === 'broadcast' || packet.type === 'broadcast-delta') {
      const timeline = packet.type === 'broadcast' ? packet.timeline : packet.add
      const frame = packet.type === 'broadcast' ? packet.frame : packet.delta
      for (const e of [...frame.events, ...(timeline?.events ?? [])]) assert(e.time <= visible / 20)
    } else assert.equal(packet.type, 'watch')
  }
  assert.deepEqual(previews, [
    [201, 11, 1.1, [], ['kill']], [205, 15, 1.5, [], ['tower']], [209, 19, 1.9, [], ['objective']],
  ])
  assert.equal(releases.length, 14)
  for (const [at, tick, wire] of releases) {
    assert.equal(at - tick, 200)
    assert.equal(wire, tick)
  }
})

test('a stalled clock, late opt-in and a blocked game socket never release early or replay previews', () => {
  const audience = new Audience()
  const game = new Game({ mode: 'duel', players: [pick] })
  const tv = viewer(), other = viewer()
  audience.publish({ code, mode: 'duel', phase: 'match', host: 'A', members: [], banned: [] })
  for (const { peer } of [tv, other]) audience.watch(peer, { type: 'spectate', code, delay: 10 }, 0)
  const previews: number[] = [], releases: number[] = []
  const listener: BoothListener = {
    preview: frame => previews.push(frame.tick), release: tick => releases.push(tick), detach() {},
  }
  assert.notEqual(tv.key(), other.key())
  assert.equal(audience.followBooth(tv.key(), '127.0.0.2', listener), undefined)
  assert.equal(audience.followBooth('x', ip, listener), undefined)
  const stop = audience.followBooth(tv.key(), ip, listener)
  assert(stop)
  for (const tick of [0, 1, 3, 192]) {
    mark(game, tick, tick % 2 ? 'kill' : undefined)
    audience.capture(code, game.world, tick * 50)
  }
  audience.update(100_000)
  assert.deepEqual(previews, [1])
  assert.equal(tv.visible(), -1)
  stop()
  stop()
  assert(audience.followBooth(tv.key(), ip, listener))
  assert(audience.followBooth(other.key(), ip, listener))
  audience.update(200_000)
  assert.deepEqual(previews, [1])
  assert.deepEqual(releases, [])
  mark(game, 193)
  audience.capture(code, game.world, 200_050)
  audience.update(200_050)
  assert.deepEqual(previews, [1, 3, 3])
  tv.block(true)
  audience.leave(other.peer)
  mark(game, 203)
  audience.capture(code, game.world, 200_550)
  audience.update(200_550)
  assert.equal(tv.visible(), -1)
  assert.deepEqual(releases, [])
  tv.block(false)
  audience.update(200_551)
  assert.equal(tv.visible(), 3)
  assert.deepEqual(releases, [3])
  assert.deepEqual(previews, [1, 3, 3])
})

test('booth attachment belongs to one delayed subscription and stale cleanup cannot evict a replacement', () => {
  const { rooms, tv, code } = match()
  const key = tv.key()
  const trace: string[] = []
  const listener = (name: string): BoothListener => ({
    preview() {}, release() {}, detach() { trace.push(name) },
  })
  const stale = rooms.followBooth(key, ip, listener('old'))
  assert(stale)
  assert(rooms.followBooth(key, ip, listener('new')))
  stale()
  rooms.handle(tv.peer, { type: 'spectate', code, delay: 0 }, 1)
  assert.deepEqual(trace, ['old', 'new'])
  assert.equal(rooms.followBooth(key, ip, listener('stale')), undefined)
  rooms.handle(tv.peer, { type: 'spectate', code, delay: 10 }, 2)
  assert.notEqual(tv.key(), key)
  assert(rooms.followBooth(tv.key(), ip, listener('left')))
  rooms.disconnect(tv.peer, 3)
  assert.equal(rooms.followBooth(tv.key(), ip, listener('gone')), undefined)
  rooms.handle(tv.peer, { type: 'spectate', code, delay: 10 }, 4)
  assert(rooms.followBooth(tv.key(), ip, listener('expired')))
  rooms.update(90 * 60_000)
  assert.deepEqual(trace, ['old', 'new', 'left', 'expired'])
  assert.equal(rooms.followBooth(tv.key(), ip, listener('expired')), undefined)
})

test('a blocked terminal packet waits for drain and keeps its own five-second report window', () => {
  const { rooms, game, tv } = match()
  const trace: (number | string)[] = []
  assert(rooms.followBooth(tv.key(), ip, {
    preview() { trace.push('preview') },
    release(tick) { trace.push(tick) },
    detach() { trace.push('detach') },
  }))
  game.step = () => mark(game, 1, 'end')
  rooms.update(50)
  rooms.update(9550)
  tv.block(true)
  rooms.update(10_050)
  assert.deepEqual(trace, ['preview'])
  assert.equal(tv.visible(), -1)
  tv.block(false)
  rooms.update(12_000)
  assert.equal(tv.visible(), 1)
  assert.equal(rooms.update(15_050), 17_000)
  assert.deepEqual(trace, ['preview', 1])
  rooms.update(17_000)
  assert.deepEqual(trace, ['preview', 1, 'detach'])
})

for (const rematch of [false, true])
  test('scheduled tail gates odd highlights and the final on fractional deadlines, rematch ' + rematch, () => {
    const { rooms, host, game, tv } = match()
    const key = tv.key()
    const trace: unknown[] = []
    let now = 0
    const listener: BoothListener = {
      preview(frame) { trace.push(['preview', frame.tick, now]) },
      release(tick) { if (tick === 7 || tick === 10) trace.push(['release', tick, tv.visible(), now]) },
      detach() { trace.push(['detach', now]) },
    }
    assert(rooms.followBooth(key, ip, listener))
    game.step = () => {
      const tick = game.world.tick + 1
      mark(game, tick, tick === 7 ? 'kill' : tick === 10 ? 'end' : undefined)
    }
    const end = 500.1
    for (now = 50; now < 500; now += 50) rooms.update(now)
    now = end
    rooms.update(now)
    if (rematch) rooms.handle(host.peer, { type: 'rematch' }, now)
    const deadlines: number[] = []
    for (let next = rooms.update(now); next <= end + 15_000; next = rooms.update(now)) {
      assert(next > now)
      now = next - 0.01
      assert.equal(rooms.update(now), next)
      now = next
      deadlines.push(now)
    }
    for (const ms of [9350, 9500, 9850, 10_000, 15_000]) assert(deadlines.includes(end + ms))
    assert.deepEqual(trace, [
      ['preview', 7, end + 9350], ['preview', 10, end + 9500],
      ['release', 7, 7, end + 9850], ['release', 10, 10, end + 10_000],
      ['detach', end + 15_000],
    ])
    assert.equal(rooms.followBooth(key, ip, listener), undefined)
    if (rematch) {
      rooms.handle(host.peer, { type: 'start' }, now)
      rooms.update(now)
      assert.notEqual(tv.key(), key)
      assert(rooms.followBooth(tv.key(), ip, listener))
    }
  })
