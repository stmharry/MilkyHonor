import assert from 'node:assert/strict'
import test from 'node:test'
import { items, itemList } from '../src/sim/items/catalog.ts'
import { attrLabel, attributes, attributeBar, matching, stat, value } from '../src/ui/hud/attributes.ts'

test('each attribute matches finished recipes across the full shop and leaves the catalogue untouched', () => {
  const before = itemList.map((i) => i.id)
  const finished = matching([])
  assert.equal(finished.length, 67)
  assert(finished.every((i) => i.parts.length && i.group !== 'parts' && i.id !== 'empty'))
  assert.equal(attributes.length, 10)
  for (const a of attributes) {
    const result = matching([a])
    assert(result.length > 0)
    assert.deepEqual(new Set(result), new Set(finished.filter((i) => value(i, a) > 0)))
    for (let i = 1; i < result.length; i++) assert(value(result[i - 1], a) >= value(result[i], a))
  }
  assert.deepEqual(
    itemList.map((i) => i.id),
    before,
  )
})

test('vamp compares lifesteal and spell vamp, then the last selected stat breaks down matching builds', () => {
  const set = matching(['vamp'])
  assert.deepEqual(
    set.map((i) => i.id),
    [
      'drinker',
      'refill',
      'cauldron',
      'fang',
      'boba',
      'nectar',
      'vampblade',
      'siphon',
      'sour',
      'punish',
      'leechplate',
    ],
  )
  assert.deepEqual(
    set.slice(0, 4).map((i) => stat(i, 'vamp')),
    ['+20%', '+17%', '+17%', '+16%'],
  )
  assert.equal(value({ ...items.drinker, bonus: { lifesteal: 0.22, spellVamp: 0.2 } }, 'vamp'), 0.22)
  assert.equal(stat(items.grip, 'speed'), '+0.62')
  assert.equal(stat(items.tome, 'ap'), '+145')
  assert.equal(stat(items.chalice, 'haste'), '+15%')
  assert.equal(stat(items.sunbow, 'as'), '+38%')
  assert.deepEqual(
    matching(['vamp', 'crit']).map((i) => i.id),
    ['fang'],
  )
  assert.deepEqual(
    matching(['vamp', 'as']).map((i) => i.id),
    ['sour', 'fang', 'punish', 'vampblade'],
  )
  assert.deepEqual(
    matching(['as', 'vamp']).map((i) => i.id),
    ['fang', 'vampblade', 'sour', 'punish'],
  )
  assert.deepEqual(matching(['vamp', 'speed']), [])
  assert.deepEqual(
    matching(['vamp', 'armor', 'mr']).map((i) => i.id),
    ['leechplate'],
  )
})

test('every stat icon carries a localized tooltip, accessible name and self-contained vector art', () => {
  for (const l of ['tw', 'en', 'cn'] as const) {
    const html = attributeBar(l)
    assert.equal(html.match(/<svg /g)?.length, 11)
    assert.equal(html.match(/<button /g)?.length, 11)
    assert(!/href|<img|<script/.test(html))
    for (const a of attributes) {
      const name = attrLabel(l, a)
      assert(name)
      assert(html.includes('data-attr="' + a + '" title="' + name + '" aria-label="' + name + '"'))
    }
  }
})
