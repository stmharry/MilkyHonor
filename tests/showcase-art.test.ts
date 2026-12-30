import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { clearActorCache, makeActor, type Actor } from '../src/art/index.ts'
import { studioPrograms } from '../src/view/studio-programs.ts'
import { HERO_IDS, SIGNATURES } from '../src/sim/types.ts'

function body(actor: Actor) {
  return actor.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh<
    T.BufferGeometry,
    T.MeshStandardMaterial
  >
}

function compile(material: T.Material) {
  const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
  material.onBeforeCompile(shader, {} as T.WebGLRenderer)
  return shader
}

test('studio preloads eleven distinct shader variants with empty meshes and releases every owner', async () => {
  const keys = new Set<string>()
  let disposed = 0
  const scene = new T.Scene()
  const camera = new T.Camera()
  const gl = {
    async compileAsync(group: T.Group, view: T.Camera, target: T.Scene) {
      assert.equal(view, camera)
      assert.equal(target, scene)
      assert.equal(group.children.length, 11)
      for (const obj of group.children) {
        assert(obj instanceof T.Mesh)
        assert.equal(obj.geometry.getAttribute('position').count, 0)
        assert.equal(obj.geometry.getAttribute('normal').count, 0)
        const material = obj.material as T.MeshStandardMaterial
        const key = material.customProgramCacheKey()
        if (key.endsWith('-skin-coat')) assert.equal(obj.geometry.morphAttributes.position.length, 2)
        keys.add(key + (material.defines?.MH_SCULPTED ? '-glb' : ''))
        compile(material)
        material.addEventListener('dispose', () => disposed++)
      }
      return group
    },
  }
  const programs = studioPrograms(gl as unknown as T.WebGLRenderer, camera, scene)
  await programs.ready
  assert.equal(keys.size, 11)
  assert.equal(scene.children.length, 0)
  assert.equal(disposed, 0)
  programs.dispose()
  assert.equal(disposed, 11)
})

// Companions keep both battle levels in one index buffer. Only the active
// triangles should feed the gallery, even when the full range ends early.
function triangles(g: T.BufferGeometry, label: string) {
  const { index, drawRange } = g
  assert.ok(index, label)
  const { start } = drawRange
  const count = drawRange.count === Infinity ? index.count - start : drawRange.count
  assert.ok(
    start >= 0 && start % 3 === 0 && count > 0 && count % 3 === 0 && start + count <= index.count,
    label,
  )
  const vertices = g.attributes.position.count
  for (let i = start; i < start + count; i++) {
    const vertex = index.array[i]
    if (!Number.isInteger(vertex) || vertex < 0 || vertex >= vertices)
      assert.fail(label + ' invalid index at ' + i)
  }
  return count / 3
}

function checkSurface(full: T.BufferGeometry, gallery: T.BufferGeometry, label: string) {
  assert.equal(triangles(gallery, label), 4 * triangles(full, label), label)
  const count = gallery.attributes.position.count
  assert.ok(count > full.attributes.position.count, label)
  for (const [name, original] of Object.entries(full.attributes)) {
    const attr = gallery.attributes[name]
    assert.equal(attr.count, count, label + ' ' + name)
    assert.equal(attr.itemSize, original.itemSize, label + ' ' + name)
  }
  const sphere = gallery.boundingSphere
  assert.ok(sphere && sphere.center.toArray().every(Number.isFinite), label)
  assert.ok(Number.isFinite(sphere.radius) && sphere.radius > 0, label)

  assert.equal(gallery.morphTargetsRelative, full.morphTargetsRelative, label)
  for (const key of ['position', 'normal'] as const) {
    const targets = gallery.morphAttributes[key] ?? []
    assert.equal(targets.length, full.morphAttributes[key]?.length ?? 0, label)
    for (const target of targets) {
      assert.equal(target.count, count, label)
      assert.equal(target.itemSize, 3, label)
      assert.ok(target.array.some((v) => v !== 0) && target.array.every(Number.isFinite), label)
    }
  }
}

test('showcase subdivides only the full draw of every hero and keeps its rig through detail changes', () => {
  for (const hero of HERO_IDS) {
    const field = makeActor(hero)
    const gallery = makeActor(hero, {}, 'showcase')
    try {
      const battle = body(field)
      const mesh = body(gallery)
      const full = battle.geometry
      const fine = mesh.geometry
      assert.equal(gallery.root.userData.detail, 'showcase', hero)
      assert.ok(Number.isFinite(gallery.height) && gallery.height > 0, hero)
      assert.notEqual(mesh.material.customProgramCacheKey(), battle.material.customProgramCacheKey(), hero)
      checkSurface(full, fine, hero)
      const mask = fine.attributes.coatMask
      assert.ok(mask.normalized && mask.array instanceof Uint8Array && mask.itemSize === 2, hero)
      const { uniforms } = compile(mesh.material)
      assert.deepEqual(uniforms.uCoatBounds.value, fine.userData.coatBounds, hero)
      assert.equal(uniforms.uCoatKind.value, 0, hero)
      assert.equal(uniforms.uSigKind.value, 0, hero)

      assert.equal(mesh.morphTargetInfluences?.length, battle.morphTargetInfluences?.length, hero)
      const { position, normal, skinIndex, skinWeight } = fine.attributes
      const point = new T.Vector3()
      gallery.animate(0.1, { turntable: true, punch: 0.6 })
      gallery.root.updateMatrixWorld(true)
      for (let sample = 0; sample <= 64; sample++) {
        const i = Math.floor(((position.count - 1) * sample) / 64)
        let total = 0
        for (let k = 0; k < 4; k++) {
          const joint = skinIndex.getComponent(i, k)
          const weight = skinWeight.getComponent(i, k)
          assert.ok(Number.isInteger(joint) && joint >= 0 && joint < mesh.skeleton.bones.length, hero)
          assert.ok(weight >= 0 && weight <= 1, hero)
          total += weight
        }
        assert.ok(Math.abs(1 - total) < 1e-5, hero)
        assert.ok(point.fromBufferAttribute(normal, i).toArray().every(Number.isFinite), hero)
        assert.ok(mesh.getVertexPosition(i, point).toArray().every(Number.isFinite), hero)
      }

      field.detail(true)
      assert.ok(triangles(battle.geometry, hero) < triangles(full, hero), hero)
      gallery.detail(true)
      assert.ok(mesh.geometry === fine, hero)
      field.detail(false)
      gallery.detail(false)
      assert.ok(battle.geometry === full && mesh.geometry === fine, hero)
    } finally {
      field.dispose()
      gallery.dispose()
      clearActorCache()
    }
  }
})

test('a signed showcase outfit shares leases, isolates poses and survives reentry and cache clearing', (t) => {
  const look = {
    skin: 'mint',
    signature: SIGNATURES.frog,
    head: 'crown',
    face: 'pixel',
    back: 'cape',
  } as const
  const first = makeActor('frog', look, 'showcase')
  const second = makeActor('frog', look, 'showcase')
  const field = makeActor('frog', look, false)
  const compact = makeActor('frog', look, true)
  const plain = makeActor('frog', { skin: look.skin }, 'showcase')
  const printed = makeActor('frog', { skin: 'porcelain' }, 'showcase')
  const actors = [first, second, field, compact, plain, printed]
  t.after(() => {
    for (const actor of actors) actor.dispose()
    clearActorCache()
  })

  const a = body(first)
  const b = body(second)
  const fine = a.geometry
  assert.ok(fine === b.geometry)
  assert.equal(body(printed).geometry, fine)
  assert.notEqual(body(plain).geometry, fine)
  assert.ok(fine.attributes.position.array === body(plain).geometry.attributes.position.array)
  assert.notDeepEqual(fine.attributes.color.array, body(plain).geometry.attributes.color.array)
  const signed = compile(a.material)
  const print = compile(body(printed).material)
  assert.equal(a.material.customProgramCacheKey(), body(printed).material.customProgramCacheKey())
  assert.deepEqual(a.material.defines, body(printed).material.defines)
  assert.equal(signed.vertexShader, print.vertexShader)
  assert.equal(signed.fragmentShader, print.fragmentShader)
  assert.equal(signed.uniforms.uSigKind.value, 1)
  assert.equal(signed.uniforms.uCoatKind.value, -1)
  assert.deepEqual(signed.uniforms.uSigInlay.value, new T.Color(0xffdf75))
  assert.deepEqual(signed.uniforms.uCoatLow.value, new T.Color(0x53efb2))
  assert.equal(print.uniforms.uSigKind.value, 0)
  assert.equal(print.uniforms.uCoatKind.value, 6)
  assert.deepEqual(print.uniforms.uCoatHigh.value, new T.Color(0x072a99))
  assert.ok(signed.uniforms.studioNeck && print.uniforms.studioNeck)
  checkSurface(body(field).geometry, fine, 'signed frog')
  field.detail(true)
  assert.ok(body(field).geometry === body(compact).geometry)
  assert.notEqual(a.material, b.material)
  assert.notEqual(a.skeleton, b.skeleton)
  assert.notEqual(a.morphTargetInfluences, b.morphTargetInfluences)
  const pose = (mesh: T.SkinnedMesh) => mesh.skeleton.bones.map((bone) => bone.matrixWorld.toArray())
  const rest = pose(b)
  first.animate(0.13, { turntable: true, punch: 1 })
  first.root.updateMatrixWorld(true)
  second.root.updateMatrixWorld(true)
  assert.notDeepEqual(pose(a), rest)
  assert.deepEqual(pose(b), rest)

  assert.ok(first.accessories.length > 3)
  assert.deepEqual(
    first.accessories.map((p) => p.name),
    field.accessories.map((p) => p.name),
  )
  for (const [i, piece] of first.accessories.entries()) {
    const other = second.accessories[i]
    checkSurface(field.accessories[i].geometry, piece.geometry, piece.name)
    assert.ok(piece.geometry === other.geometry)
    assert.notEqual(piece.material, other.material)
    assert.ok(piece.parent instanceof T.Bone && a.skeleton.bones.includes(piece.parent))
    assert.notEqual(piece.parent, other.parent)
  }

  const shared = [fine, ...first.accessories.map((piece) => piece.geometry)]
  const releases = shared.map(() => 0)
  shared.forEach((geometry, i) => geometry.addEventListener('dispose', () => releases[i]++))
  first.releasePreviewBody!()
  first.releasePreviewBody!()
  first.dispose()
  first.dispose()
  assert.deepEqual(
    releases,
    shared.map(() => 0),
  )
  second.dispose()
  assert.deepEqual(
    releases,
    shared.map((geometry) => Number(geometry !== fine)),
  )
  assert.equal(body(printed).geometry, fine)
  assert.equal(print.uniforms.uCoatKind.value, 6)
  printed.releasePreviewBody!()
  assert.equal(releases[0], 1)
  printed.dispose()
  assert.deepEqual(
    releases,
    shared.map(() => 1),
  )

  const again = makeActor('frog', look, 'showcase')
  actors.push(again)
  const warm = body(again).geometry
  assert.ok(warm !== fine)
  for (const key of ['position', 'color', 'finish', 'coatMask']) {
    assert.notEqual(warm.attributes[key], fine.attributes[key], key)
    assert.ok(warm.attributes[key].array === fine.attributes[key].array, key)
  }
  let disposed = 0
  warm.addEventListener('dispose', () => disposed++)
  clearActorCache()
  const fresh = makeActor('frog', look, 'showcase')
  actors.push(fresh)
  assert.equal(disposed, 0)
  assert.ok(body(fresh).geometry.attributes.position.array !== warm.attributes.position.array)
  for (const key of ['color', 'finish', 'coatMask']) {
    const next = body(fresh).geometry.attributes[key]
    assert.notEqual(next.array, warm.attributes[key].array, key)
    assert.deepEqual(next.array, warm.attributes[key].array, key)
  }
  again.dispose()
  assert.equal(disposed, 1)
})
