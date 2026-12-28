import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { clearActorCache, makeActor, type Actor } from '../src/art/index.ts'
import { SIGNATURES, type Look } from '../src/sim/types.ts'

const body = (actor: Actor) => actor.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh
const heroes = Object.keys(SIGNATURES) as (keyof typeof SIGNATURES)[]

test('signature inlays follow the rig and spare facial paint and markings at both resolutions', () => {
  for (const hero of heroes) {
    const signature = SIGNATURES[hero]
    const native = makeActor(hero)
    const signed = makeActor(hero, { signature })
    const custom = makeActor(hero, { signature, skin: 'silverMist' })
    assert.ok(signed.accessories.length > 0 && signed.accessories.length <= 3, hero)
    for (const compact of [false, true]) {
      const label = signature + (compact ? ' compact' : ' full')
      for (const actor of [native, signed, custom]) actor.detail(compact)
      const mesh = body(native)
      const source = mesh.geometry.attributes
      const { color, finish, skinIndex, mark } = body(signed).geometry.attributes
      const coated = body(custom).geometry.attributes
      for (const name of ['position', 'skinIndex', 'skinWeight', 'normal']) {
        assert.equal(body(signed).geometry.attributes[name].array, source[name].array, label)
      }
      const expression = mesh.skeleton.bones.map((b) => /^(blink|gaze|mouth|bite)/.test(b.name))
      let painted = 0,
        trim = 0,
        dyed = 0
      for (let i = 0; i < color.count; i++) {
        const r = source.color.getX(i),
          g = source.color.getY(i),
          b = source.color.getZ(i)
        const high = Math.max(r, g, b),
          low = Math.min(r, g, b)
        const soft = source.finish.getY(i)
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
        let changed = false,
          tinted = false
        for (let k = i * 3; k < i * 3 + 3; k++) {
          if (!Number.isFinite(color.array[k] + coated.color.array[k])) assert.fail(label)
          if (color.array[k] !== source.color.array[k]) changed = true
          if (color.array[k] !== coated.color.array[k]) tinted = true
          if (
            protectedArea &&
            (changed ||
              tinted ||
              finish.array[k] !== source.finish.array[k] ||
              coated.finish.array[k] !== source.finish.array[k])
          )
            assert.fail(label + ' changed protected surface')
        }
        if (!changed) continue
        painted++
        if (tinted) dyed++
        if (!tinted && finish.getX(i) < 0.18 && finish.getZ(i) > 0.83) trim++
      }
      assert.ok(painted > color.count / 4 && dyed > painted / 2 && trim > 0, label)
    }
    for (const actor of [native, signed, custom]) actor.dispose()
  }
})

test('outfits share only the matching body leases, independently of recall and fittings', () => {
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
    assert.notEqual(body(plain).geometry, full)
    assert.notDeepEqual(body(plain).geometry.attributes.color.array, full.attributes.color.array)
    first.detail(true)
    other.detail(true)
    const low = body(other).geometry
    assert.equal(body(first).geometry, low)
    assert.notEqual(low, full)
    for (const key of ['color', 'finish']) {
      assert.notEqual(low.attributes[key], full.attributes[key])
      assert.equal(low.attributes[key].array === full.attributes[key].array, hero === 'mai')
    }
    let releases = 0
    for (const geo of [full, low]) geo.addEventListener('dispose', () => releases++)
    first.dispose()
    assert.equal(releases, 0)
    other.detail(false)
    assert.equal(body(other).geometry, full)
    other.dispose()
    other.dispose()
    assert.equal(releases, 2)
    const rematch = makeActor(hero, look)
    assert.notEqual(body(rematch).geometry, full)
    assert.equal(body(rematch).geometry.attributes.color.array, full.attributes.color.array)
    clearActorCache()
    const fresh = makeActor(hero, look)
    assert.notEqual(body(fresh).geometry, body(rematch).geometry)
    assert.deepEqual(body(fresh).geometry.attributes.color.array, full.attributes.color.array)
    for (const actor of [rematch, fresh, invalid, plain]) actor.dispose()
  }
})

test('invalid signatures cannot add geometry or create a body variant', () => {
  const native = makeActor('tea')
  for (const signature of [SIGNATURES.frog, '__proto__']) {
    const invalid = makeActor('tea', { signature } as Look)
    assert.equal(body(invalid).geometry, body(native).geometry)
    assert.equal(invalid.accessories.length, 0)
    invalid.dispose()
  }
  native.dispose()
})
