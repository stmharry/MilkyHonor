import test from 'node:test'
import assert from 'node:assert/strict'
import { tr } from '../src/i18n.ts'
import { itemList, items } from '../src/sim/items/catalog.ts'
import { itemDetails } from '../src/ui/item-details.ts'
import { statTone } from '../src/ui/stat-icons.ts'
import { statText } from '../src/ui/stat-text.ts'

const languages = ['tw', 'en', 'cn'] as const

test('each bonus gets one labeled icon in catalog order, followed only by the localized effect', () => {
  for (const item of itemList)
    for (const l of languages) {
      const html = itemDetails(item, l)
      const chips = [
        ...html.matchAll(/<span class="ui-stat-chip" data-stat="(\w+)"><svg\b.*?<\/svg>([^<]+)<\/span>/gs),
      ]
      const context = `${item.id} ${l}`
      assert.deepEqual(
        chips.map((match) => match[1]),
        Object.keys(item.bonus).map((key) => statTone(key as keyof typeof item.bonus)),
        context,
      )
      const lines = chips.map((match) => match[2])
      let expected = chips.length
        ? `<div class="ui-stat-chips">${chips.map((match) => match[0]).join('')}</div>`
        : ''
      if (item.effect) {
        const effect = tr(l, item.effect)
        lines.push(effect)
        expected += `<p class="ui-item-effect">${statText(effect)}</p>`
      }
      assert.equal(html, expected, context)
      assert.equal(lines.join(' · '), tr(l, item.desc), context)
    }
})

test('chip labels retain localized flat, decimal and rounded percentage values', () => {
  assert.deepEqual(items.grip.desc, [
    '移速 +0.62 · 魔防 +21 · 韌性 +25%',
    'Move speed +0.62 · Magic resist +21 · Tenacity +25%',
    '移速 +0.62 · 魔防 +21 · 韧性 +25%',
  ])
  assert.equal(items.grip.effect, undefined)
  assert.match(itemDetails(items.dawn, 'en'), /Armor pen \+29%<\/span>/)
  assert.match(itemDetails(items.drill, 'en'), /Armor pen \+6<\/span>/)
})

test('active and passive notes retain the shared role and sustain rules once', () => {
  for (const l of languages) {
    const hunting = tr(l, items.scoop.effect!)
    const sharing = tr(l, items.bottle.effect!)
    const vamp = tr(l, items.straw.effect!)
    assert.ok(hunting.includes('32%') && sharing.includes('53%') && vamp.includes('55%'))
    assert.ok(tr(l, items.vampblade.effect!).endsWith(` · ${hunting} · ${vamp}`))
    assert.ok(tr(l, items.horn.effect!).endsWith(` · ${sharing}`))
    assert.equal(tr(l, items.siphon.effect!).split(vamp).length, 2)
    assert.equal(
      itemDetails(items.empty, l),
      `<p class="ui-item-effect">${statText(tr(l, items.empty.desc))}</p>`,
    )
  }
  assert.match(items.horn.effect![1], /^Active grants 35% move speed/)
  assert.match(items.vampblade.effect![1], /^Hero kills and assists restore 7%/)
})

test('effect markup escapes untrusted text and never reads bonuses from the description', () => {
  const html = itemDetails(
    {
      ...items.knife,
      bonus: { hp: 17 },
      effect: ['', '<img src=x onerror="bad()"> & 10% HP', ''],
    },
    'en',
  )
  assert.match(html, /HP \+17<\/span>/)
  assert.doesNotMatch(html, /AD \+12|<img/)
  assert.match(html, /&lt;img/)
  assert.match(html, /&amp;/)
})
