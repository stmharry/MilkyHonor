import assert from 'node:assert/strict'
import test from 'node:test'
import { Rooms, type Peer } from '../server/rooms.ts'
import { Snapshots } from '../server/snapshots.ts'
import { Tape } from '../server/tape.ts'
import { validate } from '../server/validation.ts'
import { planAction } from '../src/net/plan-action.ts'
import { decodeReply, encodeReply, expand, frequent, packField, unitColumns, VERSION } from '../src/net/protocol.ts'
import { checkUnit } from '../src/net/wire.ts'
import { Game } from '../src/sim/game.ts'
import type { Action, Frame, PickConfig, Unit } from '../src/sim/types.ts'

const pick: PickConfig = { team: 0, lane: 'mid', name: 'Blue', hero: 'frog', spell: 'flash' }
const redraw = { type: 'reroll', level: 3, roll: 0 } as const
const choose = { type: 'augment', level: 3, slot: 1 } as const
const match = () => new Game({ mode: 'aram', players: [pick] })

function loadout(u: Unit) {
  delete u.offer
  u.level = 15
  u.augments = ['deft', 'evil', 'duality', 'symphony']
  u.augmentStacks = { deft: 10, evil: 24, duality: 5, symphony: 12 }
  u.dualityAttacks = 3
  u.adaptiveStat = 'ap'
  u.rerolls = 0
}

function hasteHand(u: Unit) {
  u.level = 15
  u.augments = ['goose', 'windup', 'axiomSurge']
  u.augmentStacks = { windup: 100_000 }
  u.offer = { level: 15, choices: ['overclock', 'mysticPunch', 'eureka'], until: 0 }
  u.stats.haste = 200_000
  u.stats.flatCdr = 0.5
}

test('v17 accepts only bounded revisions and requires one to redraw', () => {
  assert.equal(VERSION, 17)
  const valid = (action: object, v = VERSION) =>
    validate({ v, type: 'input', seq: 1, input: { action } }, new Set())
  assert(!valid(choose, 16))
  assert(valid(choose) && valid(redraw))
  assert(valid({ ...redraw, roll: 1 }) && valid({ ...choose, roll: 2 }))
  assert(!valid({ ...redraw, roll: 2 }))
  assert(!valid({ ...redraw, slot: 0 }))
  assert(!valid({ type: 'reroll', level: 3 }))
  for (const a of [redraw, choose]) {
    for (const roll of [-1, 0.5, 3, '0', null]) assert(!valid({ ...a, roll }))
    for (const extra of [{ level: 4 }, { choices: [] }, { rerolls: 2 }]) assert(!valid({ ...a, ...extra }))
  }
})

test('wire checks owned stack keys, caps, split counts, incompatible cards and revision budgets', () => {
  const u = match().world.roster[0]
  const reject = (fields: object) => assert.throws(() => checkUnit({ ...u, ...fields } as Unit))
  for (const n of [-1, 0.5, 3, '1', null]) {
    reject({ rerolls: n })
    reject({ offer: { ...u.offer, roll: n }, rerolls: 0 })
  }
  reject({ offer: { ...u.offer, roll: 1 }, rerolls: 2 })
  reject({ augmentStacks: { windup: 1 } })
  reject({ kind: 'clone', offer: undefined, rerolls: 0 })
  reject({ augments: ['goose', 'surge', 'evil', 'gauntlet'], offer: undefined })
  reject({
    augments: ['goose', 'colossus'],
    offer: { level: 11, choices: ['giantSlayer', 'evil', 'surge'], until: 0 },
  })
  loadout(u)
  checkUnit(u)
  for (const bad of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '3', null])
    reject({ augmentStacks: { evil: bad } })
  for (const stacks of [[], null, { constructor: 1 }, { slap: 1 }, { deft: 11 }, { symphony: 13 }])
    reject({ augmentStacks: stacks })
  reject({ augments: ['goose', 'evil', 'duality', 'symphony'], augmentStacks: { goose: 1, duality: 5 } })
  for (const dualityAttacks of [-1, 1.5, 6]) reject({ dualityAttacks })
  reject({ adaptiveStat: 'hp' })
})

test('packed stats require integer haste and nonnegative flat seconds on every unit and patch', () => {
  const frame = match().world
  const tower = frame.units.find(u => u.kind === 'tower')!
  const baseline = JSON.parse(encodeReply({ type: 'frame', id: frame.roster[0].id, ack: 0, frame }))
  const row = baseline.frame.units.find(([id]: number[]) => id === tower.id)
  row[2 + unitColumns.indexOf('stats')].pop() // v15 omitted flatCdr
  assert.throws(() => decodeReply(JSON.stringify(baseline)), /Invalid unit/)
  const feed = new Snapshots()
  feed.update(frame)
  const before = feed.current!
  frame.tick++
  const delta = feed.update(frame)
  const mask = 1 << frequent.indexOf('stats')
  const reject = (fields: object) => {
    const stats = packField('stats', { ...tower.stats, ...fields })
    assert.throws(() => expand(before, { ...delta, units: [[tower.id, mask, stats]] }), /Invalid unit/)
  }
  for (const haste of [-1, 0.25, '8', null, Number.MAX_SAFE_INTEGER + 1]) reject({ haste })
  for (const flatCdr of [-0.1, '0.5', undefined, null, Infinity]) reject({ flatCdr })
})

test('haste cards keep the prismatic hand private and large Windup counts public across stat patches', () => {
  const g = match()
  const u = g.world.roster[0]
  hasteHand(u)
  assert.throws(() => checkUnit({ ...u, augmentStacks: { axiomSurge: 1 } }), /Invalid bridge stacks/)
  assert.throws(() => checkUnit({ ...u, augmentStacks: { windup: 1.5 } }), /Invalid bridge stacks/)
  const feeds = ([0, 1] as const).map(team => {
    const feed = new Snapshots()
    feed.update(g.view(team))
    const reply = decodeReply(encodeReply({ type: 'frame', id: u.id, ack: 0, frame: feed.current! }))
    assert(reply.type === 'frame')
    const row = reply.frame.roster[0]
    assert.equal(row.x === -1, team === 1)
    assert.deepEqual(row.offer, team === 0 ? u.offer : undefined)
    assert.deepEqual(row.augments, u.augments)
    assert.equal(row.augmentStacks?.windup, 100_000)
    assert.equal(row.stats.haste, 200_000)
    assert.equal(row.stats.flatCdr, 0.5)
    return { team, feed, first: reply.frame }
  })
  g.world.tick++
  u.augmentStacks!.windup = 100_001
  u.stats.haste += 2
  u.stats.flatCdr = 0
  for (const { team, feed, first } of feeds) {
    const next = expand(first, JSON.parse(JSON.stringify(feed.update(g.view(team)))))
    const row = next.roster[0]
    assert.deepEqual(row.offer, team === 0 ? u.offer : undefined)
    assert.equal(row.augmentStacks?.windup, 100_001)
    assert.equal(row.stats.haste, 200_002)
    assert.equal(row.stats.flatCdr, 0)
    assert.equal(first.roster[0].stats.haste, 200_000)
  }
})

test('packed units and fogged scores preserve public stacks and drop expired counts across deltas', () => {
  const g = match()
  const u = g.world.roster[0]
  loadout(u)
  const feeds = ([0, 1] as const).map((team) => {
    const feed = new Snapshots()
    feed.update(g.view(team))
    const reply = decodeReply(encodeReply({ type: 'frame', id: u.id, ack: 0, frame: feed.current! }))
    assert(reply.type === 'frame')
    const row = reply.frame.roster[0]
    assert.deepEqual(row.augmentStacks, u.augmentStacks)
    assert.equal(row.adaptiveStat, 'ap')
    assert.equal(row.dualityAttacks, 3)
    assert.equal(row.rerolls, team === 0 ? 0 : undefined)
    assert.equal(row.x === -1, team === 1)
    return { team, feed, first: reply.frame }
  })
  g.world.tick++
  u.augmentStacks!.evil = 100_000
  delete u.augmentStacks!.deft
  u.dualityAttacks = 4
  u.adaptiveStat = 'ad'
  for (const { team, feed, first } of feeds) {
    const delta = feed.update(g.view(team))
    const next = expand(first, JSON.parse(JSON.stringify(delta)))
    assert.deepEqual(next.roster[0].augmentStacks, { evil: 100_000, duality: 5, symphony: 12 })
    assert.equal(next.roster[0].dualityAttacks, 4)
    assert.equal(next.roster[0].adaptiveStat, 'ad')
    assert.equal(first.roster[0].augmentStacks?.evil, 24)
    assert.throws(() => expand(first, { ...delta, roster: [[u.id, 0, { augmentStacks: { evil: -1 } }]] }))
  }
})

test('live and delayed TV redact rerolls and private timers before caching, even with zero remaining', () => {
  const f = match().world
  const u = f.roster[0]
  hasteHand(u)
  u.build = []
  u.runes = []
  u.rerolls = 1
  u.offer!.roll = 1
  u.state.streak = 4
  u.state.frogReady = 1
  u.state.slapTarget8 = 23
  const tape = new Tape()
  tape.capture(f, 0)
  const initial = decodeReply(tape.packet('1234', tape.last!, -1))
  assert(initial.type === 'broadcast')
  const publicOnly = (frame: Frame) => {
    for (const row of [...frame.units, ...frame.roster]) {
      assert.equal(row.rerolls, undefined)
      assert.equal(row.offer, undefined)
      assert.equal(row.state.slapTarget8, undefined)
    }
    assert.equal(frame.roster[0].state.streak, 4)
    assert.equal(frame.roster[0].state.frogReady, 1)
  }
  publicOnly(initial.frame)
  assert.equal(initial.frame.roster[0].augmentStacks?.windup, 100_000)
  assert.equal(initial.frame.roster[0].stats.haste, 200_000)
  assert.equal(initial.frame.roster[0].stats.flatCdr, 0.5)
  assert.equal(u.offer!.roll, 1)
  assert.equal(u.state.slapTarget8, 23)
  loadout(u)
  f.tick = 2
  tape.capture(f, 100)
  const patch = decodeReply(tape.packet('1234', tape.last!, 0))
  assert(patch.type === 'broadcast-delta')
  const next = expand(initial.frame, patch.delta)
  publicOnly(next)
  assert.deepEqual(next.roster[0].augmentStacks, u.augmentStacks)
  u.augmentStacks!.evil = 25
  f.tick = 202
  tape.capture(f, 10100)
  const delayed = decodeReply(tape.packet('1234', tape.at(10, 10100)!, -1))
  assert(delayed.type === 'broadcast')
  publicOnly(delayed.frame)
  assert.equal(delayed.frame.roster[0].augmentStacks?.evil, 24)
})

test('room rerolls share a tick with casts, ignore stale taps and restore the revised hand on resume', () => {
  const rooms = new Rooms((opts) => new Game({ ...opts, seed: 51 }))
  let token = ''
  let ack = 0
  let frame: Frame | undefined
  const peer: Peer = {
    buffered: () => 0,
    close() {},
    send(data) {
      const msg = decodeReply(data)
      if (msg.type === 'room' && msg.token) token = msg.token
      if (msg.type === 'frame' || msg.type === 'delta') {
        ack = msg.ack
        frame = msg.type === 'frame' ? msg.frame : expand(frame!, msg.delta)
      }
    },
  }
  rooms.handle(peer, { type: 'create', mode: 'aram', pick }, 0)
  const code = rooms.directory()[0].code
  const guest = { ...peer, send() {} }
  rooms.handle(guest, { type: 'join', code, pick: { ...pick, team: 1 } }, 0)
  for (let i = 0; i < 2; i++) {
    rooms.handle(guest, { type: 'ready', ready: true }, 0)
    assert.equal(rooms.handle(peer, { type: 'start' }, 0), undefined)
  }
  const send = (seq: number, action: Action, now = 1) =>
    assert.equal(rooms.handle(peer, { type: 'input', seq, input: { action } }, now), undefined)
  const me = () => frame!.roster[0]
  assert.equal(planAction(frame!, me(), redraw, 1), undefined)
  assert.equal(me().rerolls, 2)
  send(1, { type: 'heal' })
  send(2, redraw)
  send(3, redraw)
  send(4, choose)
  rooms.update(50)
  assert.equal(ack, 4)
  assert.equal(me().rerolls, 1)
  const revised = me().offer!
  assert.equal(revised.roll, 1)
  rooms.disconnect(peer, 51)
  assert.equal(rooms.handle(peer, { type: 'resume', code, token }, 52), undefined)
  assert.deepEqual(me().offer, revised)
  assert.equal(me().rerolls, 1)
  send(5, { ...choose, roll: 1 }, 53)
  rooms.update(100)
  assert.deepEqual(me().augments, [revised.choices[1]])
  assert.equal(me().offer, undefined)
})
