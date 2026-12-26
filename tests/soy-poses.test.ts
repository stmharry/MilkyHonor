import assert from 'node:assert/strict'
import test from 'node:test'
import { Bone, Quaternion, Vector3 } from 'three'
import { makeActor } from '../src/art/index.ts'
import type { Pose } from '../src/art/hero.ts'

for (const low of [false, true])
  test('Soy grips, tilts and raises a full pot in both detail modes, compact=' + low, (t) => {
    const actor = makeActor('soy', { accessory: 'sticker' }, low)
    t.after(() => actor.dispose())
    function joint(name: string) {
      const node = actor.root.getObjectByName(name)
      assert.ok(node instanceof Bone, name)
      return node
    }
    const bowl = joint('bowl'),
      milk = joint('milk')
    assert.equal(milk.parent, bowl)
    assert.equal(actor.root.getObjectByName('sticker')!.parent, bowl)
    const hands = [joint('hand.-1'), joint('hand.1')]
    const offsets = hands.map((node) => node.position.clone())
    const tilt = new Quaternion()
    function take(pose: Pose) {
      actor.animate(0.05, { battle: true, ...pose })
      actor.root.updateMatrixWorld(true)
      for (const [i, hand] of hands.entries()) {
        assert.equal(hand.parent, bowl)
        assert.ok(hand.position.equals(offsets[i]))
      }
      const center = bowl.getWorldPosition(new Vector3())
      const up = new Vector3(0, 1, 0).applyQuaternion(bowl.getWorldQuaternion(tilt))
      const surface = milk.getWorldPosition(new Vector3())
      assert.ok(surface.y > center.y + 0.105)
      return { center, up, foam: milk.rotation.z }
    }
    const idle = take({})
    const run = take({ speed: 5 })
    const toss = take({ slot: 0, castAge: 0.14 })
    const skid = take({ slot: 1, castAge: 0.15 })
    const dip = take({ slot: 2, castAge: 0.12 })
    const heave = take({ slot: 2, castAge: 0.31 })
    assert.notEqual(idle.foam, run.foam)
    assert.ok(Math.abs(run.up.x) < 0.04)
    assert.ok(toss.up.x > 0.23 && skid.up.x < -0.14)
    assert.ok(toss.foam > 0 && skid.foam < 0)
    assert.ok(heave.center.y > dip.center.y + 0.23)
    assert.ok(heave.center.z > idle.center.z + 0.11)
  })
