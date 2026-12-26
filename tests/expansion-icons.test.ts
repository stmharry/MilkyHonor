import assert from 'node:assert/strict'
import test from 'node:test'
import { Resvg } from '@resvg/resvg-js'
import { icon } from '../src/ui/icons.ts'
import { equipment } from '../src/ui/icons/equipment.ts'

// Check the art independently of which items are live in the shop.
const keys = [
  'sprint',
  'shadow', 'punish', 'sunbow', 'frostspear', 'bloodrage', 'wardblade',
  'venom', 'goldblade', 'lich', 'fiery', 'twilight', 'chalice', 'prophecy',
  'phoenix', 'longnight', 'frostgrip', 'dawnlight',
  'runeblade', 'blazing',
  'polar', 'banner', 'spring', 'mirror_eye',
  'drinker', 'siphon', 'fang', 'cauldron', 'nectar', 'leechplate', 'vampblade',
].map((id) => 'item-' + id)

const render = (svg: string) => new Resvg(svg, { font: { loadSystemFonts: false } }).render()

test('all 31 expansion items resolve to self-contained enamel art', () => {
  assert.equal(new Set(keys).size, 31)
  for (const key of keys) {
    assert.ok(Object.hasOwn(equipment, key), key)
    const svg = icon(key, 28)
    assert.ok(svg.includes(equipment[key]), key)
    assert.doesNotMatch(svg, /<(?!\/?(?:svg|g|path|circle)\b)|(?:id|href|on\w+)\s*=|url\(|NaN|undefined|Infinity/i, key)
  }
})

test('expansion art stays visible and distinct from all other equipment at 28px', () => {
  const seen = new Map<string, string>()
  for (const key of ['fallback', ...Object.keys(equipment).filter((key) => !keys.includes(key)), ...keys]) {
    const { width, height, pixels } = render(icon(key, 28))
    const signature = pixels.toString('base64')
    if (keys.includes(key)) {
      assert.equal(width, 28, key)
      assert.equal(height, 28, key)
      assert.ok(!seen.has(signature), key + ' matches ' + seen.get(signature))
      let visible = 0
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 100) visible++
      assert.ok(visible > 0.15 * width * height && visible < 0.85 * width * height, key)
    }
    seen.set(signature, key)
  }
})

test('expansion art fits inside the 64-unit viewport without clipping', () => {
  for (const key of keys) {
    const svg = icon(key, 80).replace('viewBox="0 0 64 64"', 'viewBox="-8 -8 80 80"')
    const { pixels } = render(svg)
    for (let y = 0; y < 80; y++) {
      for (let x = 0; x < 80; x++) {
        if (x >= 8 && x < 72 && y >= 8 && y < 72) continue
        if (pixels[4 * (y * 80 + x) + 3] > 40) assert.fail(key + ' extends outside the viewport')
      }
    }
  }
})
