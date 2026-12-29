import test from 'node:test'
import assert from 'node:assert/strict'
import { priceSheet, isSustain, unitPrices, finishedHastePrice } from '../scripts/item-value.ts'
import { buildPresets, buy, itemList, items, type Item } from '../src/sim/items.ts'
import { HERO_IDS, MODES } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'

const prices = priceSheet(itemList)
const sustain = new Set([
  'refill',
  'boba',
  'drinker',
  'siphon',
  'fang',
  'cauldron',
  'nectar',
  'vampblade',
  'leechplate',
])

test('recipe arithmetic preserves every direct part including repeated components', () => {
  const conversions: Record<string, Item['bonus']> = {
    dawn: { penetration: 6 },
    hammer: { penetration: 6 },
    runeblade: { ad: 9 },
    blazing: { ad: 9 },
    polar: { attackSpeed: 0.09 },
  }
  assert.equal(prices.filter((i) => i.group === 'parts').length, 17)
  assert.equal(prices.filter((i) => i.group === 'boots').length, 7)
  assert.equal(prices.filter((i) => i.group !== 'parts' && i.group !== 'boots').length, 64)
  for (const { id, tier, fee, losses, bonus } of prices) {
    assert.deepEqual(losses, conversions[id] ?? {}, id)
    if (losses.penetration) assert.ok(bonus.percentPen! >= 0.25, id)
    if (losses.ad) assert.ok(bonus.ap! >= 60 || bonus.hp! >= 500, id)
    if (tier === 'final') assert.ok(fee >= 150 && fee <= 700, id + ' combine costs ' + fee)
  }
  for (const id of Object.keys(conversions)) assert.ok(items[id])
})

test('Skill Haste preserves component prices and the finished gear budget', () => {
  assert.equal(unitPrices.haste, 31.25)
  assert.ok(Math.abs(unitPrices.mp - 281 / 684) < 1e-8)
  assert.equal(finishedHastePrice, 25)
  const raw = (id: string) => prices.find((item) => item.id === id)!.raw
  assert.equal(raw('timer'), 250)
  assert.equal(raw('kettle'), 640)
  assert.equal(raw('spring'), 510 * unitPrices.hp + 625)
})

const roleStarters = new Set(['bottle', 'scoop'])
const teamEffects = new Set(['cap', 'polar', 'banner'])
// The budgets value all unconditional stats. Only those granted by an active, an
// aura, a proc or an AP multiplier can justify a discount below normal power.
test('shelf prices, upgrades and passive weight stay within the guide', () => {
  for (const item of prices) {
    const { id, price, fee, group, tier, efficiency, active, ignored, bonus } = item
    if (tier === 'spent') continue
    const [minPrice, maxPrice, minFee, maxFee] =
      tier === 'base'
        ? [200, 300, 200, 300]
        : tier === 'mid'
          ? [550, 700, 90, 200]
          : tier === 'shoes'
            ? [625, 700, 150, 425]
            : group === 'support'
              ? [1400, 1550, 150, 700]
              : group === 'jungle'
                ? [1500, 1700, 150, 700]
                : [1500, 2100, 150, 700]
    assert.ok(price >= minPrice && price <= maxPrice, id + ' total ' + price)
    assert.ok(fee >= minFee && fee <= maxFee, id + ' fee ' + fee)
    const [floor, ceiling] =
      tier === 'base'
        ? roleStarters.has(id)
          ? [0.65, 0.8]
          : [1, 1]
        : tier === 'mid'
          ? [0.9, 1.1]
          : tier === 'shoes'
            ? [0.85, 1.65]
            : active
              ? [0.8, 1.2]
              : teamEffects.has(id)
                ? [0.65, 1]
                : isSustain(item)
                  ? [1, 1.47]
                  : [0.85, 1.36]
    assert.ok(
      efficiency >= floor - 1e-8 && efficiency <= ceiling + 1e-8,
      id + ' at ' + (100 * efficiency).toFixed(2) + '%',
    )
    assert.ok(
      Object.values(bonus).every((qty) => Number.isFinite(qty) && qty > 0),
      id,
    )
    assert.deepEqual(
      ignored,
      id === 'grip' ? { tenacity: 0.25 } : id === 'edge' ? { critDamage: 0.33 } : {},
      id,
    )
  }
})

test('every source of vamp trades raw combat power for sustain', () => {
  // A new recovery item needs a named combat alternative in its own family.
  const alternative: Record<string, string> = {
    refill: 'axe',
    drinker: 'axe',
    siphon: 'axe',
    fang: 'edge',
    sour: 'volt',
    punish: 'axe',
    boba: 'echo',
    cauldron: 'echo',
    nectar: 'lich',
    vampblade: 'juicer',
    leechplate: 'oven',
  }
  const sustainGear = prices.filter((i) => i.tier === 'final' && isSustain(i))
  assert.deepEqual(sustainGear.map((i) => i.id).sort(), Object.keys(alternative).sort())
  for (const item of sustainGear) {
    const peer = prices.find((i) => i.id === alternative[item.id])!
    assert.equal(peer.group, item.group)
    assert.ok(!isSustain(peer))
    assert.ok(item.combat <= 0.95 && item.combat < peer.combat, item.id + ' before healing vs ' + peer.id)
  }
  assert.ok(items.refill.price < items.drinker.price && items.boba.price < items.nectar.price)
  assert.ok(items.leechplate.bonus.armor! < items.oven.bonus.armor!)
  assert.ok(items.vampblade.bonus.ad! < items.juicer.bonus.ad!)
  assert.ok(items.siphon.bonus.ad! < items.axe.bonus.ad!)
  assert.ok(items.cauldron.bonus.ap! < items.echo.bonus.ap!)
  assert.ok(items.punish.price <= items.refill.price && items.venom.price <= items.boba.price)
})

test('all completed items have a stock route and no build needs two active buttons', () => {
  const used = new Set<string>()
  for (const hero of HERO_IDS)
    for (const mode of MODES)
      for (const { build } of buildPresets(hero, mode)) {
        assert.ok(build.filter((key) => items[key].active).length <= 1, hero + ' ' + mode)
        for (const id of build) used.add(id)
      }
  assert.deepEqual(
    prices.filter((i) => (i.tier === 'final' || i.tier === 'shoes') && !used.has(i.id)).map((i) => i.id),
    [],
  )
})

test('every arena plan is affordable in its role and stays within the crit cap', () => {
  for (const id of HERO_IDS)
    for (const mode of MODES) {
      for (const [index, { build }] of buildPresets(id, mode).entries()) {
        const label = [mode, id, index, ...build].join(' ')
        const gear = build.map((key) => items[key])
        const cost = gear.reduce((sum, i) => sum + i.price, 0)
        assert.ok(cost >= 8200 && cost <= 10250, label + ' costs ' + cost)
        const crit = gear.reduce((sum, i) => sum + (i.bonus.crit ?? 0), 0)
        assert.ok(crit <= 1.00001, label + ' crit chance above 100%')
        if (index === 3)
          assert.ok(
            build.some((key) => sustain.has(key)),
            label,
          )
        if (index === 2) {
          const first = build.findIndex((key) => key === 'venom' || key === 'punish')
          assert.ok(first >= 0 && first <= 2, label)
          assert.ok(gear.slice(0, first + 1).reduce((sum, i) => sum + i.price, 0) <= 4200, label)
        }
        for (const discount of [false, true]) {
          const u = unit(1, 'hero', 0, { x: 0, z: 0 })
          u.gold = gear.reduce((sum, i) => sum + Math.round(i.price * (discount ? 0.97 : 1)), 0)
          for (const step of build) assert.ok(buy(u, step, discount), label)
          assert.equal(u.gold, 0, label)
          assert.deepEqual(u.items, build, label)
        }
      }
    }
})

test('localized item descriptions give the same numbers for each advertised effect', () => {
  const numbers = (text: string) => (text.match(/[0-9]+(?:\.[0-9]+)?/g) ?? []).map(Number).sort((a, b) => a - b)
  for (const { id, desc } of itemList) {
    assert.deepEqual(numbers(desc[0]), numbers(desc[1]), id + ' EN')
    assert.deepEqual(numbers(desc[0]), numbers(desc[2]), id + ' CN')
  }
})
