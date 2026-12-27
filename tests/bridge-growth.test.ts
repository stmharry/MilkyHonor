import test from 'node:test'
import assert from 'node:assert/strict'
import { Snapshots } from '../server/snapshots.ts'
import { Tape } from '../server/tape.ts'
import { validate } from '../server/validation.ts'
import { expand, VERSION } from '../src/net/protocol.ts'
import { checkUnit } from '../src/net/wire.ts'
import { planAction } from '../src/net/plan-action.ts'
import {
  augments,
  augmentIds,
  deal,
  pendingHands,
  stages,
  stature,
  type Augment,
} from '../src/sim/augments.ts'
import { preferred } from '../src/sim/bridge.ts'
import { botBuild, botPurchase } from '../src/sim/bots/equipment.ts'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { quickBuy, quote, recommended } from '../src/sim/items.ts'
import { updateAuras } from '../src/sim/items/modifiers.ts'
import { award, refresh } from '../src/sim/units.ts'
import type { Mode, PickConfig, Unit } from '../src/sim/types.ts'

const pick: PickConfig = { team: 0, lane: 'mid', name: 'One', hero: 'frog', spell: 'flash' }
function match(mode: Mode = 'aram', seed = 808) {
  const g = new Game({ mode, seed, players: [pick, { ...pick, name: 'Two', team: 1, hero: 'cat' }] })
  const [u, v] = g.world.roster
  const ally = g.world.roster.find((t) => t.team === 0 && t !== u)!
  return { g, u, v, ally }
}
const drink = { type: 'buy', item: 'cappa' } as const
const give = (u: Unit, ...ids: Augment[]) => {
  u.augments = ids
  delete u.offer
  refresh(u, true)
}
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' ≠ ' + b)
const tick = (g: Game, n = 1) => {
  for (let i = 0; i < n; i++) g.step()
}

test('seeded seat decks cover the catalogue with four tiered hands, no repeats or conflicting body sizes', () => {
  assert(augmentIds.length >= 20)
  const seen = new Set<Augment>()
  for (let seed = 1; seed <= 90; seed++)
    for (let seat = 1; seat <= 10; seat++) {
      const shown = new Set<Augment>()
      for (let round = 0; round < 4; round++) {
        const hand = deal(seed, seat, round)
        assert.deepEqual(hand, deal(seed, seat, round))
        assert.equal(hand.level, [3, 7, 11, 15][round])
        assert.equal(hand.until, 0)
        assert.equal(hand.choices.length, 3)
        for (const id of hand.choices) {
          assert.equal(augments[id].rank, stages[round].rank)
          assert(!shown.has(id))
          assert(!(id === 'colossus' && shown.has('micro')) && !(id === 'micro' && shown.has('colossus')))
          seen.add(id)
        }
        hand.choices.forEach((id) => shown.add(id))
      }
    }
  assert.equal(seen.size, augmentIds.length)
  for (const id of seen)
    for (const words of [augments[id].name, augments[id].desc]) {
      assert.equal(words.length, 3)
      assert(words.every((name) => name.trim().length > 0))
    }
})

test('four queued hands wait for separate valid picks and stay private from rivals and TV', () => {
  const { g, u } = match()
  assert.equal(u.level, 3)
  assert.equal(u.offer?.level, 3)
  assert.equal(pendingHands(u), 1)
  const tape = new Tape()
  const rival = () => g.view(1).roster.find((t) => t.id === u.id)!
  assert(!rival().offer)
  assert.equal(g.view(0).roster[0].offer?.level, 3)
  award(u, 0, 20000)
  assert.equal(u.level, 15)
  for (const [round, stage] of stages.entries()) {
    const before: NonNullable<Unit['offer']> = u.offer!
    assert.equal(before.level, stage.level)
    assert.equal(before.until, 0)
    assert.equal(pendingHands(u), 4 - round)
    tick(g, 20 * 18)
    assert.equal(u.offer, before)
    assert.equal(u.augments?.length, round)
    const opponentView = rival()
    assert.equal(pendingHands(opponentView), 0)
    assert(!opponentView.offer)
    tape.capture(g.world, g.world.time * 1000)
    const tv = tape.last!.frame
    assert([...tv.units, ...tv.roster].every((t) => !t.offer))
    g.input(u.id, { action: { type: 'augment', level: stage.level - 4, slot: 1 } })
    g.input(u.id, { action: { type: 'augment', level: stage.level, slot: 4 as 1 } })
    assert.equal(u.offer, before)
    const a = { type: 'augment', level: stage.level, slot: 1 } as const
    g.input(u.id, { action: a })
    g.input(u.id, { action: a })
    assert.equal(u.augments?.[round], before.choices[1])
    assert.equal(rival().augments?.length, round + 1)
    assert.equal(u.offer, undefined)
    assert.equal(pendingHands(u), 0)
    g.step()
    assert.equal(u.augments?.length, round + 1)
  }
  assert.equal(u.offer, undefined)
})

test('reconnecting cancels a takeover without changing the hand or the next manual choice', () => {
  const { g, u, v, ally } = match()
  const hand = u.offer!
  const original = structuredClone(hand)
  assert.equal(ally.offer?.until, 1)
  g.setBot(u.id, true)
  assert.equal(hand.until, 1)
  tick(g, 19)
  assert.equal(ally.augments?.length, 0)
  assert.equal(u.offer, hand)
  g.setBot(u.id, false)
  assert.equal(hand.until, 0)
  g.step()
  assert.equal(ally.augments?.length, 1)
  tick(g, 20 * 30)
  assert.equal(u.offer, hand)
  assert.deepEqual(hand, original)
  assert.deepEqual(u.augments, [])
  u.x = v.x
  u.z = v.z
  const visible = g.view(1).units.find((t) => t.id === u.id)
  assert(visible && !visible.offer)
  g.input(u.id, { action: { type: 'augment', level: 3, slot: 2 } })
  assert.deepEqual(u.augments, [original.choices[2]])
})

test('a takeover gets a full second on an old hand, chooses by role and leaves human shopping alone', () => {
  const { g, u, v } = match()
  award(u, 0, 20000)
  tick(g, 20 * 30)
  const hand = u.offer!
  const expected = hand.choices[preferred(u, heroes[u.hero!].role)]
  g.down(u, v)
  u.gold = 10000
  g.setBot(u.id, true)
  assert.equal(hand.until, g.world.time + 1)
  tick(g, 19)
  g.setBot(u.id, true)
  g.input(u.id, { action: { type: 'augment', level: 3, slot: 1 } })
  assert.equal(u.offer, hand)
  g.step()
  assert.deepEqual(u.augments, [expected])
  const current = () => u.offer
  assert.equal(current(), undefined)
  assert.deepEqual(u.items, [])
  assert.equal(u.hats, 0)
  g.step()
  const next = current()!
  assert.equal(next.level, 7)
  assert.equal(next.until, g.world.time + 1)
  g.setBot(u.id, false)
  tick(g, 40)
  assert.equal(next.until, 0)
  assert.equal(current(), next)
  assert.equal(pendingHands(u), 3)
  g.input(u.id, { action: { type: 'augment', level: 7, slot: 0 } })
  assert.deepEqual(u.augments, [expected, next.choices[0]])
  assert.equal(u.hp, 0)
  g.step()
  const third = current()!
  assert.equal(third.level, 11)
  assert.equal(third.until, 0)
  tick(g, 20 * 20)
  assert(u.hp > 0)
  assert.equal(current(), third)
  assert.equal(pendingHands(u), 2)
})

test('a disconnected seat takes a fresh second for each queued hand', () => {
  const { g, u } = match()
  award(u, 0, 20000)
  g.setBot(u.id, true)
  for (const [round, stage] of stages.entries()) {
    const hand: NonNullable<Unit['offer']> = u.offer!
    assert.equal(hand.level, stage.level)
    assert.equal(hand.until, g.world.time + 1)
    tick(g, 19)
    assert.equal(u.offer, hand)
    g.step()
    assert.equal(u.offer, undefined)
    assert.equal(u.augments?.length, round + 1)
    assert(hand.choices.includes(u.augments![round]))
    g.step()
  }
  assert.equal(u.offer, undefined)
})

test('existing hats give Hatter priority even off role', () => {
  const { u } = match()
  u.offer = { level: 15, choices: ['blood', 'hatter', 'comet'], until: 0 }
  u.hats = 4
  assert.equal(preferred(u, 'assassin'), 1)
})

test('ARAM bots plan for sustain against front lines and only value Overheal when vamp is in reach', () => {
  const { u } = match()
  const frontline: PickConfig[] = [
    { ...pick, hero: 'egg', team: 1 },
    { ...pick, hero: 'frog', team: 1 },
  ]
  const solo = botBuild(pick, 'aram', [pick, ...frontline])
  assert.equal(solo[1], 'leechplate')
  const healed = botBuild(pick, 'aram', [pick, ...frontline, { ...pick, hero: 'bottle' }])
  assert.deepEqual(healed, recommended('frog', 'aram'))
  u.offer = { level: 7, choices: ['barrier', 'chain', 'surge'], until: 999 }
  u.build = healed
  assert.equal(preferred(u, 'fighter'), 1)
  u.build = solo
  assert.equal(preferred(u, 'fighter'), 0)
  u.build = healed
  u.items.push('refill')
  refresh(u)
  assert.equal(preferred(u, 'fighter'), 0)
})

test('Cappa pays the fixed price in all six slots, obeys the base latch and retains unlimited bonuses', () => {
  const { g, u } = match()
  u.items = [...recommended('frog', 'aram')]
  refresh(u, true)
  const base = { ...u.stats }
  const held = [...u.items]
  const buy = () => g.input(u.id, { action: drink })
  u.gold = 499
  assert(!quote(u, 'cappa', true).ok)
  buy()
  assert.equal(u.hats, 0)
  u.gold = 25000
  assert.deepEqual(quickBuy(u, true), ['cappa'])
  assert.deepEqual(botPurchase(u, true), drink)
  assert(planAction(g.view(0), u, drink, 1)?.event.tag === 'cappa')
  assert.equal(u.hats, 0)
  u.hp /= 2
  for (let i = 0; i < 50; i++) buy()
  assert.deepEqual(u.items, held)
  assert.equal(u.gold, 0)
  assert.equal(u.hats, 50)
  near(u.stats.hp, base.hp + 3750)
  near(u.hp, u.stats.hp / 2)
  near(u.stats.speed, base.speed * 1.36)
  near(u.stats.ad, base.ad + 400)
  near(u.stats.ap, base.ap + 600)
  u.gold = 500
  u.state.aramLeftBase = 1
  buy()
  assert.equal(u.gold, 500)
  u.hp = 0
  u.deadUntil = 0.05
  buy()
  assert.equal(u.hp, 0)
  tick(g)
  assert.equal(u.hats, 51)
  assert.equal(u.hp, u.stats.hp)
  assert.equal(u.state.aramLeftBase, undefined)
  assert.equal(u.gold, 0)
})

test('Duel and Classic never start with growth state or accept bridge purchases and choices', () => {
  for (const mode of ['classic', 'duel'] as const) {
    const { g, u } = match(mode)
    assert.equal(u.level, 1)
    u.gold = 2000
    const before = structuredClone(u)
    g.input(u.id, { action: drink })
    g.input(u.id, { action: { type: 'augment', level: 3, slot: 0 } })
    assert.deepEqual(u, before)
    assert(!quote(u, 'cappa').ok)
    assert(!planAction(g.view(0), u, drink, 1))
    for (const v of g.world.roster) for (const key of ['augments', 'offer', 'hats']) assert(!(key in v))
  }
})

test('only declared levels and a slot enter the protocol. A delta replaces a chosen hand without mutating the old frame', () => {
  const ok = (action: unknown) =>
    validate({ type: 'input', v: VERSION, seq: 1, input: { action } }, new Set())
  const a = { type: 'augment', level: 3, slot: 0 } as const
  assert(ok(a) && ok(drink))
  for (const bad of [
    { ...a, slot: -1 },
    { ...a, slot: 1.5 },
    { ...a, slot: 3 },
    { ...a, slot: '2' },
    { ...a, level: 4 },
    { ...a, choices: [] },
    { ...a, item: 'goose' },
    { ...drink, cost: 0 },
  ])
    assert(!ok(bad))
  const { g, u } = match()
  const feed = new Snapshots()
  feed.update(g.view(0))
  const f = feed.current!
  assert.equal(f.roster[0].hats, 0)
  assert.equal(f.roster[0].offer?.until, 0)
  assert.doesNotThrow(() => checkUnit(JSON.parse(JSON.stringify(f.roster[0]))))
  for (const until of [-1, Infinity, NaN])
    assert.throws(() => checkUnit({ ...f.roster[0], offer: { ...f.roster[0].offer!, until } }))
  g.input(u.id, { action: a })
  g.input(u.id, { action: drink })
  tick(g)
  const next = expand(f, JSON.parse(JSON.stringify(feed.update(g.view(0)))))
  const p = next.roster[0]
  assert.equal(p.hats, 1)
  assert.deepEqual(p.augments, u.augments)
  assert(!p.offer && f.roster[0].offer)
  assert.equal(f.roster[0].hats, 0)
  assert.throws(() => checkUnit({ ...p, hats: -1 }))
  assert.throws(() => checkUnit({ ...p, augments: ['__proto__' as Augment] }))
  assert.throws(() =>
    checkUnit({ ...p, offer: { level: 7, choices: ['chain', 'chain', 'surge'], until: 15 } }),
  )
})

test('Golden Goose, Cheer, Drift, Fountain and Shredder apply once, including aura exit and real kill bounty', () => {
  const { g, u, v, ally } = match()
  const base = u.gold,
    mp = u.stats.mp,
    speed = u.stats.speed
  u.offer = { level: 3, choices: ['goose', 'cheer', 'frost'], until: 0 }
  g.input(u.id, { action: { type: 'augment', level: 3, slot: 0 } })
  assert.equal(u.gold, base + 500)
  tick(g, 20)
  assert.equal(u.gold, base + 500 + Math.round(16 * 1.45))
  g.combat.damage(u, v, 99999, { type: 'true' })
  assert.equal(u.gold, base + 500 + 23 + Math.round(265 * 1.45))
  give(u, 'cheer', 'drift', 'fountain', 'shredder')
  assert.equal(u.stats.mp, mp + 400)
  near(u.stats.speed, speed * 1.15)
  near(u.stats.tenacity, 0.2)
  assert.equal(u.stats.penetration, 30)
  assert.equal(u.stats.magicPen, 30)
  u.mp = 0
  tick(g)
  near(u.mp, 0.05 * (5.5 + 0.05 * u.stats.mp))
  give(ally, 'cheer')
  updateAuras(g.world.roster)
  near(u.stats.speed, speed * 1.23)
  delete u.buffs.cheer
  give(u, 'drift')
  ally.x += 20
  updateAuras(g.world.roster)
  near(u.stats.speed, speed * 1.15)
})

test('colossus and micro change stature without changing collision. Haste and deterministic refunds apply to the intended slots', () => {
  const { g, u, v } = match()
  const { hp, interval, speed } = u.stats,
    radius = u.r
  give(u, 'colossus', 'tempo')
  near(stature(u), 1.35)
  near(u.stats.hp, hp * 1.32)
  near(u.stats.interval, interval / 1.55)
  near(g.combat.damage(u, v, 100, { type: 'true', basic: true }), Math.round(100 + 0.03 * u.stats.hp))
  give(u, 'micro', 'reload', 'overdrive')
  near(stature(u), 0.75)
  assert.equal(u.r, radius)
  near(u.stats.speed, speed * 1.2)
  const skills = heroes.frog.skills
  g.random = () => 0.2999
  assert(g.combat.cast(u, { type: 'skill', slot: 0 }))
  near(u.cd[0], (skills[0].cd * 0.3) / 1.35)
  u.lastCastAt = -1
  g.random = () => 0.3
  assert(g.combat.cast(u, { type: 'skill', slot: 1 }))
  near(u.cd[1], skills[1].cd / 1.35)
  const fresh = match()
  give(fresh.u, 'overdrive')
  assert(fresh.g.combat.cast(fresh.u, { type: 'skill', slot: 2 }))
  near(fresh.u.cd[2], skills[2].cd / 1.5)
  near(g.combat.damage(u, v, 100, { type: 'true', skill: true }, 2), 120)
  near(g.combat.damage(u, v, 100, { type: 'true', skill: true }, 1), 100)
})

test('thorn never recurses, frost slows once, blood stops regen, excess vamp uses its own shield layer', () => {
  const { g, u, v } = match()
  const armor = v.stats.armor,
    mr = v.stats.mr
  give(v, 'thorn', 'frost')
  give(u, 'thorn', 'blood', 'barrier')
  assert.equal(v.stats.armor, armor + 45)
  assert.equal(v.stats.mr, mr + 45)
  assert.equal(u.stats.regen, 0)
  assert.equal(u.stats.lifesteal, 0.25)
  assert.equal(u.stats.spellVamp, 0.25)
  u.x = v.x
  u.z = v.z
  g.combat.damage(u, v, 100, { type: 'true', basic: true })
  assert.equal(u.shield, 7)
  assert.equal(u.buffs.slow?.value, 0.4)
  assert.equal(g.world.events.filter((e) => e.tag === 'augment-thorn').length, 1)
  refresh(u)
  assert.equal(u.shield, 7)
  delete u.buffs.slow
  g.combat.damage(u, v, 100, { type: 'true', skill: true })
  assert.equal(u.buffs.slow, undefined)
  near(u.shield, 14)
})

test('crit spells, low HP and comet have separate damage paths. A vault shield only procs below threshold', () => {
  const { g, u, v } = match()
  const { armor, mr } = v.stats
  give(u, 'surge', 'comet', 'last')
  give(v, 'bunker')
  near(v.stats.armor, armor * 1.5)
  near(v.stats.mr, mr * 1.5)
  near(u.stats.crit, 0.3)
  g.random = () => 0.01
  const hit = () => g.combat.damage(u, v, 100, { type: 'true', skill: true })
  assert.equal(hit(), 135)
  assert(g.world.events.some((e) => e.type === 'hit' && e.crit))
  u.hp = 1
  assert.equal(hit(), 176)
  assert.equal(g.world.events.filter((e) => e.type === 'hit' && e.tag === 'augment-comet').length, 1)
  v.hp = v.stats.hp * 0.33
  hit()
  near(v.shield, v.stats.hp * 0.25)
  hit()
  near(v.shield, v.stats.hp * 0.25 - 176)
})

test('chain and phantom strike bounded secondary targets. A bomber kill can chain to an adjacent hero', () => {
  const { g, u, v } = match()
  const more = g.world.roster.filter((t) => t.team === v.team && t !== v)
  give(u, 'chain', 'phantom', 'bomber')
  for (const t of more) {
    t.x = v.x + 1
    t.z = v.z
  }
  for (let i = 0; i < 3; i++) g.combat.damage(u, v, 60, { type: 'true', basic: true })
  const hits = (tag: string) => g.world.events.filter((e) => e.type === 'hit' && e.tag === 'augment-' + tag)
  assert.equal(hits('chain').length, 3)
  assert.equal(hits('phantom')[0].amount, 45)
  more[0].hp = 1
  g.combat.damage(u, v, 99999, { type: 'true', skill: true })
  assert.equal(u.score.kills, 2)
  assert.equal(more[0].hp, 0)
  assert(hits('burst').length >= 4)
})

test('Mad Hatter doubles existing and future stacks for kills and assists. Free Refills affects real recast deadlines', () => {
  const { g, u, v, ally } = match()
  u.hats = 3
  const { ad } = u.stats
  give(u, 'hatter', 'refill')
  give(ally, 'hatter')
  assert.equal(u.stats.ad, ad + 48)
  g.combat.damage(ally, v, 10)
  u.hp = u.stats.hp * 0.4
  u.cd = [6, 10, 26]
  u.state.readyAt0 = 7
  g.combat.damage(u, v, 99999)
  assert.equal(u.hats, 4)
  assert.equal(ally.hats, 1)
  assert.equal(ally.score.assists, 1)
  assert.equal(u.stats.ad, ad + 64)
  near(u.hp / u.stats.hp, 0.55)
  assert.deepEqual(u.cd, [3, 5, 13])
  assert.equal(u.state.readyAt0, 3.5)
})
