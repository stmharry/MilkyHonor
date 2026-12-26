import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { CrystalFinale, DETONATION, FINALE_DURATION } from '../src/view/finale.ts'
import { makePiece } from '../src/view/pieces.ts'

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
