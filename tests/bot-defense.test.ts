import test from 'node:test'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { Bots } from '../src/sim/bots.ts'
import { DefenseOrders } from '../src/sim/bots/defense.ts'
import { draftStyles } from '../src/sim/bots/style.ts'
import { dir, dist, dot, pos, toward } from '../src/sim/math.ts'
import { alive, enemy } from '../src/sim/units.ts'
import type { Input, Team, Unit } from '../src/sim/types.ts'
import { center, mirror } from './bot-scenarios.ts'

const recall = (cmd: Input) => cmd.action?.type === 'recall'
const returning = (cmd: Input, fort: Unit) => recall(cmd) || (!!cmd.go && dist(cmd.go, fort) < 12)

for (const team of [0, 1] as const) {
  for (const lane of ['clash', 'mid', 'farm'] as const) {
    for (const tier of [1, 2, 3]) {
      test(`side ${team} rotates to ${lane} T${tier} before the first hit and keeps other lanes active`, () => {
        const { g, side, fort, wave, commands } = mirror()
        const tower = fort(team, tier, lane)
        for (let i = 1; i < tier; i++) fort(team, i, lane).hp = 0
        for (const u of side(team)) Object.assign(u, center)
        const before = commands(team, new Bots())
        const arrival = toward(tower, center, 3)
        const minion = wave(enemy(team), arrival, 'siege', lane)
        assert.ok(g.view(team, true).units.includes(minion))
        const response = (count: number) => {
          const actions = commands(team)
          assert.equal(
            actions.filter((cmd, i) => returning(cmd, tower) && !isDeepStrictEqual(cmd, before[i])).length,
            count,
          )
          assert.equal(actions.filter((cmd, i) => isDeepStrictEqual(cmd, before[i])).length, 5 - count)
          assert.ok(actions.filter(recall).length <= 1)
        }
        response(tier === 3 ? 2 : 1)
        Object.assign(side(enemy(team))[0], arrival)
        wave(enemy(team), arrival, 'melee', lane)
        wave(enemy(team), arrival, 'melee', lane)
        response(tier === 3 ? 3 : 2)
      })
    }
  }
}

test('the nearest healthy lane owner walks to a tower, human cover frees up the slot, and losing cover reassigns it', () => {
  const { side, fort, commands, wave } = mirror(62)
  const blue = side(0)
  const mid = blue[1]
  const tower = fort(0, 2)
  for (const u of blue) Object.assign(u, { x: 66, z: 66 })
  Object.assign(mid, toward(tower, center, 9))
  wave(1, toward(tower, center, 3))
  const responders = () => commands(0).flatMap((cmd, i) => (returning(cmd, tower) ? [i] : []))
  assert.deepEqual(responders(), [1])
  assert.ok(!recall(commands(0)[1]))
  mid.bot = false
  assert.deepEqual(
    responders().filter((i) => i !== 1),
    [],
  )
  mid.hp = 0
  assert.equal(responders().length, 1)
})

test('a low tower gets a second defender and high ground takes priority over a simultaneous outside push', () => {
  const { f, side, fort, wave, g } = mirror(58)
  const blue = side(0)
  for (const v of blue) Object.assign(v, center)
  const outer = fort(0, 1, 'farm'),
    high = fort(0, 3, 'clash')
  const styles = draftStyles(58, f.mode, blue)
  const assignments = () => {
    const planner = new DefenseOrders()
    const friendly = f.units.filter((v) => v.team === 0 && alive(v))
    return blue.filter(alive).map(
      (u) =>
        planner.respond(
          f,
          u,
          g.arena.bases[0],
          friendly,
          f.units.filter((v) => v.team === 1 && alive(v)),
          styles,
        )?.defend?.fort,
    )
  }
  Object.assign(side(1)[0], toward(outer, center, 3))
  assert.equal(assignments().filter((v) => v === outer).length, 1)
  outer.hp *= 0.25
  assert.equal(assignments().filter((v) => v === outer).length, 2)
  wave(1, toward(high, center, 2))
  blue[3].hp = blue[4].hp = 0
  const orders = assignments()
  assert.equal(orders.filter((v) => v === high).length, 2)
  assert.equal(orders.filter((v) => v === outer).length, 1)
})

function crisis(team: Team, seed = 11) {
  const scene = mirror(seed)
  const { side, fort, wave } = scene
  const crystal = fort(team, 4)
  const attackers = side(enemy(team))
  for (const u of side(team)) Object.assign(u, team ? { x: 35, z: 55 } : { x: 77, z: 57 })
  for (let i = 1; i <= 3; i++) fort(team, i).hp = 0
  for (const foe of attackers.slice(0, 2)) Object.assign(foe, toward(crystal, center, 5))
  wave(enemy(team), toward(crystal, center, 4), 'super')
  crystal.hp *= 0.35
  return scene
}

test('crystal defense dispatches staggered channels in both directions and skips allies already close', () => {
  for (const team of [0, 1] as const) {
    const { commands, side, fort, time, g } = crisis(team)
    const core = fort(team, 4)
    const local = side(team)[4]
    Object.assign(local, toward(core, g.arena.bases[team], 2))
    const times = new Map<number, number>()
    for (let tick = 0; tick <= 10; tick++) {
      const now = 35 + tick / 5
      time(now)
      const actions = commands(team)
      assert.ok(!recall(actions[4]))
      for (const [i, cmd] of actions.entries())
        if (recall(cmd)) {
          times.set(i, now)
          side(team)[i].recallUntil = now + 3.5
        }
      if (tick === 0) assert.equal(times.size, 1)
    }
    assert.equal(times.size, 4)
    assert.equal(new Set(times.values()).size, 4)
  }
})

test('urgent recalls respect interruption risk, distance, and loss of vision even after dispatch', () => {
  const { g, commands, side, fort, wave, time, bots } = mirror()
  for (const v of side(0)) Object.assign(v, { x: 57, z: 42 })
  const core = fort(0, 4)
  const unseen = side(1)[0]
  const normal = commands(0, new Bots())
  Object.assign(unseen, toward(core, center, 6))
  g.combat.apply(unseen, unseen, 'stealth', 12)
  assert.ok(!g.view(0, true).units.some((v) => v.id === unseen.id))
  assert.deepEqual(commands(0, bots), normal)
  delete unseen.buffs.stealth
  const seen = commands(0)
  assert.equal(seen.filter(recall).length, 1)
  const hit = side(0)[seen.findIndex(recall)]
  hit.lastHitAt = g.world.time
  assert.equal(commands(0).filter(recall).length, 0)
  time(36)
  g.combat.apply(unseen, unseen, 'stealth', 8)
  assert.deepEqual(commands(0), commands(0, new Bots()))
  const wavelet = wave(1, toward(core, center, 4))
  wavelet.hp = 0
  time(39)
  assert.deepEqual(commands(0), commands(0, new Bots()))
})

test('only a vulnerable, escorted crystal within two basics beats a base emergency', () => {
  const { fort, side, commands, wave } = crisis(0)
  const u = side(0)[0],
    rival = fort(1, 4)
  const point = toward(rival, center, 3)
  Object.assign(u, point)
  rival.hp = 20
  const racing = () => commands(0)[0].action?.target === rival.id
  assert.ok(!racing())
  const escort = wave(0, point)
  assert.ok(!racing())
  for (let i = 1; i <= 3; i++) fort(1, i).hp = 0
  assert.ok(racing())
  rival.hp = rival.stats.hp * 0.08
  assert.ok(!racing())
  rival.hp = 20
  escort.hp = 0
  assert.ok(!racing())
})

test('same clash Frog under high-ground pressure can trade with a wave or hurry home, including mirror opponents', () => {
  function response(seed: number, team: Team) {
    const { bots, f, fort, side, wave, commands, time } = mirror(seed)
    const inner = fort(enemy(team), 2, 'clash'),
      high = fort(team, 3, 'clash')
    fort(enemy(team), 1, 'clash').hp = 0
    for (const v of side(team)) Object.assign(v, toward(inner, center, 3))
    wave(team, pos(side(team)[0]), 'melee', 'clash')
    for (const foe of side(enemy(team)).slice(0, 2)) Object.assign(foe, toward(high, center, 3))
    const style = bots.style(f, side(team)[0])
    commands(team)
    time(37)
    const cmd = commands(team)[0]
    return [style.archetype, recall(cmd) ? 'recall' : cmd.action?.target === inner.id ? 'trade' : 'lane']
  }
  const samples = Array.from({ length: 64 }, (_, seed) => [response(seed, 0), response(seed, 1)])
  const all = samples.flat()
  assert.ok(all.some(([style, action]) => style === 'splitter' && action === 'trade'))
  assert.ok(all.some(([style, action]) => style === 'guardian' && action === 'recall'))
  assert.ok(samples.some(([a, b]) => [a[1], b[1]].includes('trade') && [a[1], b[1]].includes('recall')))
  assert.deepEqual(samples[5][0], response(5, 0))
})

test('one siege produces distinct wave clear, peel, flank and cover positions by role', () => {
  for (const support of ['bottle', 'egg'] as const) {
    const { f, side, fort, wave, g } = mirror(8, support)
    const allies = side(0)
    const core = fort(0, 4)
    core.hp *= 0.2
    const [fighter, mage, carry, assassin, guard] = allies
    for (const v of allies) Object.assign(v, toward(core, center, 1))
    Object.assign(mage, { x: 10, z: 97 })
    const diver = side(1)[0],
      backline = side(1)[1]
    Object.assign(diver, { x: 11, z: 100 })
    Object.assign(backline, { x: 17, z: 100 })
    const cannon = wave(1, { x: 15, z: 100 })
    const styles = draftStyles(8, f.mode, allies)
    const planner = new DefenseOrders()
    const order = (u: Unit) =>
      planner.respond(
        f,
        u,
        g.arena.bases[0],
        f.units.filter((v) => v.team === 0),
        f.units.filter((v) => v.team === 1),
        styles,
      )!.defend!
    for (const u of [mage, carry]) {
      const decision = order(u)
      assert.equal(decision.target, cannon)
      assert.ok(dist(decision.goal, cannon) > 0.75 * u.stats.range)
      assert.ok(dist(decision.goal, core) < dist(cannon, core))
    }
    assert.equal(order(fighter).target, diver)
    assert.ok(dist(order(fighter).goal, diver) <= fighter.stats.range)
    const flank = order(assassin)
    assert.equal(flank.target, backline)
    assert.ok(Math.abs(dot(dir(backline, core), dir(backline, flank.goal))) < 0.4)
    const peel = order(guard)
    assert.equal(peel.target, diver)
    if (support === 'bottle') assert.deepEqual(peel.goal, toward(carry, g.arena.bases[0], 2))
    else assert.ok(dist(peel.goal, diver) <= guard.stats.range)
  }
})

test('ranged bots stay in reach while finishing a crystal and retreat again if their wave falls', () => {
  const { f, side, g, wave, fort, bots } = mirror(27)
  const u = side(0)[2],
    defender = side(1)[0],
    core = fort(1, 4)
  for (let i = 1; i <= 3; i++) fort(1, i).hp = 0
  Object.assign(u, toward(core, center, u.stats.range + core.r - 0.1))
  Object.assign(defender, toward(u, core, 2.5))
  const cover = wave(0, toward(core, center, 5))
  const think = () => bots.think(f, g.arena, u, 'hard')
  const attack = think()
  assert.equal(attack.action?.target, core.id)
  if (attack.go) assert.ok(dist(attack.go, core) <= u.stats.range + core.r)
  core.hp = 10
  assert.deepEqual(think().move, { x: 0, z: 0 })
  cover.hp = 0
  const back = think()
  assert.notEqual(back.action?.target, core.id)
  assert.ok(back.go && dist(back.go, core) > dist(u, core))
})
