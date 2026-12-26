import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { AutoDirector, fieldView } from '../src/broadcast/heat.ts'
import { Game } from '../src/sim/game.ts'
import { pos } from '../src/sim/math.ts'
import { unit } from '../src/sim/units.ts'

function fights() {
  const { world: f } = new Game({ mode: 'classic', players: [] })
  f.time = 70
  f.units = [
    unit(1, 'hero', 0, { x: 20, z: 20 }),
    unit(2, 'hero', 1, { x: 24, z: 20 }),
    unit(3, 'hero', 0, { x: 70, z: 70 }),
    unit(4, 'hero', 1, { x: 74, z: 70 }),
  ]
  f.roster = [...f.units]
  return f
}

test('director holds a duel through brief changes, then follows a low-health chase and larger fight', () => {
  const f = fights()
  const auto = new AutoDirector()
  const [blue, red, , prey] = f.roster
  assert.equal(auto.select(f)?.x, 22)
  prey.hp = 90
  f.time += 1
  assert.equal(auto.select(f)?.x, 22)
  f.time += 2
  assert.equal(auto.select(f)?.x, 72)
  prey.hp = prey.stats.hp
  f.time += 4
  blue.lastHitAt = f.time
  assert.equal(auto.select(f)?.x, 72, 'small advantage cannot pull away from an established shot')
  f.units.push(unit(5, 'hero', 1, pos(red)), unit(6, 'hero', 0, pos(blue)))
  assert.equal(auto.select(f)?.x, 22)
})

test('kill follow-through tracks the victor once, with a crystal siege overriding the hold', () => {
  const f = fights()
  const auto = new AutoDirector()
  const [blue, red] = f.roster
  red.hp = 0
  f.events.push({ id: 8, type: 'kill', source: blue.id, target: red.id, team: 0, time: f.time, ...pos(red) })
  assert.equal(auto.select(f)?.x, 22)
  blue.x = 26
  f.time += 1
  assert.equal(auto.select(f)?.x, 25)
  f.time += 1.4
  assert.equal(auto.select(f)?.x, 72)
  const crystal = unit(7, 'crystal', 1, { x: 102, z: 10 })
  crystal.lastHitAt = f.time
  f.units.push(crystal)
  assert.equal(auto.select(f)?.x, 102)
})

test('director prioritizes a contested live pit and active tower sieges', () => {
  for (const kind of ['tyrant', 'overlord'] as const) {
    const f = fights()
    const pit = unit(5, kind, 2, { x: 72, z: 70 })
    f.units.push(pit)
    assert.equal(new AutoDirector().select(f)?.x, 72)
    pit.hp = 0
    assert.equal(new AutoDirector().select(f)?.x, 22)
    const tower = unit(6, 'tower', 1, pos(pit))
    tower.lastHitAt = f.time
    f.units.push(tower)
    assert.equal(new AutoDirector().select(f)?.x, 72)
  }
})

test('fog hides concealed actors, objects, effects and shot endpoints without mutating the full feed', () => {
  const game = new Game({ mode: 'duel', players: [] })
  const f = game.world
  const [blue, red] = f.roster
  Object.assign(blue, { x: 26, z: 15 })
  Object.assign(red, { x: 32, z: 15 })
  red.buffs.stealth = { until: 5, value: 1, source: red.id }
  const mine = { id: 1, ...pos(red), tag: 'trickster-mine', source: red.id, r: 1, start: 0, until: 9 }
  f.zones.push({ ...mine, team: 1, hidden: true }, { ...mine, id: 2, team: 1, tag: 'mist' })
  f.walls.push({ id: 3, side: 1, x: 60, z: 14, r: 1, until: 20 })
  f.shots.push({
    id: 4,
    ...pos(blue),
    source: blue.id,
    target: red.id,
    end: pos(red),
    tag: 'arrow',
    team: 0,
    speed: 2,
  })
  game.event('cast', red, red, { slot: 2 })
  game.event('cast', blue, blue, { slot: 1, to: { x: 61, z: 14 } })
  const copy = structuredClone(f)
  const view = fieldView(game.arena, f, 0)
  assert.deepEqual(
    view.units.map((u) => u.id),
    game.view(0).units.map((u) => u.id),
  )
  assert.deepEqual(
    view.roster.map((u) => u.id),
    [blue.id],
  )
  assert.deepEqual(
    view.zones.map((z) => z.id),
    [2],
  )
  assert.equal(view.walls.length, 0)
  assert.equal(view.shots[0].target, 0)
  assert.deepEqual(view.shots[0].end, pos(blue))
  assert.equal(view.events.length, 1)
  assert.equal(view.events[0].to, undefined)
  assert.equal(new AutoDirector().select(view)?.x, blue.x)
  assert.equal(fieldView(game.arena, f, 1).zones.length, 2)
  assert.deepEqual(fieldView(game.arena, f, 'full'), copy)
  red.buffs.reveal = { until: 4, source: blue.id, value: 1 }
  assert.equal(fieldView(game.arena, f, 0).roster.length, 2)
})

test('changing sides swaps fog for distant camps, projectiles and runes', () => {
  const { arena, world: f } = new Game({ mode: 'classic', players: [] })
  const camp = f.units.find((u) => u.kind === 'boar')!
  const red = f.roster.find((u) => u.team === 1)!
  Object.assign(red, pos(camp))
  Object.assign(
    f.roster.find((u) => u.team === 0)!,
    arena.runes[0],
  )
  f.shots.push({
    id: 11,
    ...pos(red),
    source: red.id,
    target: camp.id,
    end: pos(camp),
    tag: 'arrow',
    team: 1,
    speed: 5,
  })
  const blueView = fieldView(arena, f, 0)
  const redView = fieldView(arena, f, 1)
  assert.equal(blueView.units.includes(camp), false)
  assert.equal(redView.units.includes(camp), true)
  assert.equal(blueView.shots.length, 0)
  assert.equal(redView.shots.length, 1)
  assert.equal(blueView.runes[0], f.runes[0])
  assert.equal(redView.runes[0], Infinity)
})
