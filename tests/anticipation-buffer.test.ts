import assert from 'node:assert/strict'
import test from 'node:test'
import { OnlineSession } from '../src/net/session.ts'
import { BUFFER_TICKS } from '../src/sim/action-buffer.ts'
import { Game, STEP } from '../src/sim/game.ts'
import type { Action, Input, Unit } from '../src/sim/types.ts'

const skill: Action = { type: 'skill', slot: 0, aim: { x: 34, z: 15 } }
const flash: Action = { type: 'spell', aim: { x: 28, z: 23 } }
const start = 8
const stun = (u: Unit, duration: number) => {
  u.buffs.stun = { source: 2, value: 1, until: start + duration }
}

function duel(prepare?: (me: Unit) => void) {
  const game = new Game({
    mode: 'duel',
    players: [
      { hero: 'frog', team: 0, lane: 'mid', name: 'A', spell: 'flash' },
      { hero: 'fish', team: 1, lane: 'mid', name: 'B', spell: 'heal' },
    ],
  })
  game.world.time = start
  game.world.tick = start / STEP
  const [me, other] = game.world.roster
  Object.assign(me, { x: 28, z: 15 })
  Object.assign(other, { x: 30, z: 15 })
  prepare?.(me)
  const snapshot = () => structuredClone(game.view(0))
  const wire: { input: Input; seq: number }[] = []
  const session = new OnlineSession(
    me.id,
    snapshot(),
    (input, seq) => wire.push({ input, seq }),
    () => {},
  )
  let ack = 0
  function step(through = wire.length) {
    while (ack < through) game.input(me.id, wire[ack++].input)
    game.step()
    session.advance(STEP)
    session.receive(snapshot(), ack)
  }
  return { session, game, me, other, wire, step }
}

test('65–140 ms round trips show a near-ready skill immediately and release it just once', () => {
  for (const rtt of [65, 140]) {
    const { session, game, me, wire, step } = duel((u) => {
      u.cd[0] = rtt === 65 ? 0.15 : 0.1
    })
    const before = structuredClone(session.frame.roster[0])
    session.input({ action: skill })
    assert.deepEqual(wire, [{ seq: 1, input: { action: skill } }])
    assert.deepEqual(session.queued, skill)
    assert.deepEqual(session.frame.roster[0], before)
    // Older frames can already show the skill ready before this edge arrives.
    for (let ms = 50; ms < rtt; ms += 50) {
      step(0)
      assert.deepEqual(session.queued, skill)
      assert.equal(session.feedback.cues.length, 0)
    }
    step()
    assert.deepEqual(session.queued, game.orders.queued(me))
    if (rtt === 65) {
      assert.deepEqual(session.queued, skill, 'early ack while the host still holds the skill')
      step()
    }
    assert.equal(session.queued, undefined)
    step()
    const casts = session.frame.events.filter((e) => e.type === 'cast' && e.source === me.id)
    assert.equal(casts.length, 1)
    assert(!session.feedback.hiddenEvents.has(casts[0].id))
    assert.equal(session.feedback.cues.length, 0)
    assert.equal(wire.length, 1)
  }
})

test('a brief stun holds only the latest edge through older acks and keeps steering live', () => {
  const { session, game, me, wire, step } = duel((u) => stun(u, 0.2))
  session.input({ action: skill })
  session.input({ action: flash })
  session.input({ move: { x: 1, z: 0 } })
  assert.deepEqual(session.queued, flash)
  step(1)
  assert.deepEqual(game.orders.queued(me), skill)
  assert.deepEqual(session.queued, flash)
  step()
  step()
  assert.deepEqual(game.orders.queued(me), flash)
  assert.deepEqual(session.queued, flash)
  assert.equal(session.frame.roster[0].z, 15)
  step()
  assert.equal(session.queued, undefined)
  assert.equal(session.frame.roster[0].z, 20)
  const x = session.frame.roster[0].x
  session.advance(0.016)
  assert(session.frame.roster[0].x > x)
  assert.equal(session.feedback.cues.length, 0)
  assert.equal(session.feedback.hiddenEvents.size, 0)
  assert.equal(session.frame.events.filter((e) => e.tag === 'flash').length, 1)
  assert(!session.frame.events.some((e) => e.type === 'cast'))
  assert.equal(wire.length, 3)
})

test('a skill pressed late in a predicted dash waits for the host landing', () => {
  const { session, wire, step } = duel()
  session.input({ action: { type: 'skill', slot: 1, aim: { x: 28, z: 19 } } })
  step()
  step()
  step()
  session.advance(0.11) // local roll animation finished, latest host snapshot still airborne
  session.input({ action: skill })
  assert.deepEqual(session.queued, skill)
  step()
  assert.deepEqual(session.queued, skill)
  step()
  assert.equal(session.queued, undefined)
  const casts = session.frame.events.filter((e) => e.type === 'cast')
  assert.deepEqual(
    casts.map((e) => e.slot),
    [1, 0],
  )
  assert.deepEqual([...session.feedback.hiddenEvents], [casts[0].id])
  assert.equal(wire.length, 2)
})

test('a stun received after an optimistic heal never replays its spell or self-heal effect', () => {
  const { session, me, wire, step } = duel((u) => {
    u.hp -= 500
  })
  session.input({ action: { type: 'heal' } })
  assert.equal(session.feedback.cues[0].event.tag, 'restore')
  stun(me, BUFFER_TICKS * STEP)
  step()
  assert.deepEqual(session.queued, { type: 'heal' })
  assert.equal(session.feedback.cues.length, 0)
  for (let i = 1; i < BUFFER_TICKS; i++) step()
  assert.equal(session.queued, undefined)
  const release = session.frame.events.filter((e) => e.type === 'spell' || e.type === 'heal')
  assert.equal(release.length, 2)
  for (const e of release) assert(session.feedback.hiddenEvents.has(e.id))
  assert.equal(wire.length, 1)
})

test('a previously heard cast can release before the replacement reaches the host', () => {
  const { session, me, wire, step } = duel()
  session.input({ action: skill })
  stun(me, 0.1)
  step()
  assert.deepEqual(session.queued, skill)
  session.input({ action: flash })
  step(1)
  const cast = session.frame.events.find((e) => e.type === 'cast')!
  assert(session.feedback.hiddenEvents.has(cast.id))
  assert.deepEqual(session.queued, flash)
  step()
  assert.equal(session.queued, undefined)
  assert.equal(session.feedback.hiddenEvents.size, 1)
  assert.equal(wire.length, 2)
})

test('a confirmed swing holds the item button only while the same active is equipped', () => {
  for (const swapped of [false, true]) {
    const { session, game, me, step } = duel((u) => {
      u.items.push('sky')
      u.lastAttackAt = start
    })
    session.input({ action: { type: 'active' } })
    step()
    assert.deepEqual(session.queued, { type: 'active' })
    if (swapped) me.items = ['horn']
    step()
    assert.deepEqual(session.queued, game.orders.queued(me))
    step()
    assert.equal(session.queued, undefined)
    assert.equal(me.activeCd > 0, !swapped)
    assert.equal(session.feedback.cues.length, 0)
  }
})

test('cleanse, stop, lost targets and a long cooldown clear queued feedback without a retry', () => {
  const { session, other, wire, step } = duel((u) => {
    stun(u, 0.5)
    u.spell = 'cleanse'
    u.items.push('sky')
    u.healCd = 0.19
  })
  session.input({ action: { type: 'active' } })
  assert.deepEqual(session.queued, { type: 'active' })
  session.input({ action: { type: 'heal' } })
  assert.equal(session.queued, undefined)
  session.input({ action: skill })
  session.input({ action: { type: 'stop' } })
  assert.equal(session.queued, undefined)
  session.input({ action: { ...skill, target: other.id } })
  assert.deepEqual(session.queued, { ...skill, target: other.id })
  other.x += 20
  step()
  assert.equal(session.queued, undefined)
  session.input({ action: skill })
  session.input({ action: { type: 'spell' } })
  assert.equal(session.queued, undefined)
  assert.equal(session.feedback.cues[0].event.tag, 'cleanse')
  step()
  assert.equal(wire.length, 7)
  assert(!session.frame.events.some((e) => e.type === 'cast'))
})

test('four ticks, a stalled link, death, instant revival and seat changes retire the ring', () => {
  for (const reason of ['ticks', 'stall', 'death', 'shell', 'bot', 'end', 'reconnect', 'dispose']) {
    const { session, game, me, other, wire, step } = duel((u) => stun(u, 0.5))
    session.input({ action: skill })
    step()
    assert.deepEqual(session.queued, skill)
    if (reason === 'ticks') {
      for (let i = 1; i < BUFFER_TICKS; i++) step()
      assert.equal(game.orders.queued(me), undefined)
    } else if (reason === 'stall') session.advance(0.25)
    else if (reason === 'death') {
      me.hp = 0
      step()
    } else if (reason === 'shell') {
      me.items.push('shell')
      game.combat.damage(other, me, me.stats.hp * 2, { type: 'true' })
      assert(me.hp > 0 && me.buffs.stun)
      step()
    } else if (reason === 'bot') {
      game.setBot(me.id, true)
      step()
    } else if (reason === 'end') {
      game.world.winner = 1
      step()
    } else if (reason === 'reconnect') {
      session.beginReconnect()
      assert.equal(session.queued, undefined)
      session.resume()
    } else session.dispose()
    assert.equal(session.queued, undefined, reason)
    assert.equal(wire.filter((c) => c.input.action).length, 1)
  }
})
