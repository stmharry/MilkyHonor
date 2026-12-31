import assert from 'node:assert/strict'
import test from 'node:test'
import { Bone, Mesh, Raycaster, SkinnedMesh, Vector3 } from 'three'
import { makeActor } from '../src/art/index.ts'

test('Cat keeps the tilted eye line through a full stalk and blink on Home and in Wardrobe', (t) => {
  const actor = makeActor('cat', {}, 'showcase')
  t.after(() => actor.dispose())
  const left = actor.root.getObjectByName('blink.-1')
  const right = actor.root.getObjectByName('blink.1')
  const paw = actor.root.getObjectByName('hand.1')
  assert.ok(left instanceof Bone && right instanceof Bone && paw instanceof Bone)

  for (const turntable of [true, false]) {
    let blink = false
    let reach = false
    const rest = paw.position.z
    for (let i = 0; i <= 80; i++) {
      actor.animate(i ? 0.05 : 0, { turntable, look: 0.09 * Math.sin(i * 0.05 * 0.84) })
      const line = right.getWorldPosition(new Vector3()).sub(left.getWorldPosition(new Vector3()))
      const degrees = (Math.atan2(line.y, line.x) * 180) / Math.PI
      assert.ok(degrees >= 12 && degrees <= 16, 'eye line ' + degrees)
      blink ||= left.scale.y < 0.1 && right.scale.y < 0.1
      assert.ok(Math.abs(paw.position.y - 0.16) < 1e-5)
      reach ||= paw.position.z > rest + 0.07
    }
    assert.ok(blink && reach)
  }
})

test('Cat keeps three low toe pads on each front paw and can swipe from either side', (t) => {
  const actor = makeActor('cat', {}, 'battle')
  t.after(() => actor.dispose())
  const mesh = actor.root.getObjectByProperty('isSkinnedMesh', true)
  assert.ok(mesh instanceof SkinnedMesh)
  const shape = new Mesh(mesh.geometry, mesh.material)
  const ray = new Raycaster(new Vector3(), new Vector3(0, 0, -1))
  for (const side of [-1, 1]) {
    actor.animate(0, { battle: true })
    const paw = actor.root.getObjectByName('hand.' + side)
    assert.ok(paw instanceof Bone)
    const { x, y } = paw.position
    // Sample the front edge of the bind surface at pad height, then
    // above the paw where the wrist has turned back into the chest.
    const front = (offset: number, height = 0.09) => {
      ray.ray.origin.set(x + offset, height, 2)
      return ray.intersectObject(shape, false)[0].point.z
    }
    const center = front(0)
    assert.ok(center > front(0, 0.23) + 0.2)
    for (const direction of [-1, 1]) {
      const pad = front(direction * 0.125)
      assert.ok(center > pad && pad > front(direction * 0.067) + 0.015)
    }
    actor.animate(0.05, { battle: true, punch: side })
    assert.ok(paw.position.y > y + 0.4)
  }
})
