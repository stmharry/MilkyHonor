import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/sim/game.ts'
import { itemHit, itemTick } from '../src/sim/items/effects.ts'
import { bonusHit } from '../src/sim/items/onhit.ts'
import type { Hit } from '../src/sim/kit.ts'
import type { Kind, Side } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'

function battle(...items: string[]) {
  const g = new Game({ mode: 'duel', players: [
    { hero: 'frog', team: 0, lane: 'mid', spell: 'flash', name: 'wearer' },
    { hero: 'egg', team: 1, lane: 'mid', spell: 'flash', name: 'target' },
  ] })
  const [u, target] = g.world.roster
  Object.assign(u, { x: 30, z: 15, items })
  Object.assign(u.stats, { ad: 100, ap: 200, hp: 2000 })
  Object.assign(target, { x: 32, z: 15 })
  const c = g.combat.context(u)
  const hits: [number, string | undefined, number, Hit['type']][] = []
  const damage = c.damage
  c.damage = (t, amount, hit = {}) => {
    assert.equal(hit.secondary, true)
    hits.push([t.id, hit.tag, amount, hit.type])
    return damage(t, amount, hit)
  }
  function add(kind: Kind, team: Side, offset: number) {
    const t = unit(g.uid(), kind, team, { x: u.x + offset, z: u.z })
    g.add(t)
    return t
  }
  function at(time: number) {
    g.world.time = time
    g.combat.advance()
  }
  const fx = () => g.world.events.filter(e => e.type === 'effect').map(e => e.tag)
  return { g, c, u, target, hits, add, at, fx }
}

test('only primary damaging hits against enemy non-structures trigger passives', () => {
  const { c, u, target, add, hits, at, fx } = battle('goldblade', 'shadow', 'blazing', 'dawnlight', 'punish')
  const basic = { basic: true, crit: true }
  bonusHit(c, target, 100, { ...basic, secondary: true })
  bonusHit(c, target, 0, basic)
  for (const t of [u, add('tower', 1, 2), add('crystal', 1, 2)]) bonusHit(c, t, 100, basic)
  at(1)
  assert.deepEqual(hits, [])
  assert.deepEqual(fx(), [])
  assert.deepEqual(u.buffs, {})
  assert.deepEqual(target.buffs, {})
})

test('Shadow refreshes on crits and Twilight counts only hero hits, caps and expires', () => {
  const { c, u, target, add, at, fx } = battle('shadow', 'twilight')
  bonusHit(c, add('melee', 1, 2), 100, { basic: true })
  assert.deepEqual(u.buffs, {})
  bonusHit(c, target, 100, { basic: true, crit: true })
  assert.deepEqual(u.buffs.shadow, { value: .25, until: 2, source: u.id })
  assert.deepEqual(u.buffs.twilight, { value: 1, until: 4, source: u.id })
  at(1)
  for (let i = 0; i < 9; i++) bonusHit(c, target, 100, { crit: true })
  assert.equal(u.buffs.shadow?.until, 3)
  assert.deepEqual(u.buffs.twilight, { value: 8, until: 5, source: u.id })
  assert.deepEqual(fx(), ['item-shadow', 'item-twilight'])
  at(5)
  bonusHit(c, target, 100, { skill: true })
  assert.equal(u.buffs.twilight?.value, 1)
})

test('Venom requires a skill and shares one healing reduction with Punish', () => {
  const { c, u, target, at, fx } = battle('venom')
  const other: Hit[] = [{ basic: true }, { tag: 'smite' }, { tag: 'execute' }, { type: 'magic' }]
  for (const hit of other) bonusHit(c, target, 100, hit)
  assert.deepEqual(target.buffs, {})
  bonusHit(c, target, 100, { skill: true })
  assert.deepEqual(target.buffs.grievous, { value: .4, until: 2.5, source: u.id })
  u.items.push('punish')
  at(1)
  bonusHit(c, target, 100, { skill: true })
  assert.deepEqual(target.buffs.grievous, { value: .4, until: 3.5, source: u.id })
  at(4)
  bonusHit(c, target, 100, { basic: true })
  assert.equal(target.buffs.grievous?.until, 6.5)
  assert.deepEqual(fx(), ['item-venom', 'item-punish'])
})

test('Punish accepts direct spell hits but neither wound item refreshes on secondary hits', () => {
  const { g, u, target, at } = battle('punish', 'venom')
  g.combat.damage(u, target, 10, { tag: 'smite', type: 'true' })
  assert.deepEqual(target.buffs.grievous, { value: .4, until: 2.5, source: u.id })
  at(1)
  g.combat.damage(u, target, 10, { type: 'magic', skill: true, secondary: true })
  assert.equal(target.buffs.grievous?.until, 2.5)
})

test('Frostspear respects the pre-basic snapshot even if the slow changes before impact', () => {
  const { c, target, hits } = battle('frostspear')
  c.buff(target, 'slow', 1, .35)
  bonusHit(c, target, 100, { basic: true, preSlowed: false })
  assert.deepEqual(hits, [])
  delete target.buffs.slow
  bonusHit(c, target, 100, { basic: true, preSlowed: true })
  assert.deepEqual(hits, [[target.id, 'item-frostspear', 25, 'physical']])
})

test('Frostspear checks for an existing slow and Goldblade adds magic damage once per basic', () => {
  const { c, u, target, at, hits } = battle('frostspear', 'goldblade', 'goldblade')
  const stats = { ...u.stats }
  bonusHit(c, target, 100, { skill: true })
  assert.deepEqual(hits, [])
  bonusHit(c, target, 100, { basic: true })
  assert.deepEqual(target.buffs.slow, { value: .18, until: 1.2, source: u.id })
  at(1)
  bonusHit(c, target, 100, { basic: true })
  at(3)
  bonusHit(c, target, 100, { basic: true })
  const gold = [target.id, 'item-goldblade', 70, 'magic']
  assert.deepEqual(hits, [gold, [target.id, 'item-frostspear', 25, 'physical'], gold, gold])
  assert.deepEqual(u.stats, stats)
})

test('spellblades consume a valid cast once each and respect independent cooldowns', () => {
  const { c, u, target, hits, at } = battle('lich')
  const basic = () => bonusHit(c, target, 100, { basic: true })
  basic()
  assert.deepEqual(hits, [])
  u.lastCastAt = 0
  bonusHit(c, target, 100, { skill: true })
  basic()
  assert.deepEqual(hits, [[target.id, 'item-lich', 145, 'magic']])
  at(1)
  u.items.push('frostgrip', 'runeblade')
  u.lastCastAt = 1
  basic()
  assert.deepEqual([u.state.lichAt, u.state.frostgripAt, u.state.runebladeAt], [2, 3, 3])
  at(2)
  basic()
  assert.equal(hits.length, 4)
  at(5)
  basic()
  assert.equal(hits.length, 4)
  u.lastCastAt = 5
  at(9)
  basic()
  assert.equal(hits.length, 7)
  u.lastCastAt = 9
  at(13.05)
  basic()
  assert.equal(hits.length, 7)
})

test('area spellblades hit each nearby enemy once and Frostgrip cannot prime the same Frostspear hit', () => {
  const { c, u, target, add, hits, fx } = battle('frostgrip', 'runeblade', 'frostspear')
  const near = add('melee', 1, 3)
  const edge = add('melee', 1, 4.7)
  edge.r = .1
  add('melee', 1, 6)
  add('hero', 0, 2)
  add('tower', 1, 2)
  u.lastCastAt = 0
  bonusHit(c, target, 100, { basic: true })
  assert.deepEqual(hits, [
    ...[target, near, edge].map(t => [t.id, 'item-frostgrip', 90, 'physical']),
    ...[target, near].map(t => [t.id, 'item-runeblade', 105, 'magic']),
  ])
  for (const t of [target, near, edge]) {
    assert.deepEqual(t.buffs.slow, { value: .25, until: 1.5, source: u.id })
  }
  assert.deepEqual(fx(), ['item-frostspear', 'item-frostgrip', 'item-runeblade'])
})

test('a killing basic preserves single-target cast bonuses while area effects still hit living neighbors', () => {
  const { g, u, add, target, at } = battle('lich', 'chin', 'runeblade', 'frostgrip')
  at(2)
  const minion = add('melee', 1, 1.5)
  minion.hp = 1
  u.lastCastAt = 1
  const basic = { basic: true, type: 'true' } as const
  const before = target.hp
  g.combat.damage(u, minion, 100, basic)
  assert.equal(minion.hp, 0)
  assert(target.hp < before)
  for (const item of ['runeblade', 'frostgrip']) assert.equal(u.state[item + 'At'], 4)
  for (const item of ['lich', 'chin']) {
    assert.equal(u.state[item + 'At'], undefined)
    assert.equal(u.state[item + 'Cast'], undefined)
  }
  at(2.5)
  g.combat.damage(u, target, 100, basic)
  for (const item of ['lich', 'chin']) {
    assert.equal(u.state[item + 'At'], 4.5)
    assert.equal(u.state[item + 'Cast'], 1)
    assert(g.world.events.some(e => e.type === 'hit' && e.target === target.id && e.tag === 'item-' + item))
  }
})

test('Glaive uses only the mitigated primary hit and checks the strict threshold before Goldblade', () => {
  for (const [hp, remaining, tags] of [
    [500, 330, ['item-goldblade']],
    [499, 309, ['item-glaive', 'item-goldblade']],
    [100, 0, []],
  ] as const) {
    const { g, u, target, hits } = battle('goldblade', 'glaive', 'glaive')
    Object.assign(target.stats, { hp: 1000, armor: 100, mr: 0 })
    target.hp = hp
    assert.equal(g.combat.damage(u, target, 200, { basic: true }), 100)
    assert.deepEqual(hits.map(([, tag]) => tag), tags)
    assert.equal(target.hp, remaining)
  }
})

test('Glaive counts absorbed damage below threshold and cannot chain from a secondary hit', () => {
  const { g, c, u, add, hits } = battle('glaive')
  for (const t of [add('tower', 1, 2), add('crystal', 1, 2)]) {
    t.hp = 100
    itemHit(c, t, 100, { basic: true })
  }
  assert.deepEqual(hits, [])
  const target = add('melee', 1, 2)
  target.hp = target.stats.hp * .3
  const before = target.hp
  g.combat.shield(target, target, 150, 3)
  g.combat.damage(u, target, 100, { type: 'true', skill: true })
  assert.deepEqual(hits, [[target.id, 'item-glaive', 20, 'true']])
  assert.equal(target.hp, before)
  assert.equal(target.shield, 30)
  g.combat.damage(u, target, 100, { type: 'true', secondary: true })
  assert.equal(hits.length, 1)
  assert.equal(target.hp, before - 70)
})

test('Blazing independently burns each victim once per second for three seconds', () => {
  const { c, target, add, at, hits } = battle('blazing')
  const mob = add('boar', 2, 2)
  bonusHit(c, target, 100, { skill: true })
  at(.5)
  bonusHit(c, mob, 100, { basic: true })
  for (let i = 1; i <= 3; i++) {
    at(i)
    assert.equal(hits.length, 2 * i - 1)
    at(i + .5)
    assert.equal(hits.length, 2 * i)
  }
  at(5)
  assert.deepEqual(hits, Array(3).fill([
    [target.id, 'item-blazing', 20, 'true'],
    [mob.id, 'item-blazing', 30, 'true'],
  ]).flat())
})

test('Oven and Blazing use hero rates on clones and bonus rates on waves and every camp tier', () => {
  const { c, u, target, add, hits, at } = battle('oven', 'blazing')
  const clone = add('clone', 1, 2)
  const farm = [add('melee', 1, 2), add('vanguard', 1, 2), add('boar', 2, 2),
    add('tyrant', 2, 2), add('overlord', 2, 2)]
  const victims = [target, clone, ...farm]
  const excluded = [add('tower', 1, 2), add('crystal', 1, 2), add('melee', 0, 2)]
  for (const t of [...victims, ...excluded]) {
    t.stats.mr = 0
    bonusHit(c, t, 100, { basic: true })
  }
  u.hp = 500
  const before = target.hp
  itemTick(c)
  at(.95)
  itemTick(c)
  at(1)
  const oven = victims.map(t => [t.id, 'item-oven', farm.includes(t) ? 57 : 38, 'magic'])
  const blaze = victims.map(t => [t.id, 'item-blazing', farm.includes(t) ? 30 : 20, 'true'])
  assert.deepEqual(hits, [...oven, ...blaze])
  assert.equal(target.hp, before - 38 - 20)
  assert.equal(clone.hp, 1000 - Math.round(38 * 1.55) - Math.round(20 * 1.55))
  for (const t of farm) assert.equal(t.hp, 1000 - Math.round(57 * (t.team === 2 ? 1.32 : 1)) - 30)
  for (const t of excluded) assert.equal(t.hp, 1000)
  itemTick(c)
  assert.deepEqual(hits, [...oven, ...blaze, ...oven])
})

test('two Blazing wearers refresh only their own ticks on a shared victim', () => {
  const { g, c, target, add, at } = battle('blazing')
  const ally = add('hero', 0, 1)
  ally.items = ['blazing']
  const before = target.hp
  bonusHit(c, target, 1, { basic: true })
  bonusHit(g.combat.context(ally), target, 1, { skill: true })
  at(1)
  assert.equal(target.hp, before - 30)
  bonusHit(c, target, 1, { skill: true })
  for (const time of [2, 3, 4, 5]) at(time)
  assert.equal(target.hp, before - 4 * 20 - 3 * 10)
  assert.ok(!Object.keys(target.state).some(k => k.startsWith('blazing')))
})

test('Blazing refreshes without stacking or delaying ticks during continuous hits', () => {
  const { c, u, target, at, hits, fx } = battle('blazing')
  for (let i = 0; i <= 11; i++) {
    at(i / 10)
    bonusHit(c, target, 100, { basic: true })
  }
  assert.deepEqual(hits, [[target.id, 'item-blazing', 20, 'true']])
  for (const time of [2, 3, 4, 5]) at(time)
  assert.equal(hits.length, 4)
  assert.deepEqual(fx(), ['item-blazing'])
  assert.deepEqual(u.state, { heroCombatAt: 4 })
  assert.ok(!Object.keys(target.state).some(k => k.startsWith('blazing')))
})

test('Blazing stops on death of either hero and a fresh hit after respawn can restart it', () => {
  for (const wearerDies of [false, true]) {
    const { g, c, u, target, at, hits } = battle('blazing')
    bonusHit(c, target, 100, { skill: true })
    const dead = wearerDies ? u : target
    g.down(dead, wearerDies ? target : u)
    dead.hp = dead.stats.hp
    dead.deadUntil = 0
    at(.5)
    bonusHit(c, target, 100, { basic: true })
    at(1)
    assert.equal(hits.length, 0)
    at(1.5)
    assert.equal(hits.length, 1)
  }
})

test('Blazing cannot carry through an instant revival', () => {
  const { c, target, at, hits } = battle('blazing')
  c.buff(target, 'revive', 5, .4)
  target.hp = 1
  bonusHit(c, target, 100, { basic: true })
  at(1)
  assert.ok(target.hp > 1)
  delete target.buffs.invulnerable
  at(2)
  assert.equal(hits.length, 1)
})

test('Dawnlight shields self and the lowest health percentage living allied hero in range', () => {
  const { c, u, target, at, add, fx } = battle('dawnlight')
  u.hp = 1
  const ally = add('hero', 0, 8)
  ally.stats.hp = 2000
  ally.hp = 600
  const other = add('hero', 0, 2)
  other.hp = 500
  const dead = add('hero', 0, 1)
  dead.hp = 0
  const far = add('hero', 0, 8.1)
  far.hp = 1
  const clone = add('clone', 0, 3)
  clone.hp = 1
  bonusHit(c, add('melee', 1, 2), 100, { basic: true })
  assert.equal(u.shield, 0)
  bonusHit(c, target, 100, { skill: true })
  at(9)
  bonusHit(c, target, 100, { basic: true })
  for (const t of [u, ally]) assert.deepEqual([t.shield, t.shieldUntil], [220, 3])
  for (const t of [other, dead, far, clone, target]) assert.equal(t.shield, 0)
  ally.hp = other.hp = 0
  at(10)
  bonusHit(c, target, 100, { basic: true })
  assert.equal(u.shieldUntil, 13)
  assert.equal(u.state.dawnlightAt, 20)
  assert.deepEqual(fx(), ['item-dawnlight', 'item-dawnlight'])
})
