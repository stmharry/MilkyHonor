import assert from 'node:assert/strict'
import test from 'node:test'
import { Bone, Box3, Mesh, Raycaster, SkinnedMesh, Vector3 } from 'three'
import { makeActor, type Actor, type Pose } from '../src/art/index.ts'
import { SIGNATURES, SKINS, SLOT_ITEMS } from '../src/sim/types.ts'

const home: Pose = { turntable: true, stance: 'walk' }
// The Home gesture uses a shorter reach than a battle punch.
const salute: Pose = { ...home, punch: 0.36, swing: 0.26, air: 0.13, mouth: 1 }

function probe(actor: Actor) {
  const mesh = actor.root.getObjectByProperty('isSkinnedMesh', true)
  assert.ok(mesh instanceof SkinnedMesh)
  function joint(name: string) {
    const node = actor.root.getObjectByName(name)
    assert.ok(node instanceof Bone, name)
    return node
  }
  const body = joint('body'), head = joint('head'), tip = joint('tip')
  // Split the sole vertices in bind space, before a stride or a wave can
  // move a paw across an axis. Joint pivots alone don't prove floor contact.
  const soles: number[][] = [[], [], [], []]
  const { position } = mesh.geometry.attributes
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) > 0.1) continue
    const front = position.getZ(i) > 0, right = position.getX(i) > 0
    soles[(front ? 0 : 2) + Number(right)].push(i)
  }
  for (const sole of soles) assert.ok(sole.length > 0)
  const point = new Vector3()
  return (pose: Pose, dt = 0.05) => {
    actor.animate(dt, pose)
    actor.root.updateMatrixWorld(true)
    const paws = soles.map((indices) => {
      const box = new Box3()
      for (const i of indices) box.expandByPoint(mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld))
      return { floor: box.min.y, center: box.getCenter(new Vector3()) }
    })
    return {
      paws,
      scale: mesh.matrixWorld.getMaxScaleOnAxis(),
      spine: body.getWorldDirection(new Vector3()),
      neck: head.getWorldPosition(new Vector3()),
      gaze: head.getWorldDirection(new Vector3()),
      tail: tip.getWorldPosition(new Vector3()),
    }
  }
}

function span(values: number[]) {
  return Math.max(...values) - Math.min(...values)
}

test('the Home hound stands on four separated paws with a level back and an upright head', (t) => {
  const actor = makeActor('dog', {}, 'showcase')
  t.after(() => actor.dispose())
  const take = probe(actor)
  for (const look of [-0.09, 0, 0.09]) {
    const { paws, scale, spine, neck, gaze } = take({ ...home, look }, 0.3)
    assert.ok(Math.abs(scale - 0.603) < 0.01, 'preserve the hound’s original scale')
    assert.ok(Math.abs(spine.y) < 0.3, 'the torso should not rear up')
    assert.ok(Math.abs(gaze.y) < 0.4 && gaze.z > 0.7, 'chin stays level')
    assert.ok(neck.y > 0.65 && neck.z > 0.15, 'head above the forelegs')
    for (const { floor } of paws) assert.ok(Math.abs(floor) < 0.015, 'sole at ' + floor)
    const [a, b, c, d] = paws.map((paw) => paw.center)
    assert.ok(b.x - a.x > 0.25 && d.x - c.x > 0.25)
    assert.ok(a.z - c.z > 0.6 && b.z - d.z > 0.6)
  }
})

test('Home salute raises one forepaw forward, keeps three planted and returns to rest', (t) => {
  const actor = makeActor('dog', {}, 'showcase')
  t.after(() => actor.dispose())
  const take = probe(actor)
  const idle = take(home)
  const wave = take(salute, 0.16)
  const lifted = wave.paws.findIndex((paw) => paw.floor > 0.075)
  assert.ok(lifted === 0 || lifted === 1, 'one raised front paw')
  assert.ok(wave.paws[lifted].center.y > idle.paws[lifted].center.y + 0.09)
  assert.ok(wave.paws[lifted].center.z > idle.paws[lifted].center.z + 0.06)
  for (const [i, paw] of wave.paws.entries()) {
    if (i !== lifted) assert.ok(Math.abs(paw.floor) < 0.025, 'support paw at ' + paw.floor)
  }
  for (const paw of take(home, 0.5).paws) assert.ok(Math.abs(paw.floor) < 0.015)
})

test('the tail wags behind the rump and a glance breaks into a quick chuckle', (t) => {
  const actor = makeActor('dog', {}, 'showcase')
  t.after(() => actor.dispose())
  const take = probe(actor)
  // Sample a full idle cycle without relying on the start phase of the laugh.
  const frames = Array.from({ length: 120 }, () => take(home))
  for (const { tail, paws } of frames) {
    assert.ok(tail.z < paws[2].center.z && tail.y > 0.4, 'tail stays up behind the hind paws')
  }
  assert.ok(span(frames.map((f) => f.tail.x)) > 0.09, 'side-to-side wag')
  assert.ok(span(frames.map((f) => f.gaze.x)) > 0.2, 'turn to glance')
  const nods = frames.slice(1).map((f, i) => f.gaze.y - frames[i].gaze.y)
  for (const sign of [-1, 1]) {
    assert.ok(nods.filter((dy) => sign * dy > 0.03).length >= 2, 'repeated bobbing faster than breathing')
  }
})

for (const compact of [false, true]) {
  test('battle trot alternates diagonal paw pairs, compact=' + compact, (t) => {
    const actor = makeActor('dog', {}, compact)
    t.after(() => actor.dispose())
    const take = probe(actor)
    const idle = take({ battle: true })
    assert.ok(Math.abs(idle.scale - 0.603) < 0.01 && Math.abs(idle.spine.y) < 0.3)
    for (const paw of idle.paws) assert.ok(Math.abs(paw.floor) < 0.015)
    const run = { battle: true, speed: 5 }
    take(run, 0.3)
    const steps = Array.from({ length: 20 }, () => take(run).paws)
    for (const [a, b, c, d] of [[0, 3, 1, 2], [1, 2, 0, 3]]) {
      assert.ok(steps.some((p) =>
        p[a].floor > 0.05 && p[b].floor > 0.05 &&
        Math.abs(p[c].floor) < 0.02 && Math.abs(p[d].floor) < 0.02
      ), 'diagonal ' + a + '/' + b)
    }
    for (let i = 0; i < 4; i++) assert.ok(span(steps.map((p) => p[i].center.z)) > 0.2, 'stride ' + i)
  })
}

test('Dog’s full monocle rim clears the cheek and rests against the brow', (t) => {
  const actor = makeActor('dog', { face: 'monocle' }, 'showcase')
  t.after(() => actor.dispose())
  const mesh = actor.root.getObjectByProperty('isSkinnedMesh', true)
  assert.ok(mesh instanceof SkinnedMesh)
  // Compare the centre line of the gold torus to the unposed head. Both
  // move with the skull, so this fit is independent of the idle tilt.
  const skin = new Mesh(mesh.geometry, mesh.material)
  const lens = actor.accessories[0]
  lens.updateMatrix()
  const head = mesh.skeleton.bones.indexOf(lens.parent as Bone)
  const bind = mesh.skeleton.boneInverses[head].clone().invert().multiply(lens.matrix)
  const ray = new Raycaster(new Vector3(), new Vector3(0, 0, -1))
  const gaps = Array.from({ length: 16 }, (_, i) => {
    const a = (Math.PI * i) / 8
    const p = new Vector3(0.468 * Math.cos(a), 0.468 * Math.sin(a), 0).applyMatrix4(bind)
    ray.ray.origin.set(p.x, p.y, 3)
    const [hit] = ray.intersectObject(skin, false)
    assert.ok(hit)
    return p.z - hit.point.z
  })
  assert.ok(Math.min(...gaps) > 0 && Math.max(...gaps) < 0.08)
  assert.ok(Math.min(...gaps.slice(0, 8)) < 0.02 && Math.min(...gaps.slice(8)) < 0.02)
})

test('all hound coatings, accessory slots and Starlight Courier fit the moving showcase rig', () => {
  // Rotate through complete outfits instead of a Cartesian product.
  for (const [i, skin] of SKINS.entries()) {
    const j = i % SLOT_ITEMS.head.length
    const head = SLOT_ITEMS.head[j], face = SLOT_ITEMS.face[j], back = SLOT_ITEMS.back[j]
    const actor = makeActor('dog', { skin, head, face, back, signature: SIGNATURES.dog }, 'showcase')
    try {
      assert.deepEqual(actor.accessories.map((p) => p.name), [head, face, back, 'signature/starCourier/body'])
      const mesh = actor.root.getObjectByProperty('isSkinnedMesh', true)
      assert.ok(mesh instanceof SkinnedMesh)
      const { color, position } = mesh.geometry.attributes
      assert.equal(color.count, position.count, skin)
      assert.ok(color.array.every(Number.isFinite), skin)
      for (const pose of [home, salute]) {
        actor.animate(0.15, pose)
        actor.root.updateMatrixWorld(true)
        const neck = actor.root.getObjectByName('head')!.getWorldPosition(new Vector3())
        for (const piece of actor.accessories) {
          const label = skin + '/' + piece.name
          const bounds = new Box3().setFromObject(piece, true)
          assert.ok(!bounds.isEmpty() && bounds.min.y > 0 && bounds.max.y < actor.height + 0.25, label)
          const center = bounds.getCenter(new Vector3())
          assert.ok(Math.hypot(center.x, center.z) < 1, label)
          if (piece.name === head) assert.ok(center.y > neck.y + 0.3, label)
          if (piece.name === face) assert.ok(center.z > neck.z && center.y > neck.y, label)
          if (piece.name.startsWith('signature/')) {
            assert.ok(bounds.min.x < -0.3 && bounds.max.x > 0.3 && center.z < neck.z, label)
          }
        }
      }
    } finally {
      actor.dispose()
    }
  }
})
