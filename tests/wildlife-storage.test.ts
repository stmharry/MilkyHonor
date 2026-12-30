import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BufferAttribute, Mesh, Scene } from 'three'
import { arenas } from '../src/sim/maps.ts'
import type { Frame, GameEvent } from '../src/sim/types.ts'
import { wildlife } from '../src/view/wildlife.ts'

function garden() {
  const scene = new Scene()
  const life = wildlife(scene, arenas.classic)
  const mesh = scene.getObjectByName('Garden wings')
  assert.ok(mesh instanceof Mesh)
  const attrs = [mesh.geometry.getAttribute('position'), mesh.geometry.getAttribute('color')]
  assert.ok(attrs.every((a) => a instanceof BufferAttribute))
  return { life, mesh, attrs: attrs as BufferAttribute[] }
}
const middle = { x: arenas.classic.width / 2, z: arenas.classic.height / 2 }
const away = { x: -500, z: -500 }

test('garden wings reuse their buffers and upload exactly the visible triangles', () => {
  const { life, mesh, attrs } = garden()
  const arrays = attrs.map((a) => a.array)
  const poses = new Set<number>()
  for (let i = 0; i < 6; i++) {
    life.update(i / 60, undefined, middle, i % 3, false)
    assert.ok(mesh.visible)
    const count = mesh.geometry.drawRange.count * 3
    attrs.forEach((a, j) => {
      assert.equal(a.array, arrays[j])
      assert.equal(a.version, i + 1)
      assert.deepEqual(a.updateRanges, [{ start: 0, count }])
      assert.ok(a.array.subarray(0, count).every(Number.isFinite))
      // The renderer clears the list once it has uploaded. Leave it full on
      // odd frames, as when the battlefield is hidden.
      if (i % 2) a.clearUpdateRanges()
    })
    poses.add(attrs[0].array[0])
  }
  assert.equal(poses.size, 6)
  life.update(1, undefined, away, 0, false)
  assert.equal(mesh.visible, false)
  assert.ok(attrs.every((a) => a.version === 6))
  life.dispose()
})

test('a public tower flushes three cranes and a fogged ultimate flushes none', () => {
  const { x, z } = arenas.classic.rocks[0]
  const event = { id: 1, time: 1, type: 'tower', tag: 'outer', x, z, source: 1, team: 0 }
  const flush = (e: object) => {
    const { life, mesh } = garden()
    const frame = { events: [e as GameEvent], units: [] } as unknown as Frame
    life.update(1.1, frame, away, 0, false)
    life.update(2, frame, away, 0, false)
    const { count } = mesh.geometry.drawRange
    life.update(2.1, undefined, away, 0, true)
    assert.equal(mesh.visible, false)
    life.dispose()
    return count
  }
  const flock = flush(event)
  assert.ok(flock > 0)
  assert.equal(flock % 3, 0)
  assert.equal(flush({ ...event, type: 'cast', slot: 2 }), 0)
  assert.equal(flush({ ...event, x: -1, z: -1 }), 0)
})
