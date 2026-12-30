import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { WebSocket } from 'ws'
import { createGameServer } from '../server/index.ts'
import { Rooms, type Peer } from '../server/rooms.ts'
import { validate } from '../server/validation.ts'
import { decodeCommand, encodeCommand, decodeReply, expand, VERSION, type Command } from '../src/net/protocol.ts'
import { deal } from '../src/sim/augments.ts'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import type { Action, Frame, PickConfig, Unit } from '../src/sim/types.ts'
import { refresh } from '../src/sim/units.ts'

const pick: PickConfig = { name: 'Blue', hero: 'frog', lane: 'mid', team: 0, spell: 'flash' }
const seed = 51
const redraw = { type: 'reroll', level: 3, roll: 0 } as const
const choose = { type: 'augment', level: 3, slot: 1 } as const

test('the room socket rejects v16, v17 and v18 before creating an ARAM room and accepts v19', async (t) => {
  const host = createGameServer()
  t.after(() => host.close())
  host.server.listen(0, '127.0.0.1')
  await once(host.server, 'listening')
  const address = host.server.address()
  assert(address && typeof address !== 'string')
  const ws = new WebSocket('ws://127.0.0.1:' + address.port + '/ws')
  await once(ws, 'open')
  async function create(v: number) {
    const reply = once(ws, 'message', { signal: AbortSignal.timeout(4000) })
    ws.send(JSON.stringify({ type: 'create', mode: 'aram', pick, v }))
    const [data, isBinary] = await reply
    return decodeReply(isBinary ? data : data.toString())
  }
  assert.deepEqual(await create(16), { type: 'error', code: 'version' })
  assert.deepEqual(await create(17), { type: 'error', code: 'version' })
  assert.deepEqual(await create(18), { type: 'error', code: 'version' })
  assert.equal(VERSION, 19)
  assert.equal((await create(VERSION)).type, 'room')
})

test('the host accepts hand revisions but never client-supplied cards or budgets', () => {
  const valid = (action: object) =>
    validate({ v: VERSION, type: 'input', seq: 1, input: { action } }, new Set())
  assert(valid(choose))
  assert(valid(redraw))
  assert(valid({ ...choose, roll: 2 }))
  assert(!valid({ type: 'reroll', level: 3 }))
  assert(!valid({ ...redraw, slot: 0 }))
  for (const action of [choose, redraw]) {
    for (const roll of [-1, 0.5, 3, '0', null]) assert(!valid({ ...action, roll }))
    for (const extra of [
      { level: 4 },
      { rerolls: 2 },
      { choices: ['evil'] },
      { augmentStacks: { evil: 50 } },
    ])
      assert(!valid({ ...action, ...extra }))
  }
})

class Client implements Peer {
  frame!: Frame
  ack = 0
  token = ''
  buffered() {
    return 0
  }
  close() {}
  send(data: string | Uint8Array) {
    const msg = decodeReply(data)
    if (msg.type === 'error') assert.fail(msg.code)
    if (msg.type === 'room' && msg.token) this.token = msg.token
    if (msg.type === 'frame' || msg.type === 'delta') this.ack = msg.ack
    if (msg.type === 'frame' || msg.type === 'broadcast') this.frame = msg.frame
    if (msg.type === 'delta' || msg.type === 'broadcast-delta') this.frame = expand(this.frame, msg.delta)
  }
  get hostHero() {
    return this.frame.roster[0]
  }
}

function match() {
  let game!: Game
  let now = 0
  const rooms = new Rooms((options) => (game = new Game({ ...options, seed })))
  const send = (peer: Client, cmd: Command) => {
    const packet = decodeCommand(encodeCommand(cmd))
    assert(validate(packet, new Set()), JSON.stringify(cmd))
    assert.equal(rooms.handle(peer, packet, now), undefined)
  }
  const blue = new Client()
  const red = new Client()
  send(blue, { type: 'create', mode: 'aram', pick })
  const { code } = rooms.directory()[0]
  send(red, { type: 'join', code, pick: { ...pick, name: 'Red', team: 1 } })
  function start() {
    for (let i = 0; i < 2; i++) {
      send(red, { type: 'ready', ready: true })
      send(blue, { type: 'start' })
    }
  }
  start()
  const input = (seq: number, action: Action) => send(blue, { type: 'input', seq, input: { action } })
  const advance = (ticks = 1) => {
    for (let i = 0; i < ticks; i++) rooms.update((now += 50))
  }
  const resume = (old: Client, ticks: number) => {
    rooms.disconnect(old, now)
    advance(ticks)
    const next = new Client()
    send(next, { type: 'resume', code, token: old.token })
    return next
  }
  return { game, blue, red, code, send, start, input, advance, resume }
}

test('two redraws reproduce the seeded deck and stale taps cannot spend or select twice', () => {
  const { blue, red, game, input, advance } = match()
  const me = game.world.roster[0]
  const melee = heroes[me.hero!].range < 4
  const shown = [...blue.hostHero.offer!.choices]
  assert.equal(blue.hostHero.rerolls, 2)
  for (const roll of [0, 1]) {
    const seq = 1 + roll * 4
    input(seq, { ...redraw, roll })
    input(seq, { ...redraw, roll: 1 }) // same sequence, even if it names the next revision
    input(seq + 1, { ...redraw, roll })
    input(seq + 2, choose)
    input(seq + 3, { ...choose, roll })
    advance()
    assert.equal(blue.ack, seq + 3)
    assert.equal(blue.hostHero.rerolls, 1 - roll)
    assert.equal(red.frame.roster[1].rerolls, 2)
    const hand = blue.hostHero.offer!
    assert.equal(hand.roll, roll + 1)
    assert.deepEqual(hand.choices, deal(seed, me.id, 0, 0, [], roll + 1, melee).choices)
    shown.push(...hand.choices)
  }
  assert.equal(new Set(shown).size, 9)
  const picked = blue.hostHero.offer!.choices[1]
  me.level = 7
  input(9, { ...choose, roll: 2 })
  advance()
  assert.deepEqual(blue.hostHero.augments, [picked])
  const gold = blue.hostHero.offer!
  assert.equal(gold.level, 7)
  assert.equal(gold.roll ?? 0, 0)
  input(10, { ...redraw, level: 7 })
  input(11, choose)
  advance()
  assert.deepEqual(blue.hostHero.offer, gold)
  assert.equal(blue.hostHero.rerolls, 0)
  input(12, { ...choose, level: 7 })
  advance()
  assert.deepEqual(blue.hostHero.augments, [picked, gold.choices[1]])
})

test('death and resume retain a redrawn hand, discard queued input and let a takeover bot choose it', () => {
  const { game, blue, input, resume, advance } = match()
  const [me, enemy] = game.world.roster
  game.down(me, enemy)
  input(1, { ...redraw, level: 7 })
  advance()
  assert.equal(blue.hostHero.hp, 0)
  assert.equal(blue.hostHero.rerolls, 2)
  input(2, redraw)
  advance()
  const hand = blue.hostHero.offer!
  assert.equal(hand.roll, 1)
  input(3, { ...redraw, roll: 1 })
  const back = resume(blue, 10)
  assert.equal(back.ack, 2)
  assert.deepEqual(back.hostHero.offer, hand)
  assert.equal(back.hostHero.rerolls, 1)
  me.deadUntil = game.world.time + 0.05
  advance(2)
  assert(back.hostHero.hp > 0)
  assert.deepEqual(back.hostHero.offer, hand)
  const afterBot = resume(back, 21)
  assert.equal(afterBot.hostHero.offer, undefined)
  assert(hand.choices.includes(afterBot.hostHero.augments![0]))
  assert.equal(afterBot.hostHero.rerolls, 1)
})

function publicHero(u: Unit, stacks: number) {
  assert.equal(u.offer, undefined)
  assert.equal(u.rerolls, undefined)
  assert.deepEqual(u.augments, ['tankEngine'])
  assert.deepEqual(u.augmentStacks, { tankEngine: stacks })
}

test('a rejoining player, opponent and TV see the same temporary bonuses and their removal on death', () => {
  const { game, blue, red, code, send, advance, resume } = match()
  const tv = new Client()
  send(tv, { type: 'spectate', code, delay: 0 })
  const [me, enemy] = game.world.roster
  me.level = 7
  me.augments = ['slap', 'duality']
  delete me.offer
  // The budget must stay private even with no other fields for the tape to redact.
  me.build = []
  me.runes = []
  refresh(me)
  game.combat.damage(me, enemy, 50, { basic: true })
  advance(2)
  const back = resume(blue, 0)
  assert.equal(back.hostHero.rerolls, 2)
  assert.equal(tv.hostHero.rerolls, undefined)
  assert.equal(red.hostHero.rerolls, undefined)
  assert(me.adaptiveStat === 'ad' || me.adaptiveStat === 'ap')
  for (const client of [back, red, tv]) {
    assert.equal(client.hostHero.adaptiveStat, me.adaptiveStat)
    assert.equal(client.hostHero.augmentStacks?.duality, 1)
    assert.equal(client.hostHero.dualityAttacks, 1)
  }
  game.down(me, enemy)
  advance(2)
  for (const client of [back, red, tv]) {
    assert.equal(client.hostHero.augmentStacks?.duality, undefined)
    assert.equal(client.hostHero.dualityAttacks ?? 0, 0)
  }
})

test('public stacks follow vision and both TV delays, stay through death and reset on rematch', () => {
  const { game, blue, red, code, send, start, input, advance } = match()
  const live = new Client()
  const delayed = new Client()
  send(live, { type: 'spectate', code, delay: 0 })
  send(delayed, { type: 'spectate', code, delay: 10 })
  for (const hero of live.frame.roster) {
    assert.equal(hero.offer, undefined)
    assert.equal(hero.rerolls, undefined)
  }
  // Fix the first card so these takedowns always exercise a real permanent stack.
  const [me, enemy] = game.world.roster
  me.level = 7
  me.augments = ['tankEngine']
  delete me.offer
  refresh(me)
  game.down(enemy, me)
  advance()
  input(1, { ...redraw, level: 7 })
  advance()
  assert.equal(blue.hostHero.rerolls, 1)
  assert.equal(blue.hostHero.offer?.roll, 1)
  assert.equal(red.hostHero.x, -1)
  publicHero(red.hostHero, 1)
  publicHero(live.hostHero, 1)
  me.buffs.reveal = { until: 1, value: 1, source: enemy.id }
  game.down(
    game.world.roster.find((u) => u.team === 1 && u.bot)!,
    me,
  )
  advance(2)
  publicHero(
    red.frame.units.find((u) => u.id === me.id)!,
    2,
  )
  publicHero(live.hostHero, 2)
  delete me.buffs.reveal
  game.down(me, enemy)
  advance(2)
  assert.equal(red.hostHero.x, -1)
  publicHero(red.hostHero, 2)
  assert.equal(blue.hostHero.augmentStacks?.tankEngine, 2)
  assert.equal(blue.hostHero.rerolls, 1)
  // End the match now. The TV tape continues on the room clock after victory.
  const step = game.step.bind(game)
  game.step = () => {
    step()
    game.down(
      game.world.units.find((u) => u.kind === 'crystal' && u.team === 0)!,
      enemy,
    )
  }
  advance()
  assert.equal(blue.frame.winner, 1)
  advance(200 - game.world.tick)
  assert.equal(delayed.frame.tick, 0)
  assert.equal(delayed.hostHero.rerolls, undefined)
  assert.equal(delayed.hostHero.offer, undefined)
  advance(2)
  assert.equal(delayed.frame.tick, 2)
  publicHero(delayed.hostHero, 1)
  advance(2)
  publicHero(delayed.hostHero, 2)
  send(blue, { type: 'rematch' })
  send(red, { type: 'rematch' })
  start()
  assert.equal(blue.ack, 0)
  assert.equal(blue.hostHero.rerolls, 2)
  assert.deepEqual(blue.hostHero.augments, [])
  assert.deepEqual(blue.hostHero.augmentStacks ?? {}, {})
  assert.equal(blue.hostHero.offer?.level, 3)
})
