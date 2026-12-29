import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Rooms, type Peer } from '../server/rooms.ts'
import { decodeReply, type Reply } from '../src/net/protocol.ts'
import { OnlineSession } from '../src/net/session.ts'
import { Game } from '../src/sim/game.ts'
import type { HeroId, Input, PickConfig, Unit } from '../src/sim/types.ts'
import { dir, dist, pos } from '../src/sim/math.ts'
import { openingGate } from '../src/sim/rules.ts'
import { battlePose } from '../src/view/battle.ts'
import { Sfx } from '../src/view/sfx.ts'

function duel(hero: HeroId = 'frog', prepare?: (u: Unit) => void) {
  const pick: PickConfig = { hero, name: 'A', team: 0, spell: 'flash', lane: 'mid' }
  const wire: Reply[] = []
  const commands: { input: Input; seq: number }[] = []
  let game!: Game
  const rooms = new Rooms((o) => {
    game = new Game({ ...o, seed: 93 })
    while (game.world.time < openingGate(game.world.mode)) game.step()
    const [a, b] = game.world.roster
    Object.assign(a, { x: 28, z: 15, dir: { x: 0, z: -1 } })
    Object.assign(b, { x: 30, z: 15 })
    prepare?.(a)
    return game
  })
  const a: Peer = { buffered: () => 0, send: (data) => wire.push(decodeReply(data)), close() {} }
  const b = { ...a, send() {} }
  rooms.handle(a, { type: 'create', mode: 'duel', pick }, 0)
  rooms.handle(
    b,
    {
      type: 'join',
      code: rooms.directory()[0].code,
      pick: { ...pick, name: 'B', team: 1, hero: hero === 'fish' ? 'frog' : 'fish' },
    },
    0,
  )
  rooms.handle(b, { type: 'ready', ready: true }, 0)
  rooms.handle(a, { type: 'start' }, 0)
  const start = wire.at(-1)
  assert(start?.type === 'frame')
  const original = structuredClone(start.frame)
  const session = new OnlineSession(
    start.id,
    start.frame,
    (input, seq) => commands.push({ input, seq }),
    () => {},
  )
  const me = () => session.frame.roster[0]
  const [actual, other] = game.world.roster
  let now = 0
  function step(deliver = true) {
    if (deliver)
      while (commands.length)
        assert.equal(rooms.handle(a, { type: 'input', ...commands.shift()! }, now + 1), undefined)
    rooms.update((now += 50))
    const packet = wire.at(-1)
    assert(packet?.type === 'delta')
    session.patch(packet.delta, packet.ack)
    return packet.ack
  }
  const audio = new Sfx()
  const played: string[] = []
  // Record mixer requests, even ones a real device's minimum cue gap would hide.
  Object.assign(audio, {
    context: { state: 'running' },
    mix: {
      play: (cue: string) => played.push(cue),
      impact: (_: number, crit: boolean) => played.push(crit ? 'crit' : 'hit'),
      reset() {},
    },
  })
  const listen = () => audio.update(session.frame, me(), session.feedback)
  listen()
  // Frog charged during the countdown. Joining at the gate must
  // not replay its expired ready sound over the first input.
  if (hero === 'frog') {
    assert.equal(actual.state.frogReady, 1)
    assert.deepEqual(played, [])
  }
  played.length = 0
  return { session, step, me, actual, other, game, commands, listen, played, baseline: start.frame, original }
}

test('portrait changes survive pre-ack packets and never overwrite the host baseline', () => {
  const { session, step, me, other, actual, original, baseline } = duel('mouse')
  session.input({ action: { type: 'lock', target: other.id } })
  assert.equal(me().state.lock, other.id)
  assert.deepEqual(baseline, original)
  assert.equal(step(false), 0)
  assert.equal(me().state.lock, other.id)
  assert.equal(step(), 1)
  assert.equal(actual.state.lock, other.id)
  session.input({ action: { type: 'lock', target: 0 } })
  assert.equal(me().state.lock, 0)
  assert.equal(step(false), 1)
  assert.equal(me().state.lock, 0)
  assert.equal(step(), 2)
  assert.equal(actual.state.lock, 0)
  session.input({ action: { type: 'lock', target: other.id } })
  other.hp = 0 // no longer valid when the command reaches the room
  assert.equal(step(), 3)
  assert.equal(me().state.lock, 0)
})

test('a real ranged attack starts on input, survives an older packet, and its acknowledged shot is never replayed', () => {
  const { session, step, me, actual, other, commands, listen, played, original, baseline } = duel('mouse')
  const prior = actual.lastAttackAt
  session.input({ action: { type: 'attack' } })
  assert.equal(me().lastAttackAt, original.time)
  assert.equal(actual.lastAttackAt, prior)
  assert.deepEqual(me().dir, dir(actual, other))
  assert.equal(me().attackCd, 0)
  assert.equal(session.feedback.attackAge, 0)
  assert(battlePose(me(), session.frame, 0, session.feedback).swing! > 0)
  assert.deepEqual(original, baseline)
  assert.equal(session.frame.events.length, 0)
  listen()
  assert.deepEqual(played, ['coins'])
  assert.equal(step(false), 0)
  assert.equal(me().lastAttackAt, original.time)
  assert.deepEqual(me().dir, dir(actual, other))
  session.advance(0.08)
  assert.equal(commands.length, 1)
  assert.equal(step(), 1)
  const attack = session.frame.events.find((e) => e.type === 'attack')!
  assert(attack && session.feedback.hiddenEvents.has(attack.id))
  assert.equal(session.frame.shots.length, 1)
  assert(session.feedback.quietShots.has(session.frame.shots[0].id))
  assert.equal(me().lastAttackAt, actual.lastAttackAt)
  assert.equal(session.feedback.attackAge, 0.08)
  assert(me().attackCd > 0)
  listen()
  listen()
  assert.deepEqual(played, ['coins'])
  for (let i = 0; i < 5; i++) {
    session.advance(0.05)
    step()
    listen()
  }
  assert.equal(played.filter((x) => x === 'coins').length, 1)
  assert(played.includes('hit') || played.includes('crit'))
})

test('the first paint already shows a cast, then the matched server cast stays suppressed across later deltas', () => {
  const { session, step, me, actual, other, listen, played, original } = duel()
  const aim = { x: 28, z: 20 }
  const hp = other.hp
  const mp = me().mp
  session.input({ action: { type: 'skill', slot: 2, aim } })
  assert.deepEqual(me().dir, { x: 0, z: 1 })
  assert.equal(me().lastCastAt, original.time)
  assert.equal(me().lastSlot, 2)
  assert(battlePose(me(), session.frame, 0, session.feedback).air! > 0)
  assert.equal(session.feedback.castAge, 0)
  assert.equal(other.hp, hp)
  assert.equal(me().mp, mp)
  assert.equal(me().cd[2], 0)
  assert(actual.lastCastAt < 0)
  listen()
  assert.deepEqual(played, ['whistle', 'charge'])
  session.advance(1 / 60)
  assert(me().z > 15 && me().z < 16)
  const at = pos(me())
  assert.equal(step(false), 0)
  assert.deepEqual(pos(me()), at)
  assert.equal(me().lastSlot, 2)
  assert.deepEqual(me().dir, { x: 0, z: 1 })
  session.advance(0.052)
  const age = session.feedback.castAge
  assert.equal(step(), 1)
  assert.equal(session.feedback.castAge, age)
  assert(me().mp < mp && me().cd[2] > 0)
  assert.equal(actual.lastCastAt, me().lastCastAt)
  const event = session.frame.events.find((e) => e.type === 'cast')!
  for (let i = 0; i < 19; i++) {
    assert(session.feedback.hiddenEvents.has(event.id))
    session.advance(0.05)
    step()
    listen()
  }
  assert.equal(played.filter((c) => c === 'charge').length, 1)
  assert(dist(me(), actual) < 0.01)
  assert(played.includes('slam'), 'keep the real landing')
})

test('two nearby Flashes in one packet replace only the local sound already heard on input', () => {
  const { session, game, step, actual, other, listen, played } = duel()
  session.input({ action: { type: 'spell', aim: { x: 42, z: 15 } } })
  listen()
  assert.deepEqual(played, ['zap'])
  game.input(other.id, { action: { type: 'spell', aim: { x: 20, z: 15 } } })
  assert.equal(step(), 1)
  const flashes = session.frame.events.filter((e) => e.type === 'spell' && e.tag === 'flash')
  assert.deepEqual(new Set(flashes.map((e) => e.source)), new Set([actual.id, other.id]))
  for (const e of flashes) assert.equal(session.feedback.hiddenEvents.has(e.id), e.source === actual.id)
  listen()
  session.advance(0.05)
  step()
  listen()
  assert.equal(played.filter((cue) => cue === 'zap').length, 2)
})

test('Flash crosses the field on the input edge, ignores pre-ack snapshots and blends a server rejection back', () => {
  for (const accepted of [true, false]) {
    const { session, step, me, actual, played, listen, baseline } = duel()
    const from = pos(me())
    session.input({ action: { type: 'spell', aim: { x: 42, z: 15 } } })
    assert.equal(me().x, from.x + 5)
    assert.equal(actual.x, from.x)
    assert.equal(me().spellCd, 0)
    listen()
    assert.deepEqual(played, ['zap'])
    session.advance(0.06)
    assert.equal(step(false), 0)
    assert.equal(me().x, from.x + 5)
    if (!accepted) actual.buffs.stun = { until: baseline.time + 2, source: 2, value: 1 }
    assert.equal(step(), 1)
    assert.equal(me().x, from.x + 5)
    assert.equal(me().spellCd > 0, accepted)
    assert.equal(session.feedback.cues.length, Number(accepted))
    listen()
    session.advance(1 / 60)
    if (!accepted) assert(me().x > from.x && me().x < from.x + 5)
    for (let i = 0; i < 8; i++) {
      session.advance(0.05)
      step()
      listen()
    }
    assert(dist(me(), actual) < 0.005)
    assert.equal(played.filter((c) => c === 'zap').length, 1)
  }
})

test('all initial dash paths move before the first packet and do not start again on acknowledgement', () => {
  for (const [hero, slot] of [
    ['frog', 1],
    ['frog', 2],
    ['rabbit', 0],
    ['cat', 1],
    ['dog', 1],
    ['rooster', 1],
    ['bean', 0],
    ['veil', 0],
    ['mouse', 1],
  ] as const) {
    const { session, me, step, actual } = duel(hero)
    session.input({ action: { type: 'skill', slot, aim: { x: 28, z: 19 } } })
    const cue = session.feedback.cues[0]
    assert(cue?.motion?.duration, hero)
    const start = pos(me())
    session.advance(0.016)
    const moved = dist(me(), start)
    assert(moved > 0.04 && moved < 1, hero + ' ' + moved)
    assert.equal(dist(actual, start), 0)
    assert.equal(step(), 1)
    assert.equal(dist(me(), start), moved)
    session.advance(0.016)
    assert(dist(me(), start) > moved)
    for (let i = 0; i < 24; i++) {
      session.advance(0.05)
      step()
    }
    assert(dist(me(), actual) < 0.02, hero + ' landing')
  }
})

test('a delayed cast cannot block local shop or heal cues, and no speculative stat or sale reaches gameplay', () => {
  const { session, step, me, actual, listen, played } = duel('frog', (u) => {
    u.hp = 700
    u.items = ['sky']
  })
  const before = structuredClone(me())
  session.input({ action: { type: 'buy', item: 'knife' } })
  session.input({ action: { type: 'active' } })
  session.input({ action: { type: 'heal' } })
  assert.deepEqual(
    session.feedback.cues.map((c) => c.event.type),
    ['buy', 'effect', 'spell'],
  )
  assert.deepEqual(me().items, before.items)
  assert.equal(me().gold, before.gold)
  assert.equal(me().hp, before.hp)
  assert.equal(me().healCd + me().activeCd, 0)
  listen()
  assert.equal(played.length, 3)
  assert.equal(step(), 2)
  listen()
  assert.equal(me().gold, actual.gold)
  assert(me().activeCd > 0 && me().items.includes('knife'))
  assert.equal(me().healCd, 0)
  assert.equal(step(), 3)
  listen()
  assert(me().hp > before.hp && me().healCd > 0)
  assert.equal(played.length, 3)
  assert.equal(session.feedback.hiddenEvents.size, 4)
  session.input({ action: { type: 'recall' } })
  assert(me().recallUntil > session.frame.time + 3)
  listen()
  step()
  listen()
  assert.equal(played.filter((c) => c === 'recall').length, 1)
  assert.equal(me().recallUntil, actual.recallUntil)
})

test('rejected casts restore actual facing and pose, while invalid taps and a resumed seat cannot replay stale cues', () => {
  const { session, step, me, actual, baseline } = duel()
  const initial = structuredClone(me())
  session.input({ action: { type: 'buy', item: 'sky' } })
  session.input({ action: { type: 'active' } })
  assert.equal(session.feedback.cues.length, 0)
  session.input({ action: { type: 'skill', slot: 1, aim: { x: 28, z: 19 } } })
  session.advance(0.07)
  assert(me().z > initial.z)
  actual.buffs.stun = { until: baseline.time + 3, source: 2, value: 1 }
  assert.equal(step(), 2) // Prior active item command consumes this tick's cast slot.
  assert.equal(session.feedback.cues.length, 1)
  assert.equal(step(), 3)
  assert.equal(me().lastCastAt, initial.lastCastAt)
  assert.deepEqual(me().dir, actual.dir)
  assert.equal(session.feedback.cues.length, 0)
  for (let i = 0; i < 9; i++) {
    session.advance(0.05)
    step()
  }
  assert(dist(me(), actual) < 0.01)
  session.input({ action: { type: 'skill', slot: 2 } })
  session.input({ action: { type: 'spell' } })
  assert.equal(session.feedback.cues.length, 0)
  step()
  step()
  delete actual.buffs.stun
  step()
  session.input({ action: { type: 'recall' } })
  assert(me().recallUntil > session.frame.time)
  session.resume()
  assert.equal(me().recallUntil, 0)
  assert.equal(session.feedback.cues.length, 0)
  session.dispose()
})

test('steering out of recall stays responsive through older packets, even after stick release', () => {
  for (const accepted of [true, false]) {
    const { session, step, me } = duel()
    session.input({ action: { type: 'recall' } })
    if (accepted) step()
    assert(me().recallUntil > session.frame.time)
    session.input({ move: { x: 0, z: 1 } })
    assert.equal(me().recallUntil, 0)
    assert.equal(step(false), Number(accepted))
    assert.equal(me().recallUntil, 0)
    const before = me().z
    session.advance(0.016)
    assert(me().z > before)
    session.input({ move: { x: 0, z: 0 } })
    step(false)
    assert.equal(me().recallUntil, 0)
    step()
    assert.equal(me().recallUntil, 0)
    assert(!me().moving)
  }
})

test('if a stun rejects recall, the prior stick order still drives prediction as soon as control returns', () => {
  const { session, step, me, actual, baseline } = duel()
  session.input({ move: { x: 0, z: 1 } })
  step()
  session.advance(0.05)
  session.input({ action: { type: 'recall' } })
  actual.buffs.stun = { until: baseline.time + 0.12, source: 2, value: 1 }
  step()
  assert.equal(me().recallUntil, 0)
  step()
  const before = me().z
  session.advance(0.016)
  assert(me().moving && me().z > before)
})

test('attack and skill can share one acknowledgement, with one sound per input and real impacts still audible', () => {
  const { session, step, me, played, listen } = duel('mouse')
  session.input({ action: { type: 'attack' } })
  session.input({ action: { type: 'skill', slot: 0, aim: { x: 31, z: 15 } } })
  listen()
  assert.deepEqual(played, ['coins', 'coins', 'shot'])
  assert.equal(session.feedback.cues.length, 2)
  assert.equal(step(), 2)
  const events = session.frame.events.filter(
    (e) => e.source === me().id && ['cast', 'attack'].includes(e.type),
  )
  assert.equal(events.length, 2)
  for (const event of events) assert(session.feedback.hiddenEvents.has(event.id))
  const launch = played.slice()
  listen()
  for (const cue of launch)
    assert.equal(played.filter((c) => c === cue).length, launch.filter((c) => c === cue).length)
})

test('attacking ends a click destination but preserves a held stick, just like the server', () => {
  for (const click of [true, false]) {
    const { session, me, actual, other, step } = duel('mouse')
    session.input(click ? { go: { x: 28, z: 22 } } : { move: { x: 0, z: 1 } })
    session.advance(0.05)
    step()
    const at = pos(me())
    session.input({ action: { type: 'attack', target: other.id } })
    assert.equal(session.feedback.cues[0].event.type, 'attack')
    session.advance(0.03)
    assert.equal(me().z > at.z + 0.02, !click)
    step()
    for (let i = 0; i < 16; i++) {
      for (let paint = 0; paint < 3; paint++) session.advance(1 / 60)
      step()
    }
    assert(dist(me(), actual) < 0.14)
    assert.equal(me().moving, !click)
  }
})
