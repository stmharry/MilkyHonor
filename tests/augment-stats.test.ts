import assert from 'node:assert/strict'
import test from 'node:test'
import { adaptive, tapBonus } from '../src/sim/bridge-stats.ts'
import { VAMP_CAP } from '../src/sim/items/vamp.ts'
import type { HeroId } from '../src/sim/types.ts'
import { attackReach, refresh, unit } from '../src/sim/units.ts'

function hero(id: HeroId = 'frog') {
  const u = unit(1, 'hero', 0, { x: 0, z: 0 })
  u.hero = id
  u.level = 11
  u.hats = 0
  u.augments = []
  refresh(u, true)
  return u
}

const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`)

test('Adaptive Force compares level-adjusted bonus AD in AP units and breaks ties by hero', () => {
  for (const id of ['frog', 'bottle'] as const) {
    const u = hero(id)
    const s = u.stats
    const fallback = id === 'frog' ? 'ad' : 'ap'
    assert.equal(adaptive(u, s), fallback)
    assert.equal(adaptive(u, { ...s, ad: s.ad + 6, ap: 10 }), fallback)
    assert.equal(adaptive(u, { ...s, ad: s.ad + 6, ap: 9 }), 'ad')
    assert.equal(adaptive(u, { ...s, ad: s.ad + 6, ap: 11 }), 'ap')
  }
})

test('Slap and Siege follow the non-adaptive bonuses on each rebuild, including at zero stacks', () => {
  const u = hero()
  const base = u.stats
  u.augments = ['slap', 'siege', 'evil']
  refresh(u)
  assert.equal(u.adaptiveStat, 'ad')
  assert.deepEqual(u.stats, base)
  u.augmentStacks = { slap: 4, siege: 2 }
  refresh(u)
  near(u.stats.ad, base.ad + 72 * 0.6)
  u.augmentStacks = { ...u.augmentStacks, evil: 1 }
  refresh(u)
  assert.equal(u.adaptiveStat, 'ap')
  near(u.stats.ad, base.ad)
  near(u.stats.ap, 3 + 72)
  u.augments = []
  refresh(u)
  assert.equal(u.adaptiveStat, undefined)
  assert.deepEqual(u.stats, base)
})

test('Duality splits basics from casts and resets without losing permanent Evil or Curse', () => {
  const u = hero()
  const base = u.stats
  u.augments = ['duality', 'evil', 'curse']
  u.augmentStacks = { duality: 39, evil: 24, curse: 7 }
  u.dualityAttacks = 25
  refresh(u)
  near(u.stats.ad, base.ad + 14 * 6 + 7 * 2)
  near(u.stats.ap, 25 * 10 + 72 + 7 * 3)
  near(u.stats.hp, base.hp + 7 * 18)
  u.augmentStacks = { evil: 24, curse: 7 }
  delete u.dualityAttacks
  refresh(u)
  near(u.stats.ad, base.ad + 14)
  near(u.stats.ap, 72 + 21)
  near(u.stats.hp, base.hp + 126)
})

test('Tank Engine HP keeps growing beyond the size cap and combines with Vitality and Celestial', () => {
  const u = hero()
  const base = u.stats
  u.augments = ['tankEngine', 'vitality', 'celestial', 'glassCannon']
  u.augmentStacks = { tankEngine: 37, vitality: 5 }
  u.hp *= 0.4
  refresh(u)
  near(u.stats.hp, (base.hp + 37 * 45 + 5 * 90 + 850) * 0.72)
  near(u.hp, u.stats.hp * 0.4)
})

test('Mind to Matter converts fractional hundreds of total mana before health multipliers', () => {
  const u = hero()
  u.items = ['kettle']
  refresh(u)
  const base = u.stats
  u.augments = ['mindMatter', 'fountain', 'colossus']
  refresh(u)
  near(u.stats.mp, base.mp + 400 + 250)
  near(u.stats.hp, (base.hp + u.stats.mp * 0.06) * 1.32)
  u.augmentStacks = { mindMatter: 3 }
  refresh(u)
  near(u.stats.mp, base.mp + 400 + 250 + 45)
  near(u.stats.hp, (base.hp + u.stats.mp * 0.06) * 1.32)
  const sheet = u.stats
  refresh(u)
  assert.deepEqual(u.stats, sheet)
})

test('Goliath amplifies health and only the selected offensive stat after flat bonuses', () => {
  const u = hero('bottle')
  const base = u.stats
  u.augments = ['slap', 'evil', 'goliath']
  u.augmentStacks = { slap: 2, evil: 10 }
  refresh(u)
  near(u.stats.hp, base.hp * 1.38)
  near(u.stats.ap, (30 + 24) * 1.2)
  near(u.stats.ad, base.ad)
  u.items = ['axe']
  refresh(u)
  assert.equal(u.adaptiveStat, 'ad')
  near(u.stats.ad, (base.ad + 47 + 24 * 0.6) * 1.2)
  near(u.stats.ap, 30)
})

test('Scoped grants reach according to melee or ranged base and flat AD on each takedown', () => {
  for (const id of ['frog', 'rabbit'] as const) {
    const u = hero(id)
    const base = u.stats
    u.augments = ['scoped']
    u.augmentStacks = { scoped: 9 }
    refresh(u)
    near(u.stats.range, base.range + (id === 'frog' ? 0.6 : 1.2))
    near(u.stats.ad, base.ad + 36)
  }
})

test('Draw Your Sword converts base reach and preserves the Sunbow structure exception', () => {
  const u = hero('rabbit')
  const base = u.stats
  u.augments = ['drawSword']
  refresh(u)
  near(u.stats.range, 2.4)
  near(u.stats.ad, base.ad * 1.3)
  near(u.stats.hp, base.hp * 1.25)
  near(u.stats.interval, base.interval / 1.25)
  near(u.stats.lifesteal, 0.2)
  near(u.stats.spellVamp, 0)
  u.items = ['sunbow', 'drinker', 'refill']
  u.buffs.sunbow = { until: 5, value: 1.8, source: u.id }
  refresh(u)
  const tower = unit(2, 'tower', 1, u)
  near(u.stats.range, 4.2)
  near(attackReach(u, tower), 2.4 + tower.r)
  near(u.stats.lifesteal, VAMP_CAP)
})

test('Siphon raises crit damage without a stack ceiling and Gauntlet caps chance after AP', () => {
  const u = hero('bottle')
  const base = u.stats
  u.augments = ['siphon', 'gauntlet', 'evil']
  u.augmentStacks = { siphon: 41, evil: 50 }
  refresh(u)
  near(u.stats.crit, 0.2 + 0.25 + 0.06)
  near(u.stats.critDamage, base.critDamage + 0.82)
  u.items = ['edge', 'edge', 'edge']
  refresh(u)
  near(u.stats.crit, 1)
  near(u.stats.critDamage, base.critDamage + 0.33 + 0.82)
})

test('Deft Hands caps attack speed at ten stacks and restores the original interval', () => {
  const u = hero()
  const base = u.stats
  u.augments = ['deft']
  for (const deft of [1, 9, 10, 11]) {
    u.augmentStacks = { deft }
    refresh(u)
    near(u.stats.interval, base.interval / (1 + 0.06 * Math.min(10, deft)))
  }
  delete u.augmentStacks
  refresh(u)
  assert.deepEqual(u.stats, base)
})

test('Symphony caps speed and force at twelve and grants reach and both vamp rates only at max', () => {
  const u = hero()
  const base = u.stats
  u.augments = ['symphony']
  for (const symphony of [11, 12, 13, 1]) {
    u.augmentStacks = { symphony }
    refresh(u)
    const count = Math.min(12, symphony)
    near(u.stats.interval, base.interval / (1 + count * 0.04))
    near(u.stats.ad, base.ad + count * 3)
    near(u.stats.range, base.range + (count === 12 ? 1 : 0))
    near(u.stats.lifesteal, count === 12 ? 0.12 : 0)
    near(u.stats.spellVamp, count === 12 ? 0.12 : 0)
  }
  u.items = ['drinker', 'refill', 'siphon', 'nectar', 'cauldron', 'boba']
  u.augmentStacks = { symphony: 12 }
  refresh(u)
  near(u.stats.lifesteal, VAMP_CAP)
  near(u.stats.spellVamp, VAMP_CAP)
})

test('With Haste adds 0.005 m/s per common Haste point including Micro but excluding Bread', () => {
  const u = hero()
  const base = u.stats
  u.augments = ['withHaste', 'micro', 'breadQ', 'breadE']
  u.items = ['timer']
  refresh(u)
  assert.equal(u.stats.haste, 8 + 35)
  near(u.stats.speed, (base.speed + 43 * 0.005) * 1.2)
  u.items = ['chalice', 'chalice', 'chalice', 'timer']
  refresh(u)
  assert.equal(u.stats.haste, 3 * 35 + 8 + 35)
  near(u.stats.flatCdr, 0.5)
  near(u.stats.speed, (base.speed + 148 * 0.005) * 1.2)
})

test('Eureka floors a quarter of final AP after Cap and Goliath before With Haste converts it', () => {
  const u = hero('bottle')
  const base = u.stats
  u.items = ['cap']
  u.augments = ['eureka', 'goliath', 'evil', 'withHaste']
  for (const evil of [1, 10, 0]) {
    u.augmentStacks = { evil }
    refresh(u)
    const ap = (96 + 3 * evil) * 1.23 * 1.2
    const haste = Math.floor(ap / 4)
    near(u.stats.ap, ap)
    assert.equal(u.stats.haste, haste)
    near(u.stats.speed, base.speed + haste * 0.005)
  }
})

test('Tap Dancer converts all final sheet speed above base, even between attack streaks', () => {
  const u = hero()
  const base = u.stats
  u.items = ['flippers']
  u.runes = ['speed']
  u.augments = ['giantSlayer']
  refresh(u)
  near(u.stats.speed, (base.speed + 0.28 + 0.12) * 1.12)
  near(tapBonus(u, u.stats), 0)
  u.augments.push('tapDancer')
  for (const tapDancer of [1, 43, 0]) {
    u.augmentStacks = tapDancer ? { tapDancer } : {}
    refresh(u)
    const speed = (base.speed + 0.28 + 0.12 + 0.12 * tapDancer) * 1.12
    const bonus = (speed - base.speed) * 0.3
    near(u.stats.speed, speed)
    near(tapBonus(u, u.stats), bonus)
    near(u.stats.interval, base.interval / (1 + bonus))
  }
  near(tapBonus(u, { ...base, speed: base.speed - 1 }), 0)
})
