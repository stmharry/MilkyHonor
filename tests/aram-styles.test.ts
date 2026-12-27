import assert from 'node:assert/strict'
import test from 'node:test'
import { CHOICE_SECONDS, deal } from '../src/sim/augments.ts'
import { Bots } from '../src/sim/bots.ts'
import { bridgeTurn, preferred } from '../src/sim/bridge.ts'
import { Game } from '../src/sim/game.ts'
import { arenas } from '../src/sim/maps.ts'
import { dist, pos, toward } from '../src/sim/math.ts'
import type { HeroId, Team } from '../src/sim/types.ts'

const a = arenas.aram
const seeds = Array.from({ length: 16 }, (_, i) => i + 1)

function scene(...seats: [HeroId, Team, number, number?][]) {
  const g = new Game({
    mode: 'aram',
    players: seats.map(([hero, team]) => ({
      hero,
      team,
      name: hero,
      bot: true,
      lane: 'mid',
      spell: 'flash',
    })),
  })
  const f = g.world
  f.roster = f.roster.slice(0, seats.length)
  f.units = f.units.filter((v) => v.kind !== 'hero' || f.roster.includes(v))
  f.time = 30
  f.tick = 600
  f.runes.fill(100)
  for (const [i, u] of f.roster.entries()) {
    Object.assign(u, {
      x: seats[i][2],
      z: seats[i][3] ?? 16,
      gold: 0,
      healCd: 10,
      spellCd: 10,
      cd: [10, 10, 10],
    })
  }
  return g
}

test('the same standoff produces a screen, a flank, a firing arc and a support shadow', () => {
  const f = scene(['bean', 0, 43], ['cat', 0, 43], ['mouse', 0, 43], ['bottle', 0, 43], ['fish', 1, 53]).world
  const [tank, assassin, carry, support, foe] = f.roster
  const bots = new Bots()
  const go = (u: typeof tank) => bots.think(f, a, u, 'hard').go!
  const screen = go(tank),
    flank = go(assassin),
    poke = go(carry),
    shadow = go(support)
  assert(screen.x > carry.x && screen.x < foe.x - 5)
  assert(flank.x > foe.x && Math.abs(flank.z - foe.z) > 3)
  assert(dist(poke, foe) > 6 && dist(poke, foe) < carry.stats.range + foe.r)
  assert(shadow.x < carry.x && dist(shadow, carry) < 3)
  carry.z += 2
  assert.equal(go(support).z, shadow.z + 2)
  Object.assign(foe, { x: 45, z: 16 })
  assert.equal(bots.think(f, a, tank, 'hard').action?.target, foe.id)
  assert(go(carry).x < carry.x)
})

test('a tank peels the diver off a carry despite a closer rival', () => {
  const f = scene(['bean', 0, 46], ['mouse', 0, 43], ['cat', 1, 44], ['frog', 1, 47]).world
  const [tank, , diver, nearer] = f.roster
  for (const seed of seeds) {
    const bots = new Bots(seed)
    assert.equal(bots.think(f, a, tank, 'hard').action?.target, diver.id)
    assert.equal(bots.think(f, a, tank, 'easy').action?.target, nearer.id)
  }
})

test('mirrored assassins pick their own shoulders and commit at different distances', () => {
  const f = scene(['cat', 0, 45], ['cat', 1, 51]).world
  const [blue, red] = f.roster
  blue.cd[0] = red.cd[0] = 0
  const decisions = seeds.map((seed) => {
    const bots = new Bots(seed)
    const left = bots.think(f, a, blue, 'normal')
    const right = bots.think(f, a, red, 'normal')
    const replay = new Bots(seed)
    assert.deepEqual(replay.think(f, a, red, 'normal'), right)
    assert.deepEqual(replay.think(f, a, blue, 'normal'), left)
    return {
      shoulder: Math.sign(left.go!.z - blue.z),
      dash: left.action?.type === 'skill',
      mirrorDash: right.action?.type === 'skill',
    }
  })
  assert.deepEqual(new Set(decisions.map((d) => d.shoulder)), new Set([-1, 1]))
  assert.equal(new Set(decisions.map((d) => d.dash)).size, 2)
  assert(decisions.some((d) => d.dash !== d.mirrorDash))
})

test('formation drifts smoothly, ignores lane labels and loses sight of hidden enemies', () => {
  const f = scene(['soy', 0, 41], ['soy', 0, 41], ['cat', 1, 45]).world
  const [u, twin, enemy] = f.roster
  const bots = new Bots(21)
  const think = () => bots.think(f, a, u, 'normal')
  assert.equal(think().action?.target, enemy.id)
  f.units = f.units.filter((v) => v !== enemy)
  const first = think()
  assert(!first.action && first.go!.x > enemy.x)
  assert.notDeepEqual(bots.think(f, a, twin, 'normal').go, first.go)
  u.lane = 'roam'
  enemy.x = u.x
  assert.deepEqual(new Bots(21).think(f, a, u, 'normal'), first)
  let previous = first.go!
  let excursion = 0
  for (let i = 1; i <= 80; i++) {
    f.time = 30 + i * 0.2
    const next = think().go!
    assert(dist(next, previous) < 0.05)
    excursion = Math.max(excursion, dist(first.go!, next))
    previous = next
  }
  assert(excursion > 0.1)
})

test('courage changes withdrawal and poke distance without overriding retreat or gather', () => {
  const f = scene(['frog', 0, 45], ['fish', 1, 50]).world
  const [u] = f.roster
  u.hp *= 0.27
  const retreat = { id: 'retreat', at: pos(u), source: 3, until: 34 } as const
  const gather = { ...retreat, id: 'gather', at: { x: 36, z: 16 } } as const
  const moves = seeds.map((seed) => {
    const bots = new Bots(seed)
    assert(bots.think(f, a, u, 'hard', retreat).go!.x < u.x)
    const cmd = bots.think(f, a, u, 'hard')
    assert.notEqual(cmd.action?.type, 'recall')
    return Math.sign(cmd.go!.x - u.x)
  })
  assert.deepEqual(new Set(moves), new Set([-1, 1]))
  const duel = scene(['soy', 0, 41], ['fish', 1, 51]).world
  const [mage, enemy] = duel.roster
  const ranges = seeds.map((seed) => {
    const bots = new Bots(seed)
    assert.deepEqual(bots.think(duel, a, mage, 'hard', gather).go, gather.at)
    return dist(bots.think(duel, a, mage, 'hard').go!, enemy)
  })
  assert(Math.max(...ranges) - Math.min(...ranges) > 0.5)
  assert(Math.max(...ranges) <= mage.stats.range + enemy.r)
})

test('optional shrine detours vary, but a weaker ally and an uncovered tower take priority', () => {
  const f = scene(['cat', 0, 51, 11.5], ['bean', 0, 35, 11.5]).world
  const [u, ally] = f.roster
  f.runes[1] = f.time
  u.hp *= 0.46
  const go = (seed: number) => new Bots(seed).think(f, a, u, 'normal').go!
  const choices = seeds.map((seed) => dist(go(seed), a.runes[1]) < 0.1)
  assert.equal(new Set(choices).size, 2)
  u.x = 45
  ally.hp *= 0.2
  for (const seed of seeds) {
    const gap = dist(go(seed), a.runes[1])
    assert(gap > 1.48 && gap < 4.6)
  }
  const tower = f.units.find((v) => v.kind === 'tower' && v.team === 1 && v.tier === 1)!
  f.runes.fill(100)
  f.runes[3] = f.time
  Object.assign(u, { x: 52, z: 16, hp: u.stats.hp * 0.2 })
  for (const seed of seeds) assert(dist(go(seed), tower) > tower.stats.range + u.r)
})

test('flanks avoid unescorted towers and converge inside basic range', () => {
  const f = scene(['cat', 0, 50], ['mouse', 1, 56]).world
  const [u, foe] = f.roster
  const tower = f.units.find((v) => v.kind === 'tower' && v.team === 1 && v.tier === 1)!
  for (const seed of seeds) {
    const bots = new Bots(seed)
    u.x = 50
    u.z = 16
    foe.x = 56
    const goal = bots.think(f, a, u, 'normal').go
    assert(goal && goal.x > u.x && dist(goal, tower) > tower.stats.range + u.r)
    foe.x = 53
    u.x = 46
    for (let i = 0; i < 20; i++) {
      const cmd = bots.think(f, a, u, 'normal')
      if (cmd.action?.target === foe.id) break
      assert(cmd.go)
      Object.assign(u, toward(u, cmd.go, 0.8))
    }
    assert.equal(bots.think(f, a, u, 'normal').action?.target, foe.id)
  }
})

test('bot styles choose differently from identical hands without changing deals or human timeouts', () => {
  const g = scene(['frog', 0, 45])
  const f = g.world
  const [u] = f.roster
  const picks = new Set<string>()
  const silver = new Set<string>()
  for (const seed of seeds) {
    const style = new Bots(seed).style(f, u)
    u.level = 15
    u.augments = []
    delete u.offer
    bridgeTurn(g, u, 72, true, style)
    assert.deepEqual(u.offer, deal(72, u.id, 0, f.time))
    u.offer = { level: 3, choices: ['thorn', 'drift', 'cheer'], until: f.time + CHOICE_SECONDS - 1 }
    bridgeTurn(g, u, 72, true, style)
    silver.add(u.augments[0])
    u.build = []
    u.offer = { level: 7, choices: ['barrier', 'chain', 'tempo'], until: 50 }
    assert.notEqual(preferred(u, 'fighter', style), 0)
    u.augments = ['thorn', 'last', 'tempo']
    const hand = {
      level: 15,
      choices: ['blood', 'hatter', 'bunker'],
      until: f.time + CHOICE_SECONDS - 1,
    } as const
    u.offer = { ...hand, choices: [...hand.choices] }
    assert.equal(preferred(u, 'fighter'), 0)
    bridgeTurn(g, u, 72, true, style)
    picks.add(u.augments[3])
    u.augments.pop()
    u.offer = { ...hand, choices: [...hand.choices] }
    bridgeTurn(g, u, 72, false, style)
    assert(u.offer)
    u.offer.until = f.time
    bridgeTurn(g, u, 72, false, style)
    assert.equal(u.augments[3], 'blood')
    u.hats = 4
    u.offer = { ...hand, choices: [...hand.choices] }
    assert.equal(preferred(u, 'fighter', style), 1)
    u.hats = 0
  }
  assert.deepEqual(silver, new Set(['thorn', 'drift']))
  assert(picks.has('hatter') && picks.has('blood') && picks.has('bunker'))
})
