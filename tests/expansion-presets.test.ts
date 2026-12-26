import assert from 'node:assert/strict'
import test from 'node:test'
import { validBuild } from '../src/meta/profile.ts'
import {
  buildPresets, buildSteps, buy, itemList, items, quickBuy, quote, recommended,
} from '../src/sim/items.ts'
import { HERO_IDS, MODES } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'

test('Frog keeps its opening and marksmen build for their damage type', () => {
  for (const mode of MODES) {
    assert.deepEqual(recommended('frog', mode).slice(0, 2), ['grip', 'axe'])
    for (const hero of ['mouse', 'rabbit', 'rooster'] as const) {
      assert.ok(recommended(hero, mode).includes('shadow'), hero)
    }
    assert.ok(recommended('fish', mode).includes('goldblade'))
  }
  assert.equal(buildPresets('fish')[1].build[0], 'runeblade')
})

test('each hero has four distinct, localized plans per mode and a fresh default', () => {
  for (const hero of HERO_IDS) {
    assert.deepEqual(buildPresets(hero), buildPresets(hero, 'classic'))
    assert.deepEqual(recommended(hero), recommended(hero, 'classic'))
    const sets = new Set<string>()
    for (const mode of MODES) {
      const label = `${hero} ${mode}`
      const plans = structuredClone(buildPresets(hero, mode))
      assert.equal(plans.length, 4, label)
      assert.deepEqual(plans[3].name, ['高吸血續航', 'High Vamp', '高吸血续航'])
      for (const [lang, limit] of [5, 10, 5].entries()) {
        const names = plans.map(plan => plan.name[lang].trim())
        assert.equal(new Set(names).size, 4, label)
        for (const name of names) assert.ok(name.length && name.length <= limit, name)
      }
      for (const { build } of plans) {
        const key = [...build].sort().join(',')
        assert.ok(!sets.has(key), `${label} repeats ${key}`)
        sets.add(key)
      }

      const copy = buildPresets(hero, mode)
      const standard = recommended(hero, mode)
      assert.deepEqual(standard, plans[0].build, label)
      standard.pop()
      for (const plan of copy) {
        plan.build.pop()
        plan.name[1] = ''
      }
      copy.pop()
      assert.deepEqual(buildPresets(hero, mode), plans, label)
      assert.deepEqual(recommended(hero, mode), plans[0].build, label)
    }
  }
})

test('plans use finished gear, respect mode and role limits, and counter healing early', () => {
  const used = new Set<string>()
  for (const hero of HERO_IDS) for (const mode of MODES) {
    for (const [index, { build }] of buildPresets(hero, mode).entries()) {
      const label = `${hero} ${mode} ${build.join(' ')}`
      assert.ok(validBuild(build), label)
      assert.equal(new Set(build).size, 6, label)
      const gear = build.map(id => items[id])
      for (const item of gear) {
        assert.notEqual(item.group, 'parts', label)
        assert.ok(!['bottle', 'scoop', 'flippers', 'empty'].includes(item.id), label)
        used.add(item.id)
      }
      assert.equal(gear.filter(item => item.group === 'boots').length, 1, label)
      assert.ok(gear.filter(item => item.active).length <= 1, label)
      const economy = gear.filter(item => item.group === 'support' || item.group === 'jungle')
      assert.ok(economy.length <= 1, label)
      if (economy.length) {
        assert.equal(gear[0], economy[0], label)
        assert.notEqual(mode, 'duel', label)
        if (economy[0].group === 'jungle') assert.equal(mode, 'classic', label)
      }
      if (index === 2) assert.ok(build.slice(0, 3).some(id => id === 'punish' || id === 'venom'), label)
      if (index === 3)
        assert.ok(gear.some(item => (item.bonus.lifesteal ?? 0) >= .24 || (item.bonus.spellVamp ?? 0) >= .24), label)
    }
  }
  for (const item of itemList) {
    if (item.group !== 'parts' && item.parts.length) assert.ok(used.has(item.id), item.id)
  }
})

test('quick purchases complete each plan in order for its quoted total with either team discount', () => {
  for (const hero of HERO_IDS) for (const mode of MODES) {
    for (const [index, { build }] of buildPresets(hero, mode).entries()) for (const discount of [false, true]) {
      const label = `${hero} ${mode} ${index} discount=${discount}`
      const u = unit(1, 'hero', 0, { x: 0, z: 0 })
      u.hero = hero
      u.build = [...build]
      u.gold = 0
      const total = build.reduce((sum, id) => sum + quote(u, id, discount).cost, 0)
      if (index === 0) assert.ok(total > 8000 && total < 10000, `${label} costs ${total}`)

      let completed = 0
      for (let income = 0; income < total; income += 40) {
        u.gold += Math.min(40, total - income)
        const offers = quickBuy(u, discount)
        for (const id of offers) assert.ok(quote(u, id, discount).ok, label)
        if (!offers.length) continue
        assert.ok(buy(u, offers[0], discount), label)
        assert.ok(u.items.length <= 6, label)
        if (offers[0] === build[completed]) completed++
        assert.deepEqual(buildSteps(u), build.map((id, i) => ({ id, owned: i < completed })), label)
      }
      assert.deepEqual(u.items, build, label)
      assert.equal(u.gold, 0, label)
      assert.deepEqual(quickBuy(u, discount), [], label)
    }
  }
})
