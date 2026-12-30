import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { arenas } from '../src/sim/maps.ts'
import type { UploadStage } from '../src/view/upload.ts'
import { unit } from '../src/sim/units.ts'
import { Puppets } from '../src/view/puppets.ts'
import { makePiece } from '../src/view/pieces.ts'

function puppets(scene: T.Scene) {
  // Only the shared contact shadow needs a canvas.
  const context = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => ({ getContext: () => context }) },
  })
  try {
    return new Puppets(scene)
  } finally {
    Reflect.deleteProperty(globalThis, 'document')
  }
}

test('ground program warm-up stages a textured shadow and coloured ring without adding units', () => {
  const scene = new T.Scene()
  const pool = puppets(scene)
  const models: T.InstancedMesh[] = []
  pool.warmGround({
    draw(mesh: T.InstancedMesh) {
      assert(!mesh.parent)
      assert.equal(mesh.count, 1)
      models.push(mesh)
    },
  } as unknown as UploadStage)
  assert.equal(models.length, 2)
  assert.ok((models[0].material as T.MeshBasicMaterial).map)
  assert.ok(models[1].instanceColor)
  assert(models.every((mesh) => !mesh.count && !mesh.parent))
  pool.dispose()
})

test('fog detaches the roster, forgets clones and permits promotion and cosmetic changes', () => {
  const scene = new T.Scene()
  const pool = puppets(scene)
  const hero = unit(1, 'hero', 0, { x: 1, z: 2 })
  hero.hero = 'tea'
  const clone = { ...hero, kind: 'clone' as const, id: 2 }
  pool.begin(false)
  const first = pool.take(hero, true)
  const double = pool.take(clone, false)
  pool.end(1)
  assert.equal(scene.children.filter((o) => o instanceof T.Group).length, 1)
  assert.ok(scene.getObjectByName('mirage-tea')?.visible)
  assert.equal(
    (scene.getObjectByName('mirage-tea') as T.Mesh<T.InstancedBufferGeometry>).geometry.instanceCount,
    1,
  )
  assert.equal(scene.children.find((o) => o instanceof T.InstancedMesh)?.count, 2)
  first.actor!.root.visible = first.shade.visible = false
  first.actor!.root.position.y = -1
  first.poseSpeed = 5
  first.ring.visible = true
  pool.begin(false)
  pool.end(15)
  assert.equal(first.group.parent, null)
  assert.equal(scene.children.length, 0)
  assert.equal(first.group.visible, false)
  assert.equal(double.group.children.length, 0)
  hero.x = 38
  hero.dir = { x: 0, z: -1 }
  pool.begin(false)
  const returned = pool.take(hero, false)
  assert.equal(returned, first)
  assert.equal(returned.low, false)
  assert.equal(returned.group.visible, true)
  assert.equal(returned.shade.visible, true)
  assert.equal(returned.actor!.root.visible, true)
  assert.equal(returned.actor!.root.position.y, 0)
  assert.equal(returned.ring.visible, false)
  assert.equal(returned.poseSpeed, 0)
  assert.deepEqual(returned.group.position.toArray(), [38, 0, 2])
  assert.equal(returned.actor!.root.rotation.y, Math.PI)
  hero.skin = 'mint'
  const dressed = pool.take(hero, false)
  assert.notEqual(dressed, first)
  assert.equal(first.group.children.length, 0)
  let previous = dressed
  for (const look of [{ head: 'exam' }, { face: 'shades' }, { back: 'chain' }, { head: undefined }]) {
    Object.assign(hero, look)
    const current = pool.take(hero, false)
    assert.notEqual(current, previous)
    assert.equal(previous.group.children.length, 0)
    previous = current
  }
  assert.deepEqual(previous.actor!.accessories.map((m) => m.name), ['shades', 'chain'])
  hero.hero = 'veil'
  assert.equal(pool.take(hero, false).actor!.root.name, 'veil')
  assert.equal(previous.group.children.length, 0)
  pool.dispose()
  assert.equal(scene.children.length, 0)
})

test('a new wave reuses only its own team and kind, resets gait and releases idle GPU resources', () => {
  const scene = new T.Scene()
  const pool = puppets(scene)
  const minion = unit(7, 'siege', 1, { x: 1, z: 3 })
  pool.begin(false)
  const old = pool.take(minion, false)
  const mesh = old.piece!.root.children[0] as T.SkinnedMesh<T.BufferGeometry, T.MeshPhongMaterial>
  let released = 0
  mesh.geometry.addEventListener('dispose', () => released++)
  mesh.material.addEventListener('dispose', () => released++)
  mesh.skeleton.computeBoneTexture()
  mesh.skeleton.boneTexture!.addEventListener('dispose', () => released++)
  minion.moving = true
  minion.lastHitAt = 0.96
  minion.stats.speed = 5
  old.piece!.update(minion, 1, 0.12)
  old.piece!.fade(true)
  pool.end(1)
  pool.begin(false)
  pool.end(10)
  assert.equal(released, 0)
  pool.begin(false)
  assert.notEqual(pool.take({ ...minion, team: 0, id: 8 }, false), old)
  assert.notEqual(pool.take({ ...minion, kind: 'super', id: 9 }, false), old)
  const next = unit(10, 'siege', 1, { x: 28, z: 33 })
  const fresh = pool.take(next, false)
  assert.equal(fresh, old)
  assert.deepEqual(fresh.group.position.toArray(), [28, 0, 33])
  assert.equal(mesh.material.transparent, false)
  assert.equal(mesh.material.emissive.getHex(), 0)
  const comparison = makePiece('siege', 1, 0)
  const pose = (piece: typeof comparison) => {
    piece.update(next, 11, 0.05)
    piece.root.updateMatrixWorld(true)
    return (piece.root.children[0] as T.SkinnedMesh).skeleton.bones.flatMap((b) => b.matrix.elements)
  }
  assert.deepEqual(pose(fresh.piece!), pose(comparison))
  comparison.dispose()
  pool.end(1)
  pool.begin(false)
  pool.end(1)
  pool.dispose()
  assert.equal(released, 3)
})

test('each reserve caps idle soldiers and releases the overflow immediately', () => {
  const pool = puppets(new T.Scene())
  pool.begin(false)
  const troops = Array.from({ length: 9 }, (_, i) =>
    pool.take(unit(i + 1, 'melee', 0, { x: i, z: 2 }), false),
  )
  pool.begin(false)
  pool.end(1)
  assert.equal(troops.filter((p) => p.group.children.length).length, 6)
  pool.dispose()
  assert.ok(troops.every((p) => !p.group.children.length))
})

test('even a changing broadcast roster retains at most ten hero rigs', () => {
  const pool = puppets(new T.Scene())
  const tea = unit(1, 'hero', 0, { x: 1, z: 1 })
  tea.hero = 'tea'
  const seats = []
  for (let id = 1; id <= 11; id++) {
    pool.begin(false)
    seats.push(pool.take({ ...tea, id }, true))
    pool.end(id)
  }
  assert.equal(seats[0].group.children.length, 0)
  assert.equal(seats.filter((p) => p.group.children.length).length, 10)
  pool.dispose()
  assert.ok(seats.every((p) => !p.group.children.length))
})

test('ground marks grow in batches and follow only actors surviving visibility culling', () => {
  const scene = new T.Scene()
  const pool = puppets(scene)
  const meshes = () => scene.children.filter((o) => o instanceof T.InstancedMesh)
  const minions = Array.from({ length: 49 }, (_, i) => unit(i + 1, 'melee', 0, { x: 2 + i, z: 2 }))
  pool.begin(false)
  for (const u of minions) {
    const p = pool.take(u, false)
    p.ring.visible = true
    p.ring.color = u.id === 49 ? 4 : 0
  }
  pool.end(3)
  assert.deepEqual(
    meshes().map((m) => m.count),
    [49, 49],
  )
  const [shade, ring] = meshes()
  const color = new T.Color()
  ring.getColorAt(48, color)
  assert.equal(color.getHex(), 0xffed87)
  const transform = new T.Matrix4()
  shade.getMatrixAt(48, transform)
  assert(Math.abs(transform.elements[12] - 50.08) < 0.00001)
  pool.begin(true)
  const actor = pool.take(minions[3], true)
  actor.shade.visible = false
  pool.end(4)
  assert.deepEqual(
    meshes().map((m) => m.count),
    [1],
  )
  assert.equal(shade.parent, null)
  ring.getMatrixAt(0, transform)
  assert.equal(transform.elements[12], 5)
  let disposed = 0
  for (const m of [shade, ring]) m.addEventListener('dispose', () => disposed++)
  pool.dispose()
  assert.equal(disposed, 2)
  assert.equal(scene.children.length, 0)
})

type Instance = T.Mesh<T.InstancedBufferGeometry, T.MeshPhongMaterial>

test('Tea and Little share colour and depth poses with full skin weights, including copied ultimates', () => {
  const scene = new T.Scene()
  const pool = puppets(scene)
  pool.begin(false)
  let id = 1
  for (const hero of ['little', 'tea'] as const) {
    for (let i = 0; i < (hero === 'tea' ? 8 : 18); i++) {
      const u = unit(id++, 'clone', i % 2 ? 0 : 1, { x: 12 + i, z: 8 - i })
      u.owner = (i % 2) + 103
      u.hero = hero
      u.head = 'exam'
      u.skin = 'mint'
      const actor = pool.take(u, i % 3 > 0).actor!
      actor.animate(0.11, { speed: i, hurt: i * 0.03, punch: i * 0.05 })
    }
  }
  pool.end(1)
  let disposed = 0
  for (const hero of ['little', 'tea'] as const) {
    const batch = scene.getObjectByName('mirage-' + hero) as T.Mesh<
      T.InstancedBufferGeometry,
      T.MeshStandardMaterial
    >
    const geo = batch.geometry
    const material = batch.material
    const depth = batch.customDepthMaterial!
    const n = hero === 'tea' ? 8 : 18
    assert.equal(geo.instanceCount, n)
    assert.equal(geo.drawRange.start, 0)
    function texture(m: T.Material) {
      const program = m === material ? T.ShaderLib.standard : T.ShaderLib.depth
      const shader = {
        uniforms: {},
        vertexShader: program.vertexShader,
        fragmentShader: program.fragmentShader,
      } as Parameters<T.Material['onBeforeCompile']>[0]
      m.onBeforeCompile(shader, {} as T.WebGLRenderer)
      assert.match(shader.vertexShader, /skinWeight.z/)
      return shader.uniforms.miragePose.value as T.DataTexture
    }
    const table = texture(material)
    assert.equal(table, texture(depth))
    assert.equal(batch.castShadow, true)
    for (const item of [geo, material, depth, table]) item.addEventListener('dispose', () => disposed++)
    const joint = new T.Matrix4()
    const local = new T.Vector3(),
      world = new T.Vector3(),
      sample = new T.Vector3()
    const { skinIndex, skinWeight, position, flash } = geo.attributes
    let blended = false
    for (let row = 0; row < n; row++) {
      const u = unit((hero === 'tea' ? 19 : 1) + row, 'clone', row % 2 ? 0 : 1, { x: 12 + row, z: 8 - row })
      u.hero = hero
      u.skin = 'mint'
      u.head = 'exam'
      const body = pool.take(u, row % 3 > 0).caster as T.SkinnedMesh<T.BufferGeometry, T.MeshStandardMaterial>
      const rgb = new T.Color().fromBufferAttribute(flash as T.BufferAttribute, row)
      assert.ok(rgb.toArray().every((x, i) => Math.abs(x - body.material.emissive.toArray()[i]) < 1e-6))
      for (let v = 0; v < position.count; v += 37) {
        local.fromBufferAttribute(position, v)
        world.set(0, 0, 0)
        for (let k = 0; k < 4; k++) {
          const weight = skinWeight.getComponent(v, k)
          if (!weight) continue
          if (k > 0) blended = true
          const bone = skinIndex.getComponent(v, k)
          joint.fromArray(table.image.data!, (row * body.skeleton.bones.length + bone) * 16)
          world.addScaledVector(sample.copy(local).applyMatrix4(joint), weight)
        }
        assert.ok(world.distanceTo(body.getVertexPosition(v, sample).applyMatrix4(body.matrixWorld)) < 1e-5)
      }
    }
    if (hero === 'little') assert.ok(blended)
  }
  pool.begin(true)
  pool.end(2)
  assert.equal(scene.children.length, 0)
  pool.dispose()
  assert.equal(disposed, 8)
})

test('all visible casters, bodies and decals survive repeated full frames', () => {
  const scene = new T.Scene()
  const pool = puppets(scene)
  const tea = unit(9, 'hero', 0, { x: 12, z: 0 })
  tea.hero = 'tea'
  const clone = { ...tea, id: 11, x: 2, kind: 'clone' as const }
  const tower = unit(17, 'tower', 0, { x: 1, z: 0 })
  function shot() {
    pool.begin(false)
    const trio = [tower, tea, clone].map((u) => {
      const p = pool.take(u, false)
      p.ring.visible = true
      return p
    })
    pool.end(0)
    assert.ok(trio.every((p) => p.group.visible && p.caster!.visible && p.shade.visible && p.ring.visible))
    return trio.map((p) => p.caster!.castShadow)
  }
  assert.deepEqual(shot(), [true, true, true])
  const attached = scene.children.slice()
  assert.deepEqual(shot(), [true, true, true])
  assert.equal(scene.children.length, attached.length)
  assert.ok(scene.children.every((object, index) => object === attached[index]))
  pool.dispose()
})

type Wearables = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>

function wornTable(batch: Wearables) {
  const compile = (material: T.Material, source: typeof T.ShaderLib.standard) => {
    const shader = { ...source, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
    material.onBeforeCompile(shader, {} as T.WebGLRenderer)
    assert.match(shader.vertexShader, /texelFetch\(worn/)
    return shader
  }
  const color = compile(batch.material, T.ShaderLib.standard)
  const depth = compile(batch.customDepthMaterial!, T.ShaderLib.depth)
  assert.match(color.fragmentShader, /roughnessFactor = finishPair.x/)
  assert.match(color.fragmentShader, /metalnessFactor = finishPair.y/)
  const table = color.uniforms.worn.value as T.DataTexture
  assert.equal(depth.uniforms.worn.value, table)
  assert.equal(table.image.width, 4)
  return table
}

test('wearable transforms follow the bone, preserve finishes, hide in fog and reuse duplicate fits', () => {
  const scene = new T.Scene()
  const pool = puppets(scene)
  const tea = unit(1, 'hero', 0, { x: 5, z: 6 })
  tea.hero = 'tea'
  tea.head = 'crown'
  tea.face = 'monocle'
  tea.back = 'chain'
  const clone = { ...tea, id: 3, kind: 'clone' as const, x: 6 }
  const frog = unit(2, 'hero', 1, { x: 2, z: 3 })
  frog.hero = 'frog'
  frog.back = 'chain'
  pool.begin(false)
  const worn = [tea, frog, clone].flatMap((u) => pool.take(u, false).actor!.accessories)
  pool.end(0)
  scene.updateMatrixWorld(true)
  const batch = scene.getObjectByName('field-accessories') as Wearables
  assert.ok(batch.receiveShadow && batch.castShadow)
  const geo = batch.geometry
  assert.equal(worn.length, 7)
  assert.equal(geo.drawRange.count, worn.reduce((n, m) => n + m.geometry.index!.count, 0))
  const table = wornTable(batch)
  assert.equal(table.image.height, 96)
  Reflect.apply(batch.onBeforeShadow, batch, [])
  const version = table.version
  assert.ok(version > 0)
  Reflect.apply(batch.onBeforeRender, batch, [])
  assert.equal(table.version, version)
  const { fitting } = geo.attributes
  let start = 0
  for (const [i, piece] of worn.entries()) {
    assert.equal(piece.visible, false)
    assert.deepEqual(
      table.image.data!.slice(16 * i, 16 * (i + 1)),
      new Float32Array(piece.matrixWorld.elements),
    )
    assert.equal(fitting.getX(start), i)
    assert.ok(Math.abs(fitting.getY(start) - piece.material.roughness) < 1e-6)
    assert.ok(Math.abs(fitting.getZ(start) - piece.material.metalness) < 1e-6)
    start += piece.geometry.attributes.position.count
  }
  const indices = geo.index!.version
  const before = table.image.data!.slice(0, 16)
  pool.begin(false)
  pool.take({ ...tea, skin: 'classic' }, false).group.position.x += 2
  pool.take(frog, false)
  pool.take(clone, false)
  pool.end(0.5)
  scene.updateMatrixWorld(true)
  Reflect.apply(batch.onBeforeRender, batch, [])
  assert.equal(geo.index!.version, indices)
  assert.notDeepEqual(table.image.data!.slice(0, 16), before)
  assert.deepEqual(table.image.data!.slice(0, 16), new Float32Array(worn[0].matrixWorld.elements))
  pool.begin(true)
  pool.take(frog, true)
  pool.end(1)
  assert.equal(geo.drawRange.count, worn[3].geometry.index!.count)
  for (const vertex of geo.index!.array.subarray(0, geo.drawRange.count))
    assert.equal(fitting.getX(vertex), 3)
  pool.begin(true)
  pool.end(2)
  assert.equal(batch.parent, null)
  pool.begin(false)
  const next = pool.take({ ...clone, id: 4, x: 15 }, false)
  pool.end(3)
  assert.equal(batch.parent, scene)
  assert.equal(batch.geometry, geo)
  Reflect.apply(batch.onBeforeRender, batch, [])
  assert.equal(table.version, version + 2)
  const pieces = next.actor!.accessories
  assert.deepEqual(table.image.data!.slice(0, 16), new Float32Array(pieces[0].matrixWorld.elements))
  assert.equal(geo.drawRange.count, pieces.reduce((n, m) => n + m.geometry.index!.count, 0))
  let disposed = 0
  for (const m of [geo, batch.material, batch.customDepthMaterial!, table])
    m.addEventListener('dispose', () => disposed++)
  pool.dispose()
  assert.equal(disposed, 4)
  assert.equal(scene.children.length, 0)
})

test('priming after a low-tier first paint stages skinned shadows without moving the live roster', () => {
  const scene = new T.Scene()
  const pool = puppets(scene)
  const roster = (['frog', 'sigma'] as const).map((hero, i) => {
    const u = unit(i + 1, 'hero', i ? 1 : 0, { x: 80 + i, z: 42 })
    u.hero = hero
    return u
  })
  pool.begin(true)
  const live = roster.map((u) => pool.take(u, true))
  pool.end(0)
  const staged: T.SkinnedMesh[] = []
  const stage = {
    scene: new T.Scene(),
    draw(model: T.Object3D) {
      if (!(model instanceof T.SkinnedMesh)) return
      const p = live[staged.length]
      const skin = p.caster
      assert.ok(skin instanceof T.SkinnedMesh)
      assert.equal(p.group.parent, scene)
      assert.equal(p.group.visible, true)
      assert.equal(model.parent, null)
      assert.notEqual(model, skin)
      assert.equal(model.position.lengthSq(), 0)
      assert.equal(model.geometry, skin.geometry)
      assert.equal(model.skeleton, skin.skeleton)
      assert.equal(model.material, skin.material)
      assert.equal(model.castShadow, true)
      assert.equal(model.frustumCulled, false)
      staged.push(model)
    },
  } as unknown as UploadStage
  const progress = { heroesDone: 0, heroesTotal: roster.length, batches: 0 }
  const steps = [...pool.prime(stage, arenas.aram, roster, true, progress)]
  assert.equal(steps.length, progress.batches)
  assert.equal(staged.length, roster.length)
  assert.equal(progress.heroesDone, roster.length)
  live.forEach((p, i) => {
    assert.equal(p.group.parent, scene)
    assert.equal(p.group.position.x, roster[i].x)
    assert.equal(p.group.position.z, roster[i].z)
    assert.equal(pool.take(roster[i], false), p)
  })
  pool.dispose()
})

test('prime packs every slot on both teams and all Tea and Little copies before first sight', () => {
  const scene = new T.Scene()
  const pool = puppets(scene)
  const heroes = ['tea', 'little', 'frog', 'egg', 'soy'] as const
  const roster = Array.from({ length: 10 }, (_, i) => {
    const u = unit(i + 1, 'hero', i < 5 ? 0 : 1, { x: i, z: 1 })
    u.hero = heroes[i % 5]
    u.skin = u.team ? 'gold' : undefined
    u.head = u.team ? 'crown' : 'exam'
    u.face = u.team ? 'pixel' : 'shades'
    u.back = u.team ? 'cape' : 'sticker'
    return u
  })
  const warmed: Wearables[] = []
  const mirages: T.Object3D[] = []
  const stage = {
    scene: new T.Scene(),
    draw(model: T.Object3D) {
      if (model.name === 'field-accessories') warmed.push(model as Wearables)
      if (model.name.startsWith('mirage-')) mirages.push(model)
    },
  } as unknown as UploadStage
  const progress = { heroesDone: 0, heroesTotal: 10, batches: 0 }
  const steps = [...pool.prime(stage, arenas.aram, roster, false, progress)]
  assert.equal(steps.length, progress.batches)
  assert.equal(warmed.length, 1)
  const [batch] = warmed
  const geo = batch.geometry
  const table = wornTable(batch)
  assert.equal(batch.parent, null)
  assert.ok(table.image.height >= 108)
  const copies = roster.flatMap((u) =>
    Array.from({ length: u.hero === 'tea' ? 4 : u.hero === 'little' ? 9 : 0 }, (_, i) => ({
      ...u,
      owner: u.id,
      id: u.id * 10 + i + 1,
      kind: 'clone' as const,
      skin: u.skin ?? 'classic' as const,
    })),
  )
  pool.begin(false)
  const pieces = [...roster, ...copies].flatMap((u) => pool.take(u, false).actor!.accessories)
  pool.end(1)
  assert.equal(pieces.length, 108)
  assert.ok(pieces.every((piece) => !piece.visible))
  assert.equal(mirages.length, 4)
  assert.ok(mirages.every((mesh) => mesh.parent === scene))
  assert.deepEqual(scene.children.filter((m) => m.name === batch.name), [batch])
  assert.equal(batch.geometry, geo)
  assert.equal(wornTable(batch), table)
  assert.equal(geo.drawRange.count, pieces.reduce((n, m) => n + m.geometry.index!.count, 0))
  pool.dispose()
})

function waveTable(instances: Instance) {
  const program = {
    uniforms: {},
    vertexShader: T.ShaderLib.phong.vertexShader,
    fragmentShader: T.ShaderLib.phong.fragmentShader,
  } as Parameters<T.Material['onBeforeCompile']>[0]
  instances.material.onBeforeCompile(program, {} as T.WebGLRenderer)
  return program.uniforms.waveBones.value as T.DataTexture
}

test('soldiers and camps use one draw per kind with independent gaits, hinges and hit colors', () => {
  const scene = new T.Scene()
  const pool = puppets(scene)
  const kinds = [
    'melee',
    'ranged',
    'super',
    'siege',
    'vanguard',
    'boar',
    'wisp',
    'sprite',
    'red',
    'blue',
  ] as const
  pool.begin(false)
  let id = 0
  const units = kinds.flatMap((kind, k) =>
    Array.from({ length: 13 }, (_, i) => {
      const u = unit(++id, kind, k >= 5 ? 2 : i % 2 ? 0 : 1, { x: i + 3, z: 30 - i })
      u.stats.speed = 3
      u.dir = { x: 1, z: 0.22 }
      u.lastAttackAt = i % 3 ? 1.95 : 0
      u.lastHitAt = i % 2 ? 1.91 : 0
      u.moving = i % 4 === 0
      const p = pool.take(u, false)
      p.piece!.update(u, 2, 0.12)
      const mesh = p.piece!.root.children[0] as T.SkinnedMesh<T.BufferGeometry, T.MeshPhongMaterial>
      return { u, mesh }
    }),
  )
  pool.end(2)
  const batches = () => scene.children.filter((o): o is Instance => o.name.startsWith('wave-'))
  assert.equal(batches().length, kinds.length)
  let disposed = 0
  for (const kind of kinds) {
    const batch = scene.getObjectByName('wave-' + kind) as Instance
    const geo = batch.geometry,
      table = waveTable(batch)
    for (const item of [geo, batch.material, table]) item.addEventListener('dispose', () => disposed++)
    assert(batch.castShadow)
    assert(batch.customDepthMaterial instanceof T.MeshDepthMaterial)
    assert(batch.receiveShadow)
    assert.equal(geo.instanceCount, 13)
    const rows = units.filter(({ u }) => u.kind === kind)
    for (const [row, { mesh }] of rows.entries()) {
      const state = geo.getAttribute('soldier')
      const lit = new T.Color().setRGB(state.getY(row), state.getZ(row), state.getW(row))
      assert(lit.toArray().every((x, i) => Math.abs(x - mesh.material.emissive.toArray()[i]) < 1e-6))
      const colors = geo.getAttribute(state.getX(row) ? 'otherColor' : 'color')
      assert.deepEqual(colors.array, mesh.geometry.getAttribute('color').array)
      // Compare a sample from every articulated part against normal Three skinning.
      const joints = geo.getAttribute('hinge')
      const pose = new T.Matrix4()
      const seen = new Set<number>()
      for (let i = 0; i < joints.count; i++) {
        const bone = joints.getX(i)
        if (seen.has(bone)) continue
        seen.add(bone)
        pose.fromArray(table.image.data!, 16 * (row * mesh.skeleton.bones.length + bone))
        const p = new T.Vector3().fromBufferAttribute(geo.getAttribute('position'), i)
        const expected = mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld)
        assert(p.applyMatrix4(pose).distanceTo(expected) < 1e-5)
      }
      assert(seen.size > 2)
    }
  }
  pool.begin(true)
  pool.take(units[1].u, true)
  pool.end(3)
  const visible = batches().filter((o) => o.visible)
  assert.equal(visible.length, 1)
  assert.equal(visible[0].geometry.instanceCount, 1)
  assert.equal(visible[0].geometry.getAttribute('soldier').getX(0), 1)
  pool.dispose()
  assert.equal(disposed, 3 * kinds.length)
  assert.equal(scene.children.length, 0)
})
