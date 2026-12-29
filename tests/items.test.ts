import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buy, equip, itemHit, itemHurt, itemList, items, itemSave, itemTick, jungle,
  quickBuy, quote, recommended, sell, support, useItem,
} from '../src/sim/items.ts'
import type { Context, Hit } from '../src/sim/kit.ts'
import { HERO_IDS, type Unit } from '../src/sim/types.ts'
import { refresh, unit } from '../src/sim/units.ts'

function shopper(...ids: string[]) {
  const u = unit(1, 'hero', 0, { x: 0, z: 0 })
  u.hero = 'frog'
  u.gold = 10000
  u.items = ids
  return u
}

test('every recipe terminates with positive combine fees and complete translations', () => {
  assert.equal(itemList.length, 88)
  assert.equal(Object.keys(items).length, itemList.length)
  assert.equal(new Set(itemList.map(item => item.name[0])).size, itemList.length)
  function check(id: string, path: string[]): number {
    const item = items[id]
    assert.ok(item)
    assert.ok(!path.includes(id))
    const parts = item.parts.reduce((sum, part) => sum + check(part, [...path, id]), 0)
    assert.ok(item.price > parts, id)
    return item.price
  }
  for (const item of itemList) {
    check(item.id, [])
    for (const field of [item.name, item.desc, item.flavor]) {
      assert.equal(field.length, 3)
      for (const word of field) assert.ok(word.trim().length > 0)
    }
    if (item.group !== 'parts' && !['empty','bottle','scoop','flippers'].includes(item.id)) {
      assert.ok(item.parts.length > 0)
    }
  }
})

test('full bag upgrades use exact slots, stop at owned branches and preserve unrelated pieces', () => {
  const u = shopper('knife','timer','cleaver','knife','knife','bun')
  const before = structuredClone(u)
  const q = quote(u, 'glaive')
  assert.equal(q.cost, items.glaive.price - items.cleaver.price - 3 * items.knife.price)
  assert.deepEqual(q.consume, [2,0,3,4])
  assert.equal(q.ok, true)
  assert.deepEqual(u, before)
  assert.equal(buy(u,'page'), false)
  assert.equal(buy(u,'glaive'), true)
  assert.deepEqual(u.items, ['timer','bun','glaive'])
  assert.equal(u.gold, before.gold - q.cost)
  const single = quote(shopper('knife'), 'glaive')
  assert.deepEqual(single.consume, [0])
  assert.equal(single.cost, items.glaive.price - items.knife.price)
})

test('bad IDs, insufficient gold, invalid sales and conflicting gear leave inventory and gold intact', () => {
  const u = shopper('stasis','grip')
  const before = structuredClone(u)
  for (const id of ['constructor','__proto__','toString','missing','empty','sky','flippers','treads']) {
    assert.equal(buy(u,id), false, id)
  }
  for (const slot of [-1,2,1.1,NaN,Infinity]) assert.equal(sell(u,slot), false)
  assert.deepEqual(u,before)
  u.gold = 0
  assert.equal(buy(u,'bun'), false)
  assert.equal(sell(u,0), true)
  assert.equal(u.gold, Math.floor(.6 * items.stasis.price))
  assert.deepEqual(u.items,['grip'])
})

test('every default build can be completed incrementally for the quoted total, with or without mouse', () => {
  for (const hero of HERO_IDS) for (const discount of [false,true]) {
    const u = shopper()
    u.hero = hero
    u.gold = 0
    const build = recommended(hero)
    assert.equal(build.length, 6)
    const cost = build.reduce((n, id) => n + quote(u,id,discount).cost, 0)
    assert.ok(cost > 8000 && cost < 10000)
    if (discount) assert.ok(cost < build.reduce((n,id) => n + items[id].price,0))
    for (let step = 0; step < 250; step++) {
      u.gold += 40
      const offers = quickBuy(u,discount)
      for (const id of offers) assert.ok(quote(u,id,discount).ok)
      if (offers.length) assert.ok(buy(u,offers[0],discount))
      assert.ok(u.items.length <= 6)
    }
    assert.deepEqual(u.items,build,hero)
    assert.equal(u.gold,10000-cost)
    assert.deepEqual(quickBuy(u,discount),[])
  }
})

test('custom builds, starter perks, upgrade credit, and purchase outside the base', () => {
  const u = shopper()
  u.x = 84
  u.z = 90
  u.build = ['juicer','pedals','axe']
  u.gold = 400
  assert.equal(quickBuy(u)[0],'scoop')
  assert.ok(buy(u,'scoop'))
  assert.ok(jungle(u) && !support(u))
  u.gold = quote(u,'juicer').cost
  assert.deepEqual(quickBuy(u),['juicer'])
  assert.ok(buy(u,'juicer'))
  assert.ok(jungle(u))
  assert.equal(u.gold,0)
  assert.ok(sell(u,0))
  u.build = ['bucket']
  u.gold = 400
  assert.equal(quickBuy(u)[0],'bottle')
  assert.ok(buy(u,'bottle'))
  assert.ok(!jungle(u) && support(u))
  u.gold = 2000
  assert.ok(buy(u,'bucket'))
  assert.deepEqual(u.items,['bucket'])
  assert.ok(support(u))
})

test('derived stats apply AP multiplication last, sum attack speed, and leave base stats intact', () => {
  const u = shopper('cap','page','pedals','volt')
  const s = { ...u.stats, ap: 8 }
  equip(u,s)
  assert.equal(s.ap,(8+96+19)*1.23)
  assert.equal(s.interval,1/(1+.22+.35))
  assert.equal(s.crit,.14)
  assert.equal(u.stats.ap,0)
  u.items.reverse()
  const again = { ...u.stats, ap: 8 }
  equip(u,again)
  assert.deepEqual(again,s)
})

test('multiple Chalices stack Skill Haste but grant the Q and E reduction only once', () => {
  const u = shopper('chalice', 'chalice', 'heart', 'slippers')
  refresh(u, true)
  assert.equal(u.stats.haste, 120)
  assert.equal(u.stats.flatCdr, .5)
  u.items = ['heart', 'slippers']
  refresh(u)
  assert.equal(u.stats.haste, 50)
  assert.equal(u.stats.flatCdr, 0)
})

function battle(...ids: string[]) {
  const self = shopper(...ids)
  const ally = unit(2,'hero',0,self)
  const foes = [3,4,5,6].map(id => unit(id,'hero',1,self))
  const hits: { target: Unit; amount: number; hit: Hit }[] = []
  const ctx: Partial<Context> = {
    self, now: 10, dt: .05,
    enemies: () => foes, allies: () => [self,ally],
    buff(target,key,duration,value = 0) {
      target.buffs[key] = { until: this.now! + duration, value, source: self.id }
    },
    damage(target,amount,hit = {}) {
      hits.push({target,amount,hit})
      return amount
    },
    heal(target,amount) { target.hp += amount },
    shield(target,amount) { target.shield += amount },
    fx() {},
  }
  return { c: ctx as Context, self, ally, foes, hits }
}

test('actives share a cooldown across inventory swaps, stasis lasts exactly 1.5 seconds', () => {
  const { c, self } = battle('stasis')
  assert.ok(useItem(c))
  assert.equal(self.buffs.stasis?.until,11.5)
  assert.ok(sell(self,0) && buy(self,'sky'))
  c.now = 12
  assert.ok(!useItem(c))
  self.activeCd = 0
  assert.ok(useItem(c))
  assert.equal(self.buffs.reduction?.value,.4)
  assert.equal(self.buffs.reduction?.until,15)
  self.hp = 0
  self.activeCd = 0
  assert.ok(!useItem(c))
})

test('support actives affect both wearer and nearby allies', () => {
  for (const id of ['bucket','horn']) {
    const { c, self, ally, foes } = battle(id)
    assert.ok(useItem(c))
    for (const u of [self,ally]) {
      if (id === 'bucket') assert.equal(u.shield,210)
      else assert.equal(u.buffs.haste?.value,.35)
    }
    assert.equal(foes[0].shield,0)
    assert.equal(foes[0].buffs.haste,undefined)
  }
})

test('shell charges persist through resale, transform in place and allow a preserver swap', () => {
  const { c, self } = battle('page','shell')
  self.build = ['shell']
  self.hp = -20
  assert.ok(itemSave(c))
  assert.equal(self.hp,350)
  assert.equal(self.items[1],'shell')
  assert.ok(sell(self,1) && buy(self,'shell'))
  c.now += 79
  assert.equal(itemSave(c),false)
  c.now++
  assert.ok(itemSave(c))
  assert.deepEqual(self.items,['page','empty'])
  assert.ok(!itemSave(c))
  assert.ok(sell(self,1))
  assert.ok(!buy(self,'shell'))
  assert.deepEqual(quickBuy(self),['preserve'])
  assert.ok(buy(self,'preserve'))
  c.now += 2
  assert.ok(itemSave(c))
  assert.equal(self.hp,1)
  assert.equal(self.buffs.invulnerable?.until,c.now + 1)
  assert.ok(!itemSave(c))
  c.now += 95
  assert.ok(itemSave(c))
})

test('basic passives count primary attacks, shock three targets and spend each cast once', () => {
  const { c, self, foes, hits } = battle('chin','sour','volt','glaive')
  self.lastCastAt = c.now
  foes[0].hp = 300
  const basic = { basic: true }
  for (let n = 0; n < 3; n++) {
    itemHit(c,foes[0],100,basic)
    c.now += 2
  }
  assert.equal(hits.filter(h => h.hit.tag === 'item-chin').length,1)
  assert.equal(hits.filter(h => h.hit.tag === 'item-sour' && h.amount === 15).length,3)
  assert.equal(hits.filter(h => h.hit.tag === 'item-glaive' && h.amount === 20).length,3)
  assert.deepEqual(hits.filter(h => h.hit.tag === 'item-volt').map(h => h.target.id),[3,4,5])
  const n = hits.length
  for (const { target, amount, hit } of hits.slice()) {
    assert.ok(hit.secondary)
    itemHit(c,target,amount,hit)
  }
  assert.equal(hits.length,n)
})

test('echo cooldown is global to the wearer while mask is per enemy', () => {
  const { c, foes, hits } = battle('echo','mask','ice')
  for (const t of [foes[0],foes[1],foes[0]]) itemHit(c,t,90,{type:'magic',skill:true})
  assert.equal(hits.filter(h => h.hit.tag === 'item-echo').length,4)
  assert.equal(hits.filter(h => h.hit.tag === 'item-mask').length,2)
  assert.equal(foes[0].buffs.slow?.value,.22)
  c.now += 4
  itemHit(c,foes[0],90,{type:'magic',skill:true})
  assert.equal(hits.length,7)
})

test('Ice produces a single effect on a new slow, never on refresh or resistance', () => {
  const { c, foes } = battle('ice')
  const fx: string[] = []
  c.fx = tag => { fx.push(tag) }
  const trigger = () => itemHit(c,foes[0],90,{type:'magic',skill:true})
  trigger()
  c.now += .5
  trigger()
  assert.deepEqual(fx,['item-ice'])
  c.now += 1.21
  trigger()
  assert.deepEqual(fx,['item-ice','item-ice'])
  c.now += 1.21
  c.buff = () => {}
  trigger()
  assert.deepEqual(fx,['item-ice','item-ice'])
})

test('defense procs exclude secondary hits and buildings, with cooldowns on shields and auras', () => {
  const { c, self, foes, hits } = battle('heart','foam','mirror','double','spill')
  itemHurt(c,foes[0],100,{ basic:true })
  assert.equal(hits[0].amount,24)
  assert.ok(hits[0].hit.secondary)
  assert.equal(foes[1].buffs.slow?.value,.3)
  assert.equal(foes[0].buffs.weaken?.value,.1)
  assert.equal(self.buffs.empower?.value,.09)
  itemHurt(c,foes[0],100,{secondary:true})
  itemHurt(c,unit(8,'tower',1,self),100,{basic:true})
  assert.equal(hits.length,1)
  itemHurt(c,foes[0],100,{type:'magic'})
  itemHurt(c,foes[0],100,{type:'magic'})
  assert.equal(self.shield,100)
})

test('oven and fermentation pulse at most once per second and respect combat delay', () => {
  const { c, self, hits } = battle('ferment','oven')
  self.lastHitAt = 5
  self.hp = 500
  itemTick(c)
  assert.equal(self.hp,500)
  assert.equal(hits.length,4)
  c.now++
  itemTick(c)
  itemTick(c)
  assert.equal(hits.length,8)
  assert.equal(self.hp,530)
})
