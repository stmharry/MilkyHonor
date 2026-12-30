import assert from 'node:assert/strict'
import test from 'node:test'
import { OnlineSession } from '../src/net/session.ts'
import { Game } from '../src/sim/game.ts'
import { norm } from '../src/sim/math.ts'
import { openingGate } from '../src/sim/rules.ts'
import type { Input } from '../src/sim/types.ts'

const forward = { move: { x: 1, z: 0 } }
const noise = { move: { x: 0.99999, z: 0.001 } }
const nudge = { move: norm({ x: 1, z: 0.05 }) }
const release = { move: { x: 0, z: 0 } }

function duel() {
  const game = new Game({
    mode: 'duel',
    players: [
      { team: 0, name: 'Blue', lane: 'mid', hero: 'frog', spell: 'flash' },
      { team: 1, name: 'Red', lane: 'mid', hero: 'fish', spell: 'heal' },
    ],
  })
  game.world.time = openingGate('duel')
  game.world.tick = game.world.time * 20
  const [hero, rival] = game.world.roster
  Object.assign(hero, { x: 28, z: 15 })
  Object.assign(rival, { x: 30, z: 15 })
  const sent: { cmd: Input; seq: number }[] = []
  const snapshot = () => structuredClone(game.view(0))
  const seat = new OnlineSession(
    hero.id,
    snapshot(),
    (cmd, seq) => sent.push({ cmd, seq }),
    () => {},
  )
  const me = () => seat.frame.roster[0]
  return { seat, game, hero, rival, sent, snapshot, me }
}

test('idle and held samples consume no extra sequence numbers or prediction history', () => {
  const { seat, sent, snapshot } = duel()
  for (const cmd of [release, forward, release]) {
    for (let i = 0; i < 500; i++) {
      seat.input(cmd === forward && i % 2 ? noise : cmd)
      seat.advance(1 / 120)
    }
    assert.equal(seat['pending'].length, 1)
    seat.receive(snapshot(), sent.at(-1)!.seq)
    seat.input(cmd)
    assert.equal(seat['pending'].length, 0)
  }
  assert.deepEqual(sent, [
    { cmd: release, seq: 1 },
    { cmd: forward, seq: 2 },
    { cmd: release, seq: 3 },
  ])
})

test('withdrawing a local nudge restores the sent heading on either side of its ack', () => {
  for (const acknowledged of [false, true]) {
    const { seat, sent, snapshot, me } = duel()
    seat.input(forward)
    seat.input(nudge)
    assert(me().dir.z > 0.04)
    if (acknowledged) seat.receive(snapshot(), 1)
    for (let i = 0; i < 100; i++) {
      seat.input(nudge)
      seat.input({ move: norm({ x: 1, z: 0.08 }) })
    }
    seat.input(noise)
    assert.deepEqual(me().dir, forward.move)
    assert.equal(seat['pending'].length, acknowledged ? 0 : 1)
    seat.advance(0.05)
    assert.deepEqual(sent, [{ cmd: forward, seq: 1 }])
    seat.receive(snapshot(), 1)
    assert.equal(seat['pending'].length, 0)
    assert.equal(seat['cancelRecall'], 1)
    seat.input(nudge)
    assert.deepEqual(sent.at(-1)!.cmd, nudge)
    seat.receive(snapshot(), sent.at(-1)!.seq)
    assert.equal(seat['pending'].length, 0)
  }
})

test('a tiny turn predicts before its deadline and drains only once before an action', () => {
  const { seat, sent, me, snapshot } = duel()
  seat.input(forward)
  seat.input(nudge)
  seat.input(nudge)
  const start = me().z
  seat.advance(0.008)
  assert(me().z > start)
  assert.equal(sent.length, 1)
  const attack: Input = { action: { type: 'attack' } }
  seat.input(attack)
  seat.advance(0.05)
  assert.deepEqual(sent, [
    { cmd: forward, seq: 1 },
    { cmd: nudge, seq: 2 },
    { cmd: attack, seq: 3 },
  ])
  seat.receive(snapshot(), 3)
  assert.equal(seat['pending'].length, 0)
})

test('a rejected recall restores the last sent direction, never a superseded nudge', () => {
  const { seat, sent, game, hero, me, snapshot } = duel()
  seat.input(forward)
  seat.input(nudge)
  seat.input({ action: { type: 'recall' } })
  assert(me().recallUntil > seat.frame.time)
  assert.equal(sent.length, 2)
  hero.buffs.stun = { source: 2, value: 1, until: game.world.time + 1 }
  for (const { cmd } of sent) game.input(hero.id, cmd)
  const ack = sent.at(-1)!.seq
  seat.receive(snapshot(), ack)
  delete hero.buffs.stun
  seat.receive(snapshot(), ack)
  seat.advance(0.05)
  assert.deepEqual(me().dir, forward.move)
  assert(me().x > hero.x)
  assert.equal(me().z, hero.z)
  assert.equal(sent.length, 2)
})

test('a same-heading flick cancels recall or chase even when released inside one tick', () => {
  for (const type of ['recall', 'attack'] as const) {
    const { seat, game, hero, rival, sent, snapshot, me } = duel()
    seat.input(forward)
    seat.input({ action: type === 'attack' ? { type, target: rival.id } : { type } })
    for (const { cmd } of sent) game.input(hero.id, cmd)
    if (type === 'recall') assert(hero.recallUntil > 0)
    else assert.equal(game.orders.order(hero).aim, rival.id)
    seat.input(forward)
    seat.input(release)
    seat.input(release)
    seat.receive(snapshot(), 2)
    assert.equal(me().recallUntil, 0)
    assert.deepEqual(sent.slice(2), [
      { cmd: forward, seq: 3 },
      { cmd: release, seq: 4 },
    ])
    for (const { cmd } of sent.slice(2)) game.input(hero.id, cmd)
    assert.equal(hero.recallUntil, 0)
    assert.equal(game.orders.order(hero).aim, undefined)
    assert.equal(game.orders.order(hero).stick, undefined)
    seat.receive(snapshot(), 4)
    assert.equal(seat['pending'].length, 0)
  }
})

test('a resume resends just the current stick, including a held nudge or release', () => {
  for (const cmd of [forward, nudge, { move: { x: 0.5, z: 0 } }, release]) {
    const { seat, sent, snapshot } = duel()
    seat.input(forward)
    seat.input(cmd)
    seat.beginReconnect()
    seat.advance(0.05)
    seat.receive(snapshot(), 1)
    seat.resume()
    const fresh = sent.at(-1)!
    assert.deepEqual(fresh.cmd, cmd)
    assert(fresh.seq > 1)
    assert.equal(sent.length, cmd === release ? 3 : 2)
    seat.input(cmd)
    seat.advance(0.05)
    assert.equal(sent.at(-1), fresh)
    seat.receive(snapshot(), fresh.seq)
    assert.equal(seat['pending'].length, 0)
  }
})
