import assert from 'node:assert/strict'
import test from 'node:test'
import {
  augmentIds,
  augments,
  compatible,
  deal,
  REROLLS,
  stages,
  stature,
  type Augment,
} from '../src/sim/augments.ts'

test('the deck rejects ownership, opposite sizes and competing skill crits in either order', () => {
  const pairs: [Augment, Augment][] = [
    ['colossus', 'micro'],
    ['colossus', 'giantSlayer'],
    ['goliath', 'micro'],
    ['goliath', 'giantSlayer'],
    ['surge', 'gauntlet'],
  ]
  for (const a of augmentIds) {
    assert(compatible([], a))
    for (const b of augmentIds) {
      const blocked = a === b || pairs.some((pair) => pair.includes(a) && pair.includes(b))
      assert.equal(compatible([a], b), !blocked, `${a} + ${b}`)
    }
  }
})

function revisions(seed: number, seat: number, round: number, owned: readonly Augment[], melee = false) {
  const shown = new Set<Augment>()
  for (let roll = 0; roll <= REROLLS; roll++) {
    const hand = deal(seed, seat, round, 0, owned, roll, melee)
    assert.equal(hand.level, stages[round].level)
    assert.equal(hand.roll ?? 0, roll)
    assert.equal(hand.until, 0)
    assert.equal(hand.choices.length, 3)
    for (const id of hand.choices) {
      assert.equal(augments[id].rank, stages[round].rank)
      assert(compatible(owned, id))
      assert(!melee || id !== 'drawSword')
      assert(!shown.has(id))
      shown.add(id)
    }
  }
  return shown
}

test('each seat can spend both rerolls on any stage and still reach the entire catalogue', () => {
  assert.equal(REROLLS, 2)
  assert(augmentIds.length >= 48)
  const seen = new Set<Augment>()
  for (const seed of [0, 1, -1, 808, 0x80000000, 0x12345678]) {
    for (let seat = 1; seat <= 10; seat++) {
      const silver = revisions(seed, seat, 0, [])
      const gold = revisions(seed, seat, 1, ['thorn'])
      const prism = revisions(seed, seat, 3, ['thorn', 'tempo', 'evil'])
      for (const deck of [silver, gold, prism]) for (const id of deck) seen.add(id)
      const firstGold = deal(seed, seat, 1).choices
      const secondGold = deal(seed, seat, 2).choices
      for (const id of secondGold) assert(compatible(firstGold, id))
      // Any level 7 choice, including a rerolled one, must leave a full second gold hand.
      for (const pick of gold) {
        const next = revisions(seed, seat, 2, ['thorn', pick])
        for (const id of next) assert(!gold.has(id))
      }
    }
  }
  assert.deepEqual(seen, new Set(augmentIds))
})

test('both gold hands and the prismatic hand offer their haste cards to melee and ranged heroes', () => {
  assert.deepEqual(augments.windup.name, ['永動發條', 'Perpetual Windup', '永动发条'])
  const gold = ['windup', 'axiomSurge'] as const
  const prism = ['overclock', 'mysticPunch', 'eureka'] as const
  for (const id of gold) assert.equal(augments[id].rank, 'gold')
  for (const id of prism) assert.equal(augments[id].rank, 'prismatic')
  for (const [round, owned, expected] of [
    [1, ['breadQ'], gold],
    [2, ['breadQ', 'overdrive'], gold],
    [3, ['breadQ', 'windup', 'axiomSurge'], prism],
  ] as const) {
    for (const melee of [true, false]) {
      const seen = new Set<Augment>()
      for (let seat = 1; seat <= 10; seat++) {
        for (const id of revisions(808, seat, round, owned, melee)) seen.add(id)
      }
      for (const id of expected) assert(seen.has(id), `${id} at level ${stages[round].level}, melee=${melee}`)
    }
  }
})

test('owned cards are excluded before slicing the deck into revisions', () => {
  const offered = revisions(123, 2, 2, ['drift'])
  for (const pick of offered) revisions(123, 2, 2, ['drift', pick])
})

test('every legal gold pair leaves nine prismatic choices even on melee heroes', () => {
  const gold = augmentIds.filter((id) => augments[id].rank === 'gold')
  for (const [seat, a] of gold.entries()) {
    for (const [seed, b] of gold.entries()) {
      if (!compatible([a], b)) continue
      const owned = ['tankEngine', a, b] as const
      revisions(seed, seat, 3, owned, true)
      revisions(seed, seat, 3, owned, false)
    }
  }
})

test('replaying a roll needs no previous hand and leaves earlier offers intact', () => {
  const owned = Object.freeze(['slap', 'surge', 'micro'] as const)
  const last = deal(72, 8, 3, 0, owned, 2)
  const first = deal(72, 8, 3, 0, owned)
  const before = structuredClone(first)
  const next = deal(72, 8, 3, 0, owned, 1)
  const bot = deal(72, 8, 3, 19.25, owned, 2)
  assert.notEqual(next.choices, first.choices)
  assert.deepEqual(first, before)
  assert.deepEqual(bot, { ...last, until: 19.25 })
  assert.notEqual(last.choices, bot.choices)
  const order = (seed: number, seat: number) => [...revisions(seed, seat, 3, owned)]
  assert.notDeepEqual(order(72, 8), order(72, 9))
  assert.notDeepEqual(order(72, 8), order(73, 8))
})

test('stature adds size bonuses and caps only the Tank Engine contribution at 30%', () => {
  const scale = (augments: Augment[], tankEngine?: number) =>
    stature({ augments, augmentStacks: tankEngine ? { tankEngine } : undefined })
  assert.equal(scale([]), 1)
  assert.equal(scale(['tankEngine']), 1)
  assert.equal(scale(['tankEngine'], 1), 1.015)
  assert.equal(scale(['tankEngine'], 20), 1.3)
  assert.equal(scale(['tankEngine'], 500), 1.3)
  assert.equal(scale(['giantSlayer']), 0.85)
  assert.equal(scale(['goliath']), 1.45)
  assert.equal(scale(['micro', 'giantSlayer']), 0.6)
  assert.equal(scale(['tankEngine', 'colossus', 'goliath'], 21), 2.1)
})
