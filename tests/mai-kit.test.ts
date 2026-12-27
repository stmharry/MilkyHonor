import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { pos } from '../src/sim/math.ts'
import { moveSpeed } from '../src/sim/motion.ts'
import type { Slot, Unit } from '../src/sim/types.ts'
import { addPlayer } from '../src/sim/units.ts'

function close(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
}

function duel() {
  const g = new Game({
    mode: 'duel',
    pool: ['mai', 'bean'],
    players: [
      { hero: 'mai', team: 0, lane: 'mid', name: 'A', spell: 'flash', build: ['knife'] },
      { hero: 'bean', team: 1, lane: 'mid', name: 'B', spell: 'flash' },
    ],
  })
  const [u, v] = g.world.roster
  g.world.time = 6
  g.world.tick = 120
  Object.assign(u, { x: 27, z: 15 })
  Object.assign(v, { x: 31, z: 15 })
  function ticks(n: number) {
    while (n-- > 0) g.step()
  }
  function cast(slot: Slot, aim = pos(v)) {
    assert.ok(g.combat.cast(u, { type: 'skill', slot, aim }))
  }
  function extra(team: 0 | 1, x: number, z = 15) {
    const hero = addPlayer(
      g.uid(),
      { hero: 'bean', team, lane: 'mid', name: 'C', spell: 'flash' },
      g.arena,
    )
    Object.assign(hero, { x, z })
    g.add(hero)
    return hero
  }
  function basic(target: Unit) {
    u.attackCd = 0
    g.combat.attack(u, target)
  }
  const effects = (tag: string) => g.world.events.filter((e) => e.type === 'effect' && e.tag === tag)
  const hits = () =>
    g.world.events.filter((e) => e.type === 'hit' && e.source === u.id && e.target === v.id)
  return { g, u, v, ticks, cast, extra, basic, effects, hits }
}

test('Mai registers three localized skills with the intended targeting, costs and cooldowns', () => {
  const h = heroes.mai
  assert.deepEqual(h.name, ['奶麥', 'Milky Mai', '奶麦'])
  assert.deepEqual(h.lanes, ['jungle', 'clash'])
  assert.equal(h.role, 'fighter')
  assert.deepEqual(
    h.skills.map((s) => [s.aim, s.range, s.radius, s.cd, s.cost]),
    [
      ['line', 4.8, 1.45, 6, 35],
      ['dash', 5.2, 3.1, 10.5, 45],
      ['self', 0, 5.2, 28, 75],
    ],
  )
  for (const skill of [h.passive, ...h.skills]) {
    for (const words of [skill.name, skill.desc])
      assert.ok(words.length === 3 && words.every((w) => w.trim()))
  }
})

test('Plush Shredder keeps separate targets, expires after 4s and consumes three marks once', () => {
  const { g, u, v, extra, basic, effects, hits } = duel()
  v.x = 29
  const other = extra(1, 25)
  u.hp -= 200
  const hurt = u.hp
  basic(v)
  g.world.time += 4
  g.world.tick += 80
  basic(v)
  basic(other)
  basic(v)
  assert.equal(effects('mai-cotton').length, 0)
  assert.equal(u.hp, hurt)
  basic(v)
  basic(v)
  assert.deepEqual(
    effects('mai-cotton').map((e) => e.target),
    [v.id],
  )
  assert.ok(u.hp > hurt && u.hp < u.stats.hp)
  assert.ok(hits()[3].amount! > hits()[0].amount!)
  assert.equal(hits()[4].amount, hits()[0].amount)
  assert.equal(u.buffs.haste?.value, 0.18)
  close(u.buffs.haste!.until, g.world.time + 1.2)
})

test('Stuffing Ripper lands on three distinct ticks, shreds armor and splashes only on the last bite', () => {
  const { g, u, v, ticks, cast, extra, effects, hits } = duel()
  const fringe = extra(1, 31.8, 17.35)
  const outside = extra(1, 28, 18)
  cast(0)
  ticks(8)
  assert.ok(u.x > 27)
  assert.deepEqual(
    hits().map((e) => e.time),
    [6.15, 6.3],
  )
  assert.equal(v.buffs.armorShred?.value, 0.2)
  assert.equal(fringe.hp, fringe.stats.hp)
  assert.equal(v.buffs.slow, undefined)
  ticks(1)
  assert.deepEqual(
    effects('mai-bite').map((e) => e.time),
    [6.15, 6.3, 6.45],
  )
  assert.equal(effects('mai-rip').length, 1)
  assert.equal(effects('mai-cotton').length, 1)
  assert.equal(hits().length, 3)
  close(v.buffs.armorShred!.until, g.world.time + 3)
  close(fringe.buffs.slow!.until, g.world.time + 0.8)
  assert.ok(fringe.hp < fringe.stats.hp)
  assert.equal(outside.hp, outside.stats.hp)
})

test('Stuffing Ripper checks for strictly less than half health at the final snap', () => {
  function finalDamage(offset: number) {
    const { v, cast, ticks, hits } = duel()
    cast(0)
    ticks(8)
    v.hp = v.stats.hp / 2 + offset
    ticks(1)
    return hits().at(-1)!.amount!
  }
  assert.ok(finalDamage(-1) > finalDamage(0))
  assert.equal(finalDamage(0), finalDamage(1))
})

test('brush speed expires before the ambush window, checked at takeoff', () => {
  for (const age of [40, 41]) {
    const { g, u, v, cast, ticks } = duel()
    Object.assign(u, { x: 29, z: 20.2 })
    ticks(1)
    assert.equal(u.state.maiBrush, g.world.time)
    Object.assign(u, { x: 27, z: 15 })
    ticks(29)
    assert.equal(u.buffs.haste?.value, 0.12)
    ticks(1)
    assert.equal(u.buffs.haste, undefined)
    ticks(age - 30)
    cast(1)
    ticks(5)
    const enhanced = age === 40
    assert.equal(g.world.zones[0].r, enhanced ? 3.8 : 3.1)
    assert.equal(v.buffs.fear?.source, u.id)
    close(v.buffs.fear!.until - g.world.time, enhanced ? 1.45 : 1.05)
  }
})

test('starting in, crossing or landing in brush empowers Bush Stink Ambush', () => {
  for (const [from, to] of [
    [9, 14],
    [11.6, 6.4],
    [14, 9],
  ]) {
    const { g, u, v, cast, ticks, effects } = duel()
    Object.assign(u, { x: 22, z: from })
    Object.assign(v, { x: 25.7, z: to })
    cast(1, { x: 22, z: to })
    ticks(5)
    if (to === 9) assert.equal(u.state.maiBrush, g.world.time)
    assert.equal(effects('mai-stink')[0].radius, 3.8)
    assert.equal(g.world.zones[0].tag, 'mai-stink')
    close(v.buffs.fear!.until, g.world.time + 1.45)
  }
})

test('only empowered clouds hurt after landing, stay in place and expire after 2.4s', () => {
  for (const enhanced of [false, true]) {
    const { g, u, v, cast, ticks, hits } = duel()
    if (enhanced) u.state.maiBrush = g.world.time
    v.x = 34
    cast(1)
    ticks(5)
    close(u.x, 32.2)
    assert.equal(hits().length, 1)
    assert.equal(v.buffs.slow?.value, 0.2)
    g.combat.context(v).cleanse(v)
    u.x = 26
    ticks(8)
    assert.equal(hits().length, enhanced ? 2 : 1)
    close(g.world.zones[0].x, 32.2)
    ticks(39)
    assert.equal(g.world.zones.length, 1)
    ticks(1)
    assert.equal(g.world.zones.length, 0)
  }
})

test('Post-Bath Cyclone clears only slows, follows Mai, stacks four slows and launches on the last wave', () => {
  const { g, u, v, cast, ticks, extra, effects } = duel()
  const ally = extra(0, 25),
    distant = extra(0, 20)
  g.combat.apply(v, u, 'slow', 4, 0.7)
  g.combat.apply(v, u, 'weaken', 4, 0.1)
  cast(2)
  assert.equal(u.state.maiShakeUntil, 7.6)
  assert.ok(u.buffs.weaken)
  assert.equal(u.buffs.reduction?.value, 0.4)
  close(moveSpeed(u, g.world.time), 0.75 * u.stats.speed)
  for (let i = 1; i <= 4; i++) {
    ticks(7)
    close(v.buffs.slow!.value, i / 10)
    u.x += 0.2
  }
  assert.deepEqual(
    effects('mai-spray').map((e) => e.time),
    [6.35, 6.7, 7.05, 7.4],
  )
  assert.equal(effects('mai-splash').length, 0)
  ticks(4)
  assert.equal(effects('mai-splash')[0].x, u.x)
  assert.equal(u.buffs.reduction, undefined)
  assert.equal(u.buffs.slow, undefined)
  assert.ok(v.buffs.airborne)
  assert.equal(ally.buffs.haste?.value, 0.25)
  close(ally.buffs.haste!.until, g.world.time + 1.5)
  assert.equal(distant.buffs.haste, undefined)
  const x = v.x
  ticks(6)
  close(v.x, x + 3.5)
})

test('two basics prime a skill hit without brush speed overwriting the stronger burst', () => {
  const { g, u, v, cast, ticks, basic, effects } = duel()
  Object.assign(u, { x: 29, z: 20.2 })
  Object.assign(v, { x: 31, z: 20.2 })
  ticks(1)
  basic(v)
  basic(v)
  cast(0)
  ticks(4)
  assert.equal(effects('mai-cotton').length, 1)
  assert.equal(u.buffs.haste?.value, 0.18)
  const expiry = u.buffs.haste!.until
  ticks(23)
  close(g.world.time, expiry)
  assert.equal(u.buffs.haste?.value, 0.12)
})

test('a late entrant gets one spray slow and immune foes resist the splash displacement', () => {
  const { g, u, v, cast, ticks, extra } = duel()
  const entrant = extra(1, 34)
  g.combat.apply(v, v, 'immune', 3)
  cast(2)
  ticks(21)
  entrant.z = 12
  entrant.x = u.x
  ticks(7)
  close(entrant.buffs.slow!.value, 0.1)
  ticks(10)
  assert.equal(v.buffs.airborne, undefined)
  assert.equal(v.x, 31)
  assert.ok(entrant.z < 12)
})

test('death cancels pending sprays and the finisher', () => {
  const { g, u, v, cast, ticks, effects } = duel()
  cast(2)
  ticks(7)
  g.combat.damage(v, u, 5000, { type: 'true' })
  ticks(25)
  assert.equal(effects('mai-spray').length, 1)
  assert.equal(effects('mai-splash').length, 0)
  assert.equal(u.state.maiShakeUntil, undefined)
})

test('Ripper exposes armor alone and a stronger two-defense shred wins without stacking', () => {
  const { g, u, v, cast, ticks } = duel()
  const loss = (type: 'physical' | 'magic') => {
    const hp = v.hp
    g.combat.damage(u, v, 100, { type })
    const taken = hp - v.hp
    v.hp = hp
    return taken
  }
  const magic = loss('magic')
  const normal = loss('physical')
  cast(0)
  ticks(9)
  close(loss('magic'), magic)
  assert.ok(loss('physical') > normal)
  g.combat.apply(u, v, 'shred', 1, .25)
  assert.ok(loss('magic') > magic)
  const both = loss('physical')
  delete v.buffs.armorShred
  close(loss('physical'), both)
})

test('an allied cleanse cannot remove the cost of a moving cyclone', () => {
  const { g, u, cast } = duel()
  cast(2)
  g.combat.context(u).cleanse(u)
  close(moveSpeed(u, g.world.time), .75 * u.stats.speed)
  g.orders.input(u, { action: { type: 'skill', slot: 1 } })
  assert.equal(u.cd[1], 0)
})
