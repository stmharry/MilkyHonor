import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeReply } from '../src/net/protocol.ts'
import { Tape } from '../server/tape.ts'
import { boosted, income } from '../src/sim/boost.ts'
import { Game, LocalSession } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { dir, dist, pos } from '../src/sim/math.ts'
import { moveSpeed } from '../src/sim/motion.ts'
import { award, refresh, unit } from '../src/sim/units.ts'
import { OnlineSession } from '../src/net/session.ts'
import type { Options, PickConfig } from '../src/sim/types.ts'

const blue: PickConfig = { name: 'B', hero: 'frog', spell: 'flash', lane: 'mid', team: 0 }
const red: PickConfig = { name: 'R', hero: 'mouse', spell: 'flash', lane: 'mid', team: 1 }
const match: Options = { mode: 'duel', players: [blue, red] }
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, a + ' vs ' + b)

test('one local player only, unchanged max health, no inherited flags, bot takeover and return', () => {
  const local = new LocalSession({ ...match, mode: 'classic' })
  const game = local.game
  const [a, b, bot] = game.world.roster
  const before = structuredClone(game.world)
  local.setBoost(true)
  assert.deepEqual(game.world, before)
  assert.equal(boosted(a), true)
  assert.equal(boosted({ ...a }), false)
  assert.equal(boosted(new Game(match).world.roster[0]), false)
  assert.equal(boosted(b), false)
  game.setBot(bot.id, false)
  game.setBoost(bot.id, true)
  assert.equal(boosted(bot), false)
  game.setBot(bot.id, true)
  const hp = a.stats.hp
  refresh(a)
  assert.equal(a.stats.hp, hp)
  assert.equal(a.hp, hp)
  game.setBot(a.id, true)
  assert.equal(boosted(a), false)
  assert.equal(game.combat.damage(a, b, 100, { type: 'true' }), 100)
  const balance = a.gold
  award(a, 17)
  assert.equal(a.gold, balance + 17)
  game.setBot(a.id, false)
  assert.equal(boosted(a), true)
  local.setBoost(false)
  assert.equal(boosted(a), false)
  local.dispose()
  local.setBoost(true)
  assert.equal(boosted(a), false)
})

test('authority applies outgoing and incoming adjustments exactly once before shields, after resistances', () => {
  for (const type of ['physical', 'magic', 'true'] as const) {
    const game = new Game(match)
    const [a, b] = game.world.roster
    for (const u of [a, b]) u.stats.armor = u.stats.mr = type === 'true' ? 324 : 100
    const raw = type === 'true' ? 100 : 200
    game.setBoost(a.id, true)
    assert.equal(game.combat.damage(a, b, raw, { type }), 118)
    a.shield = 35
    const hp = a.hp
    assert.equal(game.combat.damage(b, a, raw, { type }), 85)
    assert.equal(a.hp, hp - 50)
    assert.equal(a.shield, 0)
    assert.equal(b.score.taken, 118)
    assert.equal(a.score.taken, 85)
    const clone = unit(game.uid(), 'clone', a.team, a)
    clone.owner = a.id
    assert.equal(game.combat.damage(clone, b, 100, { type: 'true' }), 100)
    game.setBoost(b.id, true)
    assert.equal(game.combat.damage(a, b, 300, { type: 'true' }), Math.round(300 * 1.18 * 0.85))
    game.setBoost(a.id, false)
    game.setBoost(b.id, false)
    assert.equal(game.combat.damage(a, b, raw, { type }), 100)
  }
})

test('boost pins 30 private Haste at cast time alongside equipment, runes and Blue', () => {
  for (const slot of [0, 1, 2] as const) {
    const g = new Game(match)
    const [a] = g.world.roster
    a.items = ['heart', 'timer']
    a.runes = ['haste']
    refresh(a)
    assert.equal(a.stats.haste, 30 + 8 + 8)
    g.setBoost(a.id, true)
    g.combat.apply(a, a, 'blue', 20, 25)
    assert.equal(a.stats.haste, 46 + 25)
    assert(g.combat.cast(a, { type: 'skill', slot }))
    const expected = heroes.frog.skills[slot].cd / (1 + (71 + 30) / 100) - (slot === 2 ? 0 : 0.4)
    near(a.cd[slot], expected)
    assert.equal(a.stats.haste, 71)
    assert.equal(a.spellCd, 0)
    g.setBoost(a.id, false)
    near(a.cd[slot], expected)
    assert.equal(a.stats.haste, 71)
  }
})

test('With Haste converts private points for movement and prediction without changing either public sheet', () => {
  const g = new Game({ ...match, mode: 'aram' })
  const [u] = g.world.roster
  u.hats = 5
  u.augments = ['micro', 'withHaste', 'breadQ']
  refresh(u, true)
  const before = structuredClone(u.stats)
  const speed = moveSpeed(u, g.world.time)
  g.setBoost(u.id, true)
  const expected = (speed + 0.005 * 30 * (1 + 0.2 + 5 * 0.012)) * 1.08
  near(moveSpeed(u, g.world.time), expected)
  const snapshot = g.view(0).roster[0]
  near(moveSpeed(snapshot, g.world.time, true), expected)
  near(moveSpeed(snapshot, g.world.time), speed)
  refresh(u)
  assert.deepEqual(u.stats, before)
  assert.deepEqual(g.view(1).roster[0].stats, before)
})

test('income stays integral and the same awards cross every level at the same time', () => {
  const base = new Game(match).world.roster[0]
  const game = new Game(match)
  const hero = game.world.roster[0]
  game.setBoost(hero.id, true)
  for (let i = 0; i < 32; i++) {
    for (const n of [7, 15, 85, 155, 2.5]) {
      const gold = hero.gold
      const earned = hero.score.earned
      income(hero, n)
      income(base, n)
      assert.equal(hero.gold - gold, Math.round(n * 1.25))
      award(hero, n, 65)
      award(base, n, 65)
      assert.equal(hero.score.earned - earned, 2 * Math.round(n * 1.25))
      for (const u of [hero, base]) assert(Number.isInteger(u.gold) && Number.isInteger(u.score.earned))
      assert.deepEqual([hero.level, hero.xp], [base.level, base.xp])
    }
  }
  assert.equal(hero.level, 15)
})

test('passive, last hit, camp, tower, kill, assist and dividend awards round per payment without changing XP', () => {
  function play(on: boolean) {
    const g = new Game({
      mode: 'classic',
      players: [
        { ...blue, hero: 'mouse' },
        { ...blue, name: 'Ally', lane: 'clash' },
        { ...red, hero: 'fish' },
      ],
    })
    const [a, ally, foe] = g.world.roster
    g.setBoost(a.id, on)
    const gains: number[] = []
    function collect(action: () => void) {
      const gold = a.gold
      const earned = a.score.earned
      action()
      assert(a.gold > gold)
      gains.push(a.gold - gold)
      assert.equal(a.score.earned - earned, a.gold - gold)
    }
    assert.equal(a.gold, 400)
    collect(() => {
      for (let i = 0; i < 20; i++) g.step()
    })
    collect(() => g.down(unit(g.uid(), 'melee', 1, a), a))
    collect(() => g.down(unit(g.uid(), 'boar', 2, a), a))
    collect(() => g.down(unit(g.uid(), 'tower', 1, a), a))
    collect(() => g.down(foe, a))
    const other = g.world.roster.find((u) => u.team === 1 && u !== foe)!
    other.state['from' + a.id] = g.world.time + 1
    collect(() => g.down(other, ally))
    return { gains, ally: ally.gold, xp: a.xp, level: a.level }
  }
  const base = play(false)
  assert.equal(base.gains.at(-2), 265 + 45)
  assert.equal(base.gains.at(-1), 85 + 25)
  // The mouse dividend and the kill/assist bounty are separate awards.
  const expected = base.gains.slice(0, -2).map((x) => Math.round(1.25 * x))
  expected.push(Math.round(265 * 1.25) + Math.round(45 * 1.25), Math.round(85 * 1.25) + Math.round(25 * 1.25))
  assert.deepEqual(play(true), { ...base, gains: expected })
})

test('visible, fogged and full TV frames contain no marker in the hero, side data or deltas', () => {
  const g = new Game(match)
  const [a, b] = g.world.roster
  for (const visible of [false, true]) {
    if (visible) Object.assign(b, pos(a))
    const opponent = JSON.stringify(g.view(1))
    const world = JSON.stringify(g.world)
    g.setBoost(a.id, true)
    assert.equal(JSON.stringify(g.view(1)), opponent)
    assert.equal(JSON.stringify(g.world), world)
    assert(!g.view(1).roster.some(boosted))
    assert(!g.view(0).roster.some(boosted))
    const tape = new Tape()
    tape.capture(g.world, 0)
    for (const tick of [0, 2]) {
      if (tick) {
        g.step()
        g.step()
        tape.capture(g.world, 100)
      }
      const entry = tape.at(0, 100)!
      assert(!entry.frame.roster.some(boosted))
      const packet = tape.packet('1245', entry, tick ? entry.delta.base : -1)
      assert.doesNotMatch(JSON.stringify(decodeReply(packet)), /boost|is-armed/i)
    }
    g.setBoost(a.id, false)
  }
})

test('local prediction and the simulation agree with speed changes, slows and ranged follow-through', () => {
  const g = new Game(match)
  const [a, b] = g.world.roster
  const send: boolean[] = []
  const online = new OnlineSession(
    a.id,
    structuredClone(g.view(0)),
    (cmd) => g.input(a.id, cmd),
    () => {},
    0,
    (on) => {
      send.push(on)
      g.setBoost(a.id, on)
    },
  )
  const velocity = dir(a, b)
  online.input({ move: velocity })
  for (const on of [true, false, true]) {
    online.setBoost(on)
    const start = pos(a)
    g.step()
    online.advance(0.05)
    near(dist(start, a), a.stats.speed * (on ? 1.08 : 1) * 0.05)
    near(dist(a, online.frame.roster[0]), 0)
  }
  online.resume()
  assert.deepEqual(send, [true, false, true, true])
  g.combat.apply(a, b, 'slow', 2, 0.35)
  b.lastAttackAt = g.world.time
  const normal = moveSpeed(b, g.world.time)
  g.setBoost(b.id, true)
  near(moveSpeed(b, g.world.time), normal * 1.08)
  online.dispose()
})
