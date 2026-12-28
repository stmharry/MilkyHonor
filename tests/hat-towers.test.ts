import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { makeActor } from '../src/art/index.ts'
import { HERO_IDS, SLOT_ITEMS, type HeroId } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { HatTowers, VISIBLE_HATS } from '../src/view/hats.ts'

function seat(hero: HeroId, id: number, hats: number) {
  const u = unit(id, 'hero', 0, { x: id * 2, z: 2 })
  u.hero = hero
  u.hats = hats
  return u
}

test('real rig attachment follows all eighteen heroes, both mesh levels and head accessories', () => {
  const scene = new T.Scene(),
    hats = new HatTowers(scene)
  const markers = new T.Vector3()
  for (const hero of HERO_IDS) {
    for (const head of [undefined, ...SLOT_ITEMS.head]) {
      const u = seat(hero, 1, 4)
      u.head = head
      u.face = 'shades'
      u.back = 'frame'
      const actor = makeActor(hero, u)
      scene.add(actor.root)
      let original = 0
      for (const small of [false, true]) {
        actor.detail(small)
        actor.root.position.set(9, 0, -3)
        actor.animate(0.05, { battle: true, speed: 2 })
        hats.begin()
        const height = hats.stack(actor.root, u, 1, 1)
        hats.end()
        const socket = actor.root.getObjectByName('cappa-socket')!
        assert(socket.parent instanceof T.Bone, hero)
        socket.getWorldPosition(markers)
        assert(markers.y > 0 && markers.y < actor.height + 1, hero + ' fit ' + markers.y)
        if (head) {
          // Compare in the shared bone's local space, independent of its current lean.
          const piece = actor.accessories[0]
          assert.equal(piece.name, head)
          assert.equal(piece.parent, socket.parent)
          const top = new T.Vector3()
          const positions = piece.geometry.attributes.position
          for (let i = 0; i < positions.count; i++) {
            top.fromBufferAttribute(positions, i).applyMatrix4(piece.matrix)
            assert(top.y <= socket.position.y + 1e-5, hero + ' tower intersects ' + head)
          }
        }
        assert(height > markers.y + 1 && Number.isFinite(height))
        assert(Math.abs(markers.x - 9) < 1.5)
        if (small) assert(Math.abs(height - original) < 0.3)
        original = height
      }
      actor.dispose()
    }
  }
  hats.dispose()
  assert.equal(scene.children.length, 0)
})

test('500 owned hats draw 220 instanced hats and ten crown glows in at most nine shared batches', () => {
  const scene = new T.Scene(),
    hats = new HatTowers(scene)
  const actors = Array.from({ length: 10 }, (_, i) => {
    const u = seat(HERO_IDS[i], i + 1, 50)
    const rig = makeActor(u.hero!, u, true)
    scene.add(rig.root)
    rig.root.position.set(u.x, 0, 2)
    return { rig, u }
  })
  const instances = () =>
    scene.children.filter((obj): obj is T.InstancedMesh => obj instanceof T.InstancedMesh)
  const frame = (now: number, n: number) => {
    hats.begin()
    for (const { u, rig } of actors.slice(0, n)) {
      u.moving = true
      hats.stack(rig.root, u, now, 1)
    }
    hats.end()
  }
  frame(0, 10)
  const meshes = instances()
  assert.equal(meshes.length, 9)
  assert.equal(meshes.find((m) => m.name === 'cappa-halo')!.count, 10)
  const total = meshes.reduce((n, m) => n + m.count, 0)
  assert.equal(total, (VISIBLE_HATS + 1) * 10)
  const signature = meshes.map((m) => m.instanceMatrix.array.slice(0, 16))
  const triangles = meshes.reduce((n, m) => n + (m.count * m.geometry.index!.count) / 3, 0)
  assert(triangles < 125000)
  console.log({ owned: 500, visible: total - 10, draws: meshes.length, triangles })
  frame(0.21, 10)
  assert.deepEqual(instances(), meshes)
  assert(meshes.every((m, i) => m.instanceMatrix.array.slice(0, 16).some((x, j) => x !== signature[i][j])))
  frame(0.27, 1)
  assert.equal(
    instances().reduce((n, m) => n + m.count, 0),
    VISIBLE_HATS + 1,
  )
  frame(0.51, 0)
  assert(instances().every((m) => !m.visible && !m.count))
  hats.dispose()
  for (const { rig } of actors) rig.dispose()
  assert.equal(scene.children.length, 0)
})

test('motion changes at the same timestamp preserve the top of a 50-hat tower', () => {
  const scene = new T.Scene()
  const hats = new HatTowers(scene)
  const u = seat('frog', 3, 50)
  const rig = makeActor('frog', u, true)
  scene.add(rig.root)
  const sample = (time: number) => {
    hats.begin()
    hats.stack(rig.root, u, time, 1)
    hats.end()
    const halo = scene.getObjectByName('cappa-halo') as T.InstancedMesh
    return new T.Vector3().fromArray(halo.instanceMatrix.array, 12)
  }
  let t = 312.0
  const start = sample(t)
  u.moving = true
  u.dir = { x: 1, z: 0 }
  assert.deepEqual(sample(t), start)
  for (let i = 0; i < 30; i++) sample((t += 1 / 60))
  const run = sample(t)
  assert(run.x < start.x - 0.4)
  u.dir = { x: -1, z: 0 }
  assert.deepEqual(sample(t), run)
  assert(sample(t + 1 / 60).distanceTo(run) < 0.6)
  u.moving = false
  assert(sample(t + 2 / 60).distanceTo(run) < 0.9)
  rig.dispose()
  hats.dispose()
})
