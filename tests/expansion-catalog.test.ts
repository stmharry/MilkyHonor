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

test('new names are distinct in each language and every translation includes an effect', () => {
  for (const lang of [0, 1, 2]) {
    assert.equal(new Set(itemList.map(i => i.name[lang])).size, itemList.length)
    for (const id of ids) {
      const { name, flavor, desc, bonus } = items[id]
      assert.ok(name[lang].trim() && flavor[lang].trim(), id)
      assert.equal(desc[lang].split(' · ').length, Object.keys(bonus).length + 1, id)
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
    siphon: ['ad', 'hp', 'haste', 'lifesteal', 'spellVamp'],
    fang: ['ad', 'attackSpeed', 'crit', 'lifesteal'],
    cauldron: ['ap', 'hp', 'haste', 'spellVamp'],
    nectar: ['ap', 'mp', 'hp', 'magicPen', 'spellVamp'],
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
    lich: ['ap', 'hp', 'mp', 'speed'],
    fiery: ['ap', 'mp', 'speed'],
    twilight: ['ap', 'hp', 'haste'],
    chalice: ['ap', 'haste', 'hp'],
    prophecy: ['ap', 'hp', 'mp'],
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
  assert.equal(items.chalice.bonus.haste, .15)
})
