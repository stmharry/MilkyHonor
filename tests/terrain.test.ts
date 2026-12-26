import assert from 'node:assert/strict'
import test from 'node:test'
import { OnlineSession } from '../src/net/session.ts'
import { Game } from '../src/sim/game.ts'
import { openingGate } from '../src/sim/rules.ts'
import { arenas, clear, constrain, waypoint } from '../src/sim/maps.ts'
import { add, dir, dist, dot, sub, toward } from '../src/sim/math.ts'
import { HERO_IDS, type Arena, type Vec } from '../src/sim/types.ts'
import { addPlayer, STEP } from '../src/sim/units.ts'

function roster(a: Arena) {
  return HERO_IDS.map((hero, id) =>
    addPlayer(id + 1, { hero, name: hero, lane: 'mid', team: 0, spell: 'flash' }, a),
  )
}

// Both intersections of each pair of radius-expanded rock circles.
// Skip buried points, which a valid walk can never enter.
function* seams(a: Arena, radius: number) {
  for (const [i, c] of a.rocks.entries())
    for (const b of a.rocks.slice(0, i)) {
      const d = dist(c, b)
      if (d >= c.r + b.r || d <= Math.abs(c.r - b.r)) continue
      const axis = dir(c, b),
        across = { x: -axis.z, z: axis.x }
      const leg = ((c.r + radius) ** 2 - (b.r + radius) ** 2 + d * d) / (2 * d)
      const high = Math.sqrt((c.r + radius) ** 2 - leg * leg)
      const middle = add(c, axis, leg)
      for (const side of [1, -1]) {
        const start = add(middle, across, side * high)
        if (clear(a, start, start, radius)) yield { start, axis, inward: dir(start, middle), b, c }
      }
    }
}

for (const a of Object.values(arenas)) {
  const heroes = roster(a)
  const radius = Math.max(...heroes.map((hero) => hero.r))
  const stride = heroes[0].stats.speed * STEP

  test(a.mode + ' rock pairs and edges leave a passage or visibly overlap', () => {
    const minimum = Math.max(2.8, 2.6 * radius)
    for (const [i, c] of a.rocks.entries()) {
      const gaps = [c.x - c.r, c.z - c.r, a.width - c.x - c.r, a.height - c.z - c.r]
      for (const b of a.rocks.slice(0, i)) gaps.push(dist(c, b) - c.r - b.r)
      for (const [j, gap] of gaps.entries()) {
        const other = j < 4 ? ['west', 'north', 'east', 'south'][j] : 'rock ' + (j - 4)
        assert(gap <= -0.3 + 1e-8 || gap >= minimum - 1e-8, 'rock ' + i + ' to ' + other + ' gap ' + gap)
      }
    }
  })

  // Drive from the actual contact of the two radius-expanded circles.
  // Sampling both sides catches flips of the outer tangent on mirrored maps.
  test(a.mode + ' a held diagonal clears every reachable rock seam in both directions', () => {
    const contacts = [...seams(a, radius)]
    assert(contacts.length > 0)
    for (const { start, axis, inward } of contacts) {
      for (const sign of [1, -1]) {
        const stick = add(inward, axis, sign)
        const wish = dir({ x: 0, z: 0 }, stick)
        let p = start
        for (let i = 0; i < 24 && sign * dot(sub(p, start), axis) < 1.35; i++) {
          const q = constrain(a, p, add(p, wish, stride), radius)
          const step = dist(p, q)
          assert(clear(a, q, q, radius) && step <= stride + 1e-7, 'invalid swept movement')
          assert(sign * dot(sub(q, p), axis) > stride * 0.08, 'stalled at ' + JSON.stringify(p))
          p = q
        }
        assert(sign * dot(sub(p, start), axis) >= 1.35)
      }
    }
  })

  test(a.mode + ' simultaneous contact never traps a stick aimed into both rocks', () => {
    for (const { start, b, c } of seams(a, radius)) {
      for (let i = 0; i < 32; i++) {
        const t = (i * Math.PI) / 16
        const wish = { x: Math.cos(t), z: Math.sin(t) }
        if (dot(sub(start, c), wish) >= 0 || dot(sub(start, b), wish) >= 0) continue
        let p = start
        for (let tick = 0; tick < 22 && dist(p, start) < 1.2; tick++) {
          const q = constrain(a, p, add(p, wish, stride), radius)
          assert(clear(a, q, q, radius) && dist(p, q) <= stride + 1e-7)
          p = q
        }
        assert(dist(p, start) > 0.8, 'pin or oscillation at ' + JSON.stringify(start) + ' heading ' + i)
      }
    }
  })
}

test('a broad straight path crosses the blue crescent and all three reflections', () => {
  const a = arenas.classic,
    radius = Math.max(...roster(a).map((hero) => hero.r))
  const mirror = (p: Vec) => ({ x: p.z, z: p.x })
  const turn = (p: Vec) => ({ x: a.width - p.x, z: a.height - p.z })
  const id = (p: Vec) => p
  for (const map of [id, mirror, turn, (p: Vec) => turn(mirror(p))]) {
    const nearest = (x: number, z: number) => {
      const anchor = map({ x, z })
      return a.rocks.reduce((p, b) => (dist(anchor, p) < dist(anchor, b) ? p : b))
    }
    const south = nearest(29, 46),
      north = nearest(32, 41),
      west = nearest(28, 38)
    assert(dist(south, north) - south.r - north.r >= 3.4)
    assert(dist(north, west) - north.r - west.r <= -0.5)
    for (const offset of [-0.95, 0, 0.95])
      for (const sign of [-1, 1]) {
        const line = (x: number) => map({ x, z: 43.8 + offset + 0.28 * (x - 30) })
        const start = line(30 - sign * 9),
          goal = line(30 + sign * 9)
        assert(clear(a, start, goal, radius))
        assert.deepEqual(waypoint(a, start, goal, radius), goal)
        let p = start
        for (let i = 0; i < 100 && dist(p, goal) > 0.001; i++) {
          const target = toward(p, goal, 0.25)
          p = constrain(a, p, target, radius)
          assert.deepEqual(p, target)
        }
        assert(dist(p, goal) < 0.001)
      }
  }
})

test('running along any sealed border rounds the rock, even when leaning toward the edge', () => {
  const a = arenas.classic,
    r = Math.max(...roster(a).map((hero) => hero.r))
  let contacts = 0
  for (const c of a.rocks)
    for (const axis of ['x', 'z'] as const) {
      const width = axis === 'x' ? a.width : a.height,
        other = axis === 'x' ? 'z' : 'x'
      const side = c[axis] < c.r ? 1 : c[axis] > width - c.r ? -1 : 0
      if (!side) continue
      contacts++
      for (const sign of [-1, 1])
        for (const lean of [0, -0.55]) {
          let p: Vec = { x: 0, z: 0 }
          p[axis] = side === 1 ? r : width - r
          p[other] = c[other] - sign * (c.r + r + 1)
          assert(clear(a, p, p, r))
          const wish = { x: 0, z: 0 }
          wish[axis] = lean * side
          wish[other] = sign * Math.sqrt(1 - lean * lean)
          for (let i = 0; i < 130 && sign * (p[other] - c[other]) < c.r + r + 0.4; i++) {
            const q = constrain(a, p, add(p, wish, 0.28), r)
            assert(clear(a, q, q, r) && dist(p, q) > 0.01 && dist(p, q) <= 0.280001)
            p = q
          }
          assert(sign * (p[other] - c[other]) >= c.r + r + 0.4)
        }
    }
  assert.equal(contacts, 12)
})

test('authoritative and predicted stick movement agree through a rock join and both directions of the river path', () => {
  const a = arenas.classic
  const left = { x: 21, z: 41.28 },
    right = { x: 39, z: 46.32 }
  const r = roster(a)[0].r
  const seam = [...seams(a, r)].find(
    ({ start }) => start.x > 28 && start.x < 34 && start.z > 43 && start.z < 52,
  )!
  assert(seam)
  const cases = [
    { from: left, move: dir(left, right), steps: 64 },
    { from: right, move: dir(right, left), steps: 64 },
    { from: seam.start, move: dir({ x: 0, z: 0 }, add(seam.inward, seam.axis)), steps: 9 },
  ]
  for (const { from, move, steps } of cases) {
    const g = new Game({
      mode: 'classic',
      seed: 318,
      players: [{ team: 0, name: 'Walker', hero: 'frog', lane: 'mid', spell: 'flash' }],
    })
    while (g.world.time < openingGate('classic')) g.step()
    const hero = g.world.roster.find((h) => !h.bot)!
    Object.assign(hero, from)
    const snapshot = () => structuredClone(g.view(0))
    const client = new OnlineSession(
      hero.id,
      snapshot(),
      (cmd) => g.input(hero.id, cmd),
      () => {},
    )
    client.input({ move })
    for (let i = 0; i < steps; i++) {
      const old = { x: hero.x, z: hero.z }
      g.step()
      client.advance(STEP)
      const predicted = client.frame.roster.find((u) => u.id === hero.id)!
      assert(clear(a, hero, hero, r))
      assert(dist(hero, old) > 0.02)
      assert(
        dist(hero, predicted) < 0.001,
        'prediction drifted on step ' + i + ' by ' + dist(hero, predicted),
      )
      client.receive(snapshot(), 1)
    }
    assert(dist(hero, from) > steps * 0.13)
  }
})
