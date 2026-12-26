import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { unit } from '../src/sim/units.ts'
import { Puppets } from '../src/view/puppets.ts'
import { makePiece } from '../src/view/pieces.ts'

function puppets(scene: T.Scene) {
  // Only the shared contact shadow needs a canvas.
  const context = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => ({ getContext: () => context }) },
  })
  try {
    return new Puppets(scene)
  } finally {
    Reflect.deleteProperty(globalThis, 'document')
  }
}

test('fog detaches the roster, forgets clones and permits promotion and cosmetic changes', () => {
  const scene = new T.Scene()
  const pool = puppets(scene)
  const hero = unit(1, 'hero', 0, { x: 1, z: 2 })
  hero.hero = 'tea'
  const clone = { ...hero, kind: 'clone' as const, id: 2 }
  pool.begin(false)
  const first = pool.take(hero, true)
  const double = pool.take(clone, false)
  pool.end(1)
  assert.equal(scene.children.filter((o) => o instanceof T.Group).length, 2)
  assert.equal(scene.children.find((o) => o instanceof T.InstancedMesh)?.count, 2)
  first.actor!.root.visible = first.shade.visible = false
  first.actor!.root.position.y = -1
  first.poseSpeed = 5
  first.ring.visible = true
  pool.begin(false)
  pool.end(15)
  assert.equal(pool.changed, true)
  assert.equal(scene.children.length, 0)
  assert.equal(first.group.visible, false)
  assert.equal(double.group.children.length, 0)
  hero.x = 38
  hero.dir = { x: 0, z: -1 }
  pool.begin(false)
  const returned = pool.take(hero, false)
  assert.equal(returned, first)
  assert.equal(returned.low, false)
  assert.equal(returned.group.visible, true)
  assert.equal(returned.shade.visible, true)
  assert.equal(returned.actor!.root.visible, true)
  assert.equal(returned.actor!.root.position.y, 0)
  assert.equal(returned.ring.visible, false)
  assert.equal(returned.poseSpeed, 0)
  assert.deepEqual(returned.group.position.toArray(), [38, 0, 2])
  assert.equal(returned.actor!.root.rotation.y, Math.PI)
  hero.skin = 'mint'
  const dressed = pool.take(hero, false)
  assert.notEqual(dressed, first)
  assert.equal(first.group.children.length, 0)
  hero.hero = 'veil'
  assert.equal(pool.take(hero, false).actor!.root.name, 'veil')
  assert.equal(dressed.group.children.length, 0)
  pool.dispose()
  assert.equal(scene.children.length, 0)
})

test('a new wave reuses only its own team and kind, resets gait and releases idle GPU resources', () => {
  const scene = new T.Scene()
  const pool = puppets(scene)
  const minion = unit(7, 'siege', 1, { x: 1, z: 3 })
  pool.begin(false)
  const old = pool.take(minion, false)
  const mesh = old.piece!.root.children[0] as T.SkinnedMesh<T.BufferGeometry, T.MeshPhongMaterial>
  let released = 0
  mesh.geometry.addEventListener('dispose', () => released++)
  mesh.material.addEventListener('dispose', () => released++)
  mesh.skeleton.computeBoneTexture()
  mesh.skeleton.boneTexture!.addEventListener('dispose', () => released++)
  minion.moving = true
  minion.lastHitAt = 0.96
  minion.stats.speed = 5
  old.piece!.update(minion, 1, 0.12)
  old.piece!.fade(true)
  pool.end(1)
  pool.begin(false)
  pool.end(10)
  assert.equal(released, 0)
  pool.begin(false)
  assert.notEqual(pool.take({ ...minion, team: 0, id: 8 }, false), old)
  assert.notEqual(pool.take({ ...minion, kind: 'super', id: 9 }, false), old)
  const next = unit(10, 'siege', 1, { x: 28, z: 33 })
  const fresh = pool.take(next, false)
  assert.equal(fresh, old)
  assert.deepEqual(fresh.group.position.toArray(), [28, 0, 33])
  assert.equal(mesh.material.transparent, false)
  assert.equal(mesh.material.emissive.getHex(), 0)
  const comparison = makePiece('siege', 1, 0)
  const pose = (piece: typeof comparison) => {
    piece.update(next, 11, 0.05)
    piece.root.updateMatrixWorld(true)
    return (piece.root.children[0] as T.SkinnedMesh).skeleton.bones.flatMap((b) => b.matrix.elements)
  }
  assert.deepEqual(pose(fresh.piece!), pose(comparison))
  comparison.dispose()
  pool.end(1)
  pool.begin(false)
  pool.end(1)
  pool.dispose()
  assert.equal(released, 3)
})

test('each reserve caps idle soldiers and releases the overflow immediately', () => {
  const pool = puppets(new T.Scene())
  pool.begin(false)
  const troops = Array.from({ length: 9 }, (_, i) =>
    pool.take(unit(i + 1, 'melee', 0, { x: i, z: 2 }), false),
  )
  pool.begin(false)
  pool.end(1)
  assert.equal(troops.filter((p) => p.group.children.length).length, 6)
  pool.dispose()
  assert.ok(troops.every((p) => !p.group.children.length))
})

test('even a changing broadcast roster retains at most ten hero rigs', () => {
  const pool = puppets(new T.Scene())
  const tea = unit(1, 'hero', 0, { x: 1, z: 1 })
  tea.hero = 'tea'
  const seats = []
  for (let id = 1; id <= 11; id++) {
    pool.begin(false)
    seats.push(pool.take({ ...tea, id }, true))
    pool.end(id)
  }
  assert.equal(seats[0].group.children.length, 0)
  assert.equal(seats.filter((p) => p.group.children.length).length, 10)
  pool.dispose()
  assert.ok(seats.every((p) => !p.group.children.length))
})

test('ground marks grow in batches and follow only actors surviving visibility culling', () => {
  const scene = new T.Scene()
  const pool = puppets(scene)
  const meshes = () => scene.children.filter((o) => o instanceof T.InstancedMesh)
  const minions = Array.from({ length: 49 }, (_, i) => unit(i + 1, 'melee', 0, { x: 2 + i, z: 2 }))
  pool.begin(false)
  for (const u of minions) {
    const p = pool.take(u, false)
    p.ring.visible = true
    p.ring.color = u.id === 49 ? 4 : 0
  }
  pool.end(3)
  assert.deepEqual(meshes().map((m) => m.count), [49, 49])
  const [shade, ring] = meshes()
  const color = new T.Color()
  ring.getColorAt(48, color)
  assert.equal(color.getHex(), 0xffed87)
  const transform = new T.Matrix4()
  shade.getMatrixAt(48, transform)
  assert(Math.abs(transform.elements[12] - 50.08) < 0.00001)
  pool.begin(true)
  const actor = pool.take(minions[3], true)
  actor.shade.visible = false
  pool.end(4)
  assert.deepEqual(meshes().map((m) => m.count), [1])
  assert.equal(shade.parent, null)
  ring.getMatrixAt(0, transform)
  assert.equal(transform.elements[12], 5)
  let disposed = 0
  for (const m of [shade, ring]) m.addEventListener('dispose', () => disposed++)
  pool.dispose()
  assert.equal(disposed, 2)
  assert.equal(scene.children.length, 0)
})
