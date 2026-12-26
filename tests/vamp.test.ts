import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/sim/game.ts'
import { items, itemTick, jungle } from '../src/sim/items.ts'
import { moveSpeed } from '../src/sim/motion.ts'
import type { Kind, Side, Unit } from '../src/sim/types.ts'
import { refresh, unit } from '../src/sim/units.ts'

function close(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
}
function gear(u: Unit, ...ids: string[]) {
  u.items = ids
  refresh(u, true)
}
const basic = { basic: true, type: 'true' } as const
const skill = { skill: true, type: 'true' } as const
const crit = { ...basic, crit: true }

function scene(...ids: string[]) {
  const g = new Game({ mode: 'duel', players: [
    { name: 'A', team: 0, hero: 'frog', spell: 'flash', lane: 'mid' },
    { name: 'B', team: 1, hero: 'powder', spell: 'flash', lane: 'mid' },
  ] })
  const [u, v] = g.world.roster
  Object.assign(u, { x: 24, z: 14 })
  Object.assign(v, { x: 26, z: 14 })
  gear(u, ...ids)
  const c = g.combat.context(u)
  const at = (time: number) => {
    g.world.time = time
    g.world.tick = Math.round(time * 20)
  }
  at(10)
  const add = (kind: Kind, dx: number, team: Side = 1) => {
    const other = unit(g.uid(), kind, team, { x: u.x + dx, z: u.z })
    if (kind === 'hero') {
      other.hero = 'fish'
      g.world.roster.push(other)
    }
    g.add(other)
    return other
  }
  const effects = () => g.world.events.filter(e => e.type === 'effect' && e.source === u.id).map(e => e.tag)
  return { u, v, g, c, at, add, effects }
}

test('classic and high-vamp items have the promised stats and prices', () => {
  close(items.refill.bonus.lifesteal!, .25)
  close(items.boba.bonus.spellVamp!, .24)
  for (const [id, price, stats] of [
    ['drinker', 1980, { ad: 62, hp: 240, lifesteal: .32 }],
    ['siphon', 1960, { ad: 58, hp: 320, haste: .08, lifesteal: .25, spellVamp: .25 }],
    ['fang', 1950, { ad: 48, attackSpeed: .22, crit: .20, lifesteal: .28 }],
    ['cauldron', 1980, { ap: 96, hp: 360, haste: .10, spellVamp: .30 }],
    ['nectar', 1920, { ap: 88, mp: 150, hp: 260, magicPen: 18, spellVamp: .26 }],
    ['leechplate', 1940, { hp: 620, armor: 48, mr: 36, lifesteal: .15, spellVamp: .15 }],
    ['vampblade', 1680, { ad: 46, attackSpeed: .18, haste: .06, lifesteal: .24 }],
  ] as const) {
    assert.equal(items[id].price, price)
    assert.deepEqual(items[id].bonus, stats)
  }
})

test('Bloodsipper converts only real excess basic lifesteal and refreshes a full shield without fake healing', () => {
  const { g, u, v, c, at, effects } = scene('drinker', 'boba')
  c.damage(v, 100, skill)
  close(u.shield, 0)
  u.hp -= 12
  c.damage(v, 100, basic)
  close(u.hp, u.stats.hp)
  close(u.shield, 20)
  v.hp = 5000
  c.damage(v, 2000, basic)
  close(u.shield, u.stats.hp * .15)
  at(13)
  c.damage(v, 100, basic)
  close(u.shield, u.stats.hp * .15)
  close(u.buffs.drinker!.until, 18)
  assert.equal(u.score.healed, 12)
  assert.deepEqual(g.world.events.filter(e => e.type === 'heal').map(e => e.amount), [12])
  assert.equal(g.world.events.filter(e => e.type === 'shield').length, 2)
  assert.deepEqual(effects(), ['item-drinker'])
  at(17.95)
  g.step()
  close(u.shield, 0)
  assert.ok(!u.buffs.drinker)
})

test('normal and overheal shields expire independently, consume earliest first and obey both caps', () => {
  for (const duration of [2, 8]) for (const first of [true, false]) {
    const { g, u, v, c, at } = scene('drinker')
    if (first) c.shield(u, 110, duration)
    c.damage(v, 200, basic)
    if (!first) c.shield(u, 110, duration)
    close(u.shield, 174)
    g.combat.damage(v, u, 45, basic)
    close(u.shield, 129)
    close(u.buffs.drinker!.value, duration === 2 ? 64 : 19)
    at(10 + Math.min(duration, 5) - .05)
    g.step()
    close(u.shield, duration === 2 ? 64 : 110)
    at(10 + Math.max(duration, 5) - .05)
    g.step()
    close(u.shield, 0)
  }
  const { u, c, v, g } = scene('drinker')
  c.shield(u, u.stats.hp * .8 - 10, 4)
  c.damage(v, 100, basic)
  close(u.shield, u.stats.hp * .8)
  close(u.buffs.drinker!.value, 10)
  g.input(u.id, { action: { type: 'sell', index: 0 } })
  close(u.shield, (u.stats.hp + 240) * .8 - 10)
  assert.ok(!u.buffs.drinker)
})

test('Siphon checks HP before each basic, physical or magic ability, including lethal damage', () => {
  for (const hit of [basic, { type: 'physical', skill: true }, { type: 'magic', skill: true }] as const) {
    const { u, v, c, effects } = scene('siphon')
    u.hp = u.stats.hp * .4
    let before = u.hp
    const full = c.damage(v, 150, hit)
    close(u.hp - before, full * .25)
    u.hp = before - 1
    before = u.hp
    const low = c.damage(v, 155, hit)
    close(u.hp - before, low * .4)
    assert.ok(effects().includes('item-siphon'))
    before = u.hp
    close(c.damage(v, 130, hit) * .25, u.hp - before)
    v.hp = 5
    u.hp = 100
    c.damage(v, 500, hit)
    close(u.hp, 102)
  }
})

test('Fang gives 40% on crits and an independent 1.5-second movement bonus', () => {
  const { u, v, c, effects } = scene('fang')
  u.hp = 200
  c.damage(v, 100, basic)
  close(u.hp, 228)
  assert.ok(!u.buffs.fang)
  c.buff(u, 'haste', 3, .3)
  const speed = moveSpeed(u, 10)
  c.damage(v, 100, crit)
  close(u.hp, 268)
  close(moveSpeed(u, 11.49), speed * 1.1)
  close(moveSpeed(u, 11.5), speed)
  assert.deepEqual(effects(), ['item-fang'])
})

test('Cauldron uses independent three-second deadlines per enemy hero and survives a resale', () => {
  const { u, v, c, add, at, effects } = scene('cauldron')
  const foe = add('hero', 3)
  const extra = 40 + .18 * u.stats.ap
  u.hp = 100
  c.damage(v, 100, skill)
  c.damage(foe, 100, skill)
  c.damage(v, 100, skill)
  close(u.hp, 100 + 90 + 2 * extra)
  const clone = c.damage(add('clone', 2), 100, skill)
  const minion = c.damage(add('melee', 1), 100, skill)
  c.damage(v, 100, basic)
  close(u.hp, 100 + 90 + 2 * extra + clone * .3 + minion * .3 * .55)
  gear(u)
  gear(u, 'cauldron')
  at(12.95)
  u.hp = 100
  c.damage(v, 100, skill)
  close(u.hp, 130)
  at(13)
  c.damage(v, 100, skill)
  close(u.hp, 160 + extra)
  assert.equal(effects().filter(tag => tag === 'item-cauldron').length, 3)
})

test('Nectar gains one stack on each damaging hero ability hit, refreshes at four and expires in fog too', () => {
  const { u, v, c, g, at, add } = scene('nectar')
  u.hp = 100
  c.damage(v, 80, basic)
  c.damage(v, 80, { ...skill, secondary: true })
  c.damage(add('melee', 3), 80, skill)
  assert.ok(!u.buffs.nectar)
  for (const rate of [.30, .34, .38, .42]) {
    const hp = u.hp
    c.damage(v, 100, skill)
    close(u.stats.spellVamp, rate)
    close(u.hp - hp, 100 * rate)
    refresh(u)
    close(u.stats.spellVamp, rate)
  }
  at(13)
  c.damage(v, 100, skill)
  close(u.stats.spellVamp, .42)
  c.buff(u, 'stealth', 6)
  v.x = 45
  const hidden = g.view(1).roster.find(p => p.id === u.id)!
  assert.equal(hidden.x, -1)
  close(hidden.stats.spellVamp, .26)
  at(16.95)
  g.step()
  close(u.stats.spellVamp, .26)
  assert.ok(!u.buffs.nectar)
  c.damage(v, 100, skill)
  gear(u, 'boba')
  assert.ok(!u.buffs.nectar)
  close(u.stats.spellVamp, .24)
})

test('a real physical three-hit cast builds Nectar on delayed jabs and grants Cauldron once', () => {
  const { u, v, g, at, effects } = scene('cauldron', 'nectar')
  u.hp = 100
  assert.ok(g.combat.cast(u, { type: 'skill', slot: 0, aim: { x: v.x, z: v.z } }))
  for (const time of [10.15, 10.3]) {
    at(time)
    g.combat.advance()
  }
  const hits = g.world.events.filter(e => e.type === 'hit' && e.tag === 'frog-jab')
  assert.equal(hits.length, 3)
  assert.equal(u.buffs.nectar?.value, 3)
  assert.equal(effects().filter(tag => tag === 'item-cauldron').length, 1)
  const healing = hits.reduce((sum, e, i) => sum + e.amount! * (.60 + .04 * i), 0)
  close(u.hp, 100 + healing + 40 + .18 * u.stats.ap)
})

test('Siphon-Steel drains the nearest three targetable heroes once per second and heals only mitigated damage', () => {
  const { u, v, c, at, add, effects } = scene('leechplate', 'nectar', 'cauldron')
  const near = add('hero', 1)
  const edge = add('hero', -3.2)
  const other = add('hero', 2.5)
  const outside = add('hero', -3.21)
  const immune = add('hero', .7)
  c.buff(immune, 'invulnerable', 2)
  const skipped = [add('hero', 1.2, 0), add('melee', 1), add('clone', 1), immune, outside]
  const watch = [...skipped, edge]
  const initial = watch.map(t => t.hp)
  near.stats.mr = 118
  u.hp = 100
  const before = [near, v, other].map(t => t.hp)
  itemTick(c)
  const dealt = [near, v, other].map((t, i) => before[i] - t.hp)
  const power = 24 + .015 * u.stats.hp
  assert.deepEqual(dealt, [near, v, other].map(t => Math.round(power * 100 / (100 + t.stats.mr - 18))))
  close(u.hp, 100 + .8 * dealt.reduce((x, y) => x + y))
  assert.deepEqual(watch.map(t => t.hp), initial)
  assert.ok(!u.buffs.nectar)
  assert.deepEqual(effects(), ['item-leechplate'])
  at(10.95)
  itemTick(c)
  assert.deepEqual(effects(), ['item-leechplate'])
  c.buff(near, 'untargetable', 2)
  at(11)
  itemTick(c)
  assert.ok(edge.hp < initial.at(-1)!)
  assert.deepEqual(skipped.map(t => t.hp), initial.slice(0, -1))
  assert.deepEqual(effects(), ['item-leechplate', 'item-leechplate'])
  c.buff(u, 'stasis', 2)
  at(12)
  itemTick(c)
  assert.equal(effects().length, 2)
})

test('Wild-Sip grants jungle damage and one feast to living killers and assistants, including aid credit', () => {
  const { g, u, v, c, add } = scene('vampblade')
  assert.ok(jungle(u))
  const camp = add('boar', 1, 2)
  camp.stats.armor = 0
  close(c.damage(camp, 100, { basic: true, type: 'physical' }), 132)
  const ally = add('hero', 1, 0)
  const helper = add('hero', 2, 0)
  const dead = add('hero', 1, 0)
  const distant = add('hero', -5, 0)
  for (const hero of [ally, helper, dead, distant]) gear(hero, 'vampblade')
  for (const hero of [ally, dead]) g.combat.damage(hero, v, 10, basic)
  g.combat.shield(helper, u, 12, 1)
  dead.hp = 0
  u.hp = ally.hp = helper.hp = distant.hp = 100
  v.hp = 5
  c.damage(v, 500, skill)
  close(u.hp, 100 + .14 * u.stats.hp)
  for (const hero of [ally, helper]) {
    assert.equal(hero.score.assists, 1)
    close(hero.hp, 100 + .14 * hero.stats.hp)
  }
  close(dead.hp, 0)
  close(distant.hp, 100)
  assert.equal(g.world.events.filter(e => e.tag === 'item-vampblade').length, 3)
})

test('the 85% cap includes low-health, crit and timed bonuses without feeding off secondary hits or buildings', () => {
  const { c, v, u, add } = scene('drinker', 'siphon', 'fang', 'refill', 'nectar', 'boba')
  u.hp = 50
  close(u.stats.lifesteal, .85)
  c.damage(v, 100, crit)
  close(u.hp, 135)
  c.damage(v, 100, skill)
  close(u.hp, 220)
  c.damage(v, 100, { ...crit, secondary: true })
  c.damage(add('tower', 2), 100, crit)
  close(u.hp, 220)
  gear(u, 'nectar', 'cauldron', 'siphon', 'boba')
  close(u.stats.spellVamp, .85)
  c.damage(v, 100, skill)
  close(u.stats.spellVamp, .85)
  close(u.shield, 0)
})

test('real anti-heal and Phoenix modify healing once, including excess, aura and takedown rewards', () => {
  const { g, u, v, c } = scene('drinker', 'phoenix')
  gear(v, 'punish')
  g.combat.damage(v, u, 10, basic)
  close(u.buffs.grievous!.value, .4)
  const rate = .6 * (1.2 + .25 * 10 / u.stats.hp)
  c.damage(v, 100, basic)
  close(u.shield, 32 * rate - 10)
  close(u.score.healed, 10)
  gear(u, 'leechplate', 'phoenix', 'vampblade')
  u.hp = u.stats.hp * .5
  const before = v.hp
  itemTick(c)
  close(u.hp, .5 * u.stats.hp + .8 * (before - v.hp) * .6 * 1.325)
  u.hp = u.stats.hp * .5
  v.hp = 5
  c.damage(v, 300, { ...skill, secondary: true })
  close(u.hp, u.stats.hp * (.5 + .14 * .6 * 1.325))
})
