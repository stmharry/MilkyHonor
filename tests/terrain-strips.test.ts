import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { arenas } from '../src/sim/maps.ts'
import { garden } from '../src/view/terrain/garden.ts'
import { instanceWindow, partition, reaches, stride, type Source } from '../src/view/terrain/strips.ts'

const pitch = (50 * Math.PI) / 180
const array = (g: T.BufferGeometry) =>
  (g.attributes.position as T.InterleavedBufferAttribute).data.array as Float32Array

function look(x: number, z: number, halfX: number, halfY: number, flip = 1) {
  const camera = new T.OrthographicCamera(-halfX, halfX, halfY, -halfY, 0.1, 135)
  camera.position.set(x, 60 * Math.sin(pitch), z + 60 * Math.cos(pitch) * flip)
  camera.lookAt(x, 0, z)
  camera.updateMatrixWorld()
  const frustum = new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  )
  return { camera, frustum }
}

test('bridge batches retain blend order, cast from offscreen and upload only on a change', () => {
  const geometry = new T.InstancedBufferGeometry()
  const stream = new T.InstancedInterleavedBuffer(new Float32Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), 2)
  geometry.instanceCount = 5
  const boxes = [-8, 0, 8].map((x) =>
    new T.Box3().setFromCenterAndSize(new T.Vector3(x, 0, 0), new T.Vector3(1, 1, 1)),
  )
  const trim = instanceWindow(geometry, stream, boxes, new Uint16Array([1, 0, 2, 0, 1]))
  const shown = () => [...stream.array.slice(0, geometry.instanceCount * 2)]
  const { frustum } = look(0, 0, 4, 6)
  trim(frustum)
  assert.deepEqual(shown(), [0, 1, 8, 9])
  const version = stream.version
  trim(look(0.1, 0, 4, 6).frustum)
  assert.equal(stream.version, version)
  trim(frustum, -9)
  assert.deepEqual(shown(), [0, 1, 2, 3, 6, 7, 8, 9])
  trim(look(28, 0, 4, 6).frustum)
  assert.equal(geometry.instanceCount, 0)
  trim(look(8, 0, 4, 6).frustum)
  assert.deepEqual(shown(), [4, 5])
  trim()
  assert.deepEqual(shown(), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  geometry.dispose()
})

test('tiles keep every triangle, its winding, motion and authored normals exactly once', () => {
  // Three large triangles straddle tiles and rows, including negative cells.
  const make = (seed: number, count: number, extra: boolean): Source => {
    const data = new Float32Array(count * 3 * stride + stride) // spare capacity stays out
    for (let i = 0; i < count * 3; i++) {
      const triangle = Math.floor(i / 3)
      data.set(
        [((seed + triangle * 7) % 50) - 20 + (i % 3) * 2, i % 3, ((seed + triangle * 11) % 60) - 25],
        i * stride,
      )
      data.set([seed, triangle, i % 3, extra ? 0.2 : 0], i * stride + 3)
      if (i % 3 === 1) data[i * stride + 2] += 3
      if (triangle % 2) data[i * stride + 8] = 1
    }
    return { data, count: count * 3 * stride, extra }
  }
  const sources = [make(1, 90, false), make(2, 70, true), make(3, 40, false)]
  // Compare without the three normal floats, which are filled in for flat faces.
  const key = (data: Float32Array, i: number) =>
    [0, 1, 2].map((k) => data.subarray(i + k * stride, i + k * stride + 7).join()).join('|')
  const expected: string[] = []
  for (const { data, count } of sources)
    for (let i = 0; i < count; i += 3 * stride) expected.push(key(data, i))
  const material = new T.MeshBasicMaterial()
  const { strips } = partition(sources, material)
  assert.equal(sources.length, 0)
  const actual: string[] = []
  for (const { mesh, blocks } of strips) {
    const data = array(mesh.geometry)
    assert.ok(mesh.castShadow && mesh.receiveShadow && mesh.material === material)
    assert.deepEqual([mesh.geometry.drawRange.start, mesh.geometry.drawRange.count], [0, Infinity])
    // Tiles tessellate the buffer. Groups cover all the plain ones and no extras.
    let end = 0
    const plain = new Set<number>()
    for (const block of blocks) {
      assert.equal(block.start, end)
      end = block.end
      if (!block.extra) for (let i = block.start; i < end; i++) plain.add(i)
    }
    assert.equal(end * stride, data.length)
    const grouped = mesh.geometry.groups.flatMap((g) =>
      Array.from({ length: g.count }, (_, i) => g.start + i),
    )
    assert.deepEqual(grouped, [...plain])
    for (let i = 0; i < data.length; i += 3 * stride) {
      actual.push(key(data, i))
      const n = new T.Vector3().fromArray(data, i + 7)
      assert.ok(Math.abs(n.length() - 1) < 1e-6)
      if (data[i + 4] % 2) assert.deepEqual(n.toArray(), [0, 1, 0])
    }
    mesh.geometry.dispose()
  }
  assert.deepEqual(actual.sort(), expected.sort())
  material.dispose()
})

test('a panning camera never drops a triangle in view or a caster shading it', () => {
  const arena = arenas.classic
  const art = garden({ value: 0 })
  arena.rocks.forEach(art.rock)
  arena.brush.forEach(art.grass)
  art.falls(arena.width / 2, -4.8, 5.6, 5)
  for (let i = 0; i < arena.width; i += 9) {
    art.cliff(i, -3, 2.6, 4, i)
    art.ridge(-9, i, 5, 6, false)
  }
  const root = new T.Group()
  const scenery = art.finish(root)
  const meshes = root.children as T.Mesh[]
  // Pad each triangle for the wind and trodden brush applied on the GPU.
  const items = meshes.map((mesh) => {
    const data = array(mesh.geometry)
    const plain = new Uint8Array(data.length / stride)
    for (const g of mesh.geometry.groups) plain.fill(1, g.start, g.start + g.count)
    const boxes: { at: number; box: T.Box3 }[] = []
    for (let i = 0; i < data.length; i += 3 * stride) {
      const box = new T.Box3()
      for (let j = i; j < i + 3 * stride; j += stride) {
        const p = new T.Vector3().fromArray(data, j),
          motion = data[j + 6]
        const sway = motion >= 2 ? 0.67 : motion > 0 ? 0.23 * motion : 0
        box.expandByPoint(p.clone().addScalar(-sway).setY(p.y))
        box.expandByPoint(
          p
            .clone()
            .addScalar(sway)
            .setY(motion >= 2 ? p.y * 0.34 : p.y),
        )
      }
      boxes.push({ at: i / stride, box })
    }
    return { mesh, plain, boxes }
  })
  let total = 0,
    drawn = 0
  for (const [x, z, halfX, halfY, flip] of [
    [5, 107, 19, 8.75, 1],
    [56, 56, 19, 8.75, 1],
    [56.7, 50.3, 14, 8.75, -1],
    [107, 5, 19, 8.75, -1],
    [40, 3, 8.4, 18, 1],
    [70, 60, 36, 20, 1],
  ]) {
    const { camera, frustum } = look(x, z, halfX, halfY, flip)
    for (const [low, casters] of [
      [false, true],
      [false, false],
      [true, false],
    ]) {
      scenery.detail(low, camera, undefined, casters)
      for (const { mesh, plain, boxes } of items) {
        const { start, count } = mesh.geometry.drawRange
        for (const { at, box } of boxes) {
          if (low && !plain[at]) continue
          if (mesh.visible && at >= start && at + 3 <= start + count) continue
          assert.ok(!reaches(frustum, box), `lost a triangle at ${box.min.toArray()} from ${x}, ${z}`)
          if (casters) assert.ok(!reaches(frustum, box, 0), 'lost the shadow of an offscreen caster')
        }
        if (!low && !casters && halfX < 20) {
          total += mesh.geometry.attributes.position.count
          drawn += mesh.visible ? count : 0
        }
      }
    }
  }
  assert.ok(drawn < 0.2 * total, `phone views submit ${drawn} of ${total} vertices`)
  // Shadows default to the live pass, which battery turns off.
  const { camera } = look(56, 56, 19, 8.75)
  const ranges = () => meshes.map((m) => m.visible && { ...m.geometry.drawRange })
  scenery.detail(false, camera)
  const automatic = ranges()
  scenery.detail(false, camera, undefined, true)
  assert.deepEqual(ranges(), automatic)
  for (const mesh of meshes) mesh.geometry.dispose()
  scenery.material.dispose()
})
