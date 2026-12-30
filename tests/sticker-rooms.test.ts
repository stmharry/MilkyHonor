import assert from 'node:assert/strict'
import test from 'node:test'
import { Rooms, type Peer } from '../server/rooms.ts'
import { decodeReply, expand } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import type { Frame, Input, PickConfig } from '../src/sim/types.ts'

const pick: PickConfig = {
  name: 'Blue',
  team: 0,
  hero: 'frog',
  spell: 'flash',
  lane: 'mid',
}
const smug = { sticker: 'smug' } as const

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
  stickers() {
    return this.frame.events.filter((e) => e.type === 'sticker')
  }
}

function match(mode: 'classic' | 'duel' = 'duel') {
  let game!: Game
  const rooms = new Rooms((opts) => (game = new Game({ ...opts, seed: 13 })))
  const blue = new Client(),
    other = new Client()
  rooms.handle(blue, { type: 'create', mode, pick }, 0)
  const code = rooms.directory()[0].code
  const second: PickConfig =
    mode === 'classic'
      ? { ...pick, name: 'Ally', hero: 'cat', lane: 'farm' }
      : { ...pick, name: 'Red', team: 1, hero: 'fish' }
  assert.equal(rooms.handle(other, { type: 'join', code, pick: second }, 0), undefined)
  rooms.handle(other, { type: 'ready', ready: true }, 0)
  assert.equal(rooms.handle(blue, { type: 'start' }, 0), undefined)
  let now = 0
  function advance(ms: number) {
    while (now < ms) {
      now += 50
      rooms.update(now)
    }
  }
  const send = (client: Client, seq: number, input: Input, at = now) =>
    rooms.handle(client, { type: 'input', seq, input }, at)
  return { rooms, code, game, blue, other, advance, send }
}

test('each seat gets one manual sticker per 2500 ms, including across resume', () => {
  const { rooms, code, blue, other: ally, send, advance } = match('classic')
  assert.equal(send(blue, 1, smug), undefined)
  assert.equal(send(blue, 1, smug), undefined) // duplicate sequence
  assert.equal(send(blue, 2, { sticker: 'grin' }), 'rate')
  assert.equal(send(ally, 1, smug), undefined)
  assert.equal(send(blue, 3, { autoEmote: false }), undefined)
  advance(50)
  assert.equal(blue.ack, 3)
  assert.equal(ally.ack, 1)
  assert.equal(new Set(blue.stickers().map((e) => e.source)).size, 2)
  rooms.disconnect(blue, 51)
  const back = new Client()
  assert.equal(rooms.handle(back, { type: 'resume', code, token: blue.token }, 52), undefined)
  assert.equal(back.ack, 3)
  assert.equal(send(back, 4, smug, 53), 'rate')
  advance(2450)
  assert.equal(send(back, 5, smug, 2499), 'rate')
  advance(2500)
  assert.equal(back.ack, 3)
  assert.equal(send(back, 6, smug), undefined)
  assert.equal(send(back, 7, smug), 'rate')
  advance(2550)
  assert.equal(back.ack, 6)
})

test('stick samples preserve sticker and preference order behind a deferred recall', () => {
  const { game, blue, send, advance } = match()
  const delivered: Input[] = []
  const input = game.input.bind(game)
  game.input = (id, cmd) => {
    delivered.push(cmd)
    input(id, cmd)
  }
  const release = { move: { x: 0, z: 0 } }
  const orders: Input[] = [
    { move: { x: 1, z: 0 } },
    { autoEmote: false },
    { move: { x: 0, z: 1 } },
    { action: { type: 'heal' } },
    { action: { type: 'recall' } },
    release,
    smug,
    release,
  ]
  orders.forEach((cmd, i) => assert.equal(send(blue, i + 1, cmd), undefined))
  advance(50)
  assert.deepEqual(delivered, orders.slice(0, 4))
  assert.equal(blue.ack, 4)
  assert.deepEqual(blue.stickers(), [])
  advance(100)
  assert.deepEqual(delivered, orders)
  assert.equal(blue.ack, orders.length)
  assert(game.world.roster[0].recallUntil > game.world.time)
  assert.deepEqual(
    blue.stickers().map((e) => e.tag),
    ['smug'],
  )
})

test('stickers follow current sight without coordinates and expire on both TV clocks', () => {
  const { rooms, code, game, blue, other: red, send, advance } = match()
  const live = new Client(),
    delayed = new Client()
  assert.equal(rooms.handle(live, { type: 'spectate', code, delay: 0 }, 0), undefined)
  assert.equal(rooms.handle(delayed, { type: 'spectate', code, delay: 10 }, 0), undefined)
  assert.equal(send(live, 1, smug), 'invalid')
  const [me, enemy] = game.world.roster
  const visible = (client: Client) => client.frame.units.find((u) => u.id === me.id)
  function privatePreference(client: Client) {
    assert.doesNotMatch(JSON.stringify(client.frame), /"autoEmote"/)
  }
  assert.equal(send(blue, 1, { autoEmote: false }), undefined)
  assert.equal(send(blue, 2, smug), undefined)
  advance(100)
  const stickers = blue.stickers()
  assert.deepEqual(
    game.world.events.filter((e) => e.type === 'sticker'),
    stickers,
  )
  assert.deepEqual(
    stickers.map((e) => [e.source, e.tag, e.target, e.x, e.z, e.to]),
    [[me.id, 'smug', 0, -1, -1, undefined]],
  )
  assert.equal(visible(red), undefined)
  assert.equal(red.frame.roster.find((u) => u.id === me.id)?.x, -1)
  assert.deepEqual(red.stickers(), [])
  privatePreference(red)
  assert(visible(live))
  assert.deepEqual(live.stickers(), stickers)
  privatePreference(live)

  Object.assign(me, { x: 30, z: 15 })
  Object.assign(enemy, { x: 32, z: 15 })
  advance(200)
  assert(visible(red))
  assert.deepEqual(red.stickers(), stickers)
  privatePreference(red)
  Object.assign(me, me.spawn)
  advance(300)
  assert.equal(visible(red), undefined)
  assert.deepEqual(red.stickers(), [])
  advance(2500)
  assert.deepEqual(live.stickers(), stickers)
  advance(2700)
  assert.deepEqual(live.stickers(), [])
  assert.deepEqual(blue.stickers(), [])

  advance(10_000)
  assert.equal(delayed.frame.tick, 0)
  assert.deepEqual(delayed.stickers(), [])
  advance(10_100)
  assert(visible(delayed))
  assert.deepEqual(delayed.stickers(), stickers)
  privatePreference(delayed)
  advance(12_500)
  assert.deepEqual(delayed.stickers(), stickers)
  advance(12_700)
  assert.deepEqual(delayed.stickers(), [])
})
