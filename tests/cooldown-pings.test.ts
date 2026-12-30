import assert from 'node:assert/strict'
import test from 'node:test'
import { validate } from '../server/validation.ts'
import { writeEvents, writeTimeline } from '../src/net/binary-events.ts'
import { Writer } from '../src/net/binary-io.ts'
import { decodeCommand, decodeReply, encodeCommand, encodeReply, VERSION } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { allowSignal, cooldownIds, TeamSignals } from '../src/sim/signals.ts'
import type { PickConfig, Signal } from '../src/sim/types.ts'
import { activeSignals } from '../src/view/beacons.ts'

const blue: PickConfig = { hero: 'frog', lane: 'mid', spell: 'flash', name: 'Blue', team: 0 }
const red: PickConfig = { ...blue, hero: 'soy', name: 'Red', team: 1 }
const match = () => new Game({ mode: 'classic', players: [blue, red] })
const packet = (signal: Signal) => encodeCommand({ type: 'input', seq: 1, input: { signal } })

test('cooldown inputs append three keys and only the enemy call carries a roster ID', () => {
  for (const [signal, bytes] of [
    [{ id: 'ult' }, [11]],
    [{ id: 'ultimate' }, [12]],
    [{ id: 'summoner' }, [13]],
    [{ id: 'enemySpell', target: 10 }, [14, 10]],
    [{ id: 'enemySpell', target: 128 }, [14, 128, 1]],
  ] as const) {
    const encoded = packet(signal)
    assert.deepEqual([...encoded], [1, VERSION, 1, 32, ...bytes])
    const decoded = decodeCommand(encoded)
    assert(validate(decoded, new Set()))
    assert.deepEqual(decoded, { type: 'input', v: VERSION, seq: 1, input: { signal } })
  }
  for (const bytes of [[12, 1], [13, 1], [14], [14, 0], [14, 128, 128, 128, 128, 8], [14, 3, 1]])
    assert.throws(() => decodeCommand(Uint8Array.of(1, VERSION, 1, 32, ...bytes)))
})

test('neither the client nor the host accepts forged cooldowns, coordinates or extra fields', () => {
  for (const signal of [
    { id: 'ultimate', amount: 0 },
    { id: 'summoner', target: 1 },
    { id: 'ultimate', at: { x: 3, z: 4 } },
    { id: 'enemySpell' },
    { id: 'enemySpell', target: 2, amount: 30 },
    { id: 'enemySpell', target: 2, at: { x: 3, z: 4 } },
    { id: 'enemySpell', target: 2, spell: 'flash' },
    { id: 'gather', target: 2 },
    ...[null, '2', -1, 0, 1.5, NaN, Infinity, 0x80000000].map((target) => ({ id: 'enemySpell', target })),
  ]) {
    assert(!allowSignal(signal))
    assert(!validate({ v: VERSION, type: 'input', seq: 1, input: { signal } }, new Set()))
    assert.throws(() => packet(signal as Signal))
  }
})

test('self calls use the sender’s timer, skip the final 1.5 seconds and preserve ready zero on the wire', () => {
  const g = match()
  const [a, b] = g.world.roster
  for (const cd of [0.01, 0.18, 1, 1.5, 1.50000000000042]) {
    a.cd[2] = a.spellCd = cd
    g.input(a.id, { signal: { id: 'ultimate' } })
    g.input(a.id, { signal: { id: 'summoner' } })
  }
  assert.equal(g.world.events.length, 0)
  a.cd[2] = 8.0000000000004
  a.spellCd = 1.51
  for (const id of ['ultimate', 'summoner'] as const) g.input(a.id, { signal: { id } })
  a.cd[2] = a.spellCd = 0
  for (const id of ['ultimate', 'summoner'] as const) g.input(a.id, { signal: { id } })
  const frame = g.view(0)
  assert.deepEqual(frame.events.map((e) => [e.tag, e.amount]), [
    ['ultimate', 8], ['summoner', 2], ['ultimate', 0], ['summoner', 0],
  ])
  assert(frame.events.every((e) => e.target === 0 && e.x === -1 && e.z === -1))
  const reply = decodeReply(encodeReply({ type: 'frame', frame, ack: 1, id: a.id }))
  assert(reply.type === 'frame')
  assert.deepEqual(reply.frame.events, frame.events)
  const w = new Writer()
  writeEvents(w, [frame.events[0]], frame.time)
  assert.equal(w.finish().length, 6)
  Object.assign(b, { x: a.x, z: a.z })
  assert(g.view(1).units.some((u) => u.id === a.id))
  assert.deepEqual(g.view(1).events, [])
})

test('an enemy spell call names the same public slot in and out of fog without granting vision', () => {
  const g = match()
  const [a, b] = g.world.roster
  b.spellCd = 42
  b.cd[2] = 23
  const before = g.view(0)
  assert(!before.units.some((u) => u.id === b.id))
  const signal = { id: 'enemySpell', target: b.id } as const
  g.input(a.id, { signal })
  const frame = g.view(0)
  assert.deepEqual(frame.units, before.units)
  assert.deepEqual(frame.roster, before.roster)
  const rival = frame.roster.find((u) => u.id === b.id)!
  assert.deepEqual([rival.x, rival.z, rival.spellCd, rival.cd[2]], [-1, -1, 0, 0])
  const call = { type: 'signal', tag: 'enemySpell', source: a.id, team: 0, target: b.id, x: -1, z: -1, time: 0 }
  assert.deepEqual(frame.events, [{ ...call, id: 1 }])
  const reply = decodeReply(encodeReply({ type: 'frame', frame, ack: 1, id: a.id }))
  assert(reply.type === 'frame')
  assert.deepEqual(reply.frame.events, frame.events)
  Object.assign(b, { x: a.x, z: a.z, spellCd: 0 })
  g.input(a.id, { signal })
  assert(g.view(0).units.some((u) => u.id === b.id))
  assert.deepEqual(g.view(0).events, [{ ...call, id: 1 }, { ...call, id: 2 }])
  assert.deepEqual(g.view(1).events, [])
  assert.deepEqual(g.view(0, true).events, [])
})

test('only opposing roster IDs qualify and cooldown calls share tactical slots without replacing orders', () => {
  const g = match()
  const [a, b, ally] = g.world.roster
  const tower = g.world.units.find((u) => u.team === 1 && u.kind === 'tower')!
  for (const target of [a.id, ally.id, tower.id, 999]) g.input(a.id, { signal: { id: 'enemySpell', target } })
  assert.equal(g.world.events.length, 0)
  const signals = new TeamSignals()
  const roster = [new Proxy(b, {
    get(u, key) {
      assert(key === 'id' || key === 'team', 'an enemy call may only read roster identity')
      return u[key]
    },
  })]
  const claim = { id: 'enemySpell', target: b.id } as const
  assert(!signals.send(a, { id: 'enemySpell', target: a.id }, 'classic', 0, roster))
  assert(signals.send(a, { id: 'gather' }, 'classic', 0))
  assert(signals.send(a, { id: 'ultimate' }, 'classic', 0))
  assert(signals.send(a, { id: 'summoner' }, 'classic', 0))
  assert.deepEqual(signals.send(a, claim, 'classic', 0, roster), { target: b.id })
  assert(!signals.send(a, claim, 'classic', 1.99, roster))
  assert(!signals.send(a, { id: 'retreat' }, 'classic', 1.99))
  assert.equal(signals.get(0, 2)?.id, 'gather')
  assert(signals.send(a, claim, 'classic', 2, roster))
})

test('cooldown messages neither replace a pin nor enter the observer timeline', () => {
  const g = match()
  const [a, b] = g.world.roster
  g.input(a.id, { signal: { id: 'gather' } })
  for (const id of cooldownIds) {
    g.input(a.id, { signal: id === 'enemySpell' ? { id, target: b.id } : { id } })
    const event = g.world.events.at(-1)!
    assert.equal(event.tag, id)
    assert.throws(() => writeTimeline(new Writer(), { gold: [], events: [event] }), /Private timeline/)
  }
  const [pin, ...rest] = g.world.events
  const events = [pin, ...rest.map((e) => ({ ...e, x: 1, z: 1 }))]
  assert.deepEqual(activeSignals(events, 0, 0), [pin])
  assert.deepEqual(activeSignals(events, 0, 'full'), [pin])
})
