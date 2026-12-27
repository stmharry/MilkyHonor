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

function rebuy(g: Game, u: Unit, item: string) {
  u.gold = items[item].price
  g.input(u.id, { action: { type: 'sell', index: 0 } })
  assert.ok(!u.items.includes(item))
  g.input(u.id, { action: { type: 'buy', item } })
  assert.ok(u.items.includes(item))
}

function scene(...ids: string[]) {
  return match('duel', ...ids)
}

function match(mode: 'duel' | 'aram', ...ids: string[]) {
  const g = new Game({ mode, players: [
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
  at(mode === 'aram' ? 20 : 10)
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

test('sustain and wound items have the promised stats and prices', () => {
  for (const [id, price, stats] of [
    ['refill', 1570, { ad: 49, lifesteal: .17 }],
    ['drinker', 1980, { ad: 48, hp: 320, lifesteal: .20 }],
    ['siphon', 1960, { ad: 34, hp: 180, armor: 19, haste: .04, lifesteal: .10, spellVamp: .10 }],
    ['fang', 1950, { ad: 34, attackSpeed: .18, crit: .14, lifesteal: .16 }],
    ['sour', 1670, { ad: 34, attackSpeed: .28, lifesteal: .10, penetration: 6 }],
    ['punish', 1570, { ad: 45, lifesteal: .08, attackSpeed: .18 }],
    ['boba', 1610, { ap: 54, mp: 110, hp: 150, haste: .06, spellVamp: .15 }],
    ['cauldron', 1980, { ap: 75, hp: 310, mp: 110, haste: .05, spellVamp: .17 }],
    ['nectar', 1920, { ap: 73, mp: 120, hp: 140, haste: .05, magicPen: 12, spellVamp: .14 }],
    ['venom', 1560, { ap: 82, haste: .09, speed: .15 }],
    ['leechplate', 1940, { hp: 425, armor: 31, mr: 25, lifesteal: .08, spellVamp: .08 }],
    ['vampblade', 1680, { ad: 39, attackSpeed: .12, haste: .04, lifesteal: .14 }],
  ] as const) {
    assert.equal(items[id].price, price, id)
    assert.deepEqual(items[id].bonus, stats, id)
  }
})

test('Bloodsipper converts only excess basic lifesteal and refreshes a full layer without fake healing', () => {
  const { g, u, v, c, at, effects } = scene('drinker', 'boba')
  c.damage(v, 100, skill)
  close(u.shield, 0)
  u.hp -= 12
  c.damage(v, 100, basic)
  close(u.hp, u.stats.hp)
  close(u.shield, 8)
  c.damage(v, 1000, basic)
  close(u.shield, u.stats.hp * .10)
  at(13)
  c.damage(v, 100, basic)
  close(u.shield, u.stats.hp * .10)
  close(u.buffs.drinker!.until, 18)
  assert.equal(u.score.healed, 12)
  assert.deepEqual(g.world.events.filter(e => e.type === 'heal').map(e => e.amount), [12])
  assert.equal(g.world.events.filter(e => e.type === 'shield').length, 2)
  assert.deepEqual(effects(), ['item-drinker'])
  at(17.9)
  g.step()
  close(u.shield, u.stats.hp * .10)
  g.step()
  close(u.shield, 0)
  assert.ok(!u.buffs.drinker)
})

test('Barrier shares one 15% layer across basics and spells even when Bloodsipper is sold', () => {
  const { g, u, v, c, at, effects } = match('aram', 'drinker', 'cauldron')
  u.augments = ['barrier']
  refresh(u)
  gear(v, 'ferment')
  c.damage(v, 100, skill)
  close(u.shield, 17) // Cauldron's separate heal cannot overflow.
  c.damage(v, 100, basic)
  close(u.shield, 37)
  at(21)
  c.damage(v, 2000, basic)
  close(u.shield, .15 * u.stats.hp)
  close(u.buffs.drinker!.value, u.shield)
  close(u.buffs.drinker!.until, 26)
  Object.assign(u, g.arena.bases[0])
  g.input(u.id, { action: { type: 'sell', index: 0 } })
  assert.deepEqual(u.items, ['cauldron'])
  close(u.shield, .15 * u.stats.hp)
  close(u.buffs.drinker!.value, u.shield)
  at(22)
  c.damage(v, 100, skill)
  close(u.buffs.drinker!.until, 27)
  assert.equal(effects().filter(tag => tag === 'item-drinker').length, 1)
  assert.equal(u.score.healed, 0)
})

test('ordinary and fractional overheal shields expire independently and spend the earlier layer first', () => {
  for (const duration of [2, 8]) for (const first of [true, false]) {
    const { g, u, v, c, at } = scene('drinker')
    if (first) c.shield(u, 110.25, duration)
    c.damage(v, 203, basic)
    if (!first) c.shield(u, 110.25, duration)
    close(u.shield, 150.85)
    g.combat.damage(v, u, 35, basic)
    close(u.shield, 115.85)
    close(u.buffs.drinker!.value, duration === 2 ? 40.6 : 5.6)
    at(10 + Math.min(duration, 5) - .05)
    g.step()
    close(u.shield, duration === 2 ? 40.6 : 110.25)
    at(10 + Math.max(duration, 5) - .05)
    g.step()
    close(u.shield, 0)
    assert.ok(!u.buffs.drinker)
  }
})

test('selling HP gear trims excess shields without renewing a layer or restoring it on rebuy', () => {
  const { u, c, v, g, at } = scene('drinker', 'loaf')
  c.shield(u, 25.5, 8)
  c.damage(v, 1100, basic)
  close(u.shield, 25.5 + .10 * u.stats.hp)
  at(11)
  g.input(u.id, { action: { type: 'sell', index: 1 } })
  assert.deepEqual(u.items, ['drinker'])
  close(u.shield, 25.5 + .10 * u.stats.hp)
  close(u.buffs.drinker!.until, 15)
  rebuy(g, u, 'drinker')
  close(u.shield, 25.5)
  assert.ok(!u.buffs.drinker)
  c.shield(u, .8 * u.stats.hp - 25.5 - 10.25, 4)
  c.damage(v, 100, basic)
  close(u.shield, .8 * u.stats.hp)
  assert.deepEqual(u.buffs.drinker, { value: 10.25, source: u.id, until: 16 })
  g.input(u.id, { action: { type: 'sell', index: 0 } })
  close(u.shield, .8 * u.stats.hp)
  assert.ok(!u.buffs.drinker)
})

test('Siphon checks strictly below 40% before each basic or ability and uses actual lethal damage', () => {
  for (const hit of [basic, { type: 'physical', skill: true }, { type: 'magic', skill: true }] as const) {
    const { g, u, v, c, effects } = scene('siphon')
    u.hp = u.stats.hp * .4
    let before = u.hp
    const full = c.damage(v, 150, hit)
    assert.ok(full > 0)
    close(u.hp - before, full * .10)
    assert.ok(!effects().includes('item-siphon'))
    u.hp = before - .01
    before = u.hp
    const low = c.damage(v, 155, hit)
    close(u.hp - before, low * .18)
    assert.ok(effects().includes('item-siphon'))
    before = u.hp
    close(c.damage(v, 130, hit) * .10, u.hp - before)
    v.hp = 5.25
    g.combat.shield(v, v, 3.5, 2)
    u.hp = 100
    close(c.damage(v, 500, hit), 8.75)
    close(v.hp, 0)
    close(u.hp, 100 + 8.75 * .18)
  }
})

test('Fang adds eight points and 1.5s of movement only on critical basics', () => {
  const { u, v, c, at, effects } = scene('fang', 'boba')
  u.hp = 200
  c.damage(v, 100, basic)
  close(u.hp, 216)
  c.damage(v, 100, { ...skill, crit: true })
  close(u.hp, 231)
  assert.ok(!u.buffs.fang)
  c.buff(u, 'haste', 3, .3)
  const speed = moveSpeed(u, 10)
  c.damage(v, 100, crit)
  close(u.hp, 255)
  at(11)
  c.damage(v, 100, { ...skill, crit: true })
  close(u.hp, 270)
  close(moveSpeed(u, 11.49), speed * 1.1)
  close(moveSpeed(u, 11.5), speed)
  assert.deepEqual(effects(), ['item-fang'])
  gear(u, 'boba')
  close(moveSpeed(u, 11), speed)
})

test('Cauldron shares one three-second cooldown across five heroes and through resale', () => {
  const { u, v, c, g, add, at, effects } = scene('cauldron')
  const foes = [v, ...Array.from({ length: 4 }, (_, i) => add('hero', i + 1))]
  const extra = 25 + .10 * u.stats.ap
  u.hp = 100
  for (const foe of foes) c.damage(foe, 100, skill)
  close(u.hp, 100 + 5 * 17 + extra)
  rebuy(g, u, 'cauldron')
  at(12.95)
  c.damage(foes[1], 100, skill)
  close(u.hp, 100 + 6 * 17 + extra)
  at(13)
  c.damage(foes[2], 100, skill)
  close(u.hp, 100 + 7 * 17 + 2 * extra)
  assert.equal(effects().filter(tag => tag === 'item-cauldron').length, 2)
})

test('waves, camps and hero clones give 40% vamp without triggering hero-only skill effects', () => {
  const { g, u, v, c, add, effects } = scene('cauldron', 'nectar', 'refill')
  u.hp = 100
  const clone = g.combat.context(v).clone(v, 5)
  for (const target of [add('melee', 1), add('boar', 2, 2), clone]) {
    const before = u.hp
    const dealt = target === clone ? 155 : 100
    close(c.damage(target, 100, basic), dealt)
    close(u.hp - before, dealt * .17 * .4)
    close(c.damage(target, 100, skill), dealt)
    close(u.hp - before, dealt * (.17 + .31) * .4)
  }
  assert.deepEqual(effects(), [])
  assert.ok(!u.buffs.nectar)
  const before = u.hp
  c.damage(v, 100, skill)
  close(u.hp - before, 33 + 25 + .10 * u.stats.ap)
  assert.equal(effects().filter(tag => tag === 'item-cauldron').length, 1)
  const copy = c.clone(u, 5)
  const ownerHp = u.hp
  g.combat.damage(copy, v, 100, basic)
  close(u.hp, ownerHp)
  close(copy.hp, ownerHp)
})

test('a shield-only hero hit pays vamp on the damage absorbed and a blocked hit pays nothing', () => {
  const { u, v, c, g, effects } = scene('cauldron', 'nectar', 'fang')
  u.hp = 100
  const defender = g.combat.context(v)
  defender.buff(v, 'invulnerable', 1)
  close(c.damage(v, 100, skill), 0)
  close(c.damage(v, 100, crit), 0)
  close(u.hp, 100)
  assert.deepEqual(effects(), [])
  delete v.buffs.invulnerable
  const hp = v.hp
  defender.shield(v, 100.25, 3)
  close(c.damage(v, 100, skill), 100)
  close(v.hp, hp)
  close(v.shield, .25)
  close(u.hp, 100 + 33 + 25 + .10 * u.stats.ap)
  assert.deepEqual(effects(), ['item-nectar', 'item-cauldron'])
})

test('Nectar gains one stack on each damaging hero ability hit, refreshes at four and expires in fog too', () => {
  const { u, v, c, g, at, add } = scene('nectar')
  u.hp = 100
  c.damage(v, 80, basic)
  c.damage(v, 80, { ...skill, secondary: true })
  c.damage(add('melee', 3), 80, skill)
  assert.ok(!u.buffs.nectar)
  for (const rate of [.16, .18, .20, .22]) {
    const hp = u.hp
    c.damage(v, 100, skill)
    close(u.stats.spellVamp, rate)
    close(u.hp - hp, 100 * rate)
    refresh(u)
    close(u.stats.spellVamp, rate)
  }
  at(13)
  c.damage(v, 100, skill)
  close(u.stats.spellVamp, .22)
  assert.deepEqual(u.buffs.nectar, { value: 4, source: u.id, until: 17 })
  c.buff(u, 'stealth', 6)
  v.x = 45
  const hidden = g.view(1).roster.find(p => p.id === u.id)!
  assert.equal(hidden.x, -1)
  close(hidden.stats.spellVamp, .14)
  at(16.95)
  g.step()
  close(u.stats.spellVamp, .14)
  assert.ok(!u.buffs.nectar)
  c.damage(v, 100, skill)
  gear(u, 'boba')
  assert.ok(!u.buffs.nectar)
  close(u.stats.spellVamp, .15)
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
  const healing = hits.reduce((sum, e, i) => sum + e.amount! * (.33 + .02 * i), 0)
  close(u.hp, 100 + healing + 25 + .10 * u.stats.ap)
})

test('a multi-target Soy zone grants Cauldron only on the first pulse and again at three seconds', () => {
  const { g, u, v, at, add } = scene('cauldron')
  u.hero = 'soy'
  refresh(u, true)
  u.hp = 100
  v.x = u.x + 7
  add('hero', 7.5)
  assert.ok(g.combat.cast(u, { type: 'skill', slot: 2, aim: { x: v.x, z: v.z } }))
  for (let tick = 1; tick <= 8; tick++) {
    at(10 + .5 * tick)
    g.combat.advance()
  }
  const hits = g.world.events.filter(e => e.type === 'hit' && e.tag === 'soy-cauldron')
  assert.equal(hits.length, 16)
  assert.ok(g.world.events.some(e => e.type === 'hit' && e.tag === 'soy-fog'))
  const payouts = g.world.events.filter(e => e.type === 'effect' && e.tag === 'item-cauldron')
  assert.deepEqual(payouts.map(e => e.time), [10, 13])
  const damage = hits.reduce((sum, e) => sum + e.amount!, 0)
  close(u.hp, 100 + .17 * damage + 2 * (25 + .10 * u.stats.ap))
})

test('Siphon-Steel drains the nearest three targetable heroes once per second and heals only mitigated damage', () => {
  const { g, u, v, c, at, add, effects } = scene('leechplate', 'nectar', 'cauldron')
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
  const power = 18 + .01 * u.stats.hp
  assert.deepEqual(dealt, [near, v, other].map(t => Math.round(power * 100 / (100 + t.stats.mr - 12))))
  close(u.hp, 100 + .5 * dealt.reduce((x, y) => x + y))
  assert.deepEqual(watch.map(t => t.hp), initial)
  assert.ok(!u.buffs.nectar)
  assert.deepEqual(effects(), ['item-leechplate'])
  rebuy(g, u, 'leechplate')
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

test('Siphon-Steel heals half the fractional damage available on a lethal pulse', () => {
  const { g, u, v, c } = scene('leechplate')
  u.hp = 100
  v.hp = 3.25
  g.combat.shield(v, v, 2.5, 2)
  itemTick(c)
  close(v.hp, 0)
  close(v.shield, 0)
  close(u.hp, 100 + 5.75 * .5)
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
  close(u.hp, 100 + .07 * u.stats.hp)
  for (const hero of [ally, helper]) {
    assert.equal(hero.score.assists, 1)
    close(hero.hp, 100 + .07 * hero.stats.hp)
  }
  close(dead.hp, 0)
  close(distant.hp, 100)
  assert.equal(g.world.events.filter(e => e.tag === 'item-vampblade').length, 3)
})

test('Wild-Sip shares a deadline across kills and assists even after selling and rebuying', () => {
  const { g, u, v, c, add, at, effects } = scene('vampblade')
  u.level = 15 // Isolate the reward from level-up HP scaling.
  refresh(u)
  const ally = add('hero', 1, 0)
  const assist = (foe: Unit) => {
    c.damage(foe, 10, skill)
    g.combat.damage(ally, foe, 2000, skill)
  }
  const reward = .07 * u.stats.hp
  u.hp = 100
  assist(v)
  close(u.hp, 100 + reward)
  c.damage(add('hero', 2), 2000, skill)
  close(u.hp, 100 + reward)
  rebuy(g, u, 'vampblade')
  at(12.95)
  assist(add('hero', 2))
  close(u.hp, 100 + reward)
  at(13)
  c.damage(add('hero', 2), 2000, skill)
  close(u.hp, 100 + 2 * reward)
  assist(add('hero', 2))
  close(u.hp, 100 + 2 * reward)
  assert.equal(u.score.kills, 2)
  assert.equal(u.score.assists, 3)
  assert.deepEqual(effects(), ['item-vampblade', 'item-vampblade'])
})

test('the 55% cap applies separately to base stats, dynamic stacks and conditional bonuses', () => {
  const { c, v, u } = scene('drinker', 'siphon', 'fang', 'nectar', 'boba')
  close(u.stats.lifesteal, .46)
  close(u.stats.spellVamp, .39)
  u.hp = 50
  c.damage(v, 100, crit)
  close(u.hp, 105) // .46 + .08 + .08 is capped.
  c.damage(v, 100, skill)
  close(u.stats.spellVamp, .41)
  close(u.hp, 154)
  gear(u, 'drinker', 'siphon', 'fang', 'refill')
  close(u.stats.lifesteal, .55)
  close(u.stats.spellVamp, .10)
  gear(u, 'nectar', 'cauldron', 'boba', 'leechplate')
  close(u.stats.lifesteal, .08)
  close(u.stats.spellVamp, .54)
  u.hp = 100
  c.damage(v, 100, skill)
  close(u.stats.spellVamp, .55)
  close(u.hp, 155 + 25 + .10 * u.stats.ap)
  gear(u, 'nectar', 'cauldron', 'boba', 'siphon')
  close(u.stats.spellVamp, .55)
  u.hp = 100
  c.damage(v, 100, skill)
  close(u.hp, 155)
  close(u.shield, 0)
})

test('damaging a tower or exposed crystal never grants vamp, movement or ability procs', () => {
  const { g, u, c, add, effects } = scene('drinker', 'siphon', 'fang', 'nectar', 'cauldron')
  const tower = add('tower', 2)
  const crystal = add('crystal', 3)
  for (const target of [tower, crystal]) {
    if (target === crystal) {
      for (const t of g.world.units) if (t.kind === 'tower' && t.team === 1) t.hp = 0
    }
    u.hp = 100
    assert.ok(c.damage(target, 100, crit) > 0)
    assert.ok(c.damage(target, 100, skill) > 0)
    close(u.hp, 100)
    u.hp = u.stats.hp
    assert.ok(c.damage(target, 100, basic) > 0)
    close(u.shield, 0)
  }
  assert.deepEqual(effects(), [])
  assert.ok(!u.buffs.fang && !u.buffs.nectar)
})

test('unclassified damage, secondary hits and actual item procs cannot feed equipment vamp', () => {
  const { c, v, u, g, effects } = scene('fang', 'nectar', 'cauldron', 'sour', 'echo')
  u.hp = 100
  c.damage(v, 100, { type: 'true', tag: 'execute' })
  c.damage(v, 100, { ...crit, secondary: true })
  c.damage(v, 100, { ...skill, secondary: true })
  close(u.hp, 100)
  assert.deepEqual(effects(), [])
  assert.ok(!u.buffs.fang && !u.buffs.nectar)
  c.damage(v, 100, basic)
  close(u.hp, 126)
  c.damage(v, 100, skill)
  close(u.hp, 126 + 33 + 25 + .10 * u.stats.ap)
  for (const tag of ['item-sour', 'item-echo'])
    assert.ok(g.world.events.some(e => e.type === 'hit' && e.tag === tag && e.amount! > 0))
})

test('Blood Moon caps primary vamp and retains its own 25% return on secondary hero damage', () => {
  const { c, v, u } = match('aram', 'drinker', 'refill', 'nectar', 'boba')
  u.augments = ['blood']
  refresh(u)
  close(u.stats.lifesteal, .55)
  close(u.stats.spellVamp, .54)
  u.hp = 100
  c.damage(v, 100, basic)
  close(u.hp, 155)
  c.damage(v, 100, skill)
  close(u.hp, 210)
  c.damage(v, 100, { ...skill, secondary: true })
  close(u.hp, 235)
  assert.equal(u.buffs.nectar?.value, 1)
})

test('Punish and Venom refresh one 40% wound for 2.5 seconds only on eligible direct damage', () => {
  const { g, u, v, c, at } = scene('refill', 'boba')
  const wound = () => u.buffs.grievous
  gear(v, 'venom')
  g.combat.damage(v, u, 10, basic)
  g.combat.damage(v, u, 10, { ...skill, secondary: true })
  assert.ok(!wound())
  g.combat.damage(v, u, 10, skill)
  close(wound()!.value, .4)
  close(wound()!.until, 12.5)
  at(11)
  gear(v, 'punish')
  g.combat.damage(v, u, 10, { ...basic, secondary: true })
  close(wound()!.until, 12.5)
  g.combat.damage(v, u, 10, basic)
  close(wound()!.value, .4)
  close(wound()!.until, 13.5)
  at(13.45)
  u.hp = 100
  c.damage(v, 100, basic)
  c.damage(v, 100, skill)
  close(u.hp, 100 + (17 + 15) * .6)
  at(13.5)
  c.damage(v, 100, basic)
  c.damage(v, 100, skill)
  close(u.hp, 100 + (17 + 15) * 1.6)
})

test('wounds and Phoenix modify healing once, including excess, aura and takedown rewards', () => {
  const { g, u, v, c } = scene('drinker', 'phoenix')
  gear(v, 'punish')
  g.combat.damage(v, u, 10, basic)
  close(u.buffs.grievous!.value, .4)
  const rate = .6 * (1.1 + .15 * 10 / u.stats.hp)
  c.damage(v, 100, basic)
  close(u.shield, 20 * rate - 10)
  close(u.score.healed, 10)
  gear(u, 'leechplate', 'phoenix', 'vampblade')
  u.hp = u.stats.hp * .5
  const before = v.hp
  itemTick(c)
  assert.ok(v.hp < before)
  close(u.hp, .5 * u.stats.hp + .5 * (before - v.hp) * .6 * 1.175)
  u.hp = u.stats.hp * .5
  v.hp = 5
  c.damage(v, 300, { ...skill, secondary: true })
  close(u.hp, u.stats.hp * (.5 + .07 * .6 * 1.175))
})
