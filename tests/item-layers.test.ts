import assert from 'node:assert/strict'
import test from 'node:test'
import { cleanse } from '../src/sim/combat.ts'
import { Game } from '../src/sim/game.ts'
import { designatedSupport } from '../src/sim/items.ts'
import type { Mode, Unit } from '../src/sim/types.ts'
import { refresh, unit } from '../src/sim/units.ts'

function field(mode: Mode = 'duel') {
  const g = new Game({
    mode,
    difficulty: 'normal',
    players: [
      { name: 'A', team: 0, hero: 'fish', spell: 'cleanse', lane: 'mid' },
      { name: 'B', team: 1, hero: 'powder', spell: 'flash', lane: 'mid' },
    ],
  })
  const { world: w, combat: c } = g
  const [a, b] = w.roster
  w.time = 20
  w.tick = 400
  for (const u of w.roster) {
    u.bot = false
    u.items = []
    u.buffs = {}
    refresh(u, true)
    c.apply(u, u, 'invulnerable', 30)
  }
  const ticks = (n: number) => {
    for (let i = 0; i < n; i++) g.step()
  }
  return { g, w, c, a, b, ticks }
}

function wear(u: Unit, ...ids: string[]) {
  u.items = ids
  refresh(u, true)
}

function close(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} vs ${expected}`)
}

test('a weaker slow can outlast a stronger slow but cannot extend it, even across a refresh', () => {
  const { a, b, c, ticks } = field()
  c.apply(b, a, 'slow', 4, 0.14)
  c.apply(b, a, 'slow', 1, 0.5)
  c.apply(b, a, 'slow', 3, 0.33)
  c.apply(b, a, 'slow', 2, 0.18)
  c.apply(b, a, 'slow', 0.2, 0.5)
  const slow = () => a.buffs.slow?.value
  ticks(10)
  assert.equal(slow(), 0.5)
  c.apply(b, a, 'slow', 1, 0.5)
  ticks(19)
  assert.equal(slow(), 0.5)
  ticks(1)
  assert.equal(slow(), 0.33)
  ticks(30)
  assert.equal(slow(), 0.14)
  ticks(20)
  assert.equal(slow(), undefined)
})

test('cleansing the strongest effect removes the debuffs waiting behind it', () => {
  const { a, b, c, ticks } = field()
  for (const key of ['slow', 'weaken', 'shred'] as const) {
    c.apply(b, a, key, 0.5, 0.3)
    c.apply(b, a, key, 5, 0.1)
  }
  c.apply(a, a, 'haste', 2, 0.2)
  c.apply(a, a, 'haste', 1, 0.45)
  cleanse(a)
  c.apply(b, a, 'slow', 0.25, 0.18)
  ticks(20)
  assert.equal(a.buffs.haste?.value, 0.2)
  assert.equal(a.buffs.slow, undefined)
  assert.equal(a.buffs.weaken, undefined)
  assert.equal(a.buffs.shred, undefined)
  ticks(20)
  assert.equal(a.buffs.haste, undefined)
})

test('ordinary shields retain individual deadlines even if a later grant is shorter', () => {
  const { a, c, ticks } = field()
  c.shield(a, a, 80, 3)
  c.shield(a, a, 50, 1)
  c.shield(a, a, 20, 1)
  ticks(10)
  c.shield(a, a, 40, 1.5)
  c.effects.absorb(a, 30)
  close(a.shield, 160)
  ticks(10)
  close(a.shield, 120)
  ticks(20)
  close(a.shield, 80)
  ticks(20)
  close(a.shield, 0)
  assert.equal(a.shieldUntil, 0)
})

test('the next point of damage consumes the earliest expiry, including Drinker', () => {
  const { a, c, ticks } = field()
  wear(a, 'drinker')
  c.shield(a, a, 70, 7)
  c.shield(a, a, 60, 4)
  c.heal(a, a, 100, 'drinker')
  c.effects.absorb(a, 80)
  close(a.shield, 150)
  close(a.buffs.drinker!.value, 80)
  ticks(80)
  close(a.shield, 150)
  ticks(20)
  close(a.shield, 70)
  assert.equal(a.buffs.drinker, undefined)
  ticks(40)
  close(a.shield, 0)
})

test('a blocked shield cannot refresh another grant, and selling HP trims the earliest layer', () => {
  const { g, a, c, ticks } = field()
  wear(a, 'drinker', 'shell')
  c.heal(a, a, 9999, 'drinker')
  c.shield(a, a, 180, 6)
  c.shield(a, a, 9999, 2)
  close(a.shield, a.stats.hp * 0.8)
  c.shield(a, a, 500, 9)
  g.input(a.id, { action: { type: 'sell', index: 1 } })
  assert.deepEqual(a.items, ['drinker'])
  close(a.shield, a.stats.hp * 0.8)
  close(a.buffs.drinker!.value, a.stats.hp * 0.1)
  ticks(40)
  close(a.shield, 180 + a.stats.hp * 0.1)
  ticks(60)
  close(a.shield, 180)
  ticks(20)
  close(a.shield, 0)
})

test('a new life cannot inherit unexpired shields, overflows or stat tails', () => {
  const { g, w, a, b, c, ticks } = field()
  wear(a, 'drinker')
  c.shield(a, a, 200, 2)
  c.heal(a, a, 100, 'drinker')
  c.apply(a, a, 'haste', 1, 0.4)
  c.apply(a, a, 'haste', 4, 0.1)
  g.down(a, b)
  a.deadUntil = w.time + 0.1
  ticks(2)
  assert.ok(a.hp > 0)
  c.shield(a, a, 35, 6)
  ticks(100)
  close(a.shield, 35)
  assert.equal(a.buffs.haste, undefined)
  assert.equal(a.buffs.drinker, undefined)
  ticks(20)
  close(a.shield, 0)
})

test('Edge grants its crit multiplier once and each copy contributes its flat stats', () => {
  const { a } = field()
  const base = a.stats
  wear(a, 'edge', 'edge')
  close(a.stats.critDamage, base.critDamage + 0.33)
  close(a.stats.ad, base.ad + 112)
  close(a.stats.crit, base.crit + 0.46)
})

test('Hatter feeds Cap, Prophecy and Wardblade before Bunker multiplies both defenses', () => {
  const { a } = field('aram')
  a.augments = []
  a.hats = 0
  wear(a)
  const base = a.stats
  a.augments = ['bunker', 'hatter']
  a.hats = 2
  wear(a, 'cap', 'prophecy', 'wardblade')
  const ap = (base.ap + 96 + 67 + 4 * 12) * 1.23
  const ad = base.ad + 52 + 4 * 8
  const prophecy = Math.min(65, ap * 0.14)
  const ward = Math.min(70, ad * 0.35)
  close(a.stats.ap, ap)
  close(a.stats.ad, ad)
  close(a.stats.armor, (base.armor + prophecy) * 1.5)
  close(a.stats.mr, (base.mr + prophecy + ward) * 1.5)
})

for (const mode of ['classic', 'aram'] as const) {
  test(mode + ' protects a single farmer without handing every support the stipend', () => {
    const { g, w, a, ticks } = field(mode)
    const team = w.roster.filter((u) => u.team === 0)
    const roam = team.find((u) => u.lane === 'roam')!
    const other = team.find((u) => u !== a && u !== roam)!
    for (const u of team) {
      u.augments = []
      Object.assign(u, { x: 60, z: mode === 'classic' ? 60 : 16, gold: 0 })
    }
    wear(roam, 'bottle')
    wear(other, 'horn')
    const owner = mode === 'classic' ? roam : team.find((u) => u === other || u === roam)!
    const spare = owner === roam ? other : roam
    assert.equal(designatedSupport(w, 0), owner)
    w.tick = 419
    ticks(1)
    const base = mode === 'classic' ? 7 : 16
    for (const u of team) assert.equal(u.gold, base + (u === owner ? 3 : 0))
    for (const u of team) {
      u.gold = 0
      u.z = mode === 'classic' ? 60 : 16
      u.x = u === a || u === owner ? 25 : 60
    }
    g.down(unit(2000, 'melee', 1, a), a)
    assert.equal(a.gold, 62)
    assert.equal(owner.gold, 20)
    assert.equal(spare.gold, 0)
    spare.x = 25
    g.down(unit(2001, 'melee', 1, a), a)
    assert.equal(a.gold - 62, Math.round((52 * 1.2) / Math.sqrt(2)))
    assert.equal(spare.gold, Math.round((52 * 0.74) / Math.sqrt(2)))
    owner.x = 0
    const wallet = owner.gold
    w.tick = 439
    ticks(1)
    assert.equal(owner.gold - wallet, base)
    owner.hp = 0
    assert.equal(designatedSupport(w, 0), spare)
    const solo = spare.gold
    a.x = 60
    g.down(unit(2002, 'melee', 1, spare), spare)
    assert.equal(spare.gold - solo, 62)
  })
}

test('Duel has no support stipend or shared-wave tax', () => {
  const { g, w, a, ticks } = field()
  wear(a, 'bottle')
  a.gold = 0
  w.tick = 419
  ticks(1)
  assert.equal(a.gold, 9)
  assert.equal(designatedSupport(w, 0), undefined)
  g.down(unit(2000, 'melee', 1, a), a)
  assert.equal(a.gold - 9, 62)
})
