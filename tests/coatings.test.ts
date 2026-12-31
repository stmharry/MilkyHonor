import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { acquire } from '../src/art/cache.ts'
import { dye } from '../src/art/coatings.ts'
import { companionArt } from '../src/art/companions.ts'
import { Hero } from '../src/art/hero.ts'
import { makeActor, type Actor } from '../src/art/index.ts'
import { mix, smooth } from '../src/art/math.ts'
import { signatureOf } from '../src/sim/looks.ts'
import { HERO_IDS, SIGNATURES, SKINS, type HeroId } from '../src/sim/types.ts'

function template(id: HeroId) {
  const rig = id === 'frog' || id === 'powder' ? new Hero(id === 'powder') : companionArt(id)
  const mesh = rig.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh
  return { rig, mesh }
}

const legacy = { mint: 0x53efb2, peach: 0xff8774, sky: 0x66baff, lilac: 0xc29aff }
const tints = Object.keys(legacy) as (keyof typeof legacy)[]

// In shader dispatch order. Pin the original sRGB palette inputs and the
// roughness, scatter and polish of each print independently of its implementation.
const prints = [
  ['roast', 0x612c1a, 0xc67b42, [0.63, 0.58, 0.11]],
  ['sesame', 0x191724, 0x655f71, [0.74, 0.42, 0.09]],
  ['matcha', 0x39691d, 0xbada45, [0.49, 0.62, 0.23]],
  ['berry', 0xe5235c, 0xffa9bf, [0.46, 0.76, 0.18]],
  ['gold', 0xce6202, 0xffed86, [0.19, 0.14, 0.98]],
  ['porcelain', 0xedfbff, 0x072a99, [0.17, 0.28, 0.59]],
  ['cow', 0xfff9ed, 0x17151f, [0.81, 0.67, 0.04]],
  ['cyber', 0x00faff, 0xff099d, [0.26, 0.18, 0.44], 0x0a0a21],
  ['starlight', 0x100f49, 0x773ac8, [0.34, 0.31, 0.38], 0xc6f6ff, 0xffcd46],
  ['ink', 0x191d28, 0xfff3d8, [0.9, 0.61, 0.02], 0xe12e1b],
  ['firstLight', 0x792f65, 0xff8b59, [0.38, 0.62, 0.36], 0xffed93],
  ['silverMist', 0x384d76, 0xd7edff, [0.24, 0.29, 0.78], 0xc6f6ff, 0xf9ffff],
] as const

test('negative marks and expression bones override otherwise paintable colour', () => {
  // Some expression meshes already have dark or pale paint. Isolate the
  // bone and mark rules with identical red samples at one rest height.
  const names = ['body', 'blink.1', 'gaze.1', 'mouth', 'lips', 'beak', 'comb', 'wattle', 'brew', 'bite']
  const mesh = new T.SkinnedMesh()
  mesh.skeleton = new T.Skeleton(names.map((name) => Object.assign(new T.Bone(), { name })))
  const joints = [...names.keys(), 0]
  const positions = joints.flatMap(() => [0, -2, 0])
  const reds = joints.flatMap(() => [1, 0, 0])
  const indices = joints.flatMap((j) => [j, 0, 0, 0])
  mesh.geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  mesh.geometry.setAttribute('color', new T.Float32BufferAttribute(reds, 3))
  mesh.geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4))
  mesh.geometry.setAttribute('mark', new T.Float32BufferAttribute([...names.keys(), -0.001], 1))
  const { coatMask, bounds } = dye(mesh, 'gold')
  assert.deepEqual(bounds, new T.Vector2(-2, 1))
  assert.equal(coatMask.getX(0), 1, 'zero mark')
  for (let i = 1; i < joints.length; i++) assert.equal(coatMask.getX(i), 0, names[i] ?? 'negative mark')
})

test('all prints share a protected mask and geometry lease while standalone tints retain their recipes', () => {
  assert.deepEqual(SKINS, ['classic', ...tints, ...prints.map(([skin]) => skin)])
  for (const id of HERO_IDS) {
    const actor = template(id)
    const { mesh } = actor
    const { skinIndex, mark, position, color, finish } = mesh.geometry.attributes
    const paint = color.array.slice()
    const plain = dye(mesh, 'classic')
    const surface = plain.finish.array.slice()
    const { coatMask, bounds } = plain
    assert.equal(color.count, position.count, id)
    assert.equal(plain.color, color, id)
    if (finish) assert.equal(plain.finish, finish, id)
    for (const [attribute, size] of [
      [coatMask, 2],
      [plain.finish, 3],
    ] as const) {
      assert.equal(attribute.count, position.count, id)
      assert.equal(attribute.itemSize, size, id)
      assert.ok(attribute.normalized && attribute.array instanceof Uint8Array, id)
    }
    const expressions = mesh.skeleton.bones.map((bone) =>
      /^(blink|gaze|mouth|lips|beak|comb|wattle|brew|bite)/.test(bone.name) ||
      (id === 'soy' && ['head', 'bob'].includes(bone.name)),
    )
    const variants = tints.map((skin) => {
      const lease = acquire(mesh, skin)
      const attributes = lease.geometry.attributes
      assert.equal(attributes.color.count, color.count, skin)
      assert.notEqual(attributes.color.array, color.array, skin)
      assert.equal(attributes.finish.array, plain.finish.array, skin)
      assert.equal(attributes.coatMask.array, coatMask.array, skin)
      assert.ok(attributes.finish.normalized && attributes.coatMask.normalized, skin)
      assert.deepEqual(lease.geometry.userData.coatBounds, bounds, skin)
      return {
        skin,
        lease,
        data: attributes.color.array,
        pigment: new T.Color(legacy[skin]).toArray(),
        changed: 0,
      }
    })

    // One pass per template, including both sides of each mask boundary.
    let bottom = Infinity,
      top = -Infinity,
      coated = 0,
      faded = 0
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i)
      bottom = Math.min(bottom, y)
      top = Math.max(top, y)
      const at = i * 3
      const r = paint[at],
        g = paint[at + 1],
        b = paint[at + 2]
      const high = Math.max(r, g, b),
        low = Math.min(r, g, b)
      const soft = plain.finish.getY(i)
      const expression = expressions[skinIndex.getX(i)]
      const guardHair = soft > 0.5 && high < 0.07
      const iris = id === 'egg' && g > r
      const paintable =
        id === 'mai'
          ? guardHair
          : high > 0.09 &&
            high - low > 0.09 &&
            low < 0.45 &&
            !iris &&
            !(id === 'egg' && soft < 0.1) &&
            !(id === 'dog' && soft < 0.9) &&
            !(id === 'bottle' && soft < 0.7)
      const eligible = paintable && !expression && !(mark?.getX(i) < 0)
      const weight = !eligible ? 0 : id === 'dog' ? 1 - smooth(0.17, 0.45, low) : 1
      const shade = Math.min(1, 0.68 + high * (id === 'mai' ? 7 : 0.32))
      const byte = coatMask.array[2 * i]
      if (byte !== Math.round(255 * weight)) assert.fail(`${id} vertex ${i} weight`)
      if (coatMask.array[2 * i + 1] !== Math.round(255 * shade)) assert.fail(`${id} vertex ${i} shade`)
      if (byte) coated++
      if (byte && byte < 255) faded++

      // Legacy paint predates the print exclusions. Check every RGB channel
      // against the original recipe, including the Float32 write to the mesh.
      const keep = expression || iris || (id === 'mai' && !guardHair)
      const amount = 0.93 * smooth(0.09, 0.42, high) * smooth(0.09, 0.36, high - low)
      for (const variant of variants) {
        let changed = false
        for (let k = 0; k < 3; k++) {
          const source = paint[at + k]
          const tint = variant.pigment[k] * high
          const expected = keep
            ? source
            : id === 'mai'
              ? tint * 7
              : mix(source, mix(tint, 1, 0.34 * low), amount)
          const actual = variant.data[at + k]
          if (!Number.isFinite(actual) || actual !== Math.fround(expected))
            assert.fail(`${id} ${variant.skin} vertex ${i} channel ${k}`)
          if (actual !== source) changed = true
        }
        if (changed) variant.changed++
      }
    }
    assert.deepEqual(bounds, new T.Vector2(bottom, 1 / (top - bottom || 1)), id)
    assert.ok(coated > color.count / 4, id)
    assert.equal(faded > 0, id === 'dog', id)
    checkLeases(id, actor, plain)
    for (const variant of variants) {
      assert.ok(variant.changed > color.count / 4, id + ' ' + variant.skin)
      variant.lease.release()
    }
    assert.deepEqual(color.array, paint, id)
    assert.deepEqual(plain.finish.array, surface, id)
  }
})

// Keep all four legacy owners alive while the shared print lease goes
// through detail changes, disposal and a rematch on the same template.
function checkLeases(id: HeroId, { rig, mesh }: ReturnType<typeof template>, plain: ReturnType<typeof dye>) {
  const full = acquire(mesh)
  const signature = signatureOf(id)
  const { geometry } = full
  assert.equal(geometry.index!.array, mesh.geometry.index!.array, id)
  assert.equal(geometry.groups.length, 0, id)
  assert.deepEqual(geometry.userData.coatBounds, plain.bounds, id)
  for (const name of ['color', 'finish', 'coatMask'] as const) {
    const attribute = geometry.attributes[name]
    assert.equal(attribute.array, plain[name].array, id)
    assert.equal(attribute.itemSize, plain[name].itemSize, id)
    assert.equal(attribute.normalized, plain[name].normalized, id)
  }
  let releases = 0
  geometry.addEventListener('dispose', () => releases++)
  for (const motif of signature ? [undefined, signature] : [undefined]) {
    for (const skin of SKINS) {
      if (!motif && skin in legacy) continue
      const label = [id, skin, motif].join(' ')
      const base = dye(mesh, skin, motif)
      const copy = acquire(mesh, skin, motif)
      assert.ok(copy === full, label)
      for (const name of ['color', 'finish', 'coatMask', 'bounds'] as const) {
        assert.equal(base[name], plain[name], label)
      }
      copy.release()
    }
  }
  assert.equal(releases, 0)
  rig.detail(true)
  const low = acquire(mesh, 'gold')
  full.release()
  assert.equal(releases, 1)
  rig.detail(false)
  const next = acquire(mesh, 'gold')
  assert.notEqual(next.geometry, geometry)
  for (const name of ['color', 'finish', 'coatMask']) {
    const first = geometry.attributes[name]
    const compact = low.geometry.attributes[name]
    const fresh = next.geometry.attributes[name]
    assert.notEqual(first, compact, id)
    assert.notEqual(first, fresh, id)
    assert.equal(first.array, fresh.array, id)
    assert.equal(first.array === compact.array, id !== 'frog' && id !== 'powder', id)
  }
  low.release()
  next.release()
  assert.equal(releases, 1)
}

function body(actor: Actor) {
  return actor.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh<
    T.BufferGeometry,
    T.MeshStandardMaterial
  >
}

function uniforms(actor: Actor) {
  const { material, geometry } = body(actor)
  const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
  material.onBeforeCompile(shader, {} as T.WebGLRenderer)
  assert.ok(geometry.userData.coatBounds instanceof T.Vector2)
  assert.deepEqual(shader.uniforms.uCoatBounds.value, geometry.userData.coatBounds)
  return shader.uniforms
}

test('body materials select all print palettes by uniform without changing the classic program', () => {
  // Spread the palettes over the roster to cover every rig and print without
  // reconstructing every combination of actors, skeletons and materials.
  const signatures = Object.values(SIGNATURES)
  for (const [i, id] of HERO_IDS.entries()) {
    const plain = makeActor(id)
    const base = body(plain)
    const key = base.material.customProgramCacheKey()
    const classic = uniforms(plain)
    const index = i % prints.length
    const [skin, low, high, surface, accent, detail] = prints[index]
    const printed = makeActor(id, { skin })
    const mesh = body(printed)
    const label = id + ' ' + skin
    assert.ok(mesh.geometry === base.geometry, label)
    assert.equal(mesh.material.customProgramCacheKey(), key, label)
    assert.deepEqual(mesh.material.defines, base.material.defines, label)
    const u = uniforms(printed)
    assert.equal(u.uSigKind.value, 0, label)
    assert.deepEqual(u.uCoatLow.value, new T.Color(low), label)
    assert.deepEqual(u.uCoatHigh.value, new T.Color(high), label)
    assert.deepEqual(u.uCoatSurface.value.toArray(), surface, label)
    if (accent !== undefined) assert.deepEqual(u.uCoatAccent.value, new T.Color(accent), label)
    if (detail !== undefined) assert.deepEqual(u.uCoatDetail.value, new T.Color(detail), label)

    const signature = signatureOf(id)
    if (signature) {
      const kind = signatures.indexOf(signature) + 1
      const tint = tints[(kind - 1) % tints.length]
      const signed = makeActor(id, { skin: tint, signature })
      const standalone = makeActor(id, { skin: tint })
      for (const actor of [signed, standalone]) {
        const { material } = body(actor)
        assert.equal(material.customProgramCacheKey(), key, signature)
        assert.deepEqual(material.defines, base.material.defines, signature)
      }
      assert.ok(body(signed).geometry === base.geometry, signature)
      assert.notEqual(body(standalone).geometry.attributes.color.array, base.geometry.attributes.color.array)
      const layered = uniforms(signed)
      const baked = uniforms(standalone)
      assert.equal(baked.uCoatKind.value, 0, tint)
      assert.equal(baked.uSigKind.value, 0, tint)
      assert.equal(layered.uSigKind.value, kind, signature)
      assert.equal(layered.uCoatKind.value, -1, signature)
      assert.deepEqual(layered.uCoatLow.value, new T.Color(legacy[tint]), signature)
      signed.dispose()
      standalone.dispose()
    }
    assert.equal(classic.uCoatKind.value, 0, id)
    assert.equal(classic.uSigKind.value, 0, id)
    assert.equal(u.uCoatKind.value, index + 1, label)
    printed.dispose()
    plain.dispose()
  }
})
