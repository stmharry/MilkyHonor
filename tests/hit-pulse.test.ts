import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Game } from '../src/sim/game.ts'
import type { Frame, GameEvent } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { HitPulse } from '../src/view/hit-pulse.ts'

function fixture() {
  const pulse = new HitPulse()
  const me = unit(1, 'hero', 0, { x: 5, z: 5 })
  const enemy = unit(2, 'hero', 1, { x: 6, z: 5 })
  const ally = unit(3, 'hero', 0, { x: 4, z: 5 })
  const minion = unit(4, 'melee', 1, { x: 7, z: 5 })
  const frame: Frame = {
    mode: 'classic', tick: 200, time: 10, winner: null, units: [me, enemy, ally, minion],
    roster: [me, enemy, ally], events: [], shots: [], zones: [], walls: [],
    kills: [0, 0], runes: [], vanguard: [0, 0], tyrant: [0, 0],
  }
  const draw = (dt = 1 / 60, enabled = true) => pulse.update(frame, me, dt, enabled)
  function advance(ticks = 1) {
    frame.tick += ticks
    frame.time = frame.tick / 20
  }
  function emit(fields: Partial<GameEvent>) {
    frame.events.push({
      id: frame.events.length + 1, type: 'hit', time: frame.time, team: me.team,
      source: me.id, target: enemy.id, x: enemy.x, z: enemy.z, amount: 42, ...fields,
    })
  }
  return { frame, me, enemy, ally, minion, draw, advance, emit }
}

test('only actual ultimate damage carries its slot through the player view, with kill taking precedence', () => {
  const g = new Game({ mode: 'duel', players: [
    { team: 0, lane: 'mid', hero: 'frog', name: 'A', spell: 'flash' },
    { team: 1, lane: 'mid', hero: 'fish', name: 'B', spell: 'heal' },
  ] })
  const [me, foe] = g.world.roster
  Object.assign(me, { x: 28, z: 15, lastSlot: 2 })
  Object.assign(foe, { x: 30, z: 15 })
  g.world.time = 10
  const pulse = new HitPulse()
  const draw = () => pulse.update(g.view(0), me, 1/60, true)
  assert.equal(draw(), 0)
  g.combat.damage(me, foe, 10, { skill: true }, 0)
  g.combat.damage(me, foe, 10)
  assert.equal(draw(), 0)
  g.combat.damage(me, foe, 10, { skill: true }, 2)
  assert.equal(draw(), 0.75)
  g.combat.damage(me, foe, 20000, { skill: true }, 2)
  assert.equal(draw(), 1)
})

test('a confirmed critical or ultimate hit punches immediately and eases out on repeated draws', () => {
  for (const hit of [{ crit: true }, { slot: 2 }] as const) {
    const { draw, emit, advance } = fixture()
    draw()
    // An immediate local action may land on the same tick as the previous draw.
    emit(hit)
    const peak = draw()
    assert.ok(peak > 0 && peak <= 1)
    const mid = draw(0.07)
    assert.ok(mid > 0 && mid < peak)
    assert.equal(draw(0.07), 0)
    advance()
    assert.equal(draw(), 0)
  }
})

test('casts, predictions, ordinary hits after an ultimate and other players cannot trigger a pulse', () => {
  const { draw, emit, me, ally, enemy } = fixture()
  draw()
  me.lastSlot = 2
  emit({ type: 'cast', slot: 2 })
  emit({ type: 'effect', slot: 2 })
  emit({ type: 'attack', crit: true })
  emit({})
  emit({ slot: 1 })
  emit({ source: ally.id, crit: true })
  emit({ source: enemy.id, team: enemy.team, target: me.id, slot: 2 })
  emit({ target: ally.id, crit: true })
  assert.equal(draw(), 0)
  emit({ id: -1, crit: true })
  assert.equal(draw(), 0)
})

test('bursts share one release across ticks, with a visible champion kill taking priority', () => {
  const { draw, emit, advance, enemy, minion } = fixture()
  draw()
  emit({ type: 'kill', target: minion.id })
  assert.equal(draw(), 0)
  emit({ crit: true })
  emit({ slot: 2 })
  emit({ slot: 2 })
  const peak = draw()
  assert.ok(peak > 0 && peak < 1)
  advance()
  emit({ slot: 2 })
  assert.ok(draw(0.05) < peak)
  advance(2)
  emit({ slot: 2 })
  assert.equal(draw(0.1), 0)
  enemy.hp = 0
  emit({ type: 'kill' })
  assert.equal(draw(), 1)
})

test('an assist requires both a new local credit and a fresh visible allied takedown', () => {
  const { draw, emit, advance, me, ally } = fixture()
  const kill = { type: 'kill', source: ally.id } as const
  draw()
  emit(kill)
  assert.equal(draw(), 0)
  advance()
  me.score.assists++
  assert.equal(draw(), 0)
  advance()
  emit(kill)
  assert.equal(draw(), 0)
  advance()
  me.score.assists++
  emit(kill)
  assert.equal(draw(), 1)
})

test('an ambiguous assist in a batch of visible and hidden kills stays quiet', () => {
  for (const credits of [1, 2]) {
    const { draw, emit, frame, me, ally } = fixture()
    frame.roster.push(unit(5, 'hero', 1, { x: -1, z: -1 }))
    draw()
    me.score.assists += credits
    emit({ type: 'kill', source: ally.id, target: 5, x: -1, z: -1 })
    emit({ type: 'kill', source: ally.id })
    assert.equal(draw(), credits === 2 ? 1 : 0)
  }
})

test('hidden targets, redacted events and late reveals never pulse', () => {
  const { draw, emit, frame, enemy, ally, me, advance } = fixture()
  draw()
  emit({ crit: true, target: 0 })
  emit({ type: 'kill', x: -1, z: -1 })
  assert.equal(draw(), 0)
  frame.units.splice(frame.units.indexOf(enemy), 1)
  emit({ slot: 2 })
  emit({ type: 'kill' })
  me.score.assists++
  emit({ type: 'kill', source: ally.id })
  assert.equal(draw(), 0)
  advance(2)
  frame.units.push(enemy)
  assert.equal(draw(), 0)
  emit({ crit: true, time: frame.time - 0.05 })
  assert.equal(draw(), 0)
})

test('seed history, warmup, suspension, reconnect and stale snapshots remain quiet', () => {
  const { draw, emit, frame, advance } = fixture()
  emit({ crit: true })
  assert.equal(draw(), 0)
  advance()
  emit({ slot: 2 })
  assert.equal(draw(0), 0)
  assert.equal(draw(), 0)
  advance()
  emit({ crit: true })
  assert.ok(draw() > 0)
  emit({ type: 'kill' })
  assert.equal(draw(0.01, false), 0)
  assert.equal(draw(), 0)
  advance()
  emit({ type: 'kill' })
  assert.equal(draw(), 0)
  advance(40)
  emit({ crit: true })
  assert.equal(draw(), 0)
  advance()
  emit({ crit: true, time: frame.time - 1 })
  emit({ crit: true, time: frame.time + 1 })
  assert.equal(draw(), 0)
  advance()
  emit({ crit: true })
  assert.ok(draw() > 0)
})

test('warmup IDs cannot mask real hits, and replaying a packet cannot repeat one', () => {
  const { draw, emit, frame, advance } = fixture()
  advance(-200)
  emit({ id: 999, crit: true })
  assert.equal(draw(0), 0)
  frame.events.length = 0
  advance(200)
  draw()
  advance()
  emit({ crit: true })
  assert.ok(draw() > 0)
  const hit = frame.events.pop()!
  advance(-1)
  assert.equal(draw(), 0)
  advance()
  frame.events.push(hit)
  assert.equal(draw(), 0)
})

test('death and either winner immediately clear the envelope and consume the log', () => {
  for (const winner of [null, 0, 1] as const) {
    const { draw, emit, frame, me } = fixture()
    draw()
    emit({ crit: true })
    assert.ok(draw() > 0)
    if (winner === null) me.hp = 0
    frame.winner = winner
    emit({ type: 'kill' })
    assert.equal(draw(), 0)
    me.hp = 100
    frame.winner = null
    assert.equal(draw(), 0)
  }
})
