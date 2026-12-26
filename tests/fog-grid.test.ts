import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arenas, lit } from '../src/sim/maps.ts'
import type { Frame, Team } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { FogGrid } from '../src/view/fog-grid.ts'

for (const arena of Object.values(arenas)) {
  test(arena.mode + ' fog pixels match lit across team, camera, wall and same-tick position changes', () => {
    const grid = new FogGrid(arena)
    const source = unit(1, 'hero', 0, arena.brush[0])
    const f = {
      units: [
        source,
        unit(2, 'clone', 1, arena.brush[1]),
        unit(3, 'tower', 0, arena.structures[1]),
        unit(4, 'crystal', 1, arena.structures[0]),
        unit(5, 'melee', 0, { x: 28.5, z: 15.5 }),
        unit(6, 'ranged', 1, { x: 25, z: 8 }),
        unit(7, 'hero', 2, { x: 20, z: 4 }),
      ],
      walls: [],
      tick: 42,
    } as unknown as Frame
    const width = 46,
      height = 29
    const pixels = new Uint32Array(width * height)
    const actual = new Uint8Array(pixels.buffer)
    function check(team: Team, x: number, z: number) {
      const expected = new Uint8Array(actual.length)
      for (let j = 0; j < height; j++) {
        for (let i = 0; i < width; i++) {
          const p = { x: x + i + 0.5, z: z + j + 0.5 }
          if (p.x < 0 || p.z < 0 || p.x > arena.width || p.z > arena.height) continue
          if (!lit(arena, f, team, p)) expected.set([10, 33, 58, 113], (j * width + i) * 4)
        }
      }
      grid.paint(f, team, x, z, width, height, pixels)
      assert.deepEqual(actual, expected)
    }
    for (const team of [0, 1] as const) {
      check(team, -8, -3)
      check(team, 0, Math.floor(source.z) - 10)
      check(team, 0, arena.height - 25)
    }
    source.x = 20.5
    source.z = 12.5
    check(0, 0, 0)
    f.walls.push({ x: 22, z: 12.5, r: 1, id: 1, until: 9, side: 1 })
    check(0, 0, 0)
    source.hp = 0
    check(0, 0, 0)
    f.units = []
    check(0, arena.width - 15, arena.height - 10)
  })
}

test('the scaled minimap uses the same brush and sight samples at every resolution', () => {
  for (const a of Object.values(arenas)) {
    const w = 40,
      h = Math.round((w * a.height) / a.width)
    const grid = new FogGrid(a, w, h, [2, 15, 33, 153])
    const pixels = new Uint32Array(w * h)
    const f = {
      units: a.brush.map((brush, i) => unit(i + 1, 'hero', (i % 2) as Team, brush)),
      walls: [],
    } as unknown as Frame
    for (const team of [0, 1] as const) {
      grid.paint(f, team, 0, 0, w, h, pixels)
      const bytes = new Uint8Array(pixels.buffer)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const p = { x: a.width * ((x + 0.5) / w), z: a.height * ((y + 0.5) / h) }
          assert.equal(bytes[(y * w + x) * 4 + 3], lit(a, f, team, p) ? 0 : 153)
        }
    }
  }
})
