import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { clearActorCache, makeActor, type Actor } from '../src/art/index.ts'
import { smooth } from '../src/art/math.ts'
import { SIGNATURES, type Look, type Signature } from '../src/sim/types.ts'

function body(actor: Actor) {
  return actor.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh<
    T.BufferGeometry,
    T.MeshStandardMaterial
  >
}

function compile(actor: Actor) {
  const { material } = body(actor)
  const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
  material.onBeforeCompile(shader, {} as T.WebGLRenderer)
  return shader
}

// Shader selector, four sRGB swatches, roughness, scatter and polish.
// A shifted selector must not silently swap two heroes' patterns.
const finishes = {
  pondSovereign: [1, 0x064b5b, 0x45e6ad, 0xff789c, 0xffdf75, 0.29, 0.49, 0.58],
  starCourier: [2, 0x202461, 0x448fff, 0x70ecff, 0xffce51, 0.43, 0.64, 0.34],
  gildedTitan: [3, 0x8d3810, 0xffc241, 0x802035, 0xffef9f, 0.25, 0.16, 0.92],
  frostByte: [4, 0x12285c, 0x387ec7, 0x896bff, 0x7fffff, 0.23, 0.41, 0.73],
  moonPhantom: [5, 0x231944, 0x985dd6, 0x533c99, 0xc4eeff, 0.52, 0.66, 0.24],
  celestialOracle: [6, 0x39216f, 0xf181ac, 0x6665df, 0xffdd87, 0.33, 0.42, 0.53],
} satisfies Record<Signature, number[]>

function checkSignature(uniforms: ReturnType<typeof compile>['uniforms'], signature: Signature) {
  const [kind, low, high, detail, inlay, ...surface] = finishes[signature]
  assert.equal(uniforms.uSigKind.value, kind, signature)
  assert.deepEqual(uniforms.uSigLow.value, new T.Color(low), signature)
  assert.deepEqual(uniforms.uSigHigh.value, new T.Color(high), signature)
  assert.deepEqual(uniforms.uSigDetail.value, new T.Color(detail), signature)
  assert.deepEqual(uniforms.uSigInlay.value, new T.Color(inlay), signature)
  assert.deepEqual(uniforms.uSigSurface.value.toArray(), surface, signature)
}

const heroes = Object.keys(SIGNATURES) as (keyof typeof SIGNATURES)[]

test('signature fields and inlays share the classic program and preserve a print underneath', () => {
  for (const hero of heroes) {
    const signature = SIGNATURES[hero]
    const native = makeActor(hero)
    const signed = makeActor(hero, { signature })
    const custom = makeActor(hero, { signature, skin: 'silverMist' })
    assert.ok(signed.accessories.length > 0 && signed.accessories.length <= 3, hero)
    const base = compile(native)
    const motif = compile(signed)
    const layered = compile(custom)
    const reference = body(native).material
    for (const [actor, shader] of [
      [signed, motif],
      [custom, layered],
    ] as const) {
      const { material, geometry } = body(actor)
      assert.equal(geometry, body(native).geometry, hero)
      assert.notEqual(material, reference, hero)
      assert.equal(material.customProgramCacheKey(), reference.customProgramCacheKey(), hero)
      assert.deepEqual(material.defines, reference.defines, hero)
      assert.equal(shader.vertexShader, base.vertexShader, hero)
      assert.equal(shader.fragmentShader, base.fragmentShader, hero)
      checkSignature(shader.uniforms, signature)
    }
    // Require an actual call and use of the inlay in addition to their declarations.
    assert.equal(base.fragmentShader.match(/\bcoatSignature\s*\(/g)?.length, 2, hero)
    assert.ok((base.fragmentShader.match(/\buSigInlay\b/g)?.length ?? 0) >= 2, hero)
    assert.equal(base.uniforms.uSigKind.value, 0)
    assert.equal(base.uniforms.uCoatKind.value, 0)
    assert.equal(motif.uniforms.uCoatKind.value, 0)
    const { uniforms } = layered
    assert.equal(uniforms.uCoatKind.value, 12)
    assert.deepEqual(uniforms.uCoatLow.value, new T.Color(0x384d76))
    assert.deepEqual(uniforms.uCoatHigh.value, new T.Color(0xd7edff))
    assert.deepEqual(uniforms.uCoatAccent.value, new T.Color(0xc6f6ff))
    assert.deepEqual(uniforms.uCoatDetail.value, new T.Color(0xf9ffff))
    assert.deepEqual(uniforms.uCoatSurface.value.toArray(), [0.24, 0.29, 0.78])
    for (const actor of [native, signed, custom]) actor.dispose()
  }
})

test('signature masks follow both rig resolutions and spare facial paint and markings', () => {
  for (const hero of heroes) {
    const signature = SIGNATURES[hero]
    const native = makeActor(hero)
    const signed = makeActor(hero, { signature, skin: 'silverMist' })
    for (const compact of [false, true]) {
      const label = signature + (compact ? ' compact' : ' full')
      native.detail(compact)
      signed.detail(compact)
      const mesh = body(native)
      assert.equal(body(signed).geometry, mesh.geometry, label)
      const { color, finish, skinIndex, mark, coatMask, position } = mesh.geometry.attributes
      assert.equal(coatMask.itemSize, 2, label)
      assert.equal(coatMask.count, position.count, label)
      assert.ok(coatMask.normalized && coatMask.array instanceof Uint8Array, label)
      const expression = mesh.skeleton.bones.map((b) =>
        /^(blink|gaze|mouth|lips|beak|comb|wattle|brew|bite)/.test(b.name),
      )
      let painted = 0,
        bottom = Infinity,
        top = -Infinity
      for (let i = 0; i < color.count; i++) {
        bottom = Math.min(bottom, position.getY(i))
        top = Math.max(top, position.getY(i))
        const r = color.getX(i),
          g = color.getY(i),
          b = color.getZ(i)
        if (!Number.isFinite(r + g + b)) assert.fail(label + ' invalid colour at ' + i)
        const high = Math.max(r, g, b),
          low = Math.min(r, g, b)
        const soft = finish.getY(i)
        const protectedArea =
          expression[skinIndex.getX(i)] ||
          mark?.getX(i) < 0 ||
          (hero === 'mai'
            ? soft <= 0.5 || high >= 0.07
            : high <= 0.09 ||
              low >= 0.45 ||
              high - low <= 0.09 ||
              (hero === 'dog' && soft < 0.9) ||
              (hero === 'sigma' && b > 0.25))
        const weight = protectedArea ? 0 : hero === 'dog' ? 1 - smooth(0.17, 0.45, low) : 1
        const shade = Math.min(1, 0.68 + high * (hero === 'mai' ? 7 : 0.32))
        if (coatMask.array[2 * i] !== Math.round(255 * weight)) assert.fail(label + ' wrong mask at ' + i)
        if (coatMask.array[2 * i + 1] !== Math.round(255 * shade)) assert.fail(label + ' wrong shade at ' + i)
        if (coatMask.getX(i)) painted++
      }
      assert.ok(painted > color.count / 4, label)
      const bounds = new T.Vector2(bottom, 1 / (top - bottom || 1))
      assert.deepEqual(mesh.geometry.userData.coatBounds, bounds, label)
      assert.deepEqual(compile(signed).uniforms.uCoatBounds.value, bounds, label)
    }
    native.dispose()
    signed.dispose()
  }
})

test('a legacy dye under a signature shares the classic lease, independent of recall and fittings', () => {
  for (const hero of ['frog', 'mai'] as const) {
    const signature = SIGNATURES[hero]
    const look = { signature, skin: 'mint' } as const
    const first = makeActor(hero, look)
    const other = makeActor(hero, {
      ...look,
      head: 'crown',
      face: 'monocle',
      back: 'cape',
      recall: 'starGate',
    })
    const native = makeActor(hero)
    const plain = makeActor(hero, { skin: 'mint' })
    const invalid = makeActor(hero, { skin: 'mint', signature: SIGNATURES.cat })
    assert.equal(body(plain).geometry, body(invalid).geometry)
    assert.equal(invalid.accessories.length, 0)
    assert.deepEqual(
      other.accessories.slice(0, 3).map((piece) => piece.name),
      ['crown', 'monocle', 'cape'],
    )
    const full = body(first).geometry
    assert.equal(body(other).geometry, full)
    assert.equal(body(native).geometry, full)
    assert.notEqual(body(plain).geometry, full)
    assert.notDeepEqual(body(plain).geometry.attributes.color.array, full.attributes.color.array)
    const a = compile(first).uniforms
    const b = compile(other).uniforms
    const rejected = compile(invalid).uniforms
    assert.equal(rejected.uSigKind.value, 0)
    assert.equal(rejected.uCoatKind.value, 0)
    for (const uniforms of [a, b]) {
      checkSignature(uniforms, signature)
      assert.equal(uniforms.uCoatKind.value, -1)
      assert.deepEqual(uniforms.uCoatLow.value, new T.Color(0x53efb2))
    }
    for (const key of ['uCoatKind', 'uCoatLow', 'uSigKind', 'uSigInlay', 'uCoatBounds']) {
      assert.notEqual(a[key], b[key], key)
    }
    const fullBounds = full.userData.coatBounds.clone()
    first.detail(true)
    // Frog's reduced mesh has different bind bounds. Switching one copy
    // must update an already compiled material without moving the other print.
    const low = body(first).geometry
    assert.deepEqual(a.uCoatBounds.value, low.userData.coatBounds)
    assert.deepEqual(b.uCoatBounds.value, fullBounds)
    assert.deepEqual(full.userData.coatBounds, fullBounds)
    other.detail(true)
    assert.equal(body(other).geometry, low)
    assert.notEqual(low, full)
    for (const key of ['color', 'finish', 'coatMask']) {
      assert.notEqual(low.attributes[key], full.attributes[key])
      assert.equal(low.attributes[key].array === full.attributes[key].array, hero === 'mai')
    }
    const releases = { full: 0, low: 0 }
    full.addEventListener('dispose', () => releases.full++)
    low.addEventListener('dispose', () => releases.low++)
    first.dispose()
    assert.deepEqual(releases, { full: 0, low: 0 })
    other.detail(false)
    assert.equal(body(other).geometry, full)
    assert.deepEqual(b.uCoatBounds.value, fullBounds)
    other.dispose()
    other.dispose()
    assert.deepEqual(releases, { full: 0, low: 1 })
    assert.equal(body(native).geometry, full)
    native.dispose()
    assert.deepEqual(releases, { full: 1, low: 1 })
    const rematch = makeActor(hero, look)
    assert.notEqual(body(rematch).geometry, full)
    clearActorCache()
    const fresh = makeActor(hero, look)
    assert.notEqual(body(fresh).geometry, body(rematch).geometry)
    for (const key of ['color', 'finish', 'coatMask']) {
      const warm = body(rematch).geometry.attributes[key]
      assert.notEqual(warm, full.attributes[key])
      assert.equal(warm.array, full.attributes[key].array)
      assert.deepEqual(body(fresh).geometry.attributes[key].array, warm.array)
    }
    for (const actor of [rematch, fresh, invalid, plain]) actor.dispose()
  }
})

test('invalid signatures cannot add geometry, select a motif or create a body variant', () => {
  const native = makeActor('tea')
  for (const signature of [SIGNATURES.frog, '__proto__']) {
    const invalid = makeActor('tea', { signature } as Look)
    assert.equal(body(invalid).geometry, body(native).geometry)
    assert.equal(invalid.accessories.length, 0)
    assert.equal(compile(invalid).uniforms.uSigKind.value, 0)
    invalid.dispose()
  }
  native.dispose()
})
