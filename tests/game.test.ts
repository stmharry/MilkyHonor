import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openingGate } from '../src/sim/rules.ts'
import { Game, LocalSession } from '../src/sim/game.ts'
import { HERO_IDS, type PickConfig, type HeroId, type Team } from '../src/sim/types.ts'
import { canSiege } from '../src/sim/units.ts'
import { dist, pos } from '../src/sim/math.ts'

const human = (hero: HeroId, team: Team): PickConfig => ({
  hero,
  team,
  lane: 'mid',
  spell: 'flash',
  name: hero,
})
const duel = (id: HeroId = 'frog') => new Game({ mode: 'duel', players: [human(id, 0), human('egg', 1)] })
function tick(g: Game, n: number) {
  for (let i = 0; i < n; i++) g.step()
}
test('the local session replays the same inputs and bot decisions as a headless match', () => {
  const opts = { mode: 'duel' as const, players: [human('mouse', 0)], seed: 483 }
  const game = new Game(opts),
    session = new LocalSession(opts)
  for (let i = 0; i < 750; i++) {
    if (i % 7 === 0) {
      const input = { go: { x: 32 + Math.cos(i / 50) * 7, z: 16 }, action: { type: 'attack' as const } }
      session.input(input)
      game.input(game.players[0], input)
    }
    session.advance(0.05)
    game.step()
  }
  assert.deepEqual(game.view(0), session.frame)
  assert.ok(game.world.roster[1].score.damage > 0)
})
test('movement feeds the running and chin passives across fixed steps', () => {
  for (const hero of ['bean', 'frog'] as const) {
    const g = duel(hero),
      u = g.world.roster[0]
    tick(g, openingGate(g.world.mode) * 20)
    // Waiting through the full gate charges Frog. Spend that hit before
    // testing whether running for two seconds can earn another one.
    if (hero === 'frog') {
      const enemy = g.world.roster[1]
      Object.assign(u, { x: 32, z: 15 })
      Object.assign(enemy, { x: 30.5, z: 15 })
      assert.equal(u.state.frogReady, 1)
      g.combat.attack(u, enemy)
      assert.equal(u.state.frogReady, 0)
    }
    g.input(u.id, { move: { x: 1, z: 0 } })
    tick(g, 45)
    assert.equal(u.moving, true)
    if (hero === 'bean') assert.ok(u.state.beanRun >= 1.5)
    else assert.ok(!u.state.frogReady)
    g.input(u.id, { move: { x: 0, z: 0 } })
    tick(g, 43)
    if (hero === 'bean') assert.equal(u.state.beanRun, 0)
    else assert.equal(u.state.frogReady, 1)
  }
})
test('brush hides server entities, event coordinates, invisible trap positions and held attacks', () => {
  const game = duel('cat'),
    [a, b] = game.world.roster
  tick(game, openingGate(game.world.mode) * 20)
  Object.assign(a, { x: 32, z: 15 })
  Object.assign(b, { x: 32, z: 20 })
  b.state.hiddenCounter = 17
  game.event('cast', b, b, { tag: 'egg' })
  const hidden = game.view(0)
  assert.ok(!hidden.units.some((u) => u.id === b.id))
  assert.equal(hidden.roster[1].x, -1)
  assert.deepEqual(hidden.roster[1].state, {})
  assert.equal(hidden.events.length, 0)
  game.input(a.id, { action: { type: 'lock', target: b.id } })
  assert.equal(a.target, 0)
  game.combat.apply(a, b, 'reveal', 1)
  assert.ok(game.view(0).units.some((u) => u.id === b.id))
  tick(game, 22)
  assert.equal(game.view(0).roster[1].z, -1)
  a.z = 19.5
  assert.equal(game.view(0).roster[1].x, 32)
})
test('both visible and hidden rival heroes publish score and gear but keep their wallet, XP and cooldowns private', () => {
  const g = duel()
  const [a, b] = g.world.roster
  Object.assign(b, { gold: 245, xp: 43, items: ['knife'], cd: [4, 2, 27], attackCd: 1, spellCd: 44, healCd: 19, activeCd: 16 })
  b.score.earned = 450
  for (const visible of [false, true]) {
    if (visible) Object.assign(b, { x: a.x + 1, z: a.z })
    const frame = g.view(0)
    const enemy = frame.roster[1]
    assert.equal(frame.units.includes(enemy), visible)
    assert.deepEqual([enemy.gold, enemy.xp, ...enemy.cd, enemy.attackCd, enemy.spellCd, enemy.healCd, enemy.activeCd], Array(9).fill(0))
    assert.equal(enemy.score.earned, 450)
    assert.deepEqual(enemy.items, ['knife'])
    const own = g.view(1).roster[1]
    assert.deepEqual([own.gold, own.xp, ...own.cd, own.attackCd, own.spellCd, own.healCd, own.activeCd], [245, 43, 4, 2, 27, 1, 44, 19, 16])
  }
})

test('recall channels, cancels on movement or damage, then returns to the fountain', () => {
  const g = duel(),
    [a, b] = g.world.roster
  tick(g, openingGate(g.world.mode) * 20)
  a.x = 32
  const recall = () => g.input(a.id, { action: { type: 'recall' } })
  recall()
  tick(g, 10)
  g.input(a.id, { move: { x: 1, z: 0 } })
  assert.equal(a.recallUntil, 0)
  recall()
  g.combat.damage(b, a, 50, { type: 'true' })
  assert.equal(a.recallUntil, 0)
  recall()
  tick(g, 71)
  assert.ok(dist(a, a.spawn) < 0.1)
})
test('the central rune is consumed once and enters cooldown', () => {
  const g = duel(),
    [a] = g.world.roster
  tick(g, openingGate(g.world.mode) * 20)
  a.hp = 1000
  Object.assign(a, g.arena.runes[0])
  g.world.runes[0] = 0
  tick(g, 1)
  assert.ok(a.hp > 1300 && g.world.runes[0] > 32)
  const hp = a.hp
  tick(g, 1)
  assert.ok(a.hp - hp < 1)
})
test('the last intact tower protects a crystal, and an exposed lane produces super minions', () => {
  const game = duel()
  const f = game.world
  const crystal = f.units.find((u) => u.kind === 'crystal' && u.team === 1)!
  assert.equal(canSiege(f, crystal), false)
  game.down(
    f.units.find((u) => u.kind === 'tower' && u.team === 1)!,
    f.roster[0],
  )
  assert.equal(canSiege(f, crystal), true)
  tick(game, (openingGate(f.mode) + 1) * 20)
  assert.equal(f.units.filter((u) => u.kind === 'super' && u.team === 0).length, 1)
  game.down(crystal, f.roster[0])
  const at = f.tick
  tick(game, 3)
  assert.equal(f.winner, 0)
  assert.equal(f.tick, at)
})
test('epic objectives grant the whole side a timed bonus and spawn a vanguard per lane', () => {
  const g = new Game({ mode: 'classic', players: [human('cat', 0)], seed: 13 })
  const f = g.world
  for (const key of ['overlord', 'tyrant'] as const) {
    const boss = f.units.find((u) => u.kind === key)!
    boss.hp = boss.stats.hp
    g.down(boss, f.roster[0])
  }
  assert.equal(f.roster.filter((u) => u.buffs.tyrant).length, 5)
  tick(g, (openingGate(f.mode) + 1) * 20 + 1)
  assert.deepEqual(
    f.units
      .filter((u) => u.kind === 'vanguard')
      .map((u) => u.lane)
      .sort(),
    ['clash', 'farm', 'mid'],
  )
})
for (const hero of HERO_IDS)
  test(hero + ' can cast all three slots and survive delayed effects in the live engine', () => {
    for (const slot of [0, 1, 2] as const) {
      const g = duel(hero),
        [a, b] = g.world.roster
      tick(g, openingGate(g.world.mode) * 20)
      Object.assign(a, { x: 30, z: 15 })
      Object.assign(b, { x: 32, z: 15 })
      const ally = (hero === 'egg' && slot === 2) || (hero === 'bottle' && slot === 0)
      g.input(a.id, { action: { type: 'skill', slot, target: ally ? a.id : b.id, aim: pos(ally ? a : b) } })
      assert.ok(
        g.world.events.some((e) => e.type === 'cast' && e.source === a.id && e.slot === slot),
        hero + ' ' + slot,
      )
      tick(g, 100)
      for (const u of g.world.units) {
        assert.ok(Number.isFinite(u.hp + u.x + u.z + u.mp))
        assert.ok(u.hp >= 0 && u.hp <= u.stats.hp + 0.01)
      }
    }
  })
test('a complete automated training match ends at a crystal, without a time-limit award', () => {
  const game = new Game({
    mode: 'duel',
    players: [],
    seed: 328,
    pool: ['frog', 'mouse', 'fish', 'cat', 'egg'],
  })
  for (let i = 0; i < 20 * 600 && game.world.winner === null; i++) game.step()
  assert.ok(game.world.winner !== null)
  assert.ok(game.world.units.some((u) => u.kind === 'crystal' && u.team !== game.world.winner && u.hp === 0))
  assert.equal(game.world.events.at(-1)?.type, 'end')
})

test('a jungle basic does not broadcast the player to the opposite fountain', () => {
  const game = duel(),
    [a, b] = game.world.roster
  tick(game, openingGate(game.world.mode) * 20)
  b.lastAttackAt = game.world.time
  assert.equal(game.view(0).roster[1].x, -1)
  Object.assign(a, { x: 32, z: 15 })
  Object.assign(b, { x: 32, z: 20 })
  assert.equal(game.view(0).roster[1].x, 32)
  tick(game, 23)
  assert.equal(game.view(0).roster[1].x, -1)
})

test('both teams have all five lanes and finish the starter-roster canyon on a crystal', () => {
  const game = new Game({
    mode: 'classic',
    pool: ['frog', 'mouse', 'fish', 'egg', 'cat'],
    seed: 328,
    players: [],
  })
  for (const team of [0, 1]) {
    const side = game.world.roster.filter((u) => u.team === team)
    assert.deepEqual(side.map((u) => u.lane).sort(), ['clash', 'farm', 'jungle', 'mid', 'roam'])
    assert.equal(new Set(side.map((u) => u.hero)).size, 5)
    assert.equal(side.find((u) => u.lane === 'jungle')!.spell, 'smite')
  }
  const f = game.world
  const events = new Set<string>()
  for (let i = 0; i < 20 * 1080 && f.winner === null; i++) {
    game.step()
    if (i % 20 === 0)
      for (const e of f.events) if (e.type === 'objective' || e.type === 'tower') events.add(e.tag!)
  }
  assert.ok(f.winner !== null, JSON.stringify({ kills: f.kills, objectives: [...events] }))
  assert.ok(events.has('tower') && events.has('red') && events.has('blue'))
  assert.ok(f.units.some((u) => u.kind === 'crystal' && u.hp === 0 && u.team !== f.winner))
})
