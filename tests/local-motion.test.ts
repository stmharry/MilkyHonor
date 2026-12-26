import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Game, LocalSession, STEP } from '../src/sim/game.ts'
import { dist, pos } from '../src/sim/math.ts'
import { openingGate } from '../src/sim/rules.ts'
import type { Mode, Options, PickConfig, Unit } from '../src/sim/types.ts'

const human: PickConfig = { hero: 'frog', lane: 'mid', spell: 'flash', team: 0, name: 'Local' }
const duel: Options = { mode: 'duel', players: [human, { ...human, team: 1 }] }
const walk = { move: { x: 1, z: 0 } }
const me = (s: LocalSession) => s.frame.roster.find((u) => u.id === s.id)!
const shown = (s: LocalSession, id: number) => s.frame.units.find((u) => u.id === id)!

function afterOpening(options: Options) {
  const s = new LocalSession(options)
  for (let i = 0; i < openingGate(options.mode) / STEP; i++) s.advance(STEP)
  return s
}

function sample(s: LocalSession, u: Unit) {
  const out = { x: NaN, y: 17, z: NaN }
  const callback = s.sampleRemote
  assert(callback(u, out))
  assert.equal(out.y, 17)
  assert.deepEqual(pos(out), pos(u))
  return pos(out)
}

for (const mode of ['duel', 'classic'] satisfies Mode[]) {
  for (const hz of [60, 120]) {
    test(`${mode} at ${hz} Hz moves the camera and player each paint and keeps the 20 Hz simulation exact`, () => {
      const options = { mode, players: [human], seed: 483 }
      const s = afterOpening(options)
      const g = new Game(options)
      const startTick = openingGate(mode) / STEP
      for (let i = 0; i < startTick; i++) g.step()
      const player = s.game.get(s.id)!
      const start = pos(player)
      const speed = player.stats.speed
      const draws = hz / 20
      s.input(walk)
      g.input(g.players[0], walk)
      let last = start
      for (let i = 1; i <= hz; i++) {
        const before = s.frame
        s.advance(1 / hz)
        if (i % draws === 0) g.step()
        else assert.equal(s.frame, before)
        assert.equal(s.frame.tick, startTick + Math.floor(i / draws))
        assert.equal(s.frame.time, g.world.time)
        assert.equal(me(s), shown(s, s.id))
        assert.notEqual(me(s), player)
        const p = sample(s, me(s))
        assert(p.x <= player.x + 1e-9)
        if (i >= draws) assert(Math.abs(dist(last, p) - speed / hz) < 1e-9)
        assert.deepEqual(pos(player), pos(g.world.roster[0]))
        last = p
      }
      assert.deepEqual(s.game.world, g.world)
    })
  }
}

test('a drifting render clock does not repeatedly stall and double the next stride', () => {
  const s = afterOpening(duel)
  s.input(walk)
  const stride = me(s).stats.speed / 59
  for (let i = 1; i <= 118; i++) {
    const x = me(s).x
    s.advance(1 / 59)
    if (i < 3) continue
    const dx = me(s).x - x
    assert(dx > stride * 0.9 && dx < stride * 1.1)
  }
  assert.equal(s.frame.tick, openingGate(duel.mode) / STEP + 40)
})

test('allies and newly spawned minions share smooth positions without changing the game view', () => {
  const s = new LocalSession({ mode: 'classic', players: [human, { ...human, lane: 'farm' }] })
  const ally = s.game.world.roster[1]
  s.advance(1)
  assert.equal(s.frame.tick, 5)
  const waveTick = (openingGate(s.frame.mode) + 1) / STEP
  for (let i = 5; i < waveTick - 1; i++) s.advance(STEP)
  s.game.input(ally.id, { move: { x: 0, z: -1 } })
  for (let i = 0; i < 6; i++) s.advance(1 / 120)
  const minion = s.game.world.units.find((u) => u.kind === 'melee' && u.team === 0)!
  assert.deepEqual(sample(s, shown(s, minion.id)), pos(minion))
  const units = [ally, minion]
  const start = units.map(pos)
  for (let i = 0; i < 6; i++) s.advance(1 / 120)
  const raw = s.game.view(0)
  const snapshot = structuredClone(raw)
  const first = units.map((u) => sample(s, shown(s, u.id)))
  s.advance(1 / 120)
  assert.deepEqual(raw, snapshot)
  assert.equal(s.frame.roster[1], shown(s, ally.id))
  units.forEach((u, i) => {
    const next = sample(s, shown(s, u.id))
    assert(dist(start[i], first[i]) > 0)
    assert(dist(start[i], next) > dist(start[i], first[i]))
    assert(dist(start[i], next) < dist(start[i], u))
  })
})

test('fog, death and respawn discard previous samples even for short displacements', () => {
  const s = afterOpening(duel)
  const [a, b] = s.game.world.roster
  Object.assign(a, { x: 32, z: 15 })
  Object.assign(b, { x: 32, z: 20 })
  const tick = () => {
    for (let i = 0; i < 3; i++) s.advance(1 / 60)
  }
  s.game.combat.apply(a, b, 'reveal', 0.15)
  tick()
  const prior = shown(s, b.id)
  s.game.input(b.id, walk)
  tick()
  const moving = sample(s, shown(s, b.id))
  assert(moving.x > prior.x && moving.x < b.x)
  tick()
  assert.equal(shown(s, b.id), undefined)
  assert.deepEqual(pos(s.frame.roster[1]), { x: -1, z: -1 })
  const out = { x: 3, z: 4 }
  assert(!s.sampleRemote(prior, out))
  assert(!s.sampleRemote(s.frame.roster[1], out))
  assert.deepEqual(out, { x: 3, z: 4 })
  s.game.combat.apply(a, b, 'reveal', 1)
  tick()
  assert.deepEqual(sample(s, shown(s, b.id)), pos(b))
  s.game.down(a, b)
  tick()
  assert(!s.sampleRemote(me(s), out))
  a.deadUntil = s.frame.time + STEP / 2
  tick()
  assert.deepEqual(sample(s, me(s)), a.spawn)
})

test('actions between ticks publish stats and casts immediately, and flash resets the segment', () => {
  const s = new LocalSession(duel)
  s.input(walk)
  for (let i = 0; i < 3; i++) s.advance(1 / 60)
  const a = s.game.get(s.id)!
  const p = pos(me(s))
  assert(p.x < a.x)
  const ad = a.stats.ad
  s.input({ action: { type: 'buy', item: 'knife' } })
  assert.deepEqual(me(s).items, ['knife'])
  assert.equal(me(s).gold, 150)
  assert.equal(me(s).stats.ad, ad + 12)
  assert.deepEqual(pos(me(s)), p)
  s.input({ action: { type: 'skill', slot: 0 } })
  assert(me(s).cd[0] > 0 && me(s).mp < me(s).stats.mp)
  assert(s.frame.events.some((e) => e.type === 'cast'))
  assert.deepEqual(pos(me(s)), p)
  s.input({ action: { type: 'spell', aim: { x: 15, z: 15 } } })
  assert(me(s).spellCd > 0)
  assert(dist(p, a) > 4)
  assert.deepEqual(sample(s, me(s)), pos(a))
  s.advance(1 / 60)
  assert.deepEqual(pos(me(s)), pos(a))
  s.input({ action: { type: 'recall' } })
  assert(me(s).recallUntil > s.frame.time)
  s.input(walk)
  assert.equal(me(s).recallUntil, 0)
  assert.equal(s.frame.tick, 1)
})

test('short flashes and a recall near the fountain snap even within normal dash range', () => {
  const s = afterOpening(duel)
  const [a, b] = s.game.world.roster
  a.x += 1
  Object.assign(b, { x: 12, z: 15 })
  s.advance(STEP)
  s.input({ action: { type: 'recall' } })
  s.game.input(b.id, { action: { type: 'spell', aim: { x: 11, z: 15 } } })
  for (let i = 0; i < 3; i++) s.advance(1 / 60)
  assert.equal(sample(s, shown(s, b.id)).x, 11)
  for (let i = 0; i < 68; i++) s.advance(STEP)
  assert.equal(me(s).x, a.spawn.x + 1)
  for (let i = 0; i < 3; i++) s.advance(1 / 60)
  assert.deepEqual(sample(s, me(s)), a.spawn)
})

test('a remote blink snaps and pause, finish and disposal cannot advance a stale segment', () => {
  const s = afterOpening(duel)
  const [a, b] = s.game.world.roster
  Object.assign(a, { x: 25, z: 15 })
  Object.assign(b, { x: 33, z: 15 })
  s.advance(STEP)
  s.game.input(b.id, { action: { type: 'spell', aim: pos(a) } })
  s.input(walk)
  for (let i = 0; i < 6; i++) s.advance(1 / 120)
  assert.deepEqual(sample(s, shown(s, b.id)), pos(b))
  const paused = structuredClone(s.frame)
  for (const dt of [0, NaN, -1, Infinity]) s.advance(dt)
  assert.deepEqual(s.frame, paused)
  s.advance(1 / 120)
  assert(me(s).x > paused.roster[0].x)
  s.game.down(
    s.game.world.units.find((u) => u.kind === 'crystal' && u.team === 1)!,
    a,
  )
  s.advance(1 / 120)
  assert.equal(s.frame.winner, 0)
  assert.deepEqual(s.frame, s.game.view(0))
  const final = structuredClone(s.frame)
  s.advance(0.2)
  assert.deepEqual(s.frame, final)

  const active = new LocalSession(duel)
  active.input(walk)
  for (let i = 0; i < 4; i++) active.advance(1 / 60)
  const frozen = structuredClone(active.frame)
  active.dispose()
  active.input({ action: { type: 'spell' } })
  active.advance(0.2)
  assert.deepEqual(active.frame, frozen)
  assert(!active.sampleRemote(me(active), { x: 0, z: 0 }))
})
