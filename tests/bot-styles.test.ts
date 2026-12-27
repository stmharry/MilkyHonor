import test from 'node:test'
import assert from 'node:assert/strict'
import { Bots } from '../src/sim/bots.ts'
import { Game } from '../src/sim/game.ts'
import { unit } from '../src/sim/units.ts'
import { Route } from '../src/sim/bots/jungle.ts'
import { Strategy } from '../src/sim/bots/strategy.ts'
import { draftStyles, pulse } from '../src/sim/bots/style.ts'
import { add, dist, pos } from '../src/sim/math.ts'
import type { Team, Unit } from '../src/sim/types.ts'
import { center, mirror } from './bot-scenarios.ts'

const seeds = Array.from({ length: 32 }, (_, i) => i + 1)
const distinct = (values: unknown[]) => new Set(values.map((v) => JSON.stringify(v))).size

test('trait drafts are bounded, stable per ally, independent of caller order and different on both sides', () => {
  const { g, side } = mirror()
  const view = g.view(0, true)
  const blue = side(0)
  const reverse = new Bots()
  const normal = new Bots(157)
  const baseline = blue.map((u) => normal.style(view, u))
  assert.deepEqual(
    [...blue]
      .reverse()
      .map((u) => reverse.style(view, u))
      .reverse(),
    baseline,
  )
  const drafts = seeds.map((seed) => {
    const bot = new Bots(seed)
    const styles = blue.map((u) => bot.style(view, u))
    assert.equal(distinct(styles.map((s) => s.archetype)), 5)
    for (const [i, s] of styles.entries()) {
      assert.notEqual(s.key, bot.style(g.view(1, true), side(1)[i]).key)
      for (const x of [
        s.aggression,
        s.caution,
        s.defenseDuty,
        s.roamBias,
        s.splitBias,
        s.objectiveBias,
        s.cadenceJitter,
      ])
        assert.ok(x >= 0 && x <= 1)
      assert.ok(Math.abs(s.strafePreference) === 1)
      assert.ok(Math.abs(pulse(s, 34.2, 5, 42) - pulse(s, 34.4, 5, 42)) < 0.121)
    }
    return styles
  })
  for (const [i, u] of blue.entries())
    assert.equal(distinct(drafts.map((draft) => draft[i].archetype)), 5, u.hero)
})

test('the same seeded match replays commands and combat state without coupling to another match', () => {
  const a = mirror(222),
    b = mirror(222),
    other = mirror(113)
  function run({ g, f }: typeof a) {
    const { input } = g.orders
    const commands: unknown[] = []
    g.orders.input = function (u, cmd) {
      commands.push([f.tick, u.id, cmd])
      return input.call(this, u, cmd)
    }
    return commands
  }
  const first = run(a),
    second = run(b),
    third = run(other)
  for (let tick = 0; tick < 450; tick++) {
    a.g.step()
    other.g.step()
    b.g.step()
  }
  assert.ok(first.length > 500)
  assert.deepEqual(first, second)
  assert.deepEqual(a.f, b.f)
  assert.notDeepEqual(first, third)
})

test('the same Jungle Cat can start at either buff and gank after one, two or three camps, including mirrors', () => {
  function circuit(seed: number, team: Team) {
    const { f, side, g, time, bots } = mirror(seed)
    const u = side(team)[3],
      opponent = side(team ? 0 : 1)[1]
    const route = new Route(bots.style(f, u))
    const stops = []
    for (let i = 0; i < 4; i++) {
      time(8 + i * 6)
      const p = route.patrol(f, g.arena, u, [u, opponent], team)
      assert.ok(p?.goal)
      if (p.goal === opponent) return stops
      const camp = g.arena.camps.find((c) => dist(p.goal, c) < 0.1)
      assert.ok(camp)
      stops.push(camp.kind)
      Object.assign(u, pos(camp))
      Object.assign(opponent, add(u, { x: 1, z: 0 }, team ? -10 : 10))
    }
    assert.fail('gank never started')
  }
  const runs = seeds.map((seed) => [circuit(seed, 0), circuit(seed, 1)])
  assert.deepEqual(new Set(runs.flat().map((v) => v[0])), new Set(['red', 'blue']))
  assert.deepEqual(new Set(runs.flat().map((v) => v.length)), new Set([1, 2, 3]))
  assert.ok(runs.some(([a, b]) => a[0] !== b[0] && a.length !== b.length))
  assert.deepEqual(circuit(4, 0), runs[3][0])
})

test('counter-jungle needs a lead and a healthy bot, uses current sight and abandons a contested steal', () => {
  let invades = 0
  for (const seed of seeds) {
    const { f, side, g, bots, time } = mirror(seed)
    const u = side(0)[3],
      threat = side(1)[3]
    const style = bots.style(f, u)
    Object.assign(u, center)
    time(45)
    const target = (route = new Route(style), sight: Unit[] = []) =>
      route.patrol(f, g.arena, u, [u, ...sight], 0)?.goal
    const enemyBuff = (p = target()) =>
      !!p &&
      g.arena.camps.some(
        (c) =>
          (c.kind === 'red' || c.kind === 'blue') &&
          dist(c, p) < 0.1 &&
          dist(p, g.arena.bases[1]) < dist(p, g.arena.bases[0]),
      )
    assert.ok(!enemyBuff())
    f.kills = [2, 1]
    u.hp *= 0.51
    assert.ok(!enemyBuff())
    u.hp = u.stats.hp
    const route = new Route(style)
    const camp = target(route)
    if (!camp || !enemyBuff(camp)) continue
    invades++
    Object.assign(threat, pos(camp))
    const change = target(route, [threat])
    assert.ok(!change || dist(change, camp) > 1)
  }
  assert.ok(invades > 0 && invades < seeds.length)
})

test('the first boss scouting window varies by seat and seed without seeing a hidden boss', () => {
  const times = seeds.map((seed) => {
    const { f, g, side, bots, time } = mirror(seed)
    const u = side(0)[3]
    const pit = g.arena.camps.find((c) => c.kind === 'tyrant')!
    for (let t = 40; t <= 75; ++t) {
      time(t)
      const plan = new Route(bots.style(f, u)).patrol(f, g.arena, u, [u], 0)
      if (plan?.goal === pit) {
        assert.equal(plan.hunt, undefined)
        return t
      }
    }
    assert.fail('never checked the first pit')
  })
  assert.ok(distinct(times) >= 8)
})

test('after 145 seconds the team can run 4–1 or 1–3–1 with several main lanes and staggered group timing', () => {
  const patterns = new Set<string>(),
    leaders = new Set<string>(),
    timings = new Set<number>()
  for (const seed of seeds) {
    const { g, f, time, side } = mirror(seed)
    const team = side(0)
    const styles = draftStyles(seed, f.mode, team)
    const plans = new Strategy(seed, 0)
    const routes = team.map((v) => new Route(styles.get(v.id)!))
    const at = (now: number) => {
      time(now)
      const view = g.view(0, true)
      return team.map((v, i) => plans.plan(view, g.arena, v, routes[i], view.units, styles).fort?.lane)
    }
    for (let t = 80; t <= 200; t += 5) {
      const lanes = at(t)
      if (lanes.slice(0, 3).some((lane, i) => lane !== team[i].lane)) {
        timings.add(t)
        break
      }
    }
    const lanes = at(220)
    assert.deepEqual(at(220.2), lanes)
    assert.ok(lanes.every(Boolean))
    const counts = [...new Set(lanes)].map((lane) => lanes.filter((v) => v === lane).length)
    patterns.add(counts.sort().join('/'))
    const primary = lanes.find((lane) => lanes.filter((v) => v === lane).length >= 3)
    assert.ok(primary)
    leaders.add(primary)
    assert.equal(lanes[4], primary, 'the healer stays with the main push')
  }
  assert.deepEqual(patterns, new Set(['1/4', '1/1/3']))
  assert.equal(leaders.size, 3)
  assert.ok(timings.size >= 5 && Math.min(...timings) < 145 && Math.max(...timings) > 145)
})

test('the same roaming healer escorts farm, mid or jungle and reacts to a nearby team fight', () => {
  const visits = new Set<string>()
  for (const seed of seeds) {
    const { g, f, side, commands, time } = mirror(seed)
    const [, mid, carry, jungle, healer] = side(0)
    Object.assign(healer, { x: 35, z: 75 })
    Object.assign(carry, { x: 48, z: 98 })
    Object.assign(jungle, { x: 31, z: 58 })
    Object.assign(mid, { x: 47, z: 64 })
    for (const t of [12, 32, 55, 76]) {
      time(t)
      const post = commands(0)[4].go!
      const patient = [mid, carry, jungle].find((v) => dist(v, post) < 0.1)
      assert.ok(patient)
      visits.add(patient.lane)
    }
    const opponent = side(1)[3]
    Object.assign(opponent, { x: 48, z: 64 })
    const plan = new Strategy(seed, 0)
    const styles = draftStyles(seed, f.mode, side(0))
    const help = plan.plan(
      f,
      g.arena,
      healer,
      new Route(styles.get(healer.id)!),
      [...side(0), opponent, ...f.units.filter((v) => v.kind === 'tower')],
      styles,
    )
    assert.equal(dist(help.goal, mid).toFixed(1), '2.0')
    assert.ok(dist(help.goal, opponent) > dist(mid, opponent))
  }
  assert.deepEqual(visits, new Set(['farm', 'mid', 'jungle']))
})

test('mirror Clash Frogs choose different retreat, chase and casting tempos at identical health and range', () => {
  const choices = seeds.map((seed) => {
    const { f, g, side, time } = mirror(seed)
    const [left, right] = [side(0)[0], side(1)[0]]
    for (const u of [left, right]) {
      Object.assign(u, { x: u.team ? 57 : 55, z: 56, hp: u.stats.hp * 0.24 })
      u.cd.fill(0)
    }
    const play = (team: Team) => {
      const bots = new Bots(seed)
      const u = side(team)[0]
      time(35)
      const cmd = bots.think(f, g.arena, u, 'normal')
      const retreat = cmd.go && dist(cmd.go, g.arena.bases[team]) < 0.2
      const cadence = new Bots(seed)
      u.hp = u.stats.hp
      const casts = []
      for (let i = 0; i < 16; i++) {
        time(35 + 0.2 * i)
        if (cadence.think(f, g.arena, u, 'normal').action?.type === 'skill') casts.push(i)
      }
      u.hp = u.stats.hp * 0.24
      return { retreat: !!retreat, casts }
    }
    return [play(0), play(1)]
  })
  assert.ok(choices.some(([a, b]) => a.retreat !== b.retreat))
  assert.ok(choices.some(([a, b]) => distinct([a.casts, b.casts]) === 2))
  assert.ok(distinct(choices.map(([a]) => a.casts)) >= 3)
})

test('strafe choices turn both ways over time, persist across nearby steps and diversify the same team', () => {
  const { g, f, side, time, bots } = mirror(13)
  for (const u of side(0)) Object.assign(u, center)
  f.shots.push({
    id: 100,
    team: 1,
    source: 7,
    target: 0,
    tag: 'rooster',
    speed: 20,
    x: 52,
    z: 56,
    end: { x: 62, z: 56 },
  })
  const trace: number[][] = []
  for (let t = 0; t < 250; ++t) {
    time(10 + t * 0.2)
    trace.push(side(0).map((u) => Math.sign(bots.think(f, g.arena, u, 'hard').go!.z - center.z)))
  }
  assert.ok(trace.some((row) => new Set(row).size > 1))
  for (const [i] of side(0).entries()) {
    const turns = trace.slice(1).filter((row, tick) => row[i] !== trace[tick][i]).length
    assert.ok(turns >= 1 && turns < 14, String(turns))
  }
})

test('in a late duel, clear the vanguard path before chasing a healthy rival', () => {
  const g = new Game({
    mode: 'duel',
    players: [
      { hero: 'little', team: 0, name: 'mid', lane: 'mid', bot: true, spell: 'flash' },
      { hero: 'frog', team: 1, name: 'mid', lane: 'mid', bot: true, spell: 'flash' },
    ],
  })
  const [me, rival] = g.world.roster
  Object.assign(me, { x: 30, z: 15, gold: 0, cd: [99, 99, 99], spellCd: 100, healCd: 100 })
  Object.assign(rival, { x: 35, z: 15 })
  g.world.time = 450
  g.world.runes[0] = 470
  const blocker = unit(g.uid(), 'melee', 1, { x: 34, z: 15 })
  const vanguard = unit(g.uid(), 'vanguard', 0, { x: 32, z: 15 })
  g.add(blocker)
  const target = () => new Bots(17).think(g.view(0, true), g.arena, me, 'normal').action?.target
  assert.equal(target(), rival.id)
  g.add(vanguard)
  assert.equal(target(), blocker.id)
  rival.hp *= 0.1
  assert.equal(target(), rival.id)
})

test('each seat sets its own limit on an outnumbered skirmish', () => {
  const { side, f, g } = mirror()
  const u = side(0)[0]
  Object.assign(u, center)
  u.hp = u.stats.hp * 0.6
  for (const [i, foe] of side(1).slice(0, 2).entries()) Object.assign(foe, { x: 58, z: 56 + i })
  const reactions = seeds.map((seed) => {
    const bots = new Bots(seed)
    const { go } = bots.think(f, g.arena, u, 'normal')
    return { style: bots.style(f, u).archetype, retreat: !!go && dist(go, g.arena.bases[0]) < 0.1 }
  })
  assert.ok(reactions.some((r) => r.style === 'guardian' && r.retreat))
  assert.ok(reactions.some((r) => r.style === 'brawler' && !r.retreat))
})

test('visible Tea decoys add pressure without counting as four more full-power enemies', () => {
  const g = new Game({
    mode: 'classic',
    seed: 52,
    players: [
      { hero: 'bottle', lane: 'roam', team: 0, bot: true, name: 'guard', spell: 'heal' },
      { hero: 'tea', lane: 'mid', team: 1, bot: true, name: 'tea', spell: 'flash' },
    ],
  })
  const f = g.world
  f.time = 100
  const u = f.roster.find((v) => v.team === 0 && v.hero === 'bottle')!
  const tea = f.roster.find((v) => v.team === 1 && v.hero === 'tea')!
  const reinforcements = f.roster.filter((v) => v.team === 1 && v !== tea)
  Object.assign(u, center, { gold: 0 })
  Object.assign(tea, { x: 58, z: 56 })
  const retreats = (hp: number) => {
    u.hp = u.stats.hp * hp
    const view = g.view(0, true)
    return seeds.filter((seed) => {
      const cmd = new Bots(seed).think(view, g.arena, u, 'normal')
      return cmd.go && dist(cmd.go, g.arena.bases[0]) < 0.05
    }).length
  }
  assert.equal(retreats(0.57), 0)
  const decoys = reinforcements.map((_, i) => g.combat.context(tea).clone({ x: 58, z: 55 + i }, 4))
  assert.ok(retreats(0.57) > 0)
  assert.equal(retreats(0.84), 0)
  for (const [i, v] of reinforcements.entries()) {
    Object.assign(v, pos(decoys[i]))
    decoys[i].hp = 0
  }
  assert.ok(retreats(0.84) > 0)
})
