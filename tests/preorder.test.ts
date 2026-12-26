import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSteps, buy, items, preorders, quickBuy, quickOffer, quote, sell } from '../src/sim/items.ts'
import { unit } from '../src/sim/units.ts'
import { botPurchase } from '../src/sim/bots/equipment.ts'

function shopper(gold: number, ...inventory: string[]) {
  const u = unit(1, 'hero', 0, { x: 3, z: 15 })
  u.hero = 'frog'
  u.gold = gold
  u.items = inventory
  u.build = ['grip', 'axe', 'chin', 'sky', 'double', 'glaive']
  return u
}

test('two priorities, replace second, cancel, skip invalid and owned selections', () => {
  const u = shopper(400, 'knife')
  let q = preorders(u, [], 'glaive')
  q = preorders(u, q, 'tome')
  assert.deepEqual(q, ['glaive', 'tome'])
  q = preorders(u, q, 'edge')
  assert.deepEqual(q, ['glaive', 'edge'])
  for (const id of ['empty', 'knife', 'no-such', 'toString']) assert.deepEqual(preorders(u, q, id), q)
  assert.deepEqual(preorders(u, q, 'glaive'), ['edge'])
  assert.deepEqual(preorders(u, q, 'edge'), ['glaive'])
  assert.deepEqual(preorders(u, ['edge', 'glaive', 'tome']), ['edge', 'glaive'])
  assert.deepEqual(preorders(u, ['edge', 'edge', 'toString', 'empty']), ['edge'])
})

test('affordable components lead to the completed item, then the second order and normal build', () => {
  for (const discount of [false, true]) {
    const u = shopper(0)
    let q = ['glaive', 'grip']
    let total = 0
    for (const goal of ['knife', 'knife', 'cleaver', 'knife', 'knife', 'cleaver', 'knife', 'glaive']) {
      u.gold = quote(u, goal, discount).cost
      total += u.gold
      const before = structuredClone(u)
      const next = quickOffer(u, discount, q)
      assert.equal(next.order, 'glaive')
      assert.equal(next.ids[0], goal)
      assert.deepEqual(u, before)
      assert.ok(buy(u, next.ids[0], discount))
      q = preorders(u, q)
    }
    assert.equal(total, quote(shopper(0), 'glaive', discount).cost)
    assert.deepEqual(u.items, ['glaive'])
    assert.deepEqual(q, ['grip'])
    u.gold = 10000
    assert.deepEqual(quickBuy(u, discount, q), ['grip'])
    assert.ok(buy(u, 'grip', discount))
    assert.deepEqual(preorders(u, q), [])
    assert.deepEqual(quickOffer(u, discount, q), { ids: ['axe'] })
  }
})

test('no affordable component or a blocked order falls through without losing the goal', () => {
  const u = shopper(235)
  const q = ['glaive', 'page']
  assert.deepEqual(quickOffer(u, false, q), { ids: ['flippers', 'mitt'] })
  u.build.unshift('glaive')
  assert.deepEqual(quickOffer(u, false, q), { ids: ['flippers', 'mitt'] })
  u.gold = 240
  assert.deepEqual(quickOffer(u, false, q), { ids: ['page'], order: 'page' })
  u.gold = 250
  assert.deepEqual(quickOffer(u, false, q), { ids: ['knife'], order: 'glaive' })
  u.items = ['slippers']
  u.gold = 2500
  assert.deepEqual(quickOffer(u, false, ['grip', 'tome']), { ids: ['tome'], order: 'tome' })
  assert.deepEqual(preorders(u, ['grip', 'tome']), ['grip', 'tome'])
})

test('a full inventory can reserve preserve before selling the spent shell', () => {
  for (const last of ['empty', 'shell']) {
    const u = shopper(700, 'slippers', 'axe', 'chin', 'edge', 'glaive', last)
    if (last === 'empty') u.state.shellUses = 2
    const q = preorders(u, [], 'preserve')
    assert.deepEqual(q, ['preserve'])
    assert.deepEqual(quickBuy(u, false, q), [])
    assert.equal(buy(u, 'preserve'), false)
    assert.ok(sell(u, 5))
    assert.ok(u.gold >= items.preserve.price)
    assert.deepEqual(quickOffer(u, false, q), { ids: ['preserve'], order: 'preserve' })
    assert.ok(buy(u, 'preserve'))
    assert.deepEqual(preorders(u, q), [])
    assert.equal(u.items.length, 6)
  }
})

test('an exhausted shell does not insert a second Preserver into an explicit build', () => {
  for (const pair of [['shell', 'preserve'], ['preserve', 'shell']]) {
    const u = shopper(5000, 'empty', 'preserve')
    u.build = [...pair, 'axe', 'axe']
    u.state.shellUses = 2
    assert.deepEqual(buildSteps(u).map(s => s.id), ['preserve', 'axe', 'axe'])
    assert.deepEqual(quickBuy(u), ['axe'])
    assert.deepEqual(botPurchase(u, false), { type: 'sell', index: 0 })
    assert.deepEqual(u.build, [...pair, 'axe', 'axe'])
  }
})

test('full inventory combining and duplicate plan steps consume each owned copy once', () => {
  const u = shopper(5000, 'knife', 'knife', 'grip', 'axe', 'chin', 'double')
  assert.deepEqual(quickBuy(u, false, ['glaive']), ['glaive'])
  assert.ok(buy(u, 'glaive'))
  u.build = ['glaive', 'glaive', 'shell', 'grip', 'axe', 'double']
  u.state.shellUses = 2
  assert.deepEqual(
    buildSteps(u).map((step) => step.owned),
    [true, false, false, true, true, true],
  )
  assert.equal(buildSteps(u)[2].id, 'preserve')
  assert.deepEqual(preorders(u, ['shell']), [])
})
