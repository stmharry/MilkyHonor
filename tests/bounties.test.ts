import assert from 'node:assert/strict'
import test from 'node:test'
import { Snapshots } from '../server/snapshots.ts'
import { Tape } from '../server/tape.ts'
import { validate } from '../server/validation.ts'
import { decodeReply, encodeReply, expand, VERSION } from '../src/net/protocol.ts'
import { OnlineSession } from '../src/net/session.ts'
import { shutdownBounty, streakBonus } from '../src/sim/bounty.ts'
import { Game } from '../src/sim/game.ts'
import { pos } from '../src/sim/math.ts'
import type { Frame, Mode, PickConfig } from '../src/sim/types.ts'

const blue: PickConfig = { name: 'Blue', hero: 'frog', team: 0, lane: 'mid', spell: 'flash', runes: ['guard'] }
const red: PickConfig = { ...blue, name: 'Red', hero: 'cat', team: 1 }
const match = (mode: Mode = 'duel') => new Game({ mode, players: [blue, red] })
const baseline = (frame: Frame) =>
  decodeReply(encodeReply({ type: 'frame', frame, id: frame.roster[0].id, ack: 0 }))

test('every streak pays its original bonus once, but only a shutdown announces the claim', () => {
  assert.equal(streakBonus(), 0)
  assert.equal(shutdownBounty(), 0)
  for (const [streak, bonus, claim] of [
    [0, 0, 0],
    [1, 40, 0],
    [2, 80, 0],
    [3, 120, 120],
    [4, 160, 160],
    [5, 200, 200],
    [12, 200, 200],
  ]) {
    assert.equal(streakBonus(streak), bonus)
    assert.equal(shutdownBounty(streak), claim)
    const g = match()
    const [killer, victim] = g.world.roster
    const {
      gold,
      score: { earned },
    } = killer
    g.world.kills[1] = streak
    victim.state.streak = streak
    g.down(victim, killer)
    const payment = (streak ? 200 : 265) + bonus
    assert.equal(killer.gold - gold, payment)
    assert.equal(killer.score.earned - earned, payment)
    assert.equal(killer.xp, 155)
    assert.equal(victim.state.streak, undefined)
    assert.equal(killer.state.streak, 1)
    const event = g.world.events.at(-1)!
    assert.equal(event.type, 'kill')
    assert.equal(event.streak, 1)
    assert.equal(event.shutdown, claim ? streak : undefined)
    assert.equal(event.bounty, claim || undefined)
  }
})

test('Golden Goose and private income modifiers apply to the combined payment without changing public bounty', () => {
  const g = match('aram')
  const [killer, victim] = g.world.roster
  g.setBoost(killer.id, true)
  killer.augments = ['goose']
  delete killer.offer
  g.world.kills[1] = victim.state.streak = 3
  const gold = killer.gold
  g.down(victim, killer)
  assert.equal(killer.gold - gold, Math.round((200 + 120) * 1.45 * 1.25))
  assert.equal(g.view(1).events.at(-1)?.bounty, 120)
})

test('a tower ends a streak but only a credited hero collects it', () => {
  for (const credit of [false, true]) {
    const g = match('classic')
    const [hero, victim] = g.world.roster
    const tower = g.world.units.find((u) => u.team === 0 && u.kind === 'tower')!
    g.world.kills[1] = victim.state.streak = 4
    const gold = hero.gold
    if (credit) victim.state['from' + hero.id] = g.world.time + 1
    g.down(victim, tower)
    const event = g.world.events.at(-1)!
    assert.equal(event.source, credit ? hero.id : tower.id)
    assert.equal(event.shutdown, credit ? 4 : undefined)
    assert.equal(event.bounty, credit ? 160 : undefined)
    assert.equal(hero.gold - gold, credit ? 360 : 0)
    assert.equal(victim.state.streak, undefined)
  }
})

test('only the hero streak crosses team lines in fog and in sight, with private hands and signals intact', () => {
  const g = match('aram')
  const [a, b] = g.world.roster
  for (const hero of [a, b]) {
    hero.state.streak = hero.id + 2
    hero.state.hiddenCounter = 17
    g.input(hero.id, { signal: { id: 'missing' } })
  }
  for (const seen of [false, true]) {
    if (seen) Object.assign(b, pos(a))
    for (const team of [0, 1] as const) {
      const view = g.view(team)
      const own = view.roster[team]
      const rival = view.roster[1 - team]
      assert.deepEqual(
        view.events.map((e) => e.source),
        [own.id],
      )
      assert.deepEqual(rival.state, { streak: rival.id + 2 })
      assert.equal(view.units.includes(rival), seen)
      if (!seen) assert.deepEqual(pos(rival), { x: -1, z: -1 })
      assert.deepEqual(rival.build, [])
      assert.deepEqual(rival.runes, [])
      assert.equal(rival.offer, undefined)
      assert.equal(rival.gold, 0)
      assert.equal(own.state.hiddenCounter, 17)
      assert.ok(own.offer)
    }
  }
})

test('player snapshots preserve hidden streak changes, reveal, fog and the redacted shutdown after reset', () => {
  const g = match()
  const [a, b] = g.world.roster
  b.state.streak = 2
  b.state.private = 8
  const history = new Snapshots()
  history.update(g.view(0))
  const first = baseline(history.current!)
  assert(first.type === 'frame')
  const client = new OnlineSession(
    first.id,
    first.frame,
    () => {},
    () => {},
  )
  const patch = () => {
    g.world.tick++
    g.world.time += 0.05
    const reply = decodeReply(encodeReply({ type: 'delta', delta: history.update(g.view(0)), ack: 0 }))
    assert(reply.type === 'delta')
    client.patch(reply.delta, reply.ack)
    return client.frame.roster[1]
  }
  assert.deepEqual(client.frame.roster[1].state, { streak: 2 })
  b.state.streak = 3
  assert.deepEqual(patch().state, { streak: 3 })
  Object.assign(b, pos(a))
  b.state.streak = 4
  const visible = patch()
  assert.equal(
    client.frame.units.find((u) => u.id === b.id),
    visible,
  )
  assert.deepEqual(visible.state, { streak: 4 })
  Object.assign(b, b.spawn)
  b.state.streak = 6
  assert.deepEqual(patch().state, { streak: 6 })
  assert(!client.frame.units.some((u) => u.id === b.id))
  g.down(b, a)
  const cleared = patch()
  assert.deepEqual(cleared.state, {})
  assert.deepEqual(pos(cleared), { x: -1, z: -1 })
  const event = client.frame.events.at(-1)!
  assert.deepEqual([event.shutdown, event.bounty, event.x, event.z], [6, 200, -1, -1])
  assert.deepEqual(first.frame.roster[1].state, { streak: 2 })
  client.dispose()
})

test('broadcast snapshots and timeline retain claims and redact the private build and hand', () => {
  const g = match('aram')
  const [a, b] = g.world.roster
  const tape = new Tape()
  b.state.streak = 4
  tape.capture(g.world, 0)
  const first = decodeReply(tape.packet('1234', tape.last!, -1))
  assert(first.type === 'broadcast')
  assert.equal(first.frame.roster[1].state.streak, 4)
  assert.equal(first.frame.roster[1].offer, undefined)
  assert.deepEqual(first.frame.roster[1].build, [])
  g.world.tick = 2
  g.world.time = 0.1
  g.down(b, a)
  tape.capture(g.world, 100)
  const next = decodeReply(tape.packet('1234', tape.last!, first.frame.tick))
  assert(next.type === 'broadcast-delta')
  const frame = expand(first.frame, next.delta)
  assert.equal(frame.roster[1].state.streak, undefined)
  assert.equal(frame.events.at(-1)?.bounty, 160)
  assert.equal(next.add?.events.at(-1)?.bounty, 160)
})

test('older shutdown events still decode, malformed counters and inconsistent payouts fail closed', () => {
  const g = match()
  const [a, b] = g.world.roster
  b.state.streak = 3
  g.down(b, a)
  const frame = g.view(0)
  const kill = frame.events.at(-1)!
  assert.doesNotThrow(() => baseline({ ...frame, events: [{ ...kill, bounty: undefined }] }))
  for (const bad of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, '3', null]) {
    frame.roster[1].state.streak = bad as number
    assert.throws(() => baseline(frame), /Invalid unit/)
  }
  delete frame.roster[1].state.streak
  for (const fields of [
    { streak: -1 },
    { shutdown: 2 },
    { shutdown: undefined },
    { type: 'hit' as const },
    { bounty: 0 },
    { bounty: 160 },
    { bounty: 120.5 },
    { bounty: '120' as unknown as number },
  ])
    assert.throws(() => baseline({ ...frame, events: [{ ...kill, ...fields }] }), /Invalid event/)
  const history = new Snapshots()
  history.update(frame)
  const previous = history.current!
  const delta = history.update(frame)
  // v18 appends new events once. A bad payout must fail independently of ID ordering.
  assert.throws(() => expand(previous, { ...delta, events: [{ ...kill, id: kill.id + 1, bounty: 121 }] }), /Invalid event/)
  for (const [key, id] of [
    ['units', a.id],
    ['roster', b.id],
  ] as const)
    assert.throws(
      () => expand(previous, {
        ...delta,
        [key]: { ...delta[key], updated: [{ id, state: { streak: -1 } }] },
      }),
      /Invalid unit/,
    )
  assert(validate({ type: 'spectate', v: VERSION }, new Set()))
  assert(!validate({ type: 'spectate', v: VERSION - 1 }, new Set()))
})
