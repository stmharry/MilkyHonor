import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { bodySkin, legWidth } from '../src/art/form.ts'
import { clearActorCache, makeActor, type Actor, type Pose } from '../src/art/index.ts'
import { MeshBuilder } from '../src/art/mesh.ts'
import { signatureOf } from '../src/sim/looks.ts'
import { HERO_IDS } from '../src/sim/types.ts'

function body(actor: Actor) {
  return actor.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh
}

function influences(mesh: T.SkinnedMesh) {
  const { skinIndex, skinWeight } = mesh.geometry.attributes
  const joints = new Set<number>()
  for (let i = 0; i < skinWeight.count; i++) {
    let sum = 0
    for (let k = 0; k < 4; k++) {
      const joint = skinIndex.getComponent(i, k)
      const weight = skinWeight.getComponent(i, k)
      assert.ok(Number.isInteger(joint) && joint >= 0 && joint < mesh.skeleton.bones.length)
      assert.ok(weight >= 0 && weight <= 1)
      if (weight) joints.add(joint)
      sum += weight
    }
    assert.ok(Math.abs(sum - 1) < 1e-5)
  }
  return joints
}

test('battle keeps one packed, articulated surface per hero at both quality settings', (t) => {
  const counts: string[] = []
  const poses: Pose[] = [{ speed: 5 }, { punch: 1 }, { roll: 0.66 }, { slot: 1, castAge: 0.25 }]
  for (const hero of HERO_IDS) {
    const field = makeActor(hero, {}, 'battle')
    const original = makeActor(hero)
    try {
      const mesh = body(field)
      const reference = body(original)
      const g = mesh.geometry
      const index = g.index!
      const count = index.count / 3
      counts.push(hero + ' ' + count)
      assert.equal(g.drawRange.start, 0)
      assert.equal(Math.min(g.drawRange.count, index.count), index.count)
      assert.ok(Number.isInteger(count) && count >= 3000 && count <= 5000, hero + ' ' + count)
      const n = g.attributes.position.count
      assert.ok(n < reference.geometry.attributes.position.count, hero)
      assert.ok(index.array.every((i) => i < n), hero)
      assert.equal(new Set(index.array).size, n, hero)
      for (const name of Object.keys(reference.geometry.attributes)) {
        assert.equal(g.attributes[name].count, n, hero + ' ' + name)
        assert.equal(g.attributes[name].normalized, reference.geometry.attributes[name].normalized)
      }
      assert.deepEqual(influences(mesh), influences(reference), hero)
      for (const key of ['position', 'normal'] as const) {
        const targets = g.morphAttributes[key] ?? []
        assert.equal(targets.length, reference.geometry.morphAttributes[key]?.length ?? 0)
        for (const target of targets) {
          assert.equal(target.count, n)
          assert.ok(target.array.every(Number.isFinite) && target.array.some((v) => v !== 0))
        }
      }
      assert.equal(field.height, original.height)
      for (const [i, pose] of poses.entries()) {
        field.detail(i % 2 === 0)
        assert.equal(mesh.geometry, g, hero)
        const [a, b] = [field, original].map((actor) => {
          actor.animate(0.1, { ...pose, battle: true })
          actor.root.updateMatrixWorld(true)
          return new T.Box3().setFromObject(actor.root, true)
        })
        // Include the moving eye domes, extremities and ground contacts.
        assert.ok(a.min.distanceTo(b.min) < 0.03 && a.max.distanceTo(b.max) < 0.03, hero)
      }
    } finally {
      field.dispose()
      original.dispose()
    }
  }
  t.diagnostic('Skinned triangles per hero — ' + counts.join(', '))
})

test('Frog and Powder keep three distinct toe tips on both battle feet', () => {
  const ray = new T.Raycaster()
  ray.ray.direction.set(0, 0, -1)
  const material = new T.MeshBasicMaterial({ side: T.DoubleSide })
  try {
    for (const pink of [false, true]) {
      const model = new T.Mesh(bodySkin(pink, 'battle'), material)
      for (const side of [-1, 1]) {
        // Sample the front edge of the web at pad height in the bind pose.
        const edge = (x: number) => {
          ray.ray.origin.set(side * legWidth + x, 0.047, 1)
          return ray.intersectObject(model, false)[0].point.z
        }
        const center = edge(0)
        for (const direction of [-1, 1]) {
          const tip = edge(direction * 0.094)
          const gap = edge(direction * 0.048)
          assert.ok(center > tip && tip > gap + 0.01, 'each toe must project beyond the web')
        }
      }
    }
  } finally {
    material.dispose()
  }
})

test('battle copies share paint and outfit geometry, retain separate poses and release on last use', (t) => {
  clearActorCache()
  for (const hero of ['frog', 'dog', 'sigma', 'mai', 'cat', 'veil', 'little', 'tea'] as const) {
    const look = {
      skin: 'porcelain',
      signature: signatureOf(hero),
      head: 'exam',
      face: 'shades',
      back: 'sticker',
    } as const
    const a = makeActor(hero, look, 'battle')
    const first = body(a)
    const geometry = first.geometry
    const mock = t.mock.method(MeshBuilder.prototype, 'vertex', () => assert.fail(hero + ' rebuilt'))
    const b = makeActor(hero, look, 'battle')
    a.detail(true)
    b.detail(false)
    mock.mock.restore()
    const second = body(b)
    assert.equal(geometry, second.geometry)
    assert.notEqual(first.skeleton, second.skeleton)
    assert.notEqual(first.material, second.material)
    assert.ok(first.material instanceof T.MeshStandardMaterial)
    const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
    first.material.onBeforeCompile(shader, {} as T.WebGLRenderer)
    assert.ok(shader.uniforms.uCoatKind.value > 0)
    assert.equal(shader.uniforms.uSigKind.value > 0, !!look.signature)
    assert.match(shader.fragmentShader, /applyCoat\(diffuseColor\.rgb, surface\)/)
    assert.equal(geometry.attributes.coatMask.normalized, true)
    assert.ok(geometry.attributes.coatMask.array.some((v, i) => i % 2 === 0 && v > 0))
    assert.ok(a.accessories.length >= 3)
    for (const [i, piece] of a.accessories.entries()) {
      assert.equal(piece.geometry, b.accessories[i].geometry)
      assert.notEqual(piece.parent, b.accessories[i].parent)
    }
    let disposed = 0
    geometry.addEventListener('dispose', () => disposed++)
    a.dispose()
    assert.equal(disposed, 0)
    b.animate(0.1, { battle: true, speed: 4 })
    b.dispose()
    assert.equal(disposed, 1)
  }
  clearActorCache()
})
