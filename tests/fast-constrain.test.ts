import assert from 'node:assert/strict'
import test from 'node:test'
import { arenas, clear, constrain } from '../src/sim/maps.ts'
import { add, dist, norm } from '../src/sim/math.ts'
import type { Arena, Vec, Wall } from '../src/sim/types.ts'

const { duel, classic } = arenas
const tick = 0.05
const radius = 0.65
const thin: Wall = { id: 1, side: 0, until: 10, x: 32, z: 15, r: 0.025 }
const pillar = { ...duel, rocks: [{ x: 32, z: 15, r: thin.r }] }
const speeds = [12, 18, 25, 40]

test('fast unobstructed walking preserves the exact target', () => {
  const start = { x: 24, z: 15 }
  for (const speed of speeds) {
    const target = add(start, { x: 0.8, z: -0.6 }, speed * tick)
    assert.deepEqual(constrain(duel, start, target, radius, [thin]), target)
  }
})

test('a full stride cannot cross a thin temporary wall or pillar between two clear endpoints', () => {
  const obstacles: [Arena, Wall[]][] = [[duel, [thin]], [pillar, []]]
  for (const speed of speeds) {
    const half = speed * tick / 2
    const r = half > radius + thin.r ? radius : 0.2
    const start = { x: thin.x - half, z: thin.z }
    const target = { x: thin.x + half, z: thin.z }
    for (const [arena, walls] of obstacles) {
      assert(clear(arena, start, start, r, walls))
      assert(clear(arena, target, target, r, walls))
      const hit = constrain(arena, start, target, r, walls)
      assert(dist(hit, { x: thin.x - thin.r - r, z: thin.z }) < 1e-7)
    }
  }
})

test('a stride exactly three quarters of the radius keeps a single tangent projection', () => {
  const start = { x: 31, z: 15.75 }
  const wall = { ...thin, r: 0.75 }
  const slide = constrain(duel, start, { x: 31.375, z: 15.75 }, 0.5, [wall])
  // The contact normal is (-0.8, 0.6), so the tangent is (0.6, 0.8).
  assert(dist(slide, add(start, { x: 0.6, z: 0.8 }, 0.375 * 0.6)) < 1e-7)
})

test('blinks resolve only the landing and a zero-radius sweep keeps its single slide', () => {
  const start = { x: 30, z: 15 }
  const target = { x: 34, z: 15 }
  assert.deepEqual(constrain(duel, start, target, radius, [thin], true), target)
  const landing = constrain(duel, start, { x: 32.1, z: 15 }, radius, [thin], true)
  assert(landing.x > thin.x && clear(duel, landing, landing, radius, [thin]))
  const wall = { ...thin, r: 0.5 }
  const slide = constrain(duel, { x: 31.5, z: 15 }, { x: 32.5, z: 16 }, 0, [wall])
  assert.deepEqual(slide, { x: 31.5, z: 16 })
})

// Replay the same stick from each contact, without steering back towards
// the original destination or spending the blocked distance a second time.
function checkSlide(arena: Arena, start: Vec, wish: Vec, speed: number, walls: Wall[] = []) {
  const stride = speed * tick
  const count = Math.ceil(stride / (radius * 0.75))
  assert(clear(arena, start, start, radius, walls))
  let p = start
  for (let i = 0; i < count; i++) {
    p = constrain(arena, p, add(p, wish, stride / count), radius, walls)
    assert(clear(arena, p, p, radius, walls))
  }
  const actual = constrain(arena, start, add(start, wish, stride), radius, walls)
  assert(clear(arena, actual, actual, radius, walls))
  assert(dist(actual, p) < 1e-7, `${speed} m/s from ${JSON.stringify(start)}`)
  assert(dist(actual, start) <= stride + 1e-7)
  return actual
}

test('fast oblique slides follow a pillar, a cast wall, a Duel ridge and the Classic border', () => {
  const wall = [-2, -1, 0, 1, 2].map((i) => ({ ...thin, id: i + 3, r: 0.52, z: 15 + i * 0.85 }))
  for (const speed of speeds) {
    const side = { x: thin.x - thin.r - radius, z: thin.z }
    assert(checkSlide(pillar, side, { x: 0.8, z: 0.6 }, speed).z > side.z)
    const face = { x: thin.x - 0.52 - radius, z: thin.z }
    const along = checkSlide(duel, face, { x: 0.6, z: 0.8 }, speed, wall)
    assert(along.z > face.z && along.x < thin.x)
    const seam = { x: 14.63, z: 21.66 }
    assert(checkSlide(duel, seam, norm({ x: 1, z: 3 }), speed).x > seam.x)
    const edge = { x: radius, z: 26.75 }
    assert(checkSlide(classic, edge, { x: -0.55, z: Math.sqrt(1 - 0.55 ** 2) }, speed).x > edge.x)
  }
})

test('a clear chord to the clamped destination can hide a wall on the way to the edge', () => {
  const start = { x: 20, z: 1.25 }
  const walls = [{ ...thin, x: 20.72, z: 0.05 }]
  const end = { x: 21.2, z: radius }
  assert(clear(duel, start, end, radius, walls))
  const slide = checkSlide(duel, start, { x: 0.6, z: -0.8 }, 40, walls)
  assert(slide.x < end.x && slide.z === radius)
})
