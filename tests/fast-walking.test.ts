import assert from 'node:assert/strict'
import test from 'node:test'
import { OnlineSession } from '../src/net/session.ts'
import { Game, STEP } from '../src/sim/game.ts'
import { clear, waypoint } from '../src/sim/maps.ts'
import { dist, pos } from '../src/sim/math.ts'
import { moveSpeed } from '../src/sim/motion.ts'
import { openingGate } from '../src/sim/rules.ts'
import type { Input, Vec, Wall } from '../src/sim/types.ts'
import { refresh } from '../src/sim/units.ts'

const east = { x: 1, z: 0 }
const wall: Wall = { x: 31, z: 15, r: 1.2, side: 0, id: 305, until: 100 }
const runner = { team: 0, name: 'Runner', hero: 'frog', lane: 'mid', spell: 'flash' } as const

function afterGate(mode: 'duel' | 'aram') {
  const game = new Game({ mode, players: [runner, { ...runner, team: 1 }] })
  game.world.time = openingGate(mode)
  game.world.tick = Math.round(game.world.time / STEP)
  return game
}

function watch(game: Game) {
  const hero = game.world.roster[0]
  const snapshot = () => structuredClone(game.view(0))
  const client = new OnlineSession(
    hero.id,
    snapshot(),
    (cmd) => game.input(hero.id, cmd),
    () => {},
  )
  return { client, snapshot, me: () => client.frame.roster[0] }
}

function traverse(speed: number, start: Vec, input: Input, obstacle?: Wall) {
  const g = afterGate('duel')
  const hero = g.world.roster[0]
  Object.assign(hero, start)
  hero.stats.speed = speed
  if (obstacle) g.world.walls.push({ ...obstacle })
  const { client, snapshot, me } = watch(g)
  const goal = input.go
  if (goal) assert(!clear(g.arena, hero, goal, hero.r, g.world.walls))
  client.input(input)

  for (let i = 0; i < 30; i++) {
    const from = pos(hero)
    g.step()
    for (const dt of [0.016, 0.016, 0.016, 0.002]) {
      const before = pos(me())
      client.advance(dt)
      assert(clear(g.arena, me(), me(), hero.r, g.world.walls))
      assert(me().x >= before.x - 1e-8, 'no backstep while sliding or turning')
    }
    assert.deepEqual(pos(me()), pos(hero), 'paint slices agree exactly with tick ' + i)
    assert(dist(from, hero) <= speed * STEP + 1e-7)
    client.receive(snapshot(), 1)
    if (goal) {
      if (dist(hero, goal) < 0.16) break
      assert(dist(from, hero) > speed * STEP * 0.9, 'corner consumed the stride')
    } else if (hero.x > start.x + 8) break
  }
  if (goal) {
    assert(dist(hero, goal) < 0.16)
  } else {
    assert(hero.x > start.x + 8)
    assert(Math.abs(hero.z - start.z) > 1, 'took the slide around the obstacle')
  }
  client.dispose()
}

for (const speed of [12, 18, 25]) {
  test(speed + ' m/s stick follows a pillar and a temporary wall across paint boundaries', () => {
    traverse(speed, { x: 14, z: 6.75 }, { move: east })
    traverse(speed, { x: 29, z: 14.5 }, { move: east }, wall)
  })
  test(speed + ' m/s clicks spend the rest of a tick beyond each reached corner', () => {
    const g = afterGate('duel')
    const hero = g.world.roster[0]
    const go = { x: 23, z: 6 }
    Object.assign(hero, { x: 18.75, z: 8.75 })
    hero.stats.speed = speed
    const corner = waypoint(g.arena, hero, go, hero.r)
    const firstLeg = dist(hero, corner)
    assert(firstLeg > 0 && firstLeg < speed * STEP)
    const { client, me } = watch(g)
    client.input({ go })
    g.step()
    client.advance(0.016)
    client.advance(STEP - 0.016)
    assert(Math.abs(firstLeg + dist(corner, hero) - speed * STEP) < 1e-7)
    assert.deepEqual(pos(me()), pos(hero))
    client.dispose()

    traverse(speed, { x: 14, z: 6 }, { go })
    traverse(speed, { x: 23, z: 15 }, { go: { x: 39, z: 15 } }, wall)
  })
}

test('a stacked ARAM build takes full stick strides above 20 m/s, including the tick haste expires', () => {
  const game = afterGate('aram')
  const hero = game.world.roster[0]
  Object.assign(hero, { x: 24, z: 16 })
  hero.augments = ['withHaste', 'tapDancer', 'micro', 'drift']
  hero.augmentStacks = { tapDancer: 16 }
  hero.state.tapDancerUntil = game.world.time + 5
  hero.hats = 22
  hero.items = ['sprint']
  hero.buffs.haste = { source: hero.id, until: game.world.time + 0.2, value: 0.7 }
  hero.buffs.sprint = { source: hero.id, until: game.world.time + 1, value: 1 }
  refresh(hero)
  const { client, me } = watch(game)
  assert(moveSpeed(hero, game.world.time) > 20)
  client.input({ move: east })
  for (let i = 0; i < 6; i++) {
    const start = hero.x
    game.step()
    for (let j = 0; j < 3; j++) client.advance(STEP / 3)
    assert.equal(hero.x, start + moveSpeed(hero, game.world.time) * STEP)
    assert.deepEqual(pos(me()), pos(hero))
  }
  client.dispose()
})

test('replaying a delayed click restores the corner current at each snapshot', () => {
  for (const speed of [12, 18, 25]) {
    const g = afterGate('duel')
    const hero = g.world.roster[0]
    Object.assign(hero, { x: 14, z: 6 })
    hero.stats.speed = speed
    const { client, me, snapshot } = watch(g)
    client.input({ go: { x: 23, z: 6 } })
    const burst = []
    for (let i = 0; i < 6; i++) {
      client.advance(STEP)
      g.step()
      burst.push(snapshot())
    }
    for (const frame of burst) {
      client.receive(frame, 1)
      assert.deepEqual(pos(me()), pos(hero))
      assert.deepEqual(client['predicted'], pos(hero))
    }
    client.dispose()
  }
})

test('a buff ending exactly on a host tick applies to the same strides at every frame rate', () => {
  for (const tick of [63, 80, 208, 12225]) {
    const game = afterGate('duel')
    const hero = game.world.roster[0]
    game.world.tick = tick
    game.world.time = tick / 20
    Object.assign(hero, { x: 14, z: 15 })
    hero.stats.speed = 15
    hero.buffs.haste = { source: hero.id, until: (tick + 3) / 20, value: 0.5 }
    const { client, me } = watch(game)
    client.input({ move: east })
    for (let i = 0; i < 5; i++) {
      game.step()
      for (let j = 0; j < 3; j++) client.advance(STEP / 3)
      assert.deepEqual(pos(me()), pos(hero), 'expiry at tick ' + (tick + 3))
    }
    client.dispose()
  }
})
