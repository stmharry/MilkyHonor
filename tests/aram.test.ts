import test from 'node:test'
import assert from 'node:assert/strict'
import { Profile, decode, validBuild } from '../src/meta/profile.ts'
import { planAction } from '../src/net/plan-action.ts'
import { aramRoster, changeAram, dealAram } from '../src/sim/aram.ts'
import { Game } from '../src/sim/game.ts'
import { items, recommended } from '../src/sim/items.ts'
import { dist } from '../src/sim/math.ts'
import { canShop, FOUNTAIN_RADIUS, openingGate } from '../src/sim/rules.ts'
import { HERO_IDS, LANES, type PickConfig } from '../src/sim/types.ts'
import { canSiege } from '../src/sim/units.ts'

const pick: PickConfig = { team: 0, lane: 'mid', name: 'P1', hero: 'frog', spell: 'flash' }
const game = () => new Game({ mode: 'aram', seed: 87, players: [pick] })
const step = (g: Game, n = 1) => {
  for (let i = 0; i < n; ++i) g.step()
}
const near = (n: number, expected: number) => assert(Math.abs(n - expected) < 1e-6, n + ' vs ' + expected)

test('both dice for all five hands and repeated swaps preserve exactly one of every hero in each bag', () => {
  const deck = dealAram(() => 0.25)
  const intact = () =>
    assert.deepEqual(new Set([...deck.hands, ...deck.bench, ...deck.reserve]), new Set(HERO_IDS))
  intact()
  for (let slot = 0; slot < 5; slot++) {
    const initial = deck.hands[slot]
    assert(changeAram(deck, slot, initial))
    const after = structuredClone(deck)
    assert.equal(changeAram(deck, slot, initial), undefined)
    assert.equal(changeAram(deck, slot, deck.hands[slot], deck.hands[(slot + 1) % 5]), undefined)
    assert.deepEqual(deck, after)
    assert(changeAram(deck, slot, deck.hands[slot]))
    assert.equal(changeAram(deck, slot, deck.hands[slot]), undefined)
    assert.equal(changeAram(deck, slot, deck.hands[slot], initial), initial)
    assert.equal(deck.dice[slot], 0)
    intact()
  }
  assert.equal(deck.bench.length, 10)
  assert.equal(deck.reserve.length, HERO_IDS.length - deck.hands.length - deck.bench.length)
  for (let j = 0; j < 40; j++) {
    const slot = j % 5
    assert(changeAram(deck, slot, deck.hands[slot], deck.bench[j % 10]))
    intact()
  }
  const after = structuredClone(deck)
  for (const slot of [-1, 5, NaN, 0.4]) assert.equal(changeAram(deck, slot, deck.hands[0]), undefined)
  assert.deepEqual(deck, after)
})

test('the draft keeps human seats, hero-specific loadouts and difficulty scaling ahead of bot seats', () => {
  const deck = dealAram(() => 0.9)
  const decks = [deck, structuredClone(deck)] as const
  const red: PickConfig = { ...pick, team: 1, lane: LANES[3], hero: deck.hands[3], build: ['axe'] }
  const blue: PickConfig = { ...pick, lane: LANES[0], hero: deck.hands[0] }
  const players = aramRoster(decks, [red, blue])
  assert.throws(() => aramRoster(decks, [{ ...red, hero: blue.hero }]), /Stale/)
  assert.throws(() => aramRoster(decks, [red, red]), /Duplicate/)
  assert.deepEqual(players.slice(0, 2), [red, blue])
  const g = new Game({ mode: 'aram', players, difficulty: 'easy' })
  assert.equal(g.world.roster.length, 10)
  assert.deepEqual(g.world.roster[0].build, ['axe'])
  for (const [i, u] of g.world.roster.entries()) {
    assert.equal(u.hero, deck.hands[LANES.indexOf(u.lane)])
    assert.equal(u.bot, i >= 2)
    assert.equal(u.statScale?.[0], u.bot ? 0.9 : 1.1)
  }
})

test('one bridge has four brush-side shrines and two ordered turrets guarding each crystal', () => {
  const g = game()
  const w = g.world
  assert.deepEqual(Object.keys(g.arena.roads), ['mid'])
  assert.equal(g.arena.camps.length, 0)
  assert.equal(w.runes.length, 4)
  for (const side of [0, 1]) {
    const team = w.units.filter((u) => u.team === side)
    const towers = team.filter((u) => u.kind === 'tower').sort((a, b) => a.tier - b.tier)
    const crystal = team.find((u) => u.kind === 'crystal')!
    assert.equal(towers.length, 2)
    assert(canSiege(w, towers[0]) && !canSiege(w, towers[1]) && !canSiege(w, crystal))
    towers[0].hp = 0
    assert(canSiege(w, towers[1]) && !canSiege(w, crystal))
    towers[1].hp = 0
    assert(canSiege(w, crystal))
  }
})

test('the opening gate holds the first wave and accelerated income starts at spawn', () => {
  const g = game()
  const [u] = g.world.roster
  assert.equal(u.gold, 1050)
  g.input(u.id, { move: { x: 1, z: 0 } })
  step(g, 59)
  assert.equal(u.gold, 1050 + 32)
  assert.equal(u.xp, 26)
  const open = openingGate('aram')
  step(g, open * 20 - 1 - g.world.tick)
  assert(canShop(g.arena, u))
  assert.equal(u.gold, 1050 + (open - 1) * 16)
  assert(u.offer && u.offer.until === 0)
  assert(dist(u, g.arena.bases[0]) <= FOUNTAIN_RADIUS + 1e-5)
  step(g, 21)
  assert(!canShop(g.arena, u))
  const wave = g.world.units.filter((v) => v.kind === 'melee' || v.kind === 'ranged')
  assert.equal(wave.length, 8)
  assert(wave.every((v) => v.lane === 'mid'))
  step(g, 280)
  assert.equal(g.world.events.find((e) => e.type === 'wave')?.amount, 2)
})

test('no recall or fountain heal, including after a return trip. The next life reopens the shop', () => {
  const g = game()
  const [u] = g.world.roster
  const buy = { type: 'buy', item: 'knife' } as const
  const sell = { type: 'sell', index: 0 } as const
  assert(canShop(g.arena, u))
  u.lastHitAt = 0
  u.hp -= 300
  u.mp = 0
  const hp = u.hp
  step(g, 20)
  near(u.hp, hp)
  near(u.mp, 5.5)
  g.input(u.id, { action: buy })
  assert.deepEqual(u.items, ['knife'])
  step(g, 41)
  u.x = 14
  step(g)
  assert(!canShop(g.arena, u))
  Object.assign(u, g.arena.bases[0])
  step(g)
  assert(!canShop(g.arena, u))
  const gold = u.gold
  for (const action of [buy, sell, { type: 'recall' } as const]) {
    const view = g.view(0)
    assert.equal(planAction(view, view.roster[0], action, 1), undefined)
    g.input(u.id, { action })
    assert.equal(u.recallUntil, 0)
    assert.equal(u.gold, gold)
    assert.deepEqual(u.items, ['knife'])
  }
  g.down(
    u,
    g.world.roster.find((v) => v.team === 1)!,
  )
  assert(canShop(g.arena, u))
  g.input(u.id, { action: sell })
  assert.equal(u.items.length, 0)
  g.input(u.id, { action: buy })
  assert.equal(u.items.length, 1)
  u.deadUntil = g.world.time
  step(g)
  assert.equal(u.hp, u.stats.hp)
  assert(canShop(g.arena, u))
  assert.equal(u.state.aramLeftBase, undefined)
})

test('shrines start at 18s, ignore healthy passers-by, heal the claimant and nearby teammates and recharge in 32s', () => {
  const g = game()
  const w = g.world
  for (const u of w.roster) u.bot = false
  const [u, friend, far] = w.roster
  const enemy = w.roster.find((v) => v.team === 1)!
  const p = g.arena.runes[0]
  Object.assign(u, p)
  w.tick = 359
  step(g)
  assert.equal(w.runes[0], 18)
  assert(!w.events.some((e) => e.type === 'rune'))
  for (const [v, offset] of [
    [u, 0],
    [friend, 3.7],
    [far, 5.5],
    [enemy, -2],
  ] as const) {
    Object.assign(v, p)
    v.x += offset
    v.lastHitAt = 18
    v.hp = v.stats.hp / 2
    v.mp = 0
  }
  step(g)
  near(w.runes[0], w.time + 32)
  for (const [v, hp, mp] of [
    [u, 0.74, 0.32],
    [friend, 0.62, 0.16],
    [far, 0.5, 0],
    [enemy, 0.5, 0],
  ] as const) {
    near(v.hp, v.stats.hp * hp)
    near(v.mp, v.stats.mp * mp + 5.5 / 20)
  }
  step(g)
  assert.equal(w.events.filter((e) => e.tag === 'shrine').length, 1)
})

test('bridge results stay unranked in restored saves and brawl recommendations avoid jungle gear', () => {
  const g = game()
  const profile = new Profile()
  const stars = profile.save.stars
  g.world.winner = 0
  const receipt = profile.finish(g.world, g.world.roster[0].id, true)!
  assert.equal(receipt.match.ranked, false)
  assert.equal(receipt.match.mode, 'aram')
  assert.equal(profile.save.stars, stars)
  assert.deepEqual(decode(profile.encode()), profile.save)
  for (const hero of HERO_IDS) {
    const build = recommended(hero, 'aram')
    assert.equal(build.length, 6)
    assert(validBuild(build))
    assert(
      build.every((id) => items[id].group !== 'jungle'),
      hero,
    )
  }
})

test('reinforced waves arrive together on both sides after eight minutes only on the bridge', () => {
  for (const mode of ['classic', 'duel', 'aram'] as const) {
    for (const seconds of [479, 480]) {
      const g = new Game({ mode, players: [pick] })
      g.world.tick = seconds * 20 - 1
      g.step()
      assert.deepEqual(
        g.world.units.filter((u) => u.kind === 'vanguard').map((u) => u.team),
        mode === 'aram' && seconds === 480 ? [0, 1] : [],
      )
    }
  }
})

test('full-build bridge waves catch up to their escort on both sides without altering other arenas', () => {
  for (const mode of ['classic', 'duel', 'aram'] as const) {
    for (const [time, factor] of [[479, 1], [480, 1], [540, 1.25], [600, 1.5], [1500, 1.5]]) {
      const g = new Game({ mode, players: [pick] })
      const hero = g.world.roster[0]
      // A speed upgrade would change the reference before the sweep.
      if (hero.offer) {
        const slot = hero.offer.choices.findIndex(id => id !== 'drift') as 0|1|2
        g.input(hero.id, { action: { type: 'augment', level: 3, slot } })
      }
      const speed = hero.stats.speed
      g.world.tick = time * 20 - 1
      g.step()
      near(hero.stats.speed, speed)
      for (const team of [0, 1] as const) {
        const escort = g.world.units.filter(u => u.kind === 'melee' && u.team === team)
        assert.ok(escort.length)
        for (const u of escort) near(u.stats.speed, 3.7 * (mode === 'aram' ? factor : 1))
        if (mode === 'aram' && time >= 480) {
          const lead = g.world.units.find(u => u.kind === 'vanguard' && u.team === team)!
          near(lead.stats.speed, 3.6 * factor)
        }
      }
    }
  }
})
