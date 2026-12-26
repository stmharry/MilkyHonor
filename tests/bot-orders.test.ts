import assert from 'node:assert/strict'
import test from 'node:test'
import { Bots } from '../src/sim/bots.ts'
import { arenas } from '../src/sim/maps.ts'
import { dist, pos } from '../src/sim/math.ts'
import type { Frame, SignalOrder, Team, Vec } from '../src/sim/types.ts'
import { addPlayer, settle, unit } from '../src/sim/units.ts'

const { classic, duel } = arenas
function player(id: number, team: Team, x: number, z: number) {
  const u = addPlayer(
    id,
    { hero: 'frog', team, lane: 'mid', name: 'frog', spell: 'flash', bot: true },
    classic,
  )
  Object.assign(u, { x, z, gold: 0, spellCd: 10, healCd: 10, cd: [10, 10, 10] })
  return u
}

function setup(team: Team = 0) {
  const u = player(1, team, 56, 56)
  const f: Frame = {
    mode: 'classic',
    time: 90,
    tick: 1800,
    winner: null,
    units: [u],
    walls: [],
    zones: [],
    shots: [],
    events: [],
    kills: [0, 0],
    runes: [],
    vanguard: [0, 0],
    tyrant: [0, 0],
    roster: [u],
  }
  for (const [i, s] of classic.structures.entries()) {
    const v = unit(100 + i, s.kind, s.team, s, s.lane)
    v.tier = s.tier
    settle(v, f)
    f.units.push(v)
  }
  const bots = new Bots()
  const think = (order?: SignalOrder) => bots.think(f, classic, u, 'normal', order)
  return { f, u, think }
}

const order = (id: SignalOrder['id'], at: Vec): SignalOrder => ({ id, at: pos(at), until: 103, source: 9 })

test('a gather call overrides farming until expiry and does not chase beyond the rally', () => {
  const { u, f, think } = setup()
  const call = order('gather', { x: 46, z: 46 })
  const minion = unit(2, 'melee', 1, { x: 57, z: 56 })
  minion.hp = 1
  f.units.push(minion)
  assert.deepEqual(think(call), { go: call.at })
  Object.assign(u, call.at)
  const foe = player(3, 1, 47, 46)
  f.units.push(foe)
  assert.deepEqual(think(call).action, { type: 'attack', target: foe.id })
  foe.x += 8
  assert.deepEqual(think(call), { move: { x: 0, z: 0 } })
  f.time = call.until
  assert.deepEqual(think(call).go, pos(foe))
})

test('retreat disengages from a close opponent toward the correct fountain on either side', () => {
  for (const team of [0, 1] as const) {
    const { u, f, think } = setup(team)
    const foe = player(2, team ? 0 : 1, 57, 56)
    f.units.push(foe)
    assert.equal(think().action?.target, foe.id)
    assert.deepEqual(think(order('retreat', u)), { go: classic.bases[team] })
    u.spellCd = 0
    const flash = think(order('retreat', u)).action
    assert.equal(flash?.type, 'spell')
    assert.ok(flash?.aim && dist(flash.aim, classic.bases[team]) < dist(u, classic.bases[team]))
  }
})

test('objective orders scout public pits, focus only the requested visible boss and lose its trail in fog', () => {
  for (const id of ['tyrant', 'overlord'] as const) {
    const { u, f, think } = setup()
    const pit = classic.camps.find((c) => c.kind === id)!
    const call = order(id, pit)
    assert.deepEqual(think(call), { go: pos(pit) })
    const boss = unit(2, id, 2, pit)
    settle(boss, f)
    boss.x += 3
    const other = unit(3, id === 'tyrant' ? 'overlord' : 'tyrant', 2, pit)
    Object.assign(u, pit)
    f.units.push(other, boss)
    assert.deepEqual(think(call).action, { type: 'attack', target: boss.id })
    f.units = f.units.filter((v) => v !== boss)
    assert.deepEqual(think(call), { move: { x: 0, z: 0 } })
  }
})

test('faraway calls and duel signals leave ordinary decisions unchanged', () => {
  const { f, u, think } = setup()
  Object.assign(u, classic.bases[0])
  for (const id of ['gather', 'retreat', 'tyrant', 'overlord'] as const)
    assert.deepEqual(think(order(id, { x: 56, z: 56 })), think())
  f.mode = 'duel'
  f.units = [u]
  Object.assign(u, { x: 32, z: 15 })
  const bots = new Bots()
  assert.deepEqual(bots.think(f, duel, u, 'normal', order('retreat', u)), bots.think(f, duel, u, 'normal'))
})

test('low health, bad odds and uncovered towers take priority over rallying', () => {
  const { u, f, think } = setup()
  const call = order('gather', { x: 46, z: 46 })
  u.hp = u.stats.hp * 0.3
  assert.deepEqual(think(call).go, classic.bases[0])
  u.hp = u.stats.hp
  f.units.push(player(2, 1, 55, 56), player(3, 1, 56, 57))
  assert.deepEqual(think(call), { go: classic.bases[0] })
  f.units.splice(-2)
  const tower = f.units.find((v) => v.kind === 'tower' && v.team === 1 && v.lane === 'mid' && v.tier === 1)!
  assert.notDeepEqual(think(order('gather', tower)).go, pos(tower))
  u.x = tower.x - 4
  u.z = tower.z
  const escape = think(order('gather', tower)).go
  assert.ok(escape && dist(escape, tower) > dist(u, tower))
})

test('a threatened crystal still triggers an urgent defensive recall', () => {
  const { f, think } = setup()
  f.units.push(unit(2, 'super', 1, { x: 12, z: 97 }))
  for (const id of ['gather', 'retreat', 'tyrant', 'overlord'] as const)
    assert.equal(think(order(id, { x: 56, z: 56 })).action?.type, 'recall')
})

test('visible defenders can make even an automatic boss call unsafe to join', () => {
  const { f, think } = setup()
  const pit = classic.camps.find((c) => c.kind === 'tyrant')!
  f.units.push(unit(2, 'tyrant', 2, pit), player(3, 0, 66, 66), player(4, 1, 77, 77), player(5, 1, 79, 79))
  assert.deepEqual(think().go, pos(pit))
  assert.notDeepEqual(think(order('tyrant', pit)).go, pos(pit))
})
