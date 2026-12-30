import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { makePiece } from '../src/view/pieces.ts'
import type { UploadStage } from '../src/view/upload.ts'
import { Waves } from '../src/view/waves.ts'

type Batch = T.Mesh<T.InstancedBufferGeometry, T.MeshStandardMaterial>

// Compare reach per hinge, so a missing sword, cup, wheel or cannon cannot
// hide behind the dimensions of the rest of the figure.
function bounds(geo: T.BufferGeometry, start: number, count: number) {
  const boxes: T.Box3[] = []
  const { hinge, position } = geo.attributes
  const v = new T.Vector3()
  const index = geo.index!.array
  for (let i = start; i < start + count; i += 3) {
    const joint = hinge.getX(index[i])
    const box = (boxes[joint] ??= new T.Box3())
    for (let j = i; j < i + 3; j++) {
      assert.equal(hinge.getX(index[j]), joint)
      box.expandByPoint(v.fromBufferAttribute(position, index[j]))
    }
  }
  return boxes
}

test('each minion casts a reduced articulated shadow and restores the exact colour surface', () => {
  for (const kind of ['melee', 'ranged', 'siege', 'super', 'vanguard'] as const) {
    const piece = makePiece(kind, 1, 0)
    const scene = new T.Scene()
    const waves = new Waves(scene)
    waves.add(0, piece.mesh, 1)
    assert.equal(waves.end(), 1)
    assert.equal(scene.children.length, 1)
    const batch = scene.children[0] as Batch
    const geo = batch.geometry
    const source = piece.mesh.geometry
    const color = { start: 0, count: source.index!.count }
    assert.deepEqual(geo.drawRange, color)
    assert.deepEqual(geo.index!.array.subarray(0, color.count), source.index!.array)
    for (const key of ['position', 'normal', 'color', 'finish'])
      assert.deepEqual(geo.attributes[key].array, source.attributes[key].array)
    Reflect.apply(batch.onBeforeShadow, batch, [])
    const { start, count } = geo.drawRange
    assert.equal(start, color.count)
    assert.equal(start + count, geo.index!.count)
    assert.ok(count > 0 && count < color.count / 2 && count % 3 === 0, kind)
    assert.deepEqual(bounds(geo, start, count), bounds(geo, 0, color.count), kind)
    Reflect.apply(batch.onAfterShadow, batch, [])
    assert.deepEqual(geo.drawRange, color)
    // Interrupted shadow pass, followed by a frame with shadows off.
    Reflect.apply(batch.onBeforeShadow, batch, [])
    Reflect.apply(batch.onBeforeRender, batch, [])
    assert.deepEqual(geo.drawRange, color)
    waves.dispose()
    piece.dispose()
  }
})

test('warm-up after a live Battery wave primes depth without drawing or losing existing rows', () => {
  const scene = new T.Scene()
  const waves = new Waves(scene)
  const piece = makePiece('melee', 0, 0)
  for (let i = 0; i < 3; i++) waves.add(0, piece.mesh, 0)
  assert.equal(waves.end(), 1)
  const batch = scene.children[0] as Batch
  const rows = batch.geometry.getAttribute('soldier').array
  const original = rows.slice(0, 12)
  let calls = 0
  const stage = {
    draw(model: Batch) {
      assert.notEqual(model, batch)
      assert.equal(model.parent, null)
      assert.equal(batch.parent, scene)
      assert.equal(model.geometry, batch.geometry)
      assert.equal(model.geometry.instanceCount, 0)
      assert.equal(model.customDepthMaterial, batch.customDepthMaterial)
      assert.equal(model.castShadow, true)
      assert.equal(model.frustumCulled, false)
      if (!calls++) throw new Error('interrupted warm-up')
    },
  } as unknown as UploadStage
  assert.throws(() => waves.warm(stage, 0, piece.mesh, 0), /interrupted warm-up/)
  assert.equal(batch.geometry.instanceCount, 3)
  waves.warm(stage, 0, piece.mesh, 0)
  waves.warm(stage, 0, piece.mesh, 0)
  assert.equal(calls, 2)
  assert.equal(batch.geometry.instanceCount, 3)
  assert.deepEqual(rows.slice(0, 12), original)
  assert.equal(batch.visible, true)
  waves.dispose()
  piece.dispose()
})

test('warm-up, growth and fog use one mesh, index buffer and shared pose table for both passes', () => {
  const scene = new T.Scene()
  const waves = new Waves(scene)
  const piece = makePiece('siege', 0, 0)
  const warmed: Batch[] = []
  const stage = {
    draw(...models: T.Object3D[]) {
      assert.equal(models.length, 1)
      const batch = models[0] as Batch
      warmed.push(batch)
      assert.equal(batch.geometry.instanceCount, 1)
      Reflect.apply(batch.onBeforeShadow, batch, [])
      assert.equal(batch.geometry.drawRange.start, piece.mesh.geometry.index!.count)
      Reflect.apply(batch.onAfterShadow, batch, [])
    },
  } as UploadStage
  waves.warm(stage, 0, piece.mesh, 0)
  const batch = scene.children[0] as Batch
  assert.deepEqual(warmed, [batch])
  const geo = batch.geometry
  const index = geo.index
  assert.equal(batch.visible, false)
  const pose = (material: T.Material, source: typeof T.ShaderLib.standard) => {
    const shader = { ...source, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
    material.onBeforeCompile(shader, {} as T.WebGLRenderer)
    assert.match(shader.vertexShader, /texelFetch\(waveBones/)
    return shader.uniforms.waveBones as T.IUniform<T.DataTexture>
  }
  const table = pose(batch.material, T.ShaderLib.standard)
  assert.equal(pose(batch.customDepthMaterial!, T.ShaderLib.depth), table)
  const old = table.value
  let disposed = 0
  old.addEventListener('dispose', () => disposed++)
  waves.begin()
  for (let i = 0; i <= old.image.height; i++) waves.add(0, piece.mesh, 0)
  assert.equal(waves.end(), 1)
  assert.equal(disposed, 1)
  assert.equal(scene.children.length, 1)
  assert.equal(geo.index, index)
  assert.equal(geo.instanceCount, old.image.height + 1)
  assert.ok(table.value.image.height >= geo.instanceCount)
  Reflect.apply(batch.onBeforeShadow, batch, [])
  assert.equal(geo.drawRange.start, piece.mesh.geometry.index!.count)
  Reflect.apply(batch.onAfterShadow, batch, [])
  waves.begin()
  assert.equal(waves.end(), 0)
  assert.equal(batch.visible, false)
  assert.equal(geo.instanceCount, 0)
  for (const item of [geo, batch.material, batch.customDepthMaterial!, table.value])
    item.addEventListener('dispose', () => disposed++)
  waves.dispose()
  assert.equal(disposed, 5)
  assert.equal(scene.children.length, 0)
  piece.dispose()
})
