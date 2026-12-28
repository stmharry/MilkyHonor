import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { acquire } from '../src/art/cache.ts'
import { dye } from '../src/art/coatings.ts'
import { companionArt } from '../src/art/companions.ts'
import { Hero } from '../src/art/hero.ts'
import { HERO_IDS, SKINS, type HeroId } from '../src/sim/types.ts'

function template(id: HeroId) {
  const rig = id === 'frog' || id === 'powder' ? new Hero(id === 'powder') : companionArt(id)
  const mesh = rig.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh
  return { rig, mesh }
}

const legacy = ['classic', 'mint', 'peach', 'sky', 'lilac']

test('all coatings leave the source, facial paint, pale bibs and Mai’s markings intact', () => {
  assert.equal(SKINS.length, 17)
  for (const id of HERO_IDS) {
    const { mesh } = template(id)
    const { skinIndex, mark } = mesh.geometry.attributes
    const plain = dye(mesh, 'classic')
    assert.equal(plain.color, mesh.geometry.attributes.color)
    const paint = plain.color.array.slice(),
      surface = plain.finish.array.slice()
    const swatches = new Set<string>()
    const expressions = mesh.skeleton.bones.map((b) =>
      /^(blink|gaze|mouth|lips|beak|comb|wattle|brew|bite)/.test(b.name),
    )
    for (const skin of SKINS) {
      const label = id + ' ' + skin
      const { color, finish } = dye(mesh, skin)
      assert.equal(color.count, plain.color.count, label)
      assert.equal(finish.count, color.count, label)
      assert.equal(finish.itemSize, 3)
      assert.ok(finish.normalized && finish.array instanceof Uint8Array)
      if (legacy.includes(skin)) assert.equal(finish, plain.finish)
      if (skin === 'classic') continue
      const material = !legacy.includes(skin)
      let changed = 0,
        light = 0,
        dark = 0,
        accent = 0
      let red = 0,
        green = 0,
        blue = 0
      for (let i = 0; i < color.count; i++) {
        const at = i * 3
        const r = color.getX(i),
          g = color.getY(i),
          b = color.getZ(i)
        if (!Number.isFinite(r + g + b)) assert.fail(label)
        const painted = r !== paint[at] || g !== paint[at + 1] || b !== paint[at + 2]
        const polished =
          finish.array[at] !== surface[at] ||
          finish.array[at + 1] !== surface[at + 1] ||
          finish.array[at + 2] !== surface[at + 2]
        if (!painted && !polished) continue
        if (expressions[skinIndex.getX(i)]) assert.fail(label + ' expression')
        if (id === 'egg' && paint[at + 1] > paint[at]) assert.fail(label + ' iris')
        const high = Math.max(paint[at], paint[at + 1], paint[at + 2])
        if (id === 'mai' && (plain.finish.getY(i) <= 0.5 || high >= 0.07)) assert.fail(label + ' undercoat')
        if (!painted || polished !== material) assert.fail(label + ' mismatched paint and finish')
        changed++
        red += r
        green += g
        blue += b
        if (!material) continue
        if (mark?.getX(i) < 0) assert.fail(label + ' painted motif')
        if (id !== 'mai' && high <= 0.09) assert.fail(label + ' linework')
        if (Math.min(paint[at], paint[at + 1], paint[at + 2]) >= 0.45) assert.fail(label + ' bib')
        if (id === 'egg' && plain.finish.getY(i) < 0.1) assert.fail(label + ' lip')
        if (skin === 'gold') {
          if (finish.getX(i) > 0.25 || finish.getZ(i) < 0.95 || r < g || g < b) assert.fail(label)
        } else if (skin === 'porcelain' || skin === 'cow') {
          if (r > 0.5 && b > 0.5) light++
          if (r < 0.1 && (skin === 'cow' ? b < 0.1 : b > 0.18)) dark++
        } else if (skin === 'cyber') {
          if (g > 0.5 && b > 0.5) light++
          if (r > 0.5 && b > 0.15) accent++
          if (Math.max(r, g, b) < 0.05) dark++
        } else if (skin === 'starlight') {
          if (g > 0.55 && b > 0.6) light++
          if (r > 0.55 && b < 0.48) accent++
        } else if (skin === 'firstLight' || skin === 'silverMist') {
          if (r < 0.25 && g < 0.23) dark++
          if (skin === 'firstLight' ? r > 0.65 && g > 0.49 && b < 0.37 : r > 0.57 && g > 0.62 && b > 0.66)
            light++
        } else if (skin === 'ink' && r > 0.49 && g < 0.17) accent++
      }
      assert.ok(changed > color.count / 4, label)
      swatches.add([red, green, blue].join())
      if (!material) continue
      if (['porcelain', 'cow', 'cyber', 'firstLight', 'silverMist'].includes(skin))
        assert.ok(light && dark, label)
      if (skin === 'starlight') assert.ok(light, label)
      if (['cyber', 'starlight', 'ink'].includes(skin)) assert.ok(accent, label)
    }
    assert.equal(swatches.size, SKINS.length - 1, id)
    assert.deepEqual(plain.color.array, paint)
    assert.deepEqual(plain.finish.array, surface)
  }
})

test('coated leases share CPU arrays across rematches, with independent GPU lifetimes', () => {
  for (const id of ['frog', 'powder', 'little'] as const) {
    const { rig, mesh } = template(id)
    const full = acquire(mesh, 'gold'),
      copy = acquire(mesh, 'gold')
    const mint = acquire(mesh, 'mint'),
      sky = acquire(mesh, 'sky')
    assert.equal(full, copy)
    assert.equal(mint.geometry.attributes.finish.array, sky.geometry.attributes.finish.array)
    assert.notEqual(full.geometry.attributes.finish.array, mint.geometry.attributes.finish.array)
    assert.equal(full.geometry.index!.array, mesh.geometry.index!.array)
    assert.equal(full.geometry.groups.length, 0)
    rig.detail(true)
    const low = acquire(mesh, 'gold')
    let releases = 0
    full.geometry.addEventListener('dispose', () => releases++)
    copy.release()
    assert.equal(releases, 0)
    full.release()
    assert.equal(releases, 1)
    rig.detail(false)
    const next = acquire(mesh, 'gold')
    assert.notEqual(next.geometry, full.geometry)
    for (const name of ['color', 'finish']) {
      const first = full.geometry.attributes[name]
      assert.notEqual(first, low.geometry.attributes[name])
      assert.notEqual(first, next.geometry.attributes[name])
      assert.equal(first.array, next.geometry.attributes[name].array)
      assert.equal(first.array === low.geometry.attributes[name].array, id === 'little')
    }
    for (const lease of [mint, sky, low, next]) lease.release()
    assert.equal(releases, 1)
  }
})
