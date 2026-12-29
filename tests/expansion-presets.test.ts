import assert from 'node:assert/strict'
import test from 'node:test'
import { defaults, validBuild } from '../src/meta/profile.ts'
import { heroes } from '../src/sim/heroes.ts'
import {
  buildPresets, buildSteps, buy, itemList, items, quickBuy, quote, recommended,
} from '../src/sim/items.ts'
import { HERO_IDS, MODES } from '../src/sim/types.ts'
import { refresh, unit } from '../src/sim/units.ts'

test('Frog keeps its opening and marksmen build for their damage type', () => {
  for (const mode of MODES) {
    assert.deepEqual(recommended('frog', mode).slice(0, 2), ['grip', 'axe'])
    for (const hero of ['mouse', 'rabbit', 'rooster'] as const) {
      assert.ok(recommended(hero, mode).includes('shadow'), hero)
    }
    assert.ok(recommended('fish', mode).includes('goldblade'))
  }
  const undertow = buildPresets('fish')[1].build
  assert.equal(undertow[0], 'runeblade')
  assert.ok(undertow.includes('lich'))
})

test('Egg can refresh wounds between taunts and drain through basic hits in Duel', () => {
  for (const mode of MODES) assert.ok(buildPresets('egg', mode)[2].build.includes('punish'), mode)
  const vamp = buildPresets('egg', 'duel')[3].build
  assert.ok(vamp.includes('leechplate') && vamp.includes('siphon'))
  assert.ok(!vamp.includes('cauldron'))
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
      assert.deepEqual(plans[2].name, ['斷療', 'Heal Cut', '断疗'])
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
      const lanes = heroes[hero].lanes
      // Undertow is Fish's deliberate off-lane Runeblade option.
      const jungle = lanes[0] === 'jungle' || (index === 1 && (lanes.includes('jungle') || hero === 'fish'))
      const support = mode !== 'duel' && lanes.includes('roam')
      const role = support ? 'support' : mode === 'classic' && jungle ? 'jungle' : undefined
      assert.deepEqual(economy.map(item => item.group), role ? [role] : [], label)
      if (role) assert.equal(gear[0].group, role, label)
      if (index === 2) {
        const counter = heroes[hero].magic ? 'venom' : 'punish'
        const slot = role ? 2 : 1
        assert.equal(build[slot], counter, label)
        assert.equal(gear[slot - 1].group, 'boots', label)
        const cost = gear.slice(0, slot + 1).reduce((sum, item) => sum + item.price, 0)
        assert.ok(cost <= (role ? 4200 : 2300), `${label} counters at ${cost}`)
      }
    }
  }
  for (const item of itemList) {
    if (item.group !== 'parts' && item.parts.length) assert.ok(used.has(item.id), item.id)
  }
})

test('stock gear respects the crit cap and keeps all Skill Haste from items, default Arcana and Polar', () => {
  for (const hero of HERO_IDS) for (const mode of MODES) {
    const u = unit(1, 'hero', 0, { x: 0, z: 0 })
    u.hero = hero
    u.runes = defaults(hero).runes
    refresh(u, true)
    const baseCrit = u.stats.crit
    const runeHaste = u.runes.filter(r => r === 'haste').length * 8
    for (const { build } of buildPresets(hero, mode)) {
      const label = `${hero} ${mode} ${build.join(' ')}`
      u.items = build
      u.buffs = build.includes('polar') ? { polar: { until: 1, value: 1, source: u.id } } : {}
      refresh(u, true)
      const gearHaste = build.reduce((sum, id) => sum + (items[id].bonus.haste ?? 0), 0)
      assert.equal(u.stats.haste, runeHaste + gearHaste + (build.includes('polar') ? 15 : 0), label)
      const crit = build.reduce((sum, id) => sum + (items[id].bonus.crit ?? 0), baseCrit)
      assert.ok(crit <= 1 + 1e-9, `${label} crit ${crit}`)
    }
  }
})

test('High Vamp invests in two recovery items and keeps a price premium across each mode', () => {
  const cost = (build: string[]) => build.reduce((sum, id) => sum + items[id].price, 0)
  for (const mode of MODES) {
    let premium = 0
    for (const hero of HERO_IDS) {
      const [standard, , , vamp] = buildPresets(hero, mode)
      const label = `${hero} ${mode} ${vamp.build.join(' ')}`
      const gear = vamp.build.map(id => items[id].bonus)
      const first = gear.findIndex(b => b.lifesteal || b.spellVamp)
      assert.ok(first >= 0 && first <= 2, label)
      assert.ok(gear.filter(b => b.lifesteal || b.spellVamp).length >= 2, label)
      // A tank can reach 18% on both channels. Never add the two rates together.
      const basic = gear.reduce((sum, b) => sum + (b.lifesteal ?? 0), 0)
      const skill = gear.reduce((sum, b) => sum + (b.spellVamp ?? 0), 0)
      assert.ok(Math.max(basic, skill) >= .18 - 1e-9, label)
      premium += cost(vamp.build) - cost(standard.build)
    }
    // Allow individual burst builds to cost more, while preserving a Straw's worth on average.
    assert.ok(premium >= HERO_IDS.length * items.straw.price, `${mode} premium ${premium / HERO_IDS.length}`)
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
      if (!discount) assert.ok(total >= 8200 && total <= 10250, `${label} costs ${total}`)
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
