import assert from 'node:assert/strict'
import test from 'node:test'
import { Bots } from '../src/sim/bots.ts'
import { buy, quickBuy } from '../src/sim/items.ts'
import { arenas, clear, waypoint } from '../src/sim/maps.ts'
import { dist, pos, toward } from '../src/sim/math.ts'
import { ARAM_FIRST_SHRINE, ARAM_SHRINE_COOLDOWN, openingGate } from '../src/sim/rules.ts'
import { LANES, type Frame, type HeroId, type SignalOrder, type Team, type Unit } from '../src/sim/types.ts'
import { addPlayer, settle, unit } from '../src/sim/units.ts'

const a = arenas.aram
function player(id: number, hero: HeroId, team: Team, x: number, z = 16) {
  const u = addPlayer(id, { team, name: hero, hero, bot: true, lane: LANES[id % 5], spell: 'flash' }, a)
  Object.assign(u, { x, z, gold: 0, healCd: 10, spellCd: 10, cd: [10, 10, 10] })
  return u
}

function frame(...roster: Unit[]) {
  const f: Frame = {
    mode: 'aram',
    time: 30,
    tick: 600,
    winner: null,
    roster,
    units: [...roster],
    walls: [],
    zones: [],
    shots: [],
    events: [],
    kills: [0, 0],
    vanguard: [0, 0],
    tyrant: [0, 0],
    runes: a.runes.map(() => ARAM_FIRST_SHRINE),
  }
  for (const [index, p] of a.structures.entries()) {
    const v = unit(index + 100, p.kind, p.team, p)
    v.tier = p.tier
    settle(v, f)
    f.units.push(v)
  }
  return f
}

test('a purchase on the opening tick travels with the first movement order on either side', () => {
  for (const team of [0, 1] as const) {
    const u = player(1, 'little', team, a.bases[team].x)
    const f = frame(u)
    f.time = openingGate('aram')
    f.tick = f.time * 20
    u.gold = 1050
    const cmd = new Bots().think(f, a, u, 'normal')
    assert.equal(cmd.action?.type, 'buy')
    assert.ok(cmd.go && dist(cmd.go, a.bases[1 - team]) < dist(u, a.bases[1 - team]))
  }
})

test('spend at each decision before departure, even for a novice with multiple respawn buys', () => {
  const bots = new Bots()
  const u = player(1, 'frog', 0, a.bases[0].x)
  const f = frame(u)
  const think = () => bots.think(f, a, u, 'novice')
  for (const [time, gold] of [
    [0.05, 1050],
    [90, 5400],
  ]) {
    f.time = time
    u.gold = gold
    delete u.state.aramLeftBase
    let purchases = 0
    while (quickBuy(u).length) {
      const cmd = think()
      assert.equal(cmd.action?.type, 'buy')
      assert.ok(!cmd.go && buy(u, cmd.action.item!))
      purchases++
      f.time += 0.2
    }
    assert.ok(purchases >= 2)
    if (time < 1) {
      assert.deepEqual(think(), {})
      f.time = openingGate('aram')
    }
    assert.ok(think().go!.x > u.x)
    u.state.aramLeftBase = 1
    u.gold = 10000
    assert.notEqual(think().action?.type, 'buy')
  }
})

test('every seat advances mid on both sides and destination orders navigate a temporary wall', () => {
  for (const team of [0, 1] as const) {
    const bots = new Bots()
    const roster = LANES.map((_, i) => player(i + 1, i % 2 ? 'mouse' : 'bean', team, team ? 59 : 37))
    const f = frame(...roster)
    f.walls.push({ id: 21, side: 1, x: 48, z: 16, r: 3, until: 33 })
    for (const u of roster) {
      const goal = bots.think(f, a, u, 'normal').go!
      assert.ok(team ? goal.x < u.x : goal.x > u.x)
      assert.ok(Math.abs(goal.z - 16) < 4)
      assert.ok(!clear(a, u, goal, u.r, f.walls))
      const next = waypoint(a, u, goal, u.r, f.walls)
      assert.ok(clear(a, u, next, u.r, f.walls) && dist(next, goal) < dist(u, goal))
    }
  }
})

test('allies focus a vulnerable opponent, kite from the back rank and stop tracking through fog', () => {
  const tank = player(1, 'bean', 0, 46),
    carry = player(2, 'mouse', 0, 44)
  const defender = player(3, 'powder', 1, 47),
    victim = player(4, 'fish', 1, 48, 17)
  victim.hp *= 0.2
  const f = frame(tank, carry, defender, victim),
    snapshot = structuredClone(f)
  const bots = new Bots()
  for (const u of [tank, carry]) {
    const cmd = bots.think(f, a, u, 'hard')
    assert.equal(cmd.action?.target, victim.id)
    assert.deepEqual(cmd, new Bots().think(f, a, u, 'hard'))
    if (u === carry) assert.ok(cmd.go!.x < carry.x)
    else assert.ok(!cmd.go || cmd.go.x >= tank.x)
  }
  assert.deepEqual(f, snapshot)
  f.units = f.units.filter((v) => v !== victim)
  assert.equal(bots.think(f, a, carry, 'hard').action?.target, defender.id)
  assert.equal(new Bots().think(f, a, carry, 'novice').action, undefined)
})

test('melee allies approach opposite shoulders while a support heals from behind', () => {
  const tank = player(1, 'bean', 0, 43),
    assassin = player(2, 'cat', 0, 43)
  const support = player(3, 'bottle', 0, 41),
    foe = player(4, 'mouse', 1, 48)
  const f = frame(tank, assassin, support, foe)
  const think = (u: Unit) => new Bots().think(f, a, u, 'normal')
  assert.ok(think(tank).go!.z < foe.z && think(assassin).go!.z > foe.z)
  tank.hp *= 0.68
  support.cd[0] = 0
  const help = think(support)
  assert.equal(help.action?.target, tank.id)
  assert.ok(!help.go || help.go.x < tank.x)
})

test('share available shrines, avoid contested pickups and drop the detour after consumption', () => {
  const u = player(1, 'frog', 0, 45),
    ally = player(2, 'cat', 0, 44)
  const f = frame(u, ally)
  const bots = new Bots()
  const think = (v = u) => bots.think(f, a, v, 'normal')
  u.hp *= 0.2
  ally.hp *= 0.45
  f.runes.fill(f.time + ARAM_SHRINE_COOLDOWN)
  f.runes[1] = f.time
  assert.deepEqual(think().go, a.runes[1])
  const shared = dist(think(ally).go!, a.runes[1])
  assert.ok(shared > 1.48 && shared < 4.6)
  const enemy = player(3, 'bean', 1, 42, 12)
  f.units.push(enemy)
  assert.notDeepEqual(think().go, a.runes[1])
  f.units.pop()
  f.runes[1] = f.time + ARAM_SHRINE_COOLDOWN
  assert.ok(think().go!.x > u.x)
  f.time = f.runes[1]
  assert.deepEqual(think().go, a.runes[1])
})

test('a wounded bot without pickups disengages briefly, then fights instead of recalling or waiting at spawn', () => {
  const u = player(1, 'frog', 0, 47),
    foe = player(2, 'dog', 1, 49)
  u.hp *= 0.1
  const f = frame(u, foe),
    bots = new Bots()
  f.runes.fill(f.time + 20)
  const think = () => bots.think(f, a, u, 'normal')
  const escape = think()
  assert.ok(escape.go!.x < u.x && escape.go!.x > a.bases[0].x)
  assert.notEqual(escape.action?.type, 'recall')
  f.time += 2
  assert.equal(think().action?.target, foe.id)
  Object.assign(u, a.bases[0])
  assert.ok(think().go!.x > u.x)
})

test('obey local gather and retreat pings, resume when expired and defend a threatened core', () => {
  const u = player(1, 'frog', 0, 46)
  const f = frame(u),
    bots = new Bots()
  const call: SignalOrder = { id: 'gather', at: { x: 39, z: 19 }, source: 5, until: 35 }
  const think = () => bots.think(f, a, u, 'normal', call)
  assert.deepEqual(think().go, call.at)
  call.id = 'retreat'
  call.at = pos(u)
  const rival = player(2, 'frog', 1, 47)
  f.units.push(rival)
  assert.ok(think().go!.x < u.x && !think().action)
  f.time = call.until
  assert.equal(think().action?.target, rival.id)
  rival.x = a.roads.mid![0].x
  assert.deepEqual(think().go, pos(rival))
})

test('wait for a wave, drop tower aggro and finish the exposed crystal after both towers fall', () => {
  const u = player(1, 'mouse', 0, 51)
  const f = frame(u),
    bots = new Bots()
  const think = () => bots.think(f, a, u, 'normal')
  const towers = f.units.filter((v) => v.team === 1 && v.kind === 'tower').sort((a, b) => a.tier - b.tier)
  const crystal = f.units.find((v) => v.team === 1 && v.kind === 'crystal')!
  const wave = unit(30, 'siege', 0, pos(u))
  for (const tower of [...towers, crystal]) {
    Object.assign(u, toward(tower, a.bases[0], tower.stats.range + 1))
    assert.equal(think().action, undefined)
    assert.ok(!think().go || think().go!.x <= u.x)
    Object.assign(wave, toward(tower, a.bases[0], 4))
    if (!f.units.includes(wave)) f.units.push(wave)
    Object.assign(u, toward(tower, a.bases[0], 7))
    u.hp = u.stats.hp * 0.2
    assert.equal(think().action?.target, tower.id)
    tower.target = u.id
    assert.ok(think().go!.x < u.x)
    tower.hp = 0
    u.hp = u.stats.hp
  }
})
