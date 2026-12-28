import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { clearActorCache, makeActor, type Actor } from '../src/art/index.ts'
import { MeshBuilder } from '../src/art/mesh.ts'
import { HERO_IDS } from '../src/sim/types.ts'

function body(actor: Actor) {
  return actor.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh<
    T.BufferGeometry,
    T.MeshStandardMaterial
  >
}

function pose(actor: Actor) {
  actor.animate(0.13, { battle: true, speed: 4, punch: 0.65, look: 0.34, hurt: 0.5 })
  actor.root.updateMatrixWorld(true)
  return body(actor).skeleton.bones.map((b) => b.matrixWorld.toArray())
}

test('warm skeletons reproduce the original pose without tessellating or writing weights again', (t) => {
  clearActorCache()
  for (const hero of HERO_IDS) {
    const first = makeActor(hero, { skin: 'mint', head: 'boba', face: 'shades', back: 'sticker' })
    const full = body(first).geometry
    first.detail(true)
    const compact = body(first).geometry
    const expected = pose(first)
    const height = first.height
    first.dispose()

    const vertices = t.mock.method(MeshBuilder.prototype, 'vertex', () =>
      assert.fail(hero + ' repeated tessellation'),
    )
    const repeat = makeActor(hero, { skin: 'mint', head: 'boba', face: 'shades', back: 'sticker' }, true)
    const other = makeActor(hero, { skin: 'sky' })
    vertices.mock.restore()
    assert.equal(repeat.height, height, hero)
    assert.deepEqual(pose(repeat), expected, hero)
    const low = body(repeat).geometry
    assert.notEqual(low, compact)
    assert.equal(low.attributes.color.array, compact.attributes.color.array)
    assert.equal(low.attributes.skinWeight.array, compact.attributes.skinWeight.array)
    repeat.detail(false)
    const plain = body(repeat).geometry
    const sky = body(other).geometry
    for (const name of ['position', 'normal', 'skinIndex', 'skinWeight', 'finish', 'mark']) {
      if (!full.hasAttribute(name)) continue
      assert.equal(plain.attributes[name].array, full.attributes[name].array, hero)
      assert.equal(plain.attributes[name].array, sky.attributes[name].array, hero)
      assert.notEqual(plain.attributes[name], sky.attributes[name], hero)
    }
    assert.equal(plain.index!.array, sky.index!.array)
    assert.notEqual(plain.attributes.color.array, sky.attributes.color.array)
    repeat.dispose()
    other.dispose()
  }
})

test('identical costumes share geometry while pose, material, marks and detail remain local', () => {
  const look = { skin: 'peach', head: 'exam', face: 'pacifier', back: 'frame' } as const
  const a = makeActor('little', look),
    b = makeActor('little', look)
  const left = body(a),
    right = body(b)
  const full = left.geometry
  assert.equal(full, right.geometry)
  assert.equal(full.attributes.finish.normalized, true)
  assert.notEqual(left.skeleton, right.skeleton)
  assert.notEqual(left.material, right.material)
  assert.equal(a.accessories.length, 3)
  for (const [i, piece] of a.accessories.entries()) {
    assert.equal(piece.geometry, b.accessories[i].geometry)
    assert.notEqual(piece.material, b.accessories[i].material)
    assert.notEqual(piece.parent, b.accessories[i].parent)
  }
  const shader = () =>
    ({ ...T.ShaderLib.standard, uniforms: {} }) as Parameters<T.Material['onBeforeCompile']>[0]
  const x = shader(),
    y = shader()
  left.material.onBeforeCompile(x, {} as T.WebGLRenderer)
  right.material.onBeforeCompile(y, {} as T.WebGLRenderer)
  assert.ok(x.uniforms.inkColor && y.uniforms.inkColor)
  assert.notEqual(x.uniforms.inkColor.value, y.uniforms.inkColor.value)

  const rest = right.skeleton.bones.map((b) => b.matrixWorld.toArray())
  assert.notDeepEqual(pose(a), rest)
  b.root.updateMatrixWorld(true)
  assert.deepEqual(
    right.skeleton.bones.map((b) => b.matrixWorld.toArray()),
    rest,
  )
  assert.equal(right.material.emissive.getHex(), 0)
  assert.notEqual(left.material.emissive.getHex(), 0)
  a.detail(true)
  const low = left.geometry
  assert.ok(low.drawRange.start > 0)
  assert.equal(right.geometry.drawRange.start, 0)
  assert.equal(low.attributes.color.array, full.attributes.color.array)
  b.detail(true)
  assert.equal(right.geometry, low)
  a.detail(false)
  assert.equal(left.geometry, full)
  assert.equal(right.geometry, low)

  let releases = 0
  for (const g of [full, low, ...a.accessories.map((piece) => piece.geometry)])
    g.addEventListener('dispose', () => releases++)
  left.skeleton.computeBoneTexture()
  right.skeleton.computeBoneTexture()
  a.dispose()
  a.dispose()
  assert.equal(releases, 0)
  assert.equal(left.skeleton.boneTexture, null)
  assert.ok(right.skeleton.boneTexture)
  b.detail(false)
  pose(b)
  b.dispose()
  b.dispose()
  assert.equal(releases, 5)
  assert.equal(right.skeleton.boneTexture, null)
})

test('dye leaves classic paint untouched and cache clearing respects live owners', () => {
  const a = makeActor('frog')
  const original = body(a).geometry
  const paint = original.attributes.color.array.slice()
  const b = makeActor('frog', { skin: 'sky' })
  const c = makeActor('frog', { skin: 'sky' })
  const sky = body(b).geometry
  assert.equal(sky, body(c).geometry)
  assert.deepEqual(original.attributes.color.array, paint)
  assert.notDeepEqual(sky.attributes.color.array, paint)
  assert.equal(sky.morphAttributes.position![0].array, original.morphAttributes.position![0].array)
  assert.notEqual(body(b).morphTargetInfluences, body(c).morphTargetInfluences)
  const eyes = a.root
    .getObjectsByProperty('isMesh', true)
    .filter((node) => !(node instanceof T.SkinnedMesh)) as T.Mesh[]
  assert.equal(eyes.length, 2)
  assert.equal(eyes[0].geometry, eyes[1].geometry)
  assert.notEqual(eyes[0].material, eyes[1].material)
  let disposed = 0,
    eyeReleases = 0
  eyes[0].geometry.addEventListener('dispose', () => eyeReleases++)
  sky.addEventListener('dispose', () => disposed++)
  clearActorCache()
  clearActorCache()
  const fresh = makeActor('frog', { skin: 'sky' })
  assert.notEqual(body(fresh).geometry.attributes.position.array, sky.attributes.position.array)
  assert.deepEqual(body(fresh).geometry.attributes.color.array, sky.attributes.color.array)
  b.dispose()
  assert.equal(disposed, 0)
  pose(c)
  c.dispose()
  assert.equal(disposed, 1)
  assert.equal(eyeReleases, 0)
  a.dispose()
  assert.equal(eyeReleases, 1)
  fresh.dispose()
  clearActorCache()
  assert.equal(disposed, 1)
})
