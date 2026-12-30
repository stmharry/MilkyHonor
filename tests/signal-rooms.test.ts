import assert from 'node:assert/strict'
import test from 'node:test'
import { Rooms, type Peer } from '../server/rooms.ts'
import { validate } from '../server/validation.ts'
import { VERSION, decodeReply, expand } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import type { Frame, Input, Mode, PickConfig } from '../src/sim/types.ts'

const pick: PickConfig = { name: 'Blue', team: 0, hero: 'frog', spell: 'flash', lane: 'mid' }
const at = { x: 32, z: 15 }
const gather = { signal: { id: 'gather' } } as const
const beacon = { signal: { id: 'beacon', at } } as const

test('v18 accepts standalone preset signals and keeps existing action and movement packets', () => {
  assert.equal(VERSION, 18)
  const packet = { v: VERSION, type: 'input', seq: 1, input: gather }
  const valid = (input: unknown) => validate({ ...packet, input }, new Set())
  for (const id of [
    'gather',
    'retreat',
    'tyrant',
    'overlord',
    'missing',
    'shoes',
    'red',
    'treat',
    'wait',
    'nice',
    'ult',
  ]) {
    assert(valid({ signal: { id } }), id)
    assert(!valid({ signal: { id, at } }), id)
  }
  assert(valid(beacon))
  assert(valid({ move: { x: 1, z: 0 }, action: { type: 'attack' } }))
  assert(valid({ go: at }))
  for (const signal of [
    null,
    'gather',
    [],
    {},
    { id: 'hello' },
    { id: 'constructor' },
    { id: 'nice', text: 'hello' },
    { id: 'beacon' },
    { id: 'beacon', at: null },
    { id: 'beacon', at: { x: 5 } },
    { id: 'beacon', at: { x: '5', z: 2 } },
    { id: 'beacon', at: { x: 5, z: Infinity } },
    { id: 'beacon', at: { x: -1, z: 2 } },
    { id: 'beacon', at: { ...at, text: 'hello' } },
    { id: 'beacon', at, team: 1 },
  ])
    assert(!valid({ signal }), JSON.stringify(signal))
  for (const extra of [{ move: { x: 1, z: 0 } }, { go: at }, { action: { type: 'heal' } }, { text: 'hello' }])
    assert(!valid({ ...gather, ...extra }))
  for (const extra of [{ v: VERSION - 1 }, { v: VERSION + 1 }, { seq: 0 }, { type: 'signal' }, { team: 1 }])
    assert(!validate({ ...packet, ...extra }, new Set()))
})

class Client implements Peer {
  token = ''
  ack = 0
  frame!: Frame
  buffered() {
    return 0
  }
  close() {}
  send(data: string | Uint8Array) {
    const reply = decodeReply(data)
    if (reply.type === 'room' && reply.token) this.token = reply.token
    if (reply.type === 'frame' || reply.type === 'delta') this.ack = reply.ack
    if (reply.type === 'frame' || reply.type === 'broadcast') this.frame = reply.frame
    if (reply.type === 'delta' || reply.type === 'broadcast-delta')
      this.frame = expand(this.frame, reply.delta)
  }
  signals() {
    return this.frame.events.filter((event) => event.type === 'signal')
  }
}

function match(mode: Mode = 'classic') {
  let game!: Game
  const rooms = new Rooms((opts) => (game = new Game({ ...opts, seed: 13 })))
  const blue = new Client(),
    ally = new Client(),
    red = new Client()
  rooms.handle(blue, { type: 'create', mode, pick }, 0)
  const code = rooms.directory()[0].code
  function join(client: Client, pick: PickConfig) {
    assert.equal(rooms.handle(client, { type: 'join', code, pick }, 0), undefined)
    rooms.handle(client, { type: 'ready', ready: true }, 0)
  }
  if (mode === 'classic') join(ally, { ...pick, name: 'Ally', hero: 'cat', lane: 'farm' })
  join(red, { ...pick, name: 'Red', hero: 'fish', team: 1 })
  assert.equal(rooms.handle(blue, { type: 'start' }, 0), undefined)
  const send = (client: Client, seq: number, input: Input, now = 1) =>
    rooms.handle(client, { type: 'input', seq, input }, now)
  return { rooms, game, code, blue, ally, red, send }
}

test('signals preserve order between stick samples and wait behind an earlier deferred cast', () => {
  const { rooms, blue, game, send } = match('duel')
  const inputs: Input[] = [
    { move: { x: 1, z: 0 } },
    gather,
    { move: { x: 0, z: 1 } },
    { action: { type: 'heal' } },
    beacon,
    { action: { type: 'recall' } },
    { signal: { id: 'nice' } },
  ]
  const delivered: Input[] = []
  const input = game.input.bind(game)
  game.input = (id, cmd) => {
    delivered.push(cmd)
    input(id, cmd)
  }
  inputs.forEach((cmd, i) => assert.equal(send(blue, i + 1, cmd), undefined))
  rooms.update(50)
  assert.deepEqual(delivered, inputs.slice(0, 5))
  assert.equal(blue.ack, 5)
  rooms.update(100)
  assert.deepEqual(delivered, inputs)
  assert.equal(blue.ack, 7)
  assert(game.world.roster[0].recallUntil > 0)
})

test('invalid duel signals and duplicate sequences spend no tokens or queue slots', () => {
  const { rooms, blue, send } = match('duel')
  for (const id of ['tyrant', 'overlord'] as const) assert.equal(send(blue, 1, { signal: { id } }), 'invalid')
  for (const at of [
    { x: 65, z: 15 },
    { x: 32, z: 31 },
  ])
    assert.equal(send(blue, 1, { signal: { id: 'beacon', at } }), 'invalid')
  assert.equal(send(blue, 1, beacon), undefined)
  assert.equal(send(blue, 1, gather), undefined)
  for (let seq = 2; seq <= 4; seq++) assert.equal(send(blue, seq, gather), undefined)
  assert.equal(send(blue, 5, gather), 'rate')
  rooms.update(50)
  assert.equal(blue.ack, 4)
  assert.equal(blue.signals().length, 4)
})

test('the four-signal burst belongs to the seat and refills once per two seconds across resume', () => {
  const { rooms, code, blue, ally, send } = match()
  for (let seq = 1; seq <= 4; seq++) assert.equal(send(blue, seq, gather, 0), undefined)
  assert.equal(send(blue, 5, beacon, 0), 'rate')
  assert.equal(send(ally, 1, beacon, 0), undefined)
  rooms.update(50)
  assert.equal(blue.ack, 4)
  assert.equal(ally.ack, 1)
  rooms.disconnect(blue, 51)
  const resumed = new Client()
  assert.equal(rooms.handle(resumed, { type: 'resume', code, token: blue.token }, 52), undefined)
  assert.equal(resumed.ack, 4)
  assert.equal(send(resumed, 6, gather, 53), 'rate')
  assert.equal(send(resumed, 7, { action: { type: 'heal' } }, 54), undefined)
  for (let ms = 100; ms < 2000; ms += 50) rooms.update(ms)
  assert.equal(send(resumed, 8, gather, 1999), 'rate')
  rooms.update(2000)
  assert.equal(resumed.ack, 7)
  assert.equal(send(resumed, 9, gather, 2000), undefined)
  assert.equal(send(resumed, 10, gather, 2000), 'rate')
  rooms.update(2050)
  assert.equal(resumed.ack, 9)
})

test('team deltas isolate signals even in sight while a read-only live observer sees both teams', () => {
  const { rooms, code, blue, ally, red, game, send } = match()
  const tv = new Client()
  assert.equal(rooms.handle(tv, { type: 'spectate', code, delay: 0 }, 0), undefined)
  assert.equal(send(tv, 1, gather), 'invalid')
  for (const hero of game.world.roster.slice(0, 3)) Object.assign(hero, at)
  assert.equal(send(blue, 1, beacon), undefined)
  assert.equal(send(red, 1, { signal: { id: 'missing' } }), undefined)
  rooms.update(100)
  assert.deepEqual(blue.signals(), ally.signals())
  assert.deepEqual(
    blue.signals().map((e) => [e.team, e.tag, e.x, e.z]),
    [[0, 'beacon', at.x, at.z]],
  )
  assert.deepEqual(
    red.signals().map((e) => [e.team, e.tag]),
    [[1, 'missing']],
  )
  assert.deepEqual(tv.signals(), [...blue.signals(), ...red.signals()])
  const resumed = new Client()
  assert.equal(rooms.handle(resumed, { type: 'resume', code, token: red.token }, 101), undefined)
  assert.deepEqual(resumed.signals(), red.signals())
})
