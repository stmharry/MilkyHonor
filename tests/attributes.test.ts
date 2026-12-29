import assert from 'node:assert/strict'
import test from 'node:test'
import { items, itemList } from '../src/sim/items/catalog.ts'
import { attrLabel, attributes, attributeBar, attrTag, matching, stat, value } from '../src/ui/hud/attributes.ts'
import { statIcon, statTone, type StatTone } from '../src/ui/stat-icons.ts'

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

test('Shop filters and tags show localized Skill Haste in points', () => {
  const names = { tw: '技能急速', en: 'Skill Haste', cn: '技能急速' }
  const item = items.chalice
  assert.equal(stat(item, 'haste'), '+35')
  for (const lang of ['tw', 'en', 'cn'] as const) {
    const name = names[lang]
    assert.equal(attrLabel(lang, 'haste'), name)
    assert(attributeBar(lang).includes(`data-attr="haste" title="${name}" aria-label="${name}"`))
    const tag = attrTag(lang, item, 'haste')
    assert(tag.includes(`data-stat="haste" title="${name}" aria-label="${name} +35"`))
    assert(tag.endsWith(`${statIcon('haste')}+35</em>`))
  }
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

test('item bonuses and attack interval share the appropriate stat glyphs', () => {
  const keys: Record<StatTone, Parameters<typeof statTone>[0][]> = {
    ad: ['ad'],
    apen: ['penetration', 'percentPen'],
    as: ['attackSpeed', 'interval'],
    crit: ['crit', 'critDamage'],
    vamp: ['lifesteal', 'spellVamp'],
    ap: ['ap'],
    mpen: ['magicPen', 'percentMagicPen'],
    hp: ['hp'],
    mp: ['mp'],
    armor: ['armor'],
    mr: ['mr'],
    haste: ['haste'],
    ms: ['speed'],
    tenacity: ['tenacity'],
    true: [],
  }
  const art = new Set<string>()
  for (const tone of Object.keys(keys) as StatTone[]) {
    for (const key of keys[tone]) assert.equal(statTone(key), tone, key)
    const icon = statIcon(tone)
    assert(icon.startsWith(`<svg class="ui-stat-icon" data-stat="${tone}"`))
    assert(icon.includes('aria-hidden="true"'))
    assert(icon.includes('width="16" height="16"'))
    assert(icon.includes('fill="currentColor"'))
    assert(!/href|<img|<script|style=|url\(/.test(icon))
    assert.match(icon, /<path /)
    art.add(icon.slice(icon.indexOf('>')))
  }
  assert.equal(art.size, 15)
})

test('filters and sorted values share a tone and localized name in D-pad order', () => {
  assert.deepEqual(attributes, ['vamp', 'ad', 'as', 'crit', 'ap', 'haste', 'hp', 'armor', 'mr', 'speed'])
  const armor = { tw: '護甲', en: 'Armor', cn: '护甲' }
  for (const lang of ['tw', 'en', 'cn'] as const) {
    assert.equal(attrLabel(lang, 'armor'), armor[lang])
    const bar = attributeBar(lang)
    const buttons = bar.match(/<button .*?<\/button>/g)!
    for (const [index, attr] of attributes.entries()) {
      const tone = attr === 'speed' ? 'ms' : attr
      const item = matching([attr])[0]
      const name = attrLabel(lang, attr)
      const amount = stat(item, attr)
      const tag = attrTag(lang, item, attr)
      assert(buttons[index].includes(`data-attr="${attr}"`))
      assert(buttons[index].includes(statIcon(tone, 23)))
      assert(tag.includes(`class="mh-stat" data-stat="${tone}"`))
      assert(tag.includes(`title="${name}" aria-label="${name} ${amount}"`))
      assert(tag.endsWith(`${statIcon(tone)}${amount}</em>`))
    }
  }
})
