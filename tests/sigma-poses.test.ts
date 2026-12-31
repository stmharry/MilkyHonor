import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { makeActor, type Pose } from '../src/art/index.ts'

for (const detail of ['showcase', 'battle'] as const) {
  test('Sigma’s amber arms and fingers share the torso print in ' + detail, (t) => {
    const actor = makeActor('sigma', { skin: 'cyber' }, detail)
    t.after(() => actor.dispose())
    const mesh = actor.root.getObjectByProperty('isSkinnedMesh', true)
    assert.ok(mesh instanceof T.SkinnedMesh)
    const { skinIndex, color, coatMask } = mesh.geometry.attributes
    const hands = new Set<string>()
    for (let i = 0; i < skinIndex.count; i++) {
      const name: string = mesh.skeleton.bones[skinIndex.getX(i)].name
      if (!/^(body|arm|triceps|elbow|bend|wrist|hand|index|fingertip)\b/.test(name)) continue
      assert.equal(coatMask.getX(i), 1, name)
      assert.ok(color.getX(i) > color.getY(i) && color.getY(i) > color.getZ(i), name)
      if (name.startsWith('hand.')) hands.add(name)
    }
    assert.deepEqual(hands, new Set(['hand.-1', 'hand.1']))
  })

  test('Sigma crosses his forearms, unfolds to point and refolds in ' + detail, (t) => {
    const actor = makeActor('sigma', {}, detail)
    t.after(() => actor.dispose())
    const { root } = actor
    function pose(p: Pose, dt = 0) {
      actor.animate(dt, p)
      root.updateMatrixWorld(true)
    }
    const body = root.getObjectByName('body')!
    const joint = (name: string) => body.worldToLocal(root.getObjectByName(name)!.getWorldPosition(new T.Vector3()))
    const upper = joint('hand.1')
    const lower = joint('hand.-1')
    assert.ok(upper.x < -0.4 && lower.x > 0.4)
    const crossing = (side: number, hand: T.Vector3) => {
      const elbow = joint('elbow.' + side)
      assert.ok(side * elbow.x > 0.5)
      return elbow.lerp(hand, elbow.x / (elbow.x - hand.x))
    }
    const over = crossing(1, upper)
    const under = crossing(-1, lower)
    assert.ok(over.y > under.y + 0.1 && over.z > under.z + 0.1)

    pose({ look: 0.25, mouth: 1, glance: 1 }, 0.2)
    assert.ok(joint('hand.1').distanceTo(upper) < 1e-6)
    const previous = joint('hand.1')
    for (let i = 1; i <= 20; i++) {
      pose({ halt: i / 20 })
      const hand = joint('hand.1')
      assert.ok(hand.distanceTo(previous) < 0.3)
      assert.ok(joint('hand.-1').distanceTo(lower) < 1e-6)
      previous.copy(hand)
    }
    assert.ok(joint('hand.1').x > 0.8)
    assert.ok(joint('fingertip').y > joint('index').y + 0.09)
    for (const action of [{ speed: 5.8 }, { charge: 1 }]) {
      pose(action, 0.5)
      assert.ok(joint('hand.1').x > 0.7 && joint('hand.-1').x < -0.7)
    }
    pose({}, 1)
    assert.ok(joint('hand.1').distanceTo(upper) < 1e-5)
    assert.ok(joint('hand.-1').distanceTo(lower) < 1e-5)
    assert.ok(Math.abs(new T.Box3().setFromObject(root, true).min.y) < 0.001)
  })
}

test('Sigma lands either fist at close and extended world-space targets', (t) => {
  const actor = makeActor('sigma', {}, 'battle')
  t.after(() => actor.dispose())
  const { root } = actor
  root.position.set(4, 0, -2)
  root.rotation.y = 1.1
  for (const punch of [-1, 1]) {
    for (const distance of [0.8, 2.4]) {
      const punchAt = root.localToWorld(new T.Vector3(0, 1.2, distance))
      actor.animate(0.05, { battle: true, punch, punchAt })
      const hand = root.getObjectByName('hand.' + punch)!
      // The rig leaves 0.185 local units between the wrist and the hit,
      // including when both arm segments extend beyond their bind span.
      const contact = hand.localToWorld(new T.Vector3(0, -0.185 / hand.scale.y, 0))
      assert.ok(contact.distanceTo(punchAt) < 1e-5)
    }
  }
})
