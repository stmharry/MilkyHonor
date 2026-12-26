import assert from 'node:assert/strict'
import test from 'node:test'
import { Resvg } from '@resvg/resvg-js'
import { itemList } from '../src/sim/items/catalog.ts'
import { HERO_IDS, LANES, SPELLS } from '../src/sim/types.ts'
import { icon } from '../src/ui/icons.ts'

const names = [
  'attack',
  'last',
  'push',
  'recall',
  'active',
  'close',
  'settings',
  'sound',
  'mute',
  'exit',
  'shop',
  'coin',
  'score',
  'lock',
  'duel',
  'classic',
  'ranked',
  'room',
  'play',
  'back',
  'left',
  'right',
  'crystal',
  'tower',
  'skull',
  'shield',
  'sword',
  'star',
  'rune',
  'bag',
  'wardrobe',
  'check',
  'plus',
  'minus',
  'info',
  'save',
  'load',
  'fullscreen',
  'help',
  'eye',
  'clock',
  'pause',
  'heart',
  ...LANES,
  ...SPELLS,
  ...HERO_IDS.flatMap((id) => ['p', 0, 1, 2].map((slot) => id + '-' + slot)),
  ...itemList.map((item) => 'item-' + item.id),
]
const options = { font: { loadSystemFonts: false } }

test('catalog has distinct, visible art at 20px, including each kit slot and shop item', () => {
  const seen = new Map<string, string>()
  for (const key of ['fallback', ...names]) {
    const svg = icon(key, 20)
    assert.doesNotMatch(svg, /<(?!\/?(?:svg|g|path|circle)\b)|(?:id|href|on\w+)\s*=|url\(|NaN|undefined/i, key)
    const image = new Resvg(svg, options).render()
    assert.equal(image.width, 20, key)
    assert.equal(image.height, 20, key)
    const pixels = image.pixels
    let visible = 0
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 100) visible++
    assert.ok(visible > 20 && visible < 360, key)
    const signature = pixels.toString('base64')
    assert.ok(!seen.has(signature), key + ' matches ' + seen.get(signature))
    seen.set(signature, key)
  }
})

test('art stays within the 64-unit viewport', () => {
  for (const key of names) {
    // Include a transparent gutter to detect details clipped by the normal viewBox.
    const svg = icon(key, 80).replace('viewBox="0 0 64 64"', 'viewBox="-8 -8 80 80"')
    const pixels = new Resvg(svg, options).render().pixels
    for (let y = 0; y < 80; y++)
      for (let x = 0; x < 80; x++) {
        if (x >= 8 && x < 72 && y >= 8 && y < 72) continue
        if (pixels[4 * (y * 80 + x) + 3] > 40) assert.fail(key + ' extends outside the viewport')
      }
  }
})

test('unknown names use a fixed fallback and untrusted inputs cannot supply markup', () => {
  for (const key of ['', '__proto__', 'constructor', 'item-toString', '<script/>', 'frog-3']) {
    assert.equal(icon(key), icon('missing'))
  }
  for (const size of [NaN, Infinity, -1, 0, '" onload="alert(1)' as unknown as number]) {
    assert.equal(icon('attack', size), icon('attack', 24))
  }
  assert.match(icon('attack', 72), /width="72" height="72"/)
})
