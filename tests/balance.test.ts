import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openingGate } from '../src/sim/rules.ts'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { HERO_IDS, LANES, type HeroId, type Team } from '../src/sim/types.ts'
import { moveSpeed } from '../src/sim/motion.ts'
import { items, recommended } from '../src/sim/items.ts'

const pick = (hero: HeroId, team: Team = 0) => ({
  hero,
  team,
  lane: 'mid' as const,
  spell: 'flash' as const,
  name: '',
})

test('the full family covers five lanes with four farm carries and distinct kits', () => {
  const roster = HERO_IDS.map((h) => heroes[h])
  assert.equal(roster.length, 18)
  assert.deepEqual(
    roster.filter((h) => h.lanes.includes('farm')).map((h) => h.id),
    ['mouse', 'rabbit', 'rooster', 'fish'],
  )
  for (const lane of LANES) assert.ok(roster.filter((h) => h.lanes.includes(lane)).length >= 3)
  for (let i = 0; i < 3; i++) {
    const names = roster.flatMap((h) => [h.passive, ...h.skills].map((s) => s.name[i]))
    assert.ok(names.every((n) => n.trim()))
    assert.equal(new Set(names).size, 72)
  }
  for (const hero of roster) {
    const dps = hero.ad / hero.interval
    assert.ok(dps >= 55 && dps <= (hero.id === 'veil' ? 142 : 128), hero.id)
    assert.ok(hero.hp >= 1000 && hero.hp <= 1750, hero.id)
    assert.ok(hero.skills.every((s) => s.cost > 0 && s.cd > 0 && s.cd <= 50))
    assert.ok(hero.skills[2].cd >= hero.skills[0].cd * 2)
    assert.ok(hero.skills.reduce((n, s) => n + s.cost, 0) <= 250)
  }
})

test('Duel kits skip economy items, custom orders stay intact and Classic builds follow their seats', () => {
  for (const id of HERO_IDS) {
    const g = new Game({ mode: 'duel', players: [pick(id)] })
    const build = g.world.roster[0].build
    assert.deepEqual(build, recommended(id, 'duel'))
    assert.equal(new Set(build).size, 6)
    assert.ok(
      build.every((b) => !['support', 'jungle'].includes(items[b].group)),
      id,
    )
  }
  const custom = recommended('cat')
  assert.equal(custom[0], 'juicer')
  assert.deepEqual(
    new Game({ mode: 'duel', players: [{ ...pick('cat'), build: custom }] }).world.roster[0].build,
    custom,
  )
  const mid = new Game({ mode: 'classic', players: [pick('egg')] }).world.roster[0]
  assert.ok(mid.build.every(id => items[id].group !== 'support'))
  const roam = new Game({ mode: 'classic', players: [{ ...pick('egg'), lane: 'roam' }] }).world.roster[0]
  assert.equal(roam.build[0], 'bucket')
})

test('cat can claim one backstab against a turning target just after crossing behind', () => {
  const game = new Game({ mode: 'duel', players: [pick('cat'), pick('frog', 1)] })
  while (game.world.time < openingGate(game.world.mode)) game.step()
  const [u, v] = game.world.roster
  Object.assign(u, { x: 26, z: 14, attackCd: 0.6 })
  Object.assign(v, { x: 32, z: 14, dir: { x: -1, z: 0 } })
  game.input(u.id, { action: { type: 'skill', slot: 0, target: v.id } })
  assert.ok(u.x > v.x)
  assert.equal(u.attackCd, 0)
  v.dir.x = 1
  game.combat.attack(u, v)
  const last = () => game.world.events.filter((e) => e.type === 'hit' && e.source === u.id).at(-1)
  assert.ok(last()?.crit)
  u.attackCd = 0
  game.combat.attack(u, v)
  assert.ok(!last()?.crit)
})

test('ranged attacks keep moving, recover, and respect both slow and haste', () => {
  const [u, v] = new Game({ mode: 'duel', players: [pick('mouse'), pick('cat', 1)] }).world.roster
  u.lastAttackAt = v.lastAttackAt = 1
  assert.ok(moveSpeed(u, 1.1) > 0 && moveSpeed(u, 1.1) < u.stats.speed)
  assert.equal(moveSpeed(u, 1.3), u.stats.speed)
  assert.equal(moveSpeed(v, 1.1), v.stats.speed)
  u.buffs.haste = { source: u.id, until: 5, value: 0.3 }
  u.buffs.slow = { source: v.id, until: 4, value: 0.2 }
  assert.ok(Math.abs(moveSpeed(u, 2) - u.stats.speed * 1.3 * 0.8) < 0.001)
  assert.equal(moveSpeed(u, 4), u.stats.speed * 1.3)
  assert.equal(moveSpeed(u, 5), u.stats.speed)
})

test('the late duel rune grants one vanguard to the closest hero even at full health', () => {
  const g = new Game({ mode: 'duel', players: [pick('cat'), pick('egg', 1)] })
  g.world.tick = 390 * 20 - 1
  const [a, b] = g.world.roster
  Object.assign(a, { x: 31.1, z: 15 })
  Object.assign(b, { x: 32.1, z: 15 })
  g.step()
  assert.equal(g.world.vanguard[0], 0)
  assert.ok(g.world.vanguard[1] > g.world.time)
  assert.ok(g.world.events.some((e) => e.type === 'rune' && e.tag === 'rally' && e.source === b.id))
  for (let i = 0; i < 13 * 20; i++) g.step()
  const count = () => g.world.units.filter((u) => u.kind === 'vanguard')
  assert.deepEqual(
    count().map((u) => u.team),
    [1],
  )
  for (let i = 0; i < 13 * 20; i++) g.step()
  assert.ok(count().length <= 1)
  assert.ok(g.world.vanguard[1] < g.world.time)
})

test('late canyon waves get a second siege cart per lane', () => {
  const g = new Game({ mode: 'classic', players: [] })
  g.world.tick = 720 * 20 - 1
  g.step()
  for (const team of [0, 1])
    assert.equal(g.world.units.filter((u) => u.kind === 'siege' && u.team === team).length, 6)
})
