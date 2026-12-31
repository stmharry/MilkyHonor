import assert from 'node:assert/strict'
import test from 'node:test'
import { Bone, Box3, SkinnedMesh, Vector3 } from 'three'
import { makeActor, type Pose } from '../src/art/index.ts'

for (const detail of [false, true, 'battle'] as const)
  test('Soy runs, strikes, flicks, skids and lifts with free hands, detail=' + detail, (t) => {
    const actor = makeActor('soy', { back: 'sticker' }, detail)
    t.after(() => actor.dispose())
    function joint(name: string) {
      const node = actor.root.getObjectByName(name)
      assert.ok(node instanceof Bone, name)
      return node
    }
    const body = joint('body')
    assert.equal(actor.root.getObjectByName('sticker')!.parent, body)
    for (const name of ['bowl', 'milk']) assert.equal(actor.root.getObjectByName(name), undefined)
    const left = joint('hand.-1'), right = joint('hand.1')
    for (const hand of [left, right]) assert.equal(hand.parent?.parent, body)

    function take(pose: Pose) {
      actor.animate(0.05, { battle: true, ...pose })
      actor.root.updateMatrixWorld(true)
      return {
        left: left.getWorldPosition(new Vector3()),
        right: right.getWorldPosition(new Vector3()),
        hip: body.getWorldPosition(new Vector3()),
      }
    }
    const idle = take({})
    for (const hand of [idle.left, idle.right]) {
      assert.ok(hand.y < idle.hip.y && hand.z > 0 && hand.z < 0.22)
      assert.ok(Math.abs(hand.x) > 0.28)
    }
    const run = take({ speed: 5 })
    assert.ok(run.left.z > idle.left.z + 0.06 && run.right.z < idle.right.z - 0.06)
    assert.ok(joint('leg.-1').position.z < joint('leg.1').position.z)
    const strike = take({ punch: 1, swing: 1 })
    assert.ok(strike.right.z > strike.left.z + 0.3)
    const toss = take({ slot: 0, castAge: 0.14 })
    assert.ok(toss.left.y > toss.right.y + 0.18 && toss.left.z > toss.right.z + 0.2)
    const skid = take({ slot: 1, castAge: 0.15 })
    assert.ok(skid.left.z < 0 && skid.right.z < 0 && skid.right.x - skid.left.x > 0.8)
    const dip = take({ slot: 2, castAge: 0.12 })
    const heave = take({ slot: 2, castAge: 0.31 })
    assert.ok(heave.hip.y > dip.hip.y + 0.13)
    for (const side of ['left', 'right'] as const) {
      assert.ok(heave[side].y > dip[side].y + 0.55)
      assert.ok(Math.abs(heave[side].x) > Math.abs(dip[side].x) + 0.14)
    }
    const rest = take({ slot: 2, castAge: 0.85 })
    assert.ok(rest.left.distanceTo(idle.left) < 0.05 && rest.right.distanceTo(idle.right) < 0.05)
  })

test('Soy keeps the cream belly on the front of the torso and protects the doll face and bob from prints', (t) => {
  for (const detail of ['battle', 'showcase'] as const) {
    const actor = makeActor('soy', { skin: 'porcelain' }, detail)
    t.after(() => actor.dispose())
    const mesh = actor.root.getObjectByProperty('isSkinnedMesh', true)
    assert.ok(mesh instanceof SkinnedMesh)
    const { coatMask, position, skinIndex } = mesh.geometry.attributes
    const belly = new Box3()
    const point = new Vector3()
    for (let i = 0; i < position.count; i++) {
      const bone = mesh.skeleton.bones[skinIndex.getX(i)].name
      if (bone === 'bob' || bone === 'head') assert.equal(coatMask.getX(i), 0)
      if (bone === 'body' && coatMask.getX(i) === 0)
        belly.expandByPoint(point.fromBufferAttribute(position, i))
    }
    assert.ok(belly.min.z > 0.18 && belly.min.y > 0.2 && belly.max.y < 0.9)
    assert.ok(belly.min.x < -0.25 && belly.max.x > 0.25 && belly.max.y - belly.min.y > 0.55)
  }
})
