import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { gold, Ink } from '../src/view/effects/ink.ts'
import { CrystalFinale, DETONATION, FINALE_DURATION } from '../src/view/finale.ts'
import { makePiece } from '../src/view/pieces.ts'
import type { UploadStage } from '../src/view/upload.ts'

const at = { x: 17, z: 33 }

test('a standalone crystal survives the overload, then leaves a permanent rim and scattered debris', () => {
  for (const team of [0, 1] as const) {
    const scene = new T.Scene()
    const finale = new CrystalFinale(scene, at, team)
    const core = scene.getObjectByName('crystal')!
    assert.ok(core.visible)
    assert.deepEqual(core.position.toArray(), [at.x, 0, at.z])
    const ruin = scene.getObjectByName('Shattered footing')!
    assert.equal(ruin.visible, false)
    finale.draw(DETONATION - 0.001, false)
    assert.ok(core.visible)
    finale.draw(DETONATION, false)
    assert.ok(!core.visible && ruin.visible)
    const shards = scene.getObjectByName('Crystal shards')
    assert.ok(shards instanceof T.InstancedMesh)
    assert.ok(shards.count >= 40)
    finale.draw(1.1, false)
    const c = new T.Color()
    let matching = 0
    for (let i = 0; i < shards.count; i++) {
      shards.getColorAt(i, c)
      if (team ? c.r > c.b : c.b > c.r) matching++
    }
    assert.ok(matching > shards.count / 2)
    finale.draw(FINALE_DURATION, true)
    assert.ok(ruin.visible && shards.visible && shards.count > 0)
    for (let i = 0; i < shards.count; i++) {
      const y = shards.instanceMatrix.array[16 * i + 13]
      assert.ok(y >= 0 && y < 0.5)
    }
    finale.dispose()
    assert.equal(scene.children.length, 0)
  }
})

test('seeking across detonation and quality changes reproduces shard motion and preserves the live model', () => {
  const scene = new T.Scene()
  const live = makePiece('crystal', 1, 0)
  const [mesh] = live.root.children
  assert.ok(mesh instanceof T.SkinnedMesh)
  let released = 0
  mesh.geometry.addEventListener('dispose', () => released++)
  const finale = new CrystalFinale(scene, at, 1)
  const shards = scene.getObjectByName('Crystal shards')
  assert.ok(shards instanceof T.InstancedMesh)
  const pose = () => shards.instanceMatrix.array.slice(0, shards.count * 16)
  finale.draw(0.86, false)
  const first = pose()
  assert.ok(first.every(Number.isFinite))
  finale.draw(0.86, true)
  assert.ok(pose().length < first.length)
  assert.deepEqual(pose(), first.slice(0, pose().length))
  finale.draw(1.64, false)
  assert.notDeepEqual(pose(), first)
  finale.draw(0.42, false)
  assert.ok(scene.getObjectByName('crystal')!.visible && !shards.visible)
  assert.equal(mesh.material.emissive.getHex(), 0)
  assert.equal(mesh.skeleton.bones[1].scale.x, 1)
  finale.draw(0.86, false)
  assert.deepEqual(pose(), first)
  finale.dispose()
  finale.dispose()
  assert.equal(released, 0)
  live.dispose()
  assert.equal(released, 1)
})

test('one private draw uploads each side in view, then only the losing crystal rejoins the field', () => {
  const scene = new T.Scene()
  const live = makePiece('crystal', 0, 0)
  scene.add(live.root)
  const staged: T.Object3D[] = []
  const stage = {
    draw(root: T.Object3D) {
      assert.equal(root.parent, null)
      assert.deepEqual(scene.children, [live.root])
      root.updateMatrixWorld(true)
      const meshes: T.Mesh[] = []
      root.traverseVisible((o) => {
        if (o instanceof T.Mesh) meshes.push(o)
      })
      assert.equal(meshes.length, 5)
      for (const mesh of meshes) {
        if (mesh.frustumCulled) assert.deepEqual(mesh.getWorldPosition(new T.Vector3()).toArray(), [0, 0, 0])
        if (mesh instanceof T.SkinnedMesh) assert.ok(mesh.castShadow)
        if (mesh instanceof T.InstancedMesh) {
          assert.ok(mesh.count > 0 && mesh.instanceColor)
          assert.equal(mesh.instanceColor.count, mesh.instanceMatrix.count)
        }
        if (mesh.name === 'Spellwork') {
          assert.ok(mesh.geometry.drawRange.count > 0)
          assert.equal(mesh.geometry.getAttribute('position').count, 8192)
        }
      }
      staged.push(root)
    },
  } as UploadStage
  const blue = new CrystalFinale(scene, at, 0)
  blue.warm(stage)
  const red = new CrystalFinale(scene, { x: -at.x, z: -at.z }, 1)
  red.warm(stage)
  assert.equal(staged.length, 2)
  assert.ok(staged.every((root) => !root.visible && !root.parent))
  assert.deepEqual(scene.children, [live.root])

  const shards = staged[1].getObjectByName('Crystal shards')
  assert.ok(shards instanceof T.InstancedMesh)
  const colors = shards.instanceColor
  red.draw(0, true)
  assert.deepEqual(scene.children, [live.root, staged[1]])
  assert.ok(staged[1].visible && !shards.visible)
  red.draw(DETONATION, false)
  assert.ok(shards.visible && shards.count === 80)
  assert.equal(shards.instanceColor, colors)
  assert.deepEqual(shards.parent!.position.toArray(), [0, 0, 0])

  let releases = 0
  const parked = staged[0].getObjectByName('Crystal shards')
  assert.ok(parked instanceof T.InstancedMesh)
  parked.addEventListener('dispose', () => releases++)
  blue.dispose()
  blue.dispose()
  blue.warm(stage)
  blue.draw(0, false)
  assert.equal(releases, 1)
  red.dispose()
  assert.deepEqual(scene.children, [live.root])
  live.dispose()
})

test('a failed upload leaves no active finale and can be retried', () => {
  const scene = new T.Scene()
  const finale = new CrystalFinale(scene, at, 1)
  const stage = {
    draw(): void {
      throw new Error('upload failed')
    },
  } as UploadStage
  assert.throws(() => finale.warm(stage), /upload failed/)
  assert.equal(scene.children.length, 0)
  stage.draw = (root) => assert.ok(root.visible)
  finale.warm(stage)
  finale.draw(0, false)
  const core = scene.getObjectByName('crystal')!
  assert.deepEqual(core.getWorldPosition(new T.Vector3()).toArray(), [at.x, 0, at.z])
  finale.dispose()
  assert.equal(scene.children.length, 0)
})

test('a compact Ink buffer accepts a full gem and skips any primitives that would overflow', () => {
  const root = new T.Group()
  const ink = new Ink(root, 6)
  const mesh = root.getObjectByName('Spellwork')
  assert.ok(mesh instanceof T.Mesh)
  ink.begin(false)
  ink.gem(at, 1, 1, 1, gold, 1)
  ink.gem(at, 1, 1, 1, gold, 1)
  ink.ribbon(at, { x: 1, z: 2 }, 1, 1, 1, 1, gold, 1)
  ink.arc(at, 1, 1, gold, 1)
  ink.puff(at, 1, 1, 0, gold, gold, 1, 1)
  ink.end()
  assert.equal(mesh.geometry.drawRange.count, 24)
  assert.equal(mesh.geometry.index.count, 24)
  assert.equal(mesh.geometry.getAttribute('position').updateRanges[0].count, 18)
  ink.dispose()
})

test('the held shot keeps its settled buffers while the ember light flickers and supports seeking', () => {
  const scene = new T.Scene()
  const finale = new CrystalFinale(scene, at, 1)
  const shards = scene.getObjectByName('Crystal shards')
  const glow = scene.getObjectByName('Crystal radiance')
  const ink = scene.getObjectByName('Spellwork')
  assert.ok(shards instanceof T.InstancedMesh && glow instanceof T.InstancedMesh && ink instanceof T.Mesh)
  finale.draw(FINALE_DURATION, false)
  const versions = () => [
    shards.instanceMatrix.version,
    glow.instanceColor!.version,
    ink.geometry.index.version,
  ]
  const settled = versions()
  const count = shards.count
  const light = glow.material.color.clone()
  for (const hold of [0.3, 12, 120]) {
    finale.draw(FINALE_DURATION + hold, false)
    assert.ok(scene.getObjectByName('Shattered footing')!.visible && shards.visible && glow.visible)
    assert.deepEqual(versions(), settled)
    assert.ok(!glow.material.color.equals(light))
  }
  finale.draw(FINALE_DURATION + 121, true)
  assert.ok(shards.count < count)
  finale.draw(0, false)
  assert.ok(scene.getObjectByName('crystal')!.visible && !shards.visible)
  assert.ok(glow.material.color.equals(light))
  finale.dispose()
})
