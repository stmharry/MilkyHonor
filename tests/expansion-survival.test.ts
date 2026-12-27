import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/sim/game.ts'
import { useItem } from '../src/sim/items/effects.ts'
import { survivalHurt, survivalTick, syncSurvivalGear, useNewActive } from '../src/sim/items/survival.ts'
import { visible } from '../src/sim/maps.ts'
import type { Kind, Side } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'

function battle(...items: string[]) {
  const g = new Game({ mode: 'duel', players: [] })
  g.world.units = []
  function add(kind: Kind, team: Side, offset: number) {
    const v = unit(g.uid(), kind, team, { x: 32 + offset, z: 9 })
    g.add(v)
    return v
  }
  const u = add('hero', 0, 0)
  u.items = items
  const c = g.combat.context(u)
  function hurt(at: number, lost: number) {
    g.world.time = at
    u.hp -= lost
    survivalHurt(c, lost)
  }
  function advance(at: number) {
    g.world.time = at
    g.combat.advance()
  }
  function activate(id: string, cd: number, radius = u.r) {
    assert.ok(useNewActive(c, id))
    assert.equal(u.activeCd, cd)
    const fx = g.world.events.at(-1)
    assert.equal(fx?.tag, 'item-' + id)
    assert.equal(fx?.radius, radius)
    assert.equal(fx?.source, u.id)
  }
  return { c, u, add, activate, advance, hurt }
}

test('Sunbow sets its timed buff and leaves other active IDs to the dispatcher', () => {
  const { c, u, activate } = battle('sunbow')
  assert.equal(useNewActive(c, 'sky'), false)
  assert.equal(u.activeCd, 0)
  assert.equal(c.world.events.length, 0)
  activate('sunbow', 55)
  assert.deepEqual(u.buffs.sunbow, { source: u.id, value: 1.8, until: 5 })
})

test('Bloodrage spends current HP directly, even below 1 HP, and shields from max HP', () => {
  for (const hp of [600, .25]) {
    const { c, u, activate } = battle('bloodrage')
    u.hp = hp
    c.shield(u, 50, 2)
    activate('bloodrage', 55)
    assert.equal(u.hp, hp * .75)
    assert.equal(u.shield, 400)
    assert.equal(u.shieldUntil, 4)
    assert.deepEqual(u.buffs.bloodrage, { source: u.id, value: 45, until: 4 })
  }
})

for (const item of ['horn', 'bucket']) {
  test(item + ' reaches the wearer and living real allies through 8 m by center', () => {
    const { c, u, add } = battle(item)
    u.stats.hp = 4000
    const edge = add('hero', 0, 8)
    const dead = add('hero', 0, 1)
    dead.hp = 0
    const skipped = [dead, add('clone', 0, 2), add('hero', 0, 8.01), add('hero', 1, 1)]
    assert.ok(useItem(c))
    assert.equal(u.activeCd, item === 'horn' ? 35 : 45)
    assert.equal(c.world.events.at(-1)?.radius, 8)
    assert.equal(useItem(c), false)
    for (const ally of [u, edge]) {
      if (item === 'horn') assert.deepEqual(ally.buffs.haste, { value: .35, until: 3, source: u.id })
      else assert.deepEqual([ally.shield, ally.shieldUntil], [390, 3])
    }
    for (const t of skipped) {
      assert.equal(t.shield, 0)
      assert.equal(t.buffs.haste, undefined)
    }
  })
}

test('Spring restores self and one nearby living hero by lowest health percentage', () => {
  const { u, activate, add } = battle('spring')
  u.hp = 50
  u.mp = 390
  const ally = add('hero', 0, 8)
  ally.stats.hp = 2000
  ally.stats.mp = 600
  ally.hp = 300
  const other = add('hero', 0, 1)
  other.hp = 200
  const skipped = [add('clone', 0, 1), add('hero', 0, 8.01), add('hero', 1, 2)]
  for (const v of skipped) v.hp = 1
  add('hero', 0, 2).hp = 0
  activate('spring', 45, 8)
  assert.deepEqual([u.hp, u.mp, ally.hp, ally.mp], [200, 400, 600, 90])
  assert.deepEqual([other.hp, other.mp], [200, 0])
  for (const v of skipped) assert.deepEqual([v.hp, v.mp], [1, 0])
})

test('Spring restores the wearer once when there is no nearby ally', () => {
  const { u, activate } = battle('spring')
  u.hp = 500
  activate('spring', 45, 8)
  assert.deepEqual([u.hp, u.mp], [650, 60])
})

test('Spring skips full allies, accepts MP alone and spends nothing without an eligible recipient', () => {
  const { c, u, add } = battle('spring')
  const first = add('hero', 0, 1)
  const edge = add('hero', 0, 8)
  for (const t of [u, first, edge]) t.mp = t.stats.mp
  add('hero', 0, 8.01).hp = 1
  add('clone', 0, 2).hp = 1
  add('hero', 0, 2).hp = 0
  assert.equal(useItem(c), false)
  assert.equal(u.activeCd, 0)
  assert.deepEqual(c.world.events, [])
  edge.mp = 100
  assert.ok(useItem(c))
  assert.equal(edge.mp, 160)
  assert.equal(u.activeCd, 45)
  assert.equal(first.mp, first.stats.mp)
})

test('Mirror Eye marks stealth in brush at 10 m and leaves structures and farther targets alone', () => {
  const { c, u, add, activate } = battle('mirror_eye')
  u.stats.ap = 100
  const hidden = add('hero', 1, -10)
  const outside = add('hero', 1, -10.05)
  const tower = add('tower', 1, 2)
  for (const v of [hidden, outside]) c.buff(v, 'stealth', 8)
  assert.equal(visible(c.arena, c.world, 0, hidden), false)
  const damage = c.damage
  c.damage = (target, amount, hit) => {
    assert.equal(target, hidden)
    assert.equal(amount, 150)
    assert.deepEqual(hit, { type: 'magic', tag: 'item-mirror_eye', secondary: true })
    return damage(target, amount, hit)
  }
  activate('mirror_eye', 45, 10)
  assert.equal(hidden.hp, 880)
  assert.deepEqual(hidden.buffs.slow, { source: u.id, value: .3, until: 2 })
  assert.equal(hidden.buffs.reveal?.until, 4)
  assert.ok(visible(c.arena, c.world, 0, hidden))
  assert.equal(visible(c.arena, c.world, 0, outside), false)
  assert.equal(tower.buffs.reveal, undefined)
  assert.equal(c.world.zones.length, 0)
  c.world.time = 4
  assert.equal(visible(c.arena, c.world, 0, hidden), false)
})

test('Chalice waits a full second, caps mana and switches to healing on the next pulse', () => {
  const { c, u } = battle('chalice')
  u.mp = 380
  u.hp = 600
  function tick(time: number) {
    c.world.time = time
    survivalTick(c)
  }
  tick(10)
  tick(10.95)
  assert.equal(u.mp, 380)
  tick(11)
  tick(11)
  assert.equal(u.mp, 392)
  tick(12)
  assert.deepEqual([u.mp, u.hp], [400, 600])
  tick(13)
  assert.equal(u.hp, 615)
  u.items = []
  tick(13.5)
  u.items = ['chalice']
  tick(20)
  assert.equal(u.hp, 615)
  tick(21)
  assert.equal(u.hp, 630)
})

test('same-tick removal resets Chalice and Longnight only on losing the final copy', () => {
  const { c, u, hurt, advance } = battle('chalice', 'longnight')
  survivalTick(c)
  hurt(0, 200)
  assert.deepEqual(JSON.parse(JSON.stringify(u.state)), { chaliceAt: 1 })
  u.items.push('longnight', 'bun')
  syncSurvivalGear(u)
  u.items.splice(1, 1)
  syncSurvivalGear(u)
  assert.equal(u.state.chaliceAt, 1)
  hurt(.5, 51)
  assert.equal(u.state.longnightAt, 7.5)
  u.items = ['bun']
  syncSurvivalGear(u)
  assert.equal(u.state.chaliceAt, undefined)
  u.items.push('chalice', 'longnight')
  syncSurvivalGear(u)
  survivalTick(c)
  assert.equal(u.state.chaliceAt, 1.5)
  assert.equal(u.state.longnightAt, 7.5)
  for (const time of [1.5, 2.5, 3.5]) advance(time)
  assert.equal(u.hp, 749)
})

test('Fiery triggers only across 30%, cleanses control and respects its cooldown across swaps', () => {
  const { c, u, hurt } = battle('fiery')
  u.stats.ap = 100
  c.buff(u, 'stun', 5)
  c.buff(u, 'root', 5)
  hurt(0, 700)
  assert.equal(u.shield, 0)
  hurt(1, 1)
  assert.equal(u.buffs.stun, undefined)
  assert.equal(u.buffs.root, undefined)
  assert.equal(u.shield, 295)
  assert.equal(u.shieldUntil, 4)
  assert.deepEqual(u.buffs.fiery, { source: u.id, value: .25, until: 4 })
  assert.equal(u.state.fieryAt, 76)
  u.items = []
  survivalTick(c)
  u.items = ['fiery']
  u.shield = 0
  u.hp = 301
  hurt(75.95, 2)
  hurt(76, 1)
  assert.equal(u.shield, 0)
  u.hp = 301
  hurt(77, 2)
  assert.equal(u.shield, 295)
})

test('Longnight drops expired hits, includes both endpoints and heals exactly three times', () => {
  const { u, hurt, advance } = battle('longnight')
  hurt(0, 10)
  hurt(.05, 100)
  hurt(3.05, 150)
  assert.equal(u.state.longnightAt, undefined)
  hurt(3.05, 1)
  assert.equal(u.state.longnightAt, 10.05)
  advance(4)
  assert.equal(u.hp, 739)
  for (let i = 1; i <= 4; i++) {
    advance(3.05 + i)
    assert.equal(u.hp, 739 + 40 * Math.min(i, 3))
  }
  hurt(10, 251)
  assert.equal(u.state.longnightAt, 10.05)
  hurt(10.05, 1)
  assert.equal(u.state.longnightAt, 17.05)
})

test('Longnight resets history on death and sale without granting more healing on rebuy', () => {
  const { c, u, hurt, advance } = battle('longnight')
  hurt(0, 200)
  u.state = {}
  hurt(.5, 200)
  u.items = []
  survivalTick(c)
  u.items = ['longnight']
  hurt(1, 200)
  assert.equal(u.state.longnightAt, undefined)
  hurt(1.5, 51)
  assert.equal(u.state.longnightAt, 8.5)
  u.items = []
  survivalTick(c)
  u.items = ['longnight']
  hurt(2, 251)
  advance(5)
  assert.equal(u.hp, 98)
  assert.equal(u.state.longnightAt, 8.5)
})

test('Longnight preserves fractional losses across max HP changes and repeated hits in one tick', () => {
  const { u, hurt } = battle('longnight')
  for (let i = 0; i < 200; i++) hurt(0, 1)
  u.stats.hp = 500
  u.hp = 400
  hurt(1, 25)
  assert.equal(u.state.longnightAt, undefined)
  hurt(1, .125)
  assert.equal(u.state.longnightAt, 8)
})

test('zero HP loss and lethal hits trigger neither survival passive', () => {
  const { c, u, hurt } = battle('longnight', 'fiery')
  hurt(0, 0)
  hurt(1, 1000)
  assert.equal(u.hp, 0)
  assert.equal(u.shield, 0)
  assert.equal(c.world.events.length, 0)
  assert.deepEqual(u.state, {})
})
