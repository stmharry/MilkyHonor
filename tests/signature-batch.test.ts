import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import * as T from 'three'
import { makeActor } from '../src/art/index.ts'
import { signatureOf } from '../src/sim/looks.ts'
import { arenas } from '../src/sim/maps.ts'
import type { HeroId, Unit } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { Mirages } from '../src/view/mirages.ts'
import { Puppets } from '../src/view/puppets.ts'
import type { UploadStage } from '../src/view/upload.ts'
import { Wardrobe } from '../src/view/wardrobe.ts'

type Gear = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>

function field(t: TestContext) {
  const scene = new T.Scene()
  const context = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => ({ getContext: () => context }) },
  })
  const pool = new Puppets(scene)
  Reflect.deleteProperty(globalThis, 'document')
  t.after(() => {
    pool.dispose()
    assert.equal(scene.children.length, 0)
  })
  const uploads: T.Object3D[] = []
  const stage = {
    scene: new T.Scene(),
    draw(model: T.Object3D) {
      assert.equal(model.parent, null)
      uploads.push(model)
    },
  } as unknown as UploadStage
  function prime(roster: Unit[], compact: boolean) {
    const seats = roster.map((u) => {
      const seat = { ...u }
      for (const key of ['x', 'z', 'dir', 'state', 'target', 'buffs', 'lastCastAt', 'recallUntil'])
        Object.defineProperty(seat, key, { get: () => assert.fail('Private roster read of ' + key) })
      return seat
    })
    const progress = { heroesDone: 0, heroesTotal: seats.length, batches: 0 }
    const steps = [...pool.prime(stage, arenas.aram, seats, compact, progress)]
    assert.equal(progress.batches, steps.length)
    assert.equal(progress.heroesDone, seats.length)
    assert.ok(scene.children.every((m) => !m.visible && m.name.startsWith('wave-')))
    const gear = uploads.filter((m) => m.name === 'field-accessories')
    assert.equal(gear.length, 1)
    return gear[0] as Gear
  }
  return { scene, pool, uploads, prime }
}

function seat(hero: HeroId, id: number) {
  const u = unit(id, 'hero', id <= 5 ? 0 : 1, { x: id, z: 3 })
  u.hero = hero
  return u
}

test('signature-only upload is private and reuses the right body through TV vision changes', (t) => {
  const { scene, pool, prime, uploads } = field(t)
  const oracle = seat('veil', 6)
  oracle.signature = 'celestialOracle'
  const plain = seat('veil', 1)
  const gear = prime([plain, oracle], false)
  const packed = gear.geometry
  pool.begin(true)
  const a = pool.take(plain, false)
  const b = pool.take(oracle, false)
  assert.ok(uploads.includes(a.group) && uploads.includes(b.group))
  assert.ok(a.caster instanceof T.SkinnedMesh && b.caster instanceof T.SkinnedMesh)
  assert.ok(
    a.caster.material instanceof T.MeshStandardMaterial &&
      b.caster.material instanceof T.MeshStandardMaterial,
  )
  assert.equal(a.caster.geometry, b.caster.geometry)
  assert.notEqual(a.caster.skeleton, b.caster.skeleton)
  assert.notEqual(a.caster.material.userData.coatKey, b.caster.material.userData.coatKey)
  assert.equal(a.actor!.accessories.length, 0)
  assert.ok(b.actor!.accessories.length)
  b.ring.visible = true
  pool.end(1)
  assert.equal(gear.parent, scene)
  assert.equal(gear.geometry, packed)
  pool.begin(true)
  pool.take(oracle, false).actor!.root.visible = false
  pool.end(2)
  assert.equal(a.group.parent, null)
  assert.equal(gear.parent, null)
  assert.ok(!scene.children.some((m) => m instanceof T.InstancedMesh))
  pool.begin(true)
  pool.end(3)
  assert.ok(scene.children.every((m) => !m.visible))
  oracle.recall = 'goldenLotus'
  pool.begin(true)
  assert.equal(pool.take(oracle, false), b)
  pool.end(4)
  assert.equal(gear.parent, scene)
  assert.equal(gear.geometry, packed)
  let releases = 0,
    geometryReleases = 0
  b.caster!.material.addEventListener('dispose', () => releases++)
  a.caster!.geometry.addEventListener('dispose', () => geometryReleases++)
  delete oracle.signature
  pool.begin(true)
  const next = pool.take(oracle, false)
  pool.end(5)
  assert.equal(releases, 1)
  assert.equal(geometryReleases, 0)
  assert.equal(next.caster!.geometry, a.caster!.geometry)
  assert.notEqual(next.caster, a.caster)
  assert.equal(gear.parent, null)
})

test('same named fittings use their own geometry and finish after one wearer leaves sight', () => {
  const scene = new T.Scene()
  const gear = new Wardrobe()
  const base = new T.PlaneGeometry()
  const piece = (red: number, roughness: number) => {
    const g = new T.BufferGeometry()
    g.setIndex(base.index)
    g.setAttribute('position', base.attributes.position)
    g.setAttribute('normal', base.attributes.normal)
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(12).fill(red), 3))
    const mesh = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness }))
    mesh.name = 'crest'
    return mesh
  }
  const first = piece(1, 0.5)
  const second = piece(0, 0.5)
  const third = piece(1, 0.25)
  third.geometry.setAttribute('color', first.geometry.attributes.color)
  first.matrixWorld.makeTranslation(42, 0, 8)
  // A late TV upload can start after the first seat is already on screen.
  gear.begin()
  gear.add('frog', first)
  gear.end(scene)
  const batch = scene.getObjectByName('field-accessories') as Gear
  const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
  batch.material.onBeforeCompile(shader, {} as T.WebGLRenderer)
  const poses = () => {
    Reflect.apply(batch.onBeforeRender, batch, [])
    return (shader.uniforms.worn.value as T.DataTexture).image.data!
  }
  assert.equal(poses()[12], 42)
  gear.begin()
  for (const m of [first, second, third]) gear.add('frog', m)
  gear.warm({
    scene: new T.Scene(),
    draw() {
      assert.equal(batch.parent, null)
      assert.equal(poses()[12], 0)
    },
  } as unknown as UploadStage)
  const g = batch.geometry
  for (const m of [third, second, first]) {
    gear.begin()
    gear.add('frog', m)
    gear.end(scene)
    assert.equal(batch.geometry, g)
    assert.equal(g.drawRange.count, base.index!.count)
    for (let i = 0; i < g.drawRange.count; i++) {
      const vertex = g.index!.getX(i)
      assert.equal(g.attributes.color.getX(vertex), m.geometry.attributes.color.getX(0))
      assert.equal(g.attributes.fitting.getY(vertex), m.material.roughness)
    }
  }
  assert.equal(poses()[12], 42)
  gear.dispose()
  for (const m of [first, second, third]) {
    m.geometry.dispose()
    m.material.dispose()
  }
  base.dispose()
})

test('echoes can share a body buffer but only share a draw when their paint also matches', () => {
  const copies = new Mirages()
  const scene = new T.Scene()
  const actors = [makeActor('tea'), makeActor('tea', { skin: 'cow' }), makeActor('tea', { skin: 'cow' })]
  const bodies = actors.map(
    (actor) =>
      actor.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh<
        T.BufferGeometry,
        T.MeshStandardMaterial
      >,
  )
  assert.ok(bodies.every((mesh) => mesh.geometry === bodies[0].geometry))
  copies.begin()
  for (const mesh of bodies) copies.add('tea', mesh)
  assert.equal(copies.end(scene), 2)
  const groups = scene.children as T.Mesh<T.InstancedBufferGeometry, T.MeshStandardMaterial>[]
  assert.deepEqual(
    groups.map((m) => [m.material.userData.coatKey, m.geometry.instanceCount]),
    [
      [bodies[0].material.userData.coatKey, 1],
      [bodies[1].material.userData.coatKey, 2],
    ],
  )
  copies.dispose()
  actors.forEach((actor) => actor.dispose())
})

test('shared echo surfaces reserve enough rows before first sight and keep independent leases', () => {
  const scene = new T.Scene()
  const doubles = new Mirages()
  const batches: T.Mesh<T.InstancedBufferGeometry>[] = []
  const stage = {
    scene: new T.Scene(),
    draw: (mesh: T.Mesh<T.InstancedBufferGeometry>) => batches.push(mesh),
  } as unknown as UploadStage
  const actor = makeActor('little', { skin: 'mint' })
  const body = actor.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh<
    T.BufferGeometry,
    T.MeshStandardMaterial
  >
  for (let seat = 0; seat < 3; seat++) doubles.warm(stage, 'little', body, 9)
  assert.equal(batches.length, 2)
  let released = 0
  for (const { geometry } of batches) {
    assert.notEqual(geometry.attributes.color, body.geometry.attributes.color)
    assert.equal(geometry.attributes.color.array, body.geometry.attributes.color.array)
    geometry.addEventListener('dispose', () => released++)
  }
  actor.detail(true)
  doubles.begin()
  for (let i = 0; i < 27; i++) doubles.add('little', body)
  assert.equal(doubles.end(scene), 2)
  assert.ok(batches.every((m) => m.parent === scene))
  assert.equal(
    batches.reduce((sum, m) => sum + m.geometry.instanceCount, 0),
    27,
  )
  for (const m of batches) assert.deepEqual(m.geometry.drawRange, body.geometry.drawRange)
  actor.dispose()
  assert.equal(released, 0)
  doubles.dispose()
  assert.equal(released, 2)
  assert.equal(scene.children.length, 0)
})

test('ten dressed seats and all copies stay on the primed batches across quality and fog changes', (t) => {
  const { scene, pool, prime, uploads } = field(t)
  const ids = ['frog', 'dog', 'sigma', 'tea', 'little', 'mai', 'cat', 'veil', 'tea', 'little'] as const
  const roster = ids.map((hero, i) => {
    const u = seat(hero, i + 1)
    u.head = 'exam'
    u.face = 'pixel'
    u.back = 'cape'
    u.signature = signatureOf(hero)
    return u
  })
  const gear = prime(roster, true)
  const packed = gear.geometry
  const doubles = uploads.filter((o) => o.name.startsWith('mirage-'))
  assert.equal(doubles.length, 2)
  const copies = roster.flatMap((u) =>
    Array.from({ length: u.hero === 'tea' ? 4 : u.hero === 'little' ? 9 : 0 }, (_, j) => ({
      ...u,
      owner: u.id,
      id: 100 + u.id * 10 + j,
      kind: 'clone' as const,
    })),
  )
  const visible = [...roster, ...copies]
  const bodies = new Set<T.Object3D>()
  for (let frame = 0; frame < 2; frame++) {
    pool.begin(!!frame)
    const actors = visible.map((u) => pool.take(u, true))
    pool.end(frame)
    for (const p of actors) {
      if (frame) assert.ok(bodies.has(p.caster!))
      bodies.add(p.caster!)
    }
    assert.equal(bodies.size, 36)
    assert.ok(doubles.every((m) => m.parent === scene))
    assert.equal(gear.geometry, packed)
    const pieces = actors.flatMap((p) => p.actor!.accessories)
    assert.ok(pieces.length >= 114)
    assert.ok(pieces.every((m) => !m.visible))
    assert.equal(
      packed.drawRange.count,
      pieces.reduce((sum, m) => sum + m.geometry.index!.count, 0),
    )
    pool.begin(true)
    pool.end(frame + 0.5)
    assert.ok(scene.children.every((m) => !m.visible))
  }
})
