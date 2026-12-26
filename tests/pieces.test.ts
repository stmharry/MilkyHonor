import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { unit } from '../src/sim/units.ts'
import { makePiece } from '../src/view/pieces.ts'

type Piece = ReturnType<typeof makePiece>
const soldiers = ['melee','ranged','siege','super','vanguard'] as const
const camps = ['red','blue','sprite','tyrant','overlord','boar','wisp'] as const

function surface(piece: Piece) {
  const [mesh] = piece.root.children
  assert.equal(piece.root.children.length,1)
  assert.ok(mesh instanceof T.SkinnedMesh)
  assert.equal(mesh.geometry.groups.length,0)
  assert.ok(!Array.isArray(mesh.material))
  return mesh
}

function pose(piece: Piece) {
  piece.root.updateMatrixWorld(true)
  const bones = surface(piece).skeleton.bones
  const transforms = bones.flatMap(b=>b.matrixWorld.elements)
  assert.ok(transforms.every(Number.isFinite))
  return transforms
}

test('all pieces stand at the advertised height and respond to combat without moving their root',()=>{
  for (const kind of ['tower','crystal',...soldiers,...camps] as const) {
    const team = camps.some(k=>k===kind) ? 2 : 0
    const u = unit(13,kind,team,{x:5,z:4})
    const piece = makePiece(kind,team,1)
    const {root,height} = piece
    const box = new T.Box3().setFromObject(root,true)
    assert.ok(Math.abs(box.max.y-height)<.001,kind)
    assert.ok(Math.abs(box.min.y)<(kind==='wisp' ? .08 : .001),kind)
    if (kind==='tower'||kind==='crystal') {
      assert.ok(Math.abs(height-(kind==='tower' ? 4.3 : 4.6))<.05)
      assert.ok(Math.abs(box.max.x-(kind==='tower' ? 1.4 : 2))<.01)
    }
    if (kind==='melee'||kind==='ranged') assert.ok(Math.abs(height-1.1)<.06)
    root.position.set(5,0,4)
    root.rotation.y = .43
    const step = ()=>{ piece.update(u,3,.05); return pose(piece) }
    const idle = step()
    u.lastAttackAt = 2.92
    assert.notDeepEqual(step(),idle,kind)
    u.lastAttackAt = -10
    u.lastHitAt = 2.96
    assert.notDeepEqual(step(),idle,kind)
    u.lastHitAt = -10
    assert.deepEqual(step(),idle,kind)
    if (kind!=='tower' && kind!=='crystal') {
      u.moving = true
      assert.notDeepEqual(step(),idle,kind)
    }
    assert.deepEqual(root.position.toArray(),[5,0,4])
    assert.equal(root.rotation.y,.43)
    piece.dispose()
  }
})

test('matching units share only the baked surface and release it when the last leaves',()=>{
  const a = makePiece('melee',1,0)
  const b = makePiece('melee',1,0)
  const other = makePiece('melee',0,0)
  const x = surface(a), y = surface(b)
  assert.equal(x.geometry,y.geometry)
  assert.notEqual(x.geometry,surface(other).geometry)
  assert.notEqual(x.skeleton,y.skeleton)
  assert.notEqual(x.material,y.material)
  const releases = {geometry:0,material:0,texture:0}
  x.geometry.addEventListener('dispose',()=>releases.geometry++)
  x.material.addEventListener('dispose',()=>releases.material++)
  x.skeleton.computeBoneTexture()
  x.skeleton.boneTexture!.addEventListener('dispose',()=>releases.texture++)
  a.dispose()
  a.dispose()
  assert.deepEqual(releases,{geometry:0,material:1,texture:1})
  b.update(unit(2,'melee',1,{x:0,z:0}),4,.04)
  pose(b)
  b.dispose()
  assert.equal(releases.geometry,1)
  other.dispose()
})
