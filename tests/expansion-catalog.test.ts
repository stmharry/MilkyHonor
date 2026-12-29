import assert from 'node:assert/strict'
import test from 'node:test'
import { buy, itemList, items, quote } from '../src/sim/items.ts'
import type { Group, Item } from '../src/sim/items/catalog.ts'
import { unit } from '../src/sim/units.ts'

const additions = {
  boots: ['sprint'],
  physical: ['drinker', 'siphon', 'fang', 'shadow', 'punish', 'sunbow', 'frostspear', 'bloodrage', 'wardblade'],
  magic: ['cauldron', 'nectar', 'venom', 'goldblade', 'lich', 'fiery', 'twilight', 'chalice', 'prophecy'],
  defense: ['leechplate', 'phoenix', 'longnight', 'frostgrip', 'dawnlight'],
  jungle: ['vampblade', 'runeblade', 'blazing'],
  support: ['polar', 'banner', 'spring', 'mirror_eye'],
}
const ids = Object.values(additions).flat()

test('31 additions bring the shop to 67 finished choices with the same 17 components', () => {
  assert.equal(itemList.length, 88)
  assert.equal(Object.keys(items).length, itemList.length)
  assert.deepEqual(itemList.filter(i => i.group === 'parts').map(i => i.id), [
    'knife', 'whisk', 'pearl', 'straw', 'page', 'timer', 'bun', 'lid', 'mitt',
    'cleaver', 'mixer', 'drill', 'notes', 'kettle', 'loaf', 'pot', 'cosy',
  ])
  const finished = itemList.filter(i => i.group !== 'parts' && i.parts.length)
  assert.equal(finished.length, 67)
  assert.equal(new Set(ids).size, 31)
  assert.deepEqual(finished.filter(i => ids.includes(i.id)).map(i => i.id), ids)
  for (const [group, groupIds] of Object.entries(additions)) {
    for (const id of groupIds) assert.equal(items[id].group, group, id)
  }
  assert.deepEqual(ids.filter(id => items[id].active), ['sunbow', 'bloodrage', 'spring', 'mirror_eye'])
})

test('each translation keeps distinct names, item effects and one copy of each shared rule', () => {
  for (const lang of [0, 1, 2]) {
    assert.equal(new Set(itemList.map(i => i.name[lang])).size, itemList.length)
    function rule(starter: string, values: number[]) {
      const text = items[starter].desc[lang].split(' · ').at(-1)!
      assert.deepEqual(text.match(/\d+/g)?.map(Number).sort((a, b) => a - b), values, starter)
      return text
    }
    const hunting = rule('scoop', [32, 50, 60])
    const sharing = rule('bottle', [3, 13, 53])
    const vamp = rule('straw', [40, 55])
    for (const { id, group, name, flavor, desc, bonus } of itemList) {
      assert.ok(name[lang].trim() && flavor[lang].trim(), id)
      const effects = desc[lang].split(' · ').slice(Object.keys(bonus).length)
      const shared: string[] = []
      if (group === 'jungle') shared.push(hunting)
      if (group === 'support') shared.push(sharing)
      if (bonus.lifesteal || bonus.spellVamp) shared.push(vamp)
      assert.deepEqual(effects.filter(line => [hunting, sharing, vamp].includes(line)), shared, id)
      if (ids.includes(id)) assert.equal(effects.length, shared.length + 1, id)
    }
  }
})

test('recipes use existing components and credit every purchase including discounted duplicates', () => {
  const starters: Partial<Record<Group, string>> = { boots: 'flippers', jungle: 'scoop', support: 'bottle' }
  for (const id of ids) {
    const { group, parts, price } = items[id]
    const starter = starters[group]
    if (starter) assert.equal(parts[0], starter, id)
    for (const part of parts.slice(starter ? 1 : 0)) assert.equal(items[part].group, 'parts', id)
    assert.ok(Number.isInteger(price) && price <= (group === 'boots' ? 680 : 2050), id)
    for (const discount of [false, true]) {
      const buyer = unit(1, 'hero', 0, { x: 0, z: 0 })
      buyer.gold = quote(buyer, id, discount).cost
      for (const part of parts) assert.ok(buy(buyer, part, discount), part)
      assert.ok(buyer.gold > 0, id)
      assert.ok(buy(buyer, id, discount), id)
      assert.equal(buyer.gold, 0, id)
      assert.deepEqual(buyer.items, [id])
    }
  }
})

test('base stats exclude triggered buffs, auras and scaling defenses', () => {
  const stats: Record<string, (keyof Item['bonus'])[]> = {
    sprint: ['speed'],
    drinker: ['ad', 'hp', 'lifesteal'],
    siphon: ['ad', 'hp', 'armor', 'haste', 'lifesteal', 'spellVamp'],
    fang: ['ad', 'attackSpeed', 'crit', 'lifesteal'],
    cauldron: ['ap', 'hp', 'mp', 'haste', 'spellVamp'],
    nectar: ['ap', 'mp', 'hp', 'haste', 'magicPen', 'spellVamp'],
    leechplate: ['hp', 'armor', 'mr', 'lifesteal', 'spellVamp'],
    vampblade: ['ad', 'attackSpeed', 'haste', 'lifesteal'],
    shadow: ['attackSpeed', 'crit', 'speed'],
    punish: ['ad', 'lifesteal', 'attackSpeed'],
    sunbow: ['attackSpeed', 'crit'],
    frostspear: ['ad', 'attackSpeed', 'hp'],
    bloodrage: ['ad', 'hp'],
    wardblade: ['ad', 'hp'],
    venom: ['ap', 'haste', 'speed'],
    goldblade: ['ap', 'attackSpeed', 'speed'],
    lich: ['ap', 'hp', 'mp', 'haste', 'speed'],
    fiery: ['ap', 'mp', 'haste', 'speed'],
    twilight: ['ap', 'hp', 'haste'],
    chalice: ['ap', 'haste', 'hp'],
    prophecy: ['ap', 'hp', 'mp', 'haste'],
    phoenix: ['hp', 'mr'],
    longnight: ['hp', 'mr'],
    frostgrip: ['hp', 'armor', 'haste', 'ad'],
    dawnlight: ['hp', 'armor', 'haste'],
    runeblade: ['ap', 'haste', 'speed'],
    blazing: ['hp', 'speed'],
    polar: ['hp', 'speed'],
    banner: ['hp', 'speed'],
    spring: ['hp', 'haste'],
    mirror_eye: ['hp', 'ap', 'haste'],
  }
  for (const id of ids) {
    const { bonus } = items[id]
    assert.deepEqual(new Set(Object.keys(bonus)), new Set(stats[id]), id)
    for (const value of Object.values(bonus)) assert.ok(Number.isFinite(value) && value > 0, id)
  }
})

test('all 29 Skill Haste bonuses use whole points in every language', () => {
  const byPoints: Record<number, string[]> = {
    8: ['timer'],
    10: ['kettle'],
    12: ['siphon', 'cauldron', 'nectar', 'lich', 'fiery', 'prophecy', 'vampblade'],
    15: ['preserve', 'boba', 'echo'],
    18: ['mask', 'twilight', 'juicer'],
    20: ['slippers', 'sky', 'frostgrip', 'dawnlight', 'runeblade', 'horn', 'bucket', 'mirror_eye'],
    22: ['axe', 'stasis', 'venom'],
    25: ['spring'],
    30: ['heart'],
    35: ['chalice'],
  }
  const gear = itemList.filter(item => item.bonus.haste !== undefined)
  assert.equal(gear.length, 29)
  for (const { id, bonus, desc } of gear) {
    const points = bonus.haste!
    assert.ok(byPoints[points]?.includes(id), id)
    const index = Object.keys(bonus).indexOf('haste')
    assert.deepEqual(desc.map(text => text.split(' · ')[index]), [
      `技能急速 +${points}`, `Skill Haste +${points}`, `技能急速 +${points}`,
    ], id)
  }
})

test('localized haste effects keep the unique passives, Chalice recovery and Polar aura', () => {
  for (const [lang, unique] of ['唯一被動', 'Unique passive', '唯一被动'].entries()) {
    for (const id of ['axe', 'dawn', 'chalice']) assert.ok(items[id].effect![lang].includes(unique), id)
    const numbers = (id: string) => (items[id].effect![lang].split(' · ')[0].match(/\d+(?:\.\d+)?/g) ?? []).map(Number)
    assert.deepEqual(numbers('axe'), [8, 5, 40])
    assert.deepEqual(numbers('dawn'), [0.6, 1])
    assert.deepEqual(numbers('chalice'), [0.5, 3, 1.5])
    assert.deepEqual(numbers('polar').sort((a, b) => a - b), [8, 15, 15])
  }
})
