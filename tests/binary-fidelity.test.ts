import assert from 'node:assert/strict'
import test from 'node:test'
import { Snapshots } from '../server/snapshots.ts'
import { decodeReply, encodeReply, expand } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { dist } from '../src/sim/math.ts'
import type { Frame, Unit } from '../src/sim/types.ts'
import { settle, unit, waveUnit } from '../src/sim/units.ts'

function duel() {
  const g = new Game({
    mode: 'duel',
    players: [
      { team: 0, lane: 'mid', hero: 'little', spell: 'flash', name: 'Blue' },
      { team: 1, lane: 'mid', hero: 'soy', spell: 'flash', name: 'Red' },
    ],
  })
  const [hero, rival] = g.world.roster
  hero.x = 29
  rival.x = 35
  return { g, hero, rival }
}

// Apply the same packet to a continuous receiver and one joining on the previous tick.
function stream(g: Game) {
  const mirror = new Snapshots()
  mirror.update(g.view(0))
  function rebase() {
    const bytes = encodeReply({ type: 'frame', frame: mirror.current!, id: g.players[0], ack: 0 })
    assert(bytes instanceof Uint8Array)
    const reply = decodeReply(bytes)
    assert(reply.type === 'frame')
    assert.deepStrictEqual(reply.frame, mirror.current)
    return reply.frame
  }
  let frame = rebase()
  let fresh: Frame | undefined
  return (beforeCapture?: () => void) => {
    g.step()
    beforeCapture?.()
    const view = g.view(0)
    const bytes = encodeReply({ type: 'delta', delta: mirror.update(view), ack: 0 })
    assert(bytes instanceof Uint8Array)
    const reply = decodeReply(bytes)
    assert(reply.type === 'delta')
    const { delta } = reply
    frame = expand(frame, delta)
    assert.deepStrictEqual(frame, mirror.current)
    if (fresh) assert.deepStrictEqual(expand(fresh, delta), mirror.current)
    fresh = rebase()
    assert.equal(frame.tick, view.tick)
    assert.equal(frame.time, view.time)
    return { frame, delta, view }
  }
}

function visible(frame: Frame, u: Unit) {
  const row = frame.units.find((row) => row.id === u.id)
  assert(row, `missing ${u.kind} ${u.id} at tick ${frame.tick}`)
  return row
}

test('cooldowns count down locally and Little resets both running skill deadlines immediately', () => {
  const { g, hero } = duel()
  const tower = g.world.units.find((u) => u.team === 0 && u.kind === 'tower')!
  tower.attackCd = 0.4
  hero.cd = [0.8, 0.95, 0]
  hero.attackCd = 0.35
  hero.spellCd = 0.45
  hero.healCd = 0.5
  hero.activeCd = 0.55
  const step = stream(g)
  const timers = ['attackCd', 'spellCd', 'healCd', 'activeCd'] as const
  const checkTimer = (actual: number, expected: number) =>
    assert(Math.abs(actual - expected) < 1e-9, `expected ${expected}s remaining, received ${actual}s`)
  for (let tick = 1; tick <= 14; tick++) {
    const reset = tick === 4
    const { frame, delta } = step(reset ? () => g.input(hero.id, { action: { type: 'skill', slot: 2 } }) : undefined)
    const row = visible(frame, hero)
    hero.cd.forEach((remaining, i) => checkTimer(row.cd[i], remaining))
    for (const key of timers) checkTimer(row[key], hero[key])
    checkTimer(visible(frame, tower).attackCd, tower.attackCd)
    assert.deepStrictEqual(delta.units.added, [])
    for (const change of delta.units.updated) {
      for (const key of timers) assert(!(key in change), `${key} repeated on tick ${tick}`)
      if (!reset) assert(!('cd' in change))
    }
    if (reset) {
      assert.deepStrictEqual(row.cd.slice(0, 2), [0, 0])
      assert(row.cd[2] > 0 && hero.mp < hero.stats.mp)
      assert.equal(row.mp, hero.mp)
    }
  }
})

test('signals and stickers arrive once and expire locally on their different clocks', () => {
  const { g, hero } = duel()
  const step = stream(g)
  const idle = step().delta
  const sent = step(() => {
    g.input(hero.id, { signal: { id: 'nice' } })
    g.input(hero.id, { sticker: 'grin' })
  })
  assert.deepStrictEqual(
    sent.delta.events.map((e) => e.type),
    ['signal', 'sticker'],
  )
  assert.deepStrictEqual(sent.frame.events, sent.view.events)
  let previous = sent.frame
  for (let age = 1; age <= 52; age++) {
    const { frame, delta, view } = step()
    assert.deepStrictEqual(delta.events, [])
    assert.deepStrictEqual(frame.events, view.events)
    // Even an otherwise idle packet must retire the right IDs without a removal list.
    const clock = { ...idle, base: previous.tick, tick: frame.tick, time: frame.time }
    assert.deepStrictEqual(expand(previous, clock).events, view.events)
    if (age === 48)
      assert.deepStrictEqual(
        frame.events.map((e) => e.type),
        ['sticker'],
      )
    previous = frame
  }
  assert.deepStrictEqual(previous.events, [])
})

test('a ranged attack sends one shot, advances without flight patches and disappears on impact', () => {
  const { g, hero, rival } = duel()
  const step = stream(g)
  const idle = step().delta.shots
  g.input(hero.id, { action: { type: 'attack', target: rival.id } })
  const spawn = step()
  assert.notDeepStrictEqual(spawn.delta.shots, idle)
  assert.equal(spawn.frame.shots.length, 1)
  const [shot] = spawn.frame.shots
  assert.equal(shot.target, rival.id)
  assert.equal(dist(shot, hero), 0)
  let flight = 0
  while (g.world.shots.length) {
    assert(flight < 10, 'shot never landed')
    const { frame, delta, view } = step()
    assert.equal(frame.shots.length, view.shots.length)
    if (view.shots.length) {
      assert.deepStrictEqual(delta.shots, idle)
      assert.equal(frame.shots[0].id, shot.id)
      assert(dist(frame.shots[0], view.shots[0]) <= 0.01)
      assert.equal(frame.roster[1].hp, rival.stats.hp)
      flight++
    } else {
      assert(rival.hp < rival.stats.hp)
      assert.equal(frame.roster[1].hp, rival.hp)
      assert(frame.events.some((e) => e.type === 'hit' && e.target === rival.id))
    }
  }
  assert(flight >= 3)
})

function checkEconomy(actual: Unit, live: Unit) {
  assert.equal(actual.gold, live.gold)
  assert.equal(actual.score.earned, live.score.earned)
  assert.equal(actual.xp, live.xp)
  assert.equal(actual.level, live.level)
}

test('passive regeneration stays within 0.3 HP and MP while income and purchases stay exact', () => {
  const { g, hero } = duel()
  hero.hp -= 80
  hero.mp -= 60
  const { hp, mp, gold: startingGold, xp } = hero
  const step = stream(g)
  let corrections = 0
  for (let i = 0; i < 40; i++) {
    const { frame, delta } = step()
    const row = visible(frame, hero)
    for (const key of ['hp', 'mp'] as const)
      assert(Math.abs(row[key] - hero[key]) <= 0.3 + 1e-9, `${key} drift on tick ${frame.tick}`)
    checkEconomy(row, hero)
    if (delta.units.updated.some((p) => p.id === hero.id && ('hp' in p || 'mp' in p))) corrections++
  }
  assert(hero.hp > hp && hero.mp > mp && hero.gold > startingGold && hero.xp > xp)
  assert(corrections < 10, 'passive resources should rarely need a patch')
  const gold = hero.gold
  const earned = hero.score.earned
  const { frame } = step(() => g.input(hero.id, { action: { type: 'buy', item: 'knife' } }))
  const row = visible(frame, hero)
  assert.deepStrictEqual(row.items, ['knife'])
  assert(row.gold < gold)
  assert.equal(row.score.earned, earned)
  checkEconomy(row, hero)
})

test('damage and healing override passive health on the same tick', () => {
  const { g, hero, rival } = duel()
  const step = stream(g)
  const hit = step(() => g.combat.damage(rival, hero, 73, { type: 'true', tag: 'execute' }))
  assert.equal(hit.frame.roster[0].hp, hero.stats.hp - 73)
  assert.equal(hit.frame.roster[0].score.taken, 73)
  assert.equal(hit.frame.roster[1].score.damage, 73)
  const heal = step(() => g.combat.heal(hero, hero, 37))
  assert.equal(heal.frame.roster[0].hp, hero.stats.hp - 36)
  assert.equal(heal.frame.roster[0].score.healed, 37)
})

test('the scoreboard credits a kill, assist and last hit with their gold and XP on the award tick', () => {
  const g = new Game({
    mode: 'classic',
    players: [
      { team: 0, lane: 'mid', hero: 'little', spell: 'flash', name: 'Blue' },
      { team: 0, lane: 'farm', hero: 'rabbit', spell: 'flash', name: 'Helper' },
      { team: 1, lane: 'mid', hero: 'soy', spell: 'flash', name: 'Red' },
    ],
  })
  for (const id of g.players) g.setBot(id, false)
  const [killer, helper, rival] = g.world.roster
  Object.assign(killer, { x: 54, z: 56 })
  Object.assign(helper, { x: 54, z: 58 })
  Object.assign(rival, { x: 58, z: 56 })
  const guard = unit(g.uid(), 'melee', 1, { x: 58, z: 58 })
  settle(guard, g.world)
  g.add(guard)
  const step = stream(g)
  const strike = (by: Unit, target: Unit, amount = target.hp) =>
    g.combat.damage(by, target, amount, { type: 'true', tag: 'execute' })
  step(() => strike(helper, rival, 10))
  const kill = step(() => strike(killer, rival))
  assert.deepStrictEqual(kill.frame.kills, [1, 0])
  assert.equal(kill.frame.roster[0].score.kills, 1)
  assert.equal(kill.frame.roster[1].score.assists, 1)
  assert.equal(kill.frame.roster[2].score.deaths, 1)
  for (const u of [killer, helper]) checkEconomy(visible(kill.frame, u), u)
  const cs = step(() => strike(killer, guard))
  assert.equal(cs.frame.roster[0].score.lastHits, 1)
  for (const u of [killer, helper]) {
    const row = visible(cs.frame, u)
    assert.deepStrictEqual(row.score, u.score)
    checkEconomy(row, u)
  }
})

test('turns, stops and wave waypoints keep heroes within 0.03 m and minions within 0.15 m', () => {
  const { g, hero, rival } = duel()
  rival.x = rival.spawn.x
  g.world.tick = 79
  g.world.time = g.world.tick / 20
  const step = stream(g)
  for (let i = 0; i < 40; i++) {
    if (i === 0) g.input(hero.id, { move: { x: 0.8, z: 0.6 } })
    if (i === 12) g.input(hero.id, { move: { x: -0.8, z: 0.6 } })
    if (i === 26) g.input(hero.id, { action: { type: 'stop' } })
    const { view, frame } = step()
    assert.equal(visible(frame, hero).moving, i < 26)
    assert(view.units.some((u) => waveUnit(u) && u.moving))
    for (const u of view.units) {
      if (u.kind !== 'hero' && !waveUnit(u)) continue
      const error = dist(visible(frame, u), u)
      assert(error <= (u.kind === 'hero' ? 0.03 : 0.15), `${u.kind} ${u.id} drifted ${error} m on tick ${frame.tick}`)
    }
  }
})
