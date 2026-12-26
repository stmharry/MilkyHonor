import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game, LocalSession, STEP } from '../src/sim/game.ts'
import { unit } from '../src/sim/units.ts'
import type { Frame, Options, Unit } from '../src/sim/types.ts'

const options: Options = {
  mode: 'duel',
  players: [
    { hero: 'mouse', name: 'M', team: 0, lane: 'mid', spell: 'execute' },
    { hero: 'frog', name: 'F', team: 1, lane: 'mid', spell: 'flash' },
  ],
}

function recap(v: Unit) {
  assert.equal(v.hp, 0)
  assert.ok(v.recap)
  return v.recap
}

function privateFrame(f: Frame) {
  for (const u of [...f.units, ...f.roster]) assert.ok(!('recap' in u))
}

test('records only actual HP loss, including fractional shields, healing and capped lethal damage', () => {
  const g = new Game(options)
  const [a, v] = g.world.roster
  v.hp = 100
  v.stats.armor = 100
  g.combat.apply(v, v, 'invulnerable', 1)
  assert.equal(g.combat.damage(a, v, 500), 0)
  delete v.buffs.invulnerable
  g.combat.shield(v, v, 30.25, 5)
  g.combat.damage(a, v, 20, { type: 'true', tag: 'item-oven' })
  g.combat.damage(a, v, 100, { basic: true })
  assert.equal(v.hp, 60.25)
  g.combat.heal(v, v, 22)
  assert.ok(!v.recap)
  assert.equal(g.combat.damage(a, v, 9999, { tag: 'execute', type: 'true' }), 82.25)
  assert.equal(a.score.damage, 152)
  assert.equal(v.score.taken, 152)
  const result = recap(v)
  assert.deepEqual(result, {
    at: 0, total: 122, rows: [
      { source: a.id, kind: 'hero', hero: 'mouse', via: 'spell', amount: 82.25 },
      { source: a.id, kind: 'hero', hero: 'mouse', via: 'basic', amount: 39.75 },
    ],
  })
  assert.ok(Object.isFrozen(result) && Object.isFrozen(result.rows) && result.rows.every(Object.isFrozen))
  assert.equal(g.combat.damage(a, v, 123), 0)
  assert.equal(recap(v), result)
})

test('a delayed hit keeps its original skill slot through later casts, items and a basic attack', () => {
  const g = new Game(options)
  const [a, v] = g.world.roster
  Object.assign(a, { x: 31, z: 15 })
  Object.assign(v, { x: 33, z: 15 })
  const start = v.hp
  assert.ok(g.combat.cast(a, { type: 'skill', slot: 2, aim: v }))
  const first = start - v.hp
  g.world.time = 0.2
  assert.ok(g.combat.cast(a, { type: 'skill', slot: 0, aim: v }))
  const coin = start - v.hp - first
  const before = v.hp
  g.world.time = 0.5
  g.combat.advance()
  assert.ok(v.hp < before && first > 0 && coin > 0)
  const rain = first + before - v.hp
  a.items = ['sour']
  g.combat.damage(a, v, 15, { basic: true, type: 'true' })
  const proc = start - rain - coin - 15 - v.hp
  assert.ok(proc > 0)
  g.combat.damage(a, v, 9999, { type: 'true', tag: 'execute' })
  const { rows, total } = recap(v)
  assert.equal(total, start)
  assert.equal(rows.length, 5)
  assert.equal(rows.find((r) => r.via === 'skill' && r.slot === 0)?.amount, coin)
  assert.equal(rows.find((r) => r.via === 'skill' && r.slot === 2)?.amount, rain)
  assert.equal(rows.find((r) => r.via === 'spell')?.amount, start - rain - coin - 15 - proc)
  assert.equal(rows.find((r) => r.via === 'item')?.amount, proc)
  assert.equal(rows.find((r) => r.via === 'basic')?.amount, 15)
})

test('attributes clones to the owner and lethal tower fire to the tower even with hero kill credit', () => {
  const g = new Game(options)
  const [a, v] = g.world.roster
  const clone = g.combat.context(a).clone(a, 2)
  const tower = g.world.units.find((u) => u.team === 0 && u.kind === 'tower')!
  const creep = unit(g.uid(), 'ranged', 0, a)
  const monster = unit(g.uid(), 'boar', 2, a)
  v.hp = 100
  const basic = { type: 'true', basic: true } as const
  g.combat.damage(a, v, 10, basic)
  g.combat.damage(clone, v, 10, basic)
  g.combat.damage(creep, v, 15, basic)
  g.combat.damage(monster, v, 5, basic)
  g.combat.damage(tower, v, 200, basic)
  assert.equal(a.score.kills, 1)
  assert.deepEqual(recap(v).rows, [
    { source: tower.id, kind: 'tower', via: 'tower', amount: 60 },
    { source: a.id, kind: 'hero', hero: 'mouse', via: 'basic', amount: 20 },
    { source: creep.id, kind: 'ranged', via: 'minion', amount: 15 },
    { source: monster.id, kind: 'boar', via: 'jungle', amount: 5 },
  ])
  g.combat.damage(v, clone, 10000)
  assert.ok(!clone.recap)
})

test('includes hits exactly eight seconds old and expires earlier contributions from the same source', () => {
  const g = new Game(options)
  const [a, v] = g.world.roster
  v.hp = 100
  for (const time of [0, STEP, 2 * STEP]) {
    g.world.time = time
    g.combat.damage(a, v, 10, { type: 'true', basic: true })
  }
  g.world.time = 8 + STEP
  g.combat.damage(a, v, 1000, { type: 'true', basic: true })
  assert.equal(recap(v).at, 8.05)
  assert.equal(recap(v).total, 90)
  assert.equal(recap(v).rows.length, 1)
})

test('respawn, Egg revival and Eggshell start fresh lives, while Preserver retains the surviving 1 HP', () => {
  for (const save of ['respawn', 'revive', 'shell', 'preserve']) {
    const g = new Game(options)
    const [a, v] = g.world.roster
    v.hp = 100
    if (save === 'revive') g.combat.apply(v, v, 'revive', 5, 0.4)
    if (save === 'shell' || save === 'preserve') v.items = [save]
    g.combat.damage(a, v, 15, { type: 'true' })
    g.combat.damage(a, v, 500, { type: 'true' })
    if (save === 'respawn') {
      const death = recap(v)
      while (g.world.time < v.deadUntil) g.step()
      assert.equal(death.total, 100)
    }
    assert.ok(v.hp > 0 && !('recap' in v))
    const life = v.hp
    delete v.buffs.invulnerable
    g.combat.damage(a, v, 9999, { type: 'true', basic: true })
    assert.equal(recap(v).total, save === 'preserve' ? 100 : life, save)
  }
})

test('recaps are private across ally, visible enemy, fogged scoreboard and retained thinking views', () => {
  const g = new Game({ ...options, mode: 'classic' })
  const [a, v] = g.world.roster
  Object.assign(v, { x: a.x, z: a.z })
  const oldBot = g.view(0, true)
  assert.ok(oldBot.units.some((u) => u.id === v.id))
  g.combat.damage(a, v, 9999, { type: 'true', tag: 'untrusted effect name' })
  const team = g.view(1)
  assert.equal(team.roster[1].recap, recap(v))
  assert.equal(team.units.find((u) => u.id === v.id)?.recap, recap(v))
  assert.deepEqual(Object.keys(recap(v).rows[0]).sort(), ['amount', 'hero', 'kind', 'source', 'via'])
  const enemy = g.view(0)
  assert.ok(enemy.units.some((u) => u.id === v.id))
  privateFrame(enemy)
  privateFrame(oldBot)
  privateFrame(g.view(0, true))
  privateFrame(g.view(1, true))
  Object.assign(v, v.spawn)
  const fog = g.view(0)
  assert.equal(fog.roster[1].x, -1)
  assert.ok(!fog.units.some((u) => u.id === v.id))
  privateFrame(fog)
})

test('separates hidden attackers by ID without revealing their positions or inflating a sub-HP hit', () => {
  const g = new Game({
    mode: 'classic',
    players: [...options.players, { ...options.players[0], lane: 'farm' }],
  })
  const [a, v, b] = g.world.roster
  v.hp = 12.25
  g.combat.damage(a, v, 12, { type: 'true', basic: true })
  g.combat.damage(b, v, 12, { type: 'true', basic: true })
  const team = g.view(1)
  assert.equal(team.roster[0].x, -1)
  assert.equal(team.roster[2].x, -1)
  assert.deepEqual(recap(team.roster[1]).rows, [
    { source: a.id, kind: 'hero', hero: 'mouse', via: 'basic', amount: 12 },
    { source: b.id, kind: 'hero', hero: 'mouse', via: 'basic', amount: 0.25 },
  ])
})

test('LocalSession delivers its own recap and strips visible enemy recaps', () => {
  const session = new LocalSession(options)
  const [me, other] = session.game.world.roster
  Object.assign(other, { x: me.x, z: me.z })
  session.game.combat.damage(me, other, 9999)
  session.advance(STEP)
  assert.ok(session.frame.units.some((u) => u.id === other.id))
  privateFrame(session.frame)
  session.game.combat.damage(other, me, 9999)
  session.advance(STEP)
  assert.equal(session.frame.roster[0].recap, recap(me))
  assert.equal(session.frame.units.find((u) => u.id === me.id)?.recap, recap(me))
  assert.ok(!session.frame.roster[1].recap)
  session.dispose()
})
