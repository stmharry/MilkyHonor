import assert from 'node:assert/strict'
import test from 'node:test'
import { Rooms, type Peer } from '../server/rooms.ts'
import { validate } from '../server/validation.ts'
import { OnlineSession } from '../src/net/session.ts'
import { decodeReply, VERSION, type Command, type Reply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { openingGate } from '../src/sim/rules.ts'
import type { Mode, PickConfig } from '../src/sim/types.ts'

function connection() {
  const replies: Reply[] = []
  const peer: Peer = { send: data => replies.push(decodeReply(data)), close() {}, buffered: () => 0 }
  return { peer, replies }
}
const loaded = { type: 'loaded', round: 1 } as const

function room(mode: Mode, host = true, guest = true) {
  const a = connection(), b = connection()
  let game!: Game
  const rooms = new Rooms(options => game = new Game({ ...options, seed: 432 }))
  function send(p: typeof a, command: Command, now = 0) {
    assert.equal(rooms.handle(p.peer, command, now), undefined)
  }
  const pick: PickConfig = { team: 0, name: 'A', hero: 'frog', spell: 'flash', lane: 'mid' }
  send(a, { type: 'create', mode, pick })
  const first = a.replies[0]
  assert(first.type === 'room' && first.warmup)
  const code = first.room.code
  send(b, { type: 'join', code, pick: { ...pick, team: 1, hero: 'cat', name: 'B' } })
  const start = () => {
    send(b, { type: 'ready', ready: true, warmup: guest || undefined })
    send(a, { type: 'start', warmup: host || undefined })
  }
  start()
  if (mode === 'aram') start()
  const at = a.replies.at(-2)
  assert(at?.type === 'room' && at.room.phase === 'match')
  assert.equal(!!at.warmup, host && guest)
  const frame = a.replies.at(-1)
  assert(frame?.type === 'frame' && frame.frame.tick === 0)
  return { rooms, send, a, b, code, game, frame }
}

for (const mode of ['duel', 'classic', 'aram'] as const) {
  test(mode + ' waits for both first paints and starts with the full opening gate', () => {
    const { rooms, send, a, b, game, code } = room(mode)
    const tv = connection()
    send(tv, { type: 'spectate', code, delay: 10 }, 100)
    send(a, loaded, 500)
    send(a, loaded, 900)
    send(b, { ...loaded, round: 2 }, 1000)
    rooms.update(28_000)
    assert.equal(game.world.time, 0)
    send(b, loaded, 28_000)
    rooms.update(28_049)
    assert.equal(game.world.tick, 0)
    rooms.update(28_050)
    assert.equal(game.world.tick, 1)
    assert.equal(game.world.time, 0.05)
    assert(game.world.time < openingGate(mode))
    send(b, loaded, 28_070)
    rooms.update(28_100)
    assert.equal(game.world.tick, 2)
  })
}

test('a stalled first draw has a fixed deadline even with probes and repeat acknowledgements', () => {
  const { rooms, send, a, b, game } = room('duel')
  for (let ms = 1000; ms <= 35_000; ms += 1000) {
    send(a, loaded, ms)
    send(b, { type: 'ping', nonce: ms }, ms)
    assert.equal(rooms.update(ms), 35_050)
    assert.equal(game.world.tick, 0)
  }
  rooms.update(35_050)
  assert.equal(game.world.tick, 1)
  send(b, loaded, 35_070)
  rooms.update(35_100)
  assert.equal(game.world.tick, 2)
})

test('the last unready socket leaving releases the game and permits a bot takeover', () => {
  const { rooms, send, a, b, game } = room('duel')
  send(a, loaded, 1000)
  rooms.disconnect(b.peer, 2040)
  assert.equal(rooms.update(2050), 2090)
  rooms.update(2090)
  assert.equal(game.world.tick, 1)
  assert(game.world.roster[1].bot)
})

test('a replacement socket cannot extend the warm-up', () => {
  const { rooms, send, a, b, game, code } = room('duel')
  const join = b.replies.find(r => r.type === 'room')
  assert(join?.type === 'room' && join.token)
  send(a, loaded, 100)
  send(connection(), { type: 'resume', code, token: join.token }, 200)
  rooms.update(250)
  assert.equal(game.world.tick, 1)
  assert.equal(rooms.handle(b.peer, loaded, 300), 'expired')
})

test('either player using the previous v9 client keeps the normal first tick', () => {
  for (const [host, guest] of [[true, false], [false, true], [false, false]]) {
    const { rooms, game } = room('classic', host, guest)
    assert.equal(rooms.update(0), 50)
    rooms.update(50)
    assert.equal(game.world.tick, 1)
  }
})

test('opening acknowledgement stays local to the authenticated seat and current round', () => {
  const valid = (o: object) => validate({ ...o, v: VERSION }, new Set())
  for (const o of [loaded, { type: 'ready', ready: true, warmup: true }, { type: 'start', warmup: true }])
    assert(valid(o))
  for (const o of [
    { type: 'loaded' }, { ...loaded, round: 0 }, { ...loaded, round: 1.5 }, { ...loaded, key: 'B' },
    { type: 'start', warmup: 1 }, { type: 'ready', ready: true, warmup: 'true' },
  ]) assert(!valid(o))
  const { rooms } = room('classic')
  assert.equal(rooms.handle(connection().peer, loaded, 0), 'expired')
})

test('the cover resolves on confirmed time or disposal and sends one acknowledgement', async () => {
  for (const stop of [true, false]) {
    const { frame, game } = room('duel')
    const session = new OnlineSession(frame.id, frame.frame, () => {}, () => {})
    let writes = 0, done = false
    session.syncOpening(() => { writes++ })
    const wait = session.loaded!().then(() => { done = true })
    assert.equal(session.loaded, undefined)
    await Promise.resolve()
    assert(!done)
    assert.equal(writes, 1)
    if (stop) session.dispose()
    else {
      game.step()
      session.receive(game.view(0), 0)
    }
    await wait
    assert(done)
    session.dispose()
  }
})
