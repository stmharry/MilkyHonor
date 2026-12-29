import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { equip, itemList, items } from '../src/sim/items.ts'
import { updateAuras } from '../src/sim/items/modifiers.ts'
import { moveSpeed } from '../src/sim/motion.ts'
import { refresh, unit } from '../src/sim/units.ts'
import { planAction } from '../src/net/plan-action.ts'
import type { HeroId, Mode, Unit } from '../src/sim/types.ts'

function close(actual: number, expected: number, msg = '') {
  assert.ok(Math.abs(actual - expected) < 1e-7, msg + ' ' + actual + ' vs ' + expected)
}

function scene(hero: HeroId = 'frog', mode: Mode = 'duel') {
  const g = new Game({ mode, difficulty: 'normal', players: [
    { name: 'A', team: 0, hero, spell: 'flash', lane: 'mid' },
    { name: 'B', team: 1, hero: 'powder', spell: 'flash', lane: 'mid' },
  ] })
  const [u, v] = g.world.roster
  for (const seat of g.world.roster) seat.bot = false
  g.world.time = 10
  g.world.tick = 200
  Object.assign(u, {x: 23, z: 14})
  Object.assign(v, {x: 26, z: 14})
  const ticks = (n: number) => { for (let i = 0; i < n; i++) g.step() }
  return { g, u, v, ticks }
}

function wear(u: Unit, ...ids: string[]) {
  u.items = ids
  refresh(u, true)
}

for (const [hero, slot] of [['rabbit', 0], ['rabbit', 2], ['tea', 0]] as const) {
  test(hero + ' death ends the recast on slot ' + slot + ' without refunding the haste-adjusted cooldown', () => {
    const { g, u, v, ticks } = scene(hero)
    u.level = 6
    wear(u, 'cauldron')
    assert(g.combat.cast(u, { type: 'skill', slot, aim: { x: u.x + 1, z: u.z } }))
    const due = u.state['readyAt' + slot]
    assert(due > g.world.time + 5 && u.cd[slot] < 1)
    ticks(6)
    g.combat.damage(v, u, u.hp + 1000, { type: 'true' })
    assert.equal(u.hp, 0)
    assert.equal(u.state['recastUntil' + slot], undefined)
    assert.equal(u.state['readyAt' + slot], undefined)
    close(u.cd[slot], due - g.world.time)
    ticks(Math.ceil((u.deadUntil - g.world.time) * 20) + 1)
    assert(u.hp > 0)
    close(u.cd[slot], Math.max(0, due - g.world.time))
  })
}

for (const spell of ['smite', 'execute'] as const) {
  test(spell + ' deals summoner damage without triggering ability-only gear or spell vamp', () => {
    const { g, u, v } = scene()
    wear(u, 'echo', 'mask', 'ice', 'cauldron', 'nectar', 'venom')
    u.spell = spell
    u.hp = 500
    const start = v.hp
    g.input(u.id, { action: { type: 'spell', target: v.id } })
    assert(u.spellCd > 0)
    close(start - v.hp, spell === 'smite' ? 80 + 5 * u.level : 75)
    close(u.hp, 500)
    assert.equal(u.buffs.nectar, undefined)
    assert.equal(v.buffs.grievous, undefined)
    assert.equal(v.buffs.slow?.value, spell === 'smite' ? .35 : undefined)
    assert.equal(u.state.echoAt, undefined)
    assert.equal(v.state['maskFrom' + u.id], undefined)
  })
}

test('every item actually equips each advertised stat, including AP and AD defenses and attack periods', () => {
  const { u } = scene()
  for (const item of itemList) {
    const before = { ...u.stats, ap: 82, ad: 102 }
    const sheet = { ...before }
    u.items = [item.id]
    equip(u, sheet)
    for (const key of Object.keys(before) as (keyof typeof before)[]) {
      const bonus = item.bonus as Record<string, number>
      let expected = before[key] + (bonus[key] ?? 0)
      if (key === 'interval') expected /= 1 + (item.bonus.attackSpeed ?? 0)
      if (key === 'flatCdr' && item.id === 'chalice') expected = before.flatCdr + .5
      if (key === 'ap' && item.id === 'cap') expected *= 1.23
      if ((key === 'mr' || key === 'armor') && item.id === 'prophecy') expected += sheet.ap * .14
      if (key === 'mr' && item.id === 'wardblade') expected += sheet.ad * .35
      close(sheet[key], expected, item.id + ' ' + key)
    }
    const repeated = { ...before }
    equip(u, repeated)
    assert.deepEqual(sheet, repeated)
  }
  const base = { ...u.stats, ad: 1000, ap: 1000 }
  const scaled = { ...base }
  u.items = ['wardblade', 'prophecy', 'cap']
  equip(u, scaled)
  close(scaled.mr - base.mr, 70 + 65)
  close(scaled.armor - base.armor, 65)
})

test('duplicate Edge keeps the AD and crit chance per copy but grants crit damage once', () => {
  const { u } = scene()
  const base = { ...u.stats }
  for (const copies of [1, 2, 6]) {
    wear(u, ...Array(copies).fill('edge'))
    close(u.stats.ad, base.ad + 56 * copies)
    close(u.stats.crit, Math.min(1, base.crit + .23 * copies))
    close(u.stats.critDamage, base.critDamage + .33)
  }
})

test('out-of-combat Sprint ignores lane damage and consistently resets on both sides of a hero hit', () => {
  const { g, u, v, ticks } = scene()
  const speed = u.stats.speed
  for (const seat of [u, v]) wear(seat, 'sprint')
  close(u.stats.speed, speed + .72)
  ticks(1)
  close(moveSpeed(u, g.world.time), u.stats.speed * 1.18)
  const minion = unit(300, 'melee', 1, v)
  g.combat.damage(minion, u, 1)
  assert.ok(u.buffs.sprint)
  g.combat.shield(v, v, 20, 1)
  g.combat.damage(u, v, 20, { type: 'true' })
  assert.equal(v.hp, v.stats.hp)
  for (const seat of [u, v]) close(moveSpeed(seat, g.world.time), seat.stats.speed)
  ticks(79)
  for (const seat of [u, v]) assert.equal(seat.buffs.sprint, undefined)
  ticks(1)
  for (const seat of [u, v]) assert.ok(seat.buffs.sprint)
  g.input(u.id, { action: { type: 'sell', index: 0 } })
  assert.ok(!u.buffs.sprint)
})

test('Sunbow modifies real reach for orders and predictions for exactly five seconds without stacking on refresh', () => {
  const { g, u, v, ticks } = scene('mouse')
  wear(u, 'sunbow')
  const base = u.stats.range
  v.x = u.x + base + v.r + 1.4
  const attack = { type: 'attack', target: v.id } as const
  assert.equal(planAction(g.world, u, attack, 1), undefined)
  g.combat.attack(u, v)
  assert.equal(u.attackCd, 0)
  g.input(u.id, { action: { type: 'active' } })
  assert.equal(u.activeCd, 55)
  close(u.stats.range, base + 1.8)
  close(moveSpeed(u, g.world.time), u.stats.speed * 1.25)
  assert.equal(planAction(g.world, u, attack, 2)?.event.type, 'attack')
  g.combat.attack(u, v)
  assert.ok(u.attackCd > 0)
  refresh(u)
  close(u.stats.range, base + 1.8)
  ticks(99)
  assert.ok(u.buffs.sunbow)
  ticks(1)
  close(u.stats.range, base)
  close(moveSpeed(u, g.world.time), u.stats.speed)
  close(u.activeCd, 50)
})

test('Sunbow never extends tower reach for predictions or server attacks', () => {
  const { g, u } = scene('mouse')
  wear(u, 'sunbow')
  const reach = u.stats.range
  const tower = unit(g.uid(), 'tower', 1, u)
  tower.x += reach + tower.r + 1
  g.add(tower)
  const attack = { type: 'attack', target: tower.id } as const
  g.input(u.id, { action: { type: 'active' } })
  assert.ok(u.buffs.sunbow)
  assert.equal(planAction(g.world, u, attack, 1), undefined)
  g.combat.attack(u, tower)
  assert.equal(u.attackCd, 0)
  tower.x -= 1.1
  assert.equal(planAction(g.world, u, attack, 2)?.event.type, 'attack')
  g.combat.attack(u, tower)
  assert.ok(u.attackCd > 0)
})

test('Bloodrage pays HP once and grants four seconds of bonus AD, shield, and the matching Wardblade resistance', () => {
  const { g, u, ticks } = scene()
  wear(u, 'bloodrage', 'wardblade')
  const { hp, ad, mr } = u.stats
  u.lastHitAt = g.world.time
  const action = { type: 'active' } as const
  assert.equal(planAction(g.world, u, action, 1)?.event.tag, 'item-bloodrage')
  assert.equal(u.hp, hp)
  g.input(u.id, { action })
  g.input(u.id, { action })
  close(u.hp, hp * .75)
  close(u.shield, hp * .35)
  close(u.stats.ad, ad + 45)
  close(u.stats.mr, mr + Math.min(70, .35 * (ad + 45)) - Math.min(70, .35 * ad))
  ticks(80)
  close(u.stats.ad, ad)
  close(u.stats.mr, mr)
  close(u.shield, 0)
})

test('Venom follows delayed skill damage, never a basic or a spell. Phoenix multiplies healing after the cut.', () => {
  const { g, u, v, ticks } = scene('soy')
  wear(u, 'venom')
  wear(v, 'phoenix')
  const wound = () => v.buffs.grievous?.value
  g.combat.damage(u, v, 20, { basic: true })
  g.combat.damage(u, v, 30, { tag: 'execute', type: 'true' })
  assert.ok(!v.buffs.grievous)
  g.input(u.id, { action: { type: 'skill', slot: 0, aim: { x: v.x, z: v.z } } })
  ticks(6)
  assert.ok(!v.buffs.grievous)
  ticks(1)
  assert.equal(wound(), .4)
  v.hp = v.stats.hp / 2
  g.combat.heal(v, v, 100)
  close(v.hp - v.stats.hp / 2, 100 * 1.175 * .6)
  v.hp = v.stats.hp * .01
  const low = v.hp
  g.combat.heal(v, v, 50)
  close(v.hp - low, 50 * (1.1 + .15 * .99) * .6)
  g.world.time += 2.5
  v.hp = v.stats.hp / 2
  g.combat.heal(v, v, 100)
  close(v.hp - v.stats.hp / 2, 117.5)
})

test('Punish cuts real lifesteal, Restore and spell vamp while never stacking with itself', () => {
  const { g, u, v } = scene()
  wear(u, 'punish')
  wear(v, 'refill', 'boba')
  v.hp = 500
  for (let i = 0; i < 2; i++) g.combat.damage(u, v, 25, { type: 'true', basic: true })
  close(v.hp, 450)
  g.combat.damage(v, u, 100, { type: 'true', basic: true })
  close(v.hp, 450 + 60 * items.refill.bonus.lifesteal!)
  const before = v.hp
  g.combat.damage(v, u, 100, { type: 'true', skill: true })
  close(v.hp, before + 60 * items.boba.bonus.spellVamp!)
  const health = v.hp
  g.input(v.id, { action: { type: 'heal' } })
  close(v.hp, health + v.stats.hp * .22 * .6)
})

test('Shadow and Twilight change actual speed and flat pierce without compounding every refresh', () => {
  const { g, u, v, ticks } = scene('fish')
  wear(u, 'shadow', 'twilight')
  const { interval, magicPen } = u.stats
  const base = 1 + items.shadow.bonus.attackSpeed!
  for (let i = 0; i < 12; i++) g.combat.damage(u, v, 10, { basic: true, crit: true })
  close(u.stats.magicPen, magicPen + 32)
  close(u.stats.interval, interval * base / (base + .25))
  close(moveSpeed(u, g.world.time), u.stats.speed * 1.1)
  ticks(40)
  close(u.stats.interval, interval)
  assert.ok(u.buffs.twilight)
  ticks(40)
  close(u.stats.magicPen, magicPen)
})

test('Frog cannot prime Frostspear with the same basic and the weaker slow lasts its remaining time', () => {
  const { g, u, v, ticks } = scene()
  wear(u, 'frostspear')
  v.x = u.x + 1.5
  u.state.frogReady = 1
  const procs = () => g.world.events.filter(e => e.type === 'hit' && e.tag === 'item-frostspear')
  g.combat.attack(u, v)
  assert.equal(u.state.frogReady, 0)
  assert.equal(procs().length, 0)
  assert.equal(v.buffs.slow?.value, .35)
  ticks(20)
  assert.equal(v.buffs.slow?.value, .18)
  close(v.buffs.slow!.until, 11.2)
  g.combat.attack(u, v)
  assert.equal(procs().length, 1)
})

test('Frostspear needs a prior slow even while red is armed. Secondary hits never loop into procs.', () => {
  const { g, u, v } = scene()
  wear(u, 'frostspear', 'goldblade', 'blazing')
  g.combat.apply(u, u, 'red', 10)
  const hit = () => g.combat.damage(u, v, 10, { basic: true })
  const count = (tag: string) => g.world.events.filter(e => e.type === 'hit' && e.tag === tag).length
  hit()
  assert.equal(count('item-frostspear'), 0)
  hit()
  assert.equal(count('item-frostspear'), 1)
  assert.equal(count('item-goldblade'), 2)
})

test('Blue adds 25 Haste and takes 0.4s off Q and E after Haste alongside one Chalice passive', () => {
  for (const slot of [0, 1, 2] as const) {
    const { g, u, ticks } = scene()
    wear(u, 'chalice', 'chalice')
    assert.equal(u.stats.haste, 70)
    close(u.stats.flatCdr, .5)
    g.combat.apply(u, u, 'blue', 1, 25)
    assert.equal(u.stats.haste, 95)
    close(u.stats.flatCdr, .9)
    assert(g.combat.cast(u, { type: 'skill', slot }))
    const expected = heroes.frog.skills[slot].cd / 1.95 - (slot === 2 ? 0 : .9)
    close(u.cd[slot], expected)
    ticks(20)
    assert.equal(u.stats.haste, 70)
    close(u.stats.flatCdr, .5)
    close(u.cd[slot], expected - 1)
  }
})

test('Auras include their wearer, never double, follow owner changes and drop at the 8m edge', () => {
  const { g, u, v } = scene('frog', 'classic')
  const [a, b, c] = g.world.roster.filter(s => s.team === u.team && s !== u)
  wear(a, 'polar')
  wear(b, 'polar')
  wear(c, 'banner')
  for (const ally of [a, b, c]) Object.assign(ally, { x: u.x + 8, z: u.z })
  const base = { ...u.stats }
  const upkeep = () => updateAuras(g.world.roster)
  upkeep()
  assert.ok(a.buffs.polar && b.buffs.polar && c.buffs.banner)
  assert.ok(!v.buffs.polar && !v.buffs.banner)
  close(u.stats.interval, base.interval / 1.15)
  assert.equal(u.stats.haste, base.haste + 15)
  close(u.stats.armor, base.armor + 18)
  close(u.stats.mr, base.mr + 18)
  a.hp = 0
  upkeep()
  assert.equal(u.buffs.polar?.source, b.id)
  assert.equal(u.stats.haste, base.haste + 15)
  close(u.stats.interval, base.interval / 1.15)
  b.x += .01
  c.items = []
  upkeep()
  assert.deepEqual(u.stats, base)
})

test('Horn keeps its full duration before the remaining second of Foam', () => {
  const { g, u, v, ticks } = scene()
  wear(u, 'horn', 'foam')
  g.input(u.id, { action: { type: 'active' } })
  ticks(40)
  g.combat.damage(v, u, 10, { type: 'true' })
  assert.equal(u.buffs.haste?.value, .35)
  ticks(20)
  assert.equal(u.buffs.haste?.value, .09)
  ticks(20)
  assert.equal(u.buffs.haste, undefined)
})

test('Bucket does not extend the lifetime of an earlier shield', () => {
  const { g, v, ticks } = scene()
  wear(v, 'bucket')
  // Exclude nearby tower shots while measuring expiration alone.
  g.combat.apply(v, v, 'invulnerable', 4)
  g.combat.shield(v, v, 100, 1)
  g.input(v.id, { action: { type: 'active' } })
  const bucket = 150 + .06 * v.stats.hp
  close(v.shield, bucket + 100)
  ticks(20)
  close(v.shield, bucket)
  ticks(40)
  close(v.shield, 0)
})

test('Trying Spring in the input preview cannot give a real ally mana ahead of the server', () => {
  const { g, u } = scene('bottle', 'classic')
  wear(u, 'spring')
  const mate = g.world.roster.find(s => s.team === u.team && s !== u)!
  Object.assign(mate, { x: u.x + 4, z: u.z, hp: 100, mp: 0 })
  const action = { type: 'active' } as const
  const snapshot = JSON.stringify(g.world)
  assert.equal(planAction(g.world, u, action, 8)?.event.tag, 'item-spring')
  assert.equal(JSON.stringify(g.world), snapshot)
  g.input(u.id, { action })
  close(mate.mp, mate.stats.mp * .15)
  close(mate.hp, 100 + mate.stats.hp * .15)
})

test('real shop orders clear Longnight and Chalice on sale even when rebought before the next tick', () => {
  const { g, u, v, ticks } = scene()
  wear(u, 'longnight', 'chalice')
  u.gold = 10000
  ticks(1)
  const firstPulse = u.state.chaliceAt
  assert.ok(firstPulse > g.world.time)
  const hurt = () => g.combat.damage(v, u, u.stats.hp * .15, { type: 'true' })
  hurt()
  g.input(u.id, { action: { type: 'buy', item: 'knife' } })
  assert.equal(u.state.chaliceAt, firstPulse)
  for (const item of ['chalice', 'longnight']) {
    g.input(u.id, { action: { type: 'sell', index: u.items.indexOf(item) } })
    assert.ok(!u.items.includes(item))
    g.input(u.id, { action: { type: 'buy', item } })
    assert.ok(u.items.includes(item))
  }
  assert.equal(u.state.chaliceAt, undefined)
  hurt()
  assert.equal(u.state.longnightAt, undefined)
  hurt()
  close(u.state.longnightAt, g.world.time + 7)
  ticks(1)
  close(u.state.chaliceAt, firstPulse + .05)
})

test('Fiery reacts to lost health after shields, cleanses and remembers its cooldown across a death and rebuy', () => {
  const { g, u, v, ticks } = scene()
  wear(u, 'fiery')
  u.hp = u.stats.hp * .31
  g.combat.apply(v, u, 'stun', 3)
  g.combat.shield(u, u, 120, 2)
  g.combat.damage(v, u, 119, { type: 'true' })
  assert.equal(u.state.fieryAt, undefined)
  g.combat.damage(v, u, 100, { type: 'true', secondary: true })
  assert.ok(!u.buffs.stun)
  assert.equal(u.state.fieryAt, 85)
  close(u.shield, 230 + .65 * u.stats.ap)
  close(moveSpeed(u, g.world.time), u.stats.speed * 1.25)
  g.combat.damage(v, u, 10000, { type: 'true' })
  assert.equal(u.hp, 0)
  u.deadUntil = g.world.time + .05
  ticks(1)
  assert.equal(u.state.fieryAt, 85)
  g.input(u.id, { action: { type: 'sell', index: 0 } })
  u.gold = 3000
  g.input(u.id, { action: { type: 'buy', item: 'fiery' } })
  delete u.buffs.invulnerable
  g.combat.damage(v, u, u.hp * .8, { type: 'true' })
  assert.ok(!u.buffs.fiery)
})

test('fog hides active range and nearby support stats while the scoreboard keeps equipment', () => {
  const { g, u, v } = scene('mouse', 'classic')
  wear(u, 'sunbow')
  const base = { ...u.stats }
  const mate = g.world.roster.find(s => s.team === u.team && s !== u)!
  wear(mate, 'banner')
  Object.assign(u, g.arena.bases[0])
  Object.assign(mate, { x: u.x + 1, z: u.z })
  Object.assign(v, g.arena.bases[1])
  updateAuras(g.world.roster)
  g.input(u.id, { action: { type: 'active' } })
  close(u.stats.range, base.range + 1.8)
  close(u.stats.mr, base.mr + 18)
  const hidden = g.view(1).roster.find(s => s.id === u.id)!
  assert.equal(hidden.x, -1)
  assert.deepEqual(hidden.items, ['sunbow'])
  assert.deepEqual(hidden.buffs, {})
  assert.deepEqual(hidden.stats, base)
  assert.equal(g.view(0).roster[0].stats.range, base.range + 1.8)
})

test('a blind area hit never sends hidden item impacts or victim coordinates to the attacking team', () => {
  const { g, u, v } = scene()
  wear(u, 'echo', 'blazing', 'venom', 'ice')
  v.x = u.x + 6
  g.combat.apply(v, v, 'stealth', 9)
  const strikes = ['item-echo', 'item-blazing', 'item-venom', 'item-ice']
  g.combat.damage(u, v, 80, { skill: true, type: 'magic', tag: 'test-zone' })
  const events = g.world.events.filter(e => e.type === 'effect' && e.tag && strikes.includes(e.tag))
  assert.equal(events.length, strikes.length)
  assert.ok(events.every(e => e.target === v.id))
  assert.ok(v.hp < v.stats.hp && v.buffs.grievous && v.buffs.slow)
  const attackView = g.view(0)
  assert.ok(!attackView.units.some(t => t.id === v.id))
  assert.ok(!attackView.events.some(e => e.tag && strikes.includes(e.tag)))
  assert.ok(!attackView.events.some(e => e.x === v.x && e.z === v.z))
  g.combat.apply(u, v, 'reveal', 2)
  assert.equal(g.view(0).events.filter(e => e.tag && strikes.includes(e.tag) && e.type === 'effect').length, 4)
})

test('the reveal active can find a hidden hero and puts it into the opponent’s view only for its lifetime', () => {
  const { g, u, v } = scene()
  wear(u, 'mirror_eye')
  v.x = u.x + 6
  g.combat.apply(v, v, 'stealth', 9)
  const seen = () => g.view(0).units.some(s => s.id === v.id)
  assert.equal(seen(), false)
  g.input(u.id, { action: { type: 'active' } })
  assert.ok(v.buffs.reveal)
  assert.equal(seen(), true)
  assert.ok(v.hp < v.stats.hp)
  g.world.time += 4
  assert.equal(seen(), false)
})
