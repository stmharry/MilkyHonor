import assert from 'node:assert/strict'
import test from 'node:test'
import type { Augment } from '../src/sim/augments.ts'
import { draftStyles, type BotStyle } from '../src/sim/bots/style.ts'
import { bridgeTurn, preferred } from '../src/sim/bridge.ts'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { arenas } from '../src/sim/maps.ts'
import type { HeroId, Unit } from '../src/sim/types.ts'
import { addPlayer, refresh } from '../src/sim/units.ts'

function seat(hero: HeroId) {
  return addPlayer(1, { hero, name: hero, lane: 'mid', team: 0, spell: 'flash', bot: true }, arenas.aram)
}

function pick(u: Unit, choices: Augment[], archetype?: BotStyle['archetype']) {
  const style = archetype && { ...draftStyles(42, 'aram', [u]).get(u.id)!, archetype }
  u.offer = { level: u.level, choices, until: 1 }
  return choices[preferred(u, heroes[u.hero!].role, style)]
}

test('the same hybrid hand rewards weaving, AP on hit or spell growth regardless of slot order', () => {
  const u = seat('fish')
  u.level = 7
  u.items = ['goldblade']
  refresh(u)
  for (const choices of [
    ['duality', 'marksmage', 'evil'],
    ['evil', 'duality', 'marksmage'],
  ] satisfies Augment[][]) {
    assert.equal(pick(u, choices, 'brawler'), 'duality')
    assert.equal(pick(u, choices, 'splitter'), 'marksmage')
    assert.equal(pick(u, choices, 'tactician'), 'evil')
  }
})

test('guardians distinguish enemy immobilization from a self-root and value ally shields', () => {
  const hand: Augment[] = ['slap', 'firstAid', 'frost']
  assert.equal(pick(seat('powder'), hand, 'guardian'), 'slap')
  assert.equal(pick(seat('egg'), hand, 'guardian'), 'firstAid')
  assert.equal(pick(seat('bottle'), hand, 'guardian'), 'firstAid')
  assert.notEqual(pick(seat('cat'), hand, 'guardian'), 'slap')
})

test('With Haste values global haste and future Windup stacks, but not Q or R haste', () => {
  const u = seat('cat')
  u.level = 11
  u.build = []
  const hand: Augment[] = ['withHaste', 'bomber', 'chain']
  assert.equal(pick(u, hand, 'skirmisher'), 'bomber')
  u.augments = ['breadQ', 'overdrive']
  refresh(u)
  assert.equal(pick(u, hand, 'skirmisher'), 'bomber')
  u.stats.haste = 24
  assert.equal(pick(u, hand, 'skirmisher'), 'bomber')
  u.stats.haste = 25
  assert.equal(pick(u, hand, 'skirmisher'), 'withHaste')
  u.stats.haste = 0
  u.build = ['pedals', 'volt', 'heart']
  assert.equal(pick(u, hand, 'skirmisher'), 'bomber')
  u.build = ['volt', 'heart']
  assert.equal(pick(u, hand, 'skirmisher'), 'withHaste')
  u.build = []
  for (const id of ['micro', 'windup'] as const) {
    u.augments = ['drift', id]
    refresh(u)
    assert.equal(pick(u, hand, 'skirmisher'), 'withHaste')
  }
})

test('Windup rewards repeated skill hits and an earlier With Haste pick', () => {
  const soy = seat('soy')
  soy.level = 7
  assert.equal(pick(soy, ['spellwake', 'overdrive', 'windup'], 'tactician'), 'windup')
  const u = seat('cat')
  u.level = 11
  u.augments = ['drift', 'withHaste']
  assert.equal(pick(u, ['bomber', 'windup', 'surge']), 'windup')
})

test('Axiom Surge rewards long ultimates and takedowns including assists', () => {
  const hand: Augment[] = ['last', 'axiomSurge', 'chain']
  const egg = seat('egg')
  egg.level = 7
  assert.equal(pick(egg, hand), 'axiomSurge')
  const u = seat('cat')
  u.level = 7
  assert.equal(pick(u, hand), 'last')
  u.score.assists = 3
  assert.equal(pick(u, hand), 'axiomSurge')
  u.score.assists = 0
  u.augments = ['exec']
  assert.equal(pick(u, ['chain', 'axiomSurge', 'bomber'], 'skirmisher'), 'axiomSurge')
})

test('Eureka needs enough AP in reach to beat Overclock on a Bread build', () => {
  const u = seat('soy')
  u.level = 15
  u.augments = ['breadQ', 'spellwake', 'micro']
  u.build = ['pedals', 'tome', 'cap']
  refresh(u)
  const hand: Augment[] = ['reload', 'eureka', 'overclock']
  assert.equal(pick(u, hand, 'tactician'), 'overclock')
  u.items = ['pedals']
  refresh(u)
  assert.equal(pick(u, hand, 'tactician'), 'eureka')
  u.items = ['tome', 'cap']
  u.build = []
  refresh(u)
  assert.equal(pick(u, [...hand].reverse(), 'tactician'), 'eureka')
})

test('Mystic Punch values attack speed and weaving on a caster build', () => {
  const u = seat('soy')
  u.level = 15
  u.build = []
  const hand: Augment[] = ['comet', 'mysticPunch', 'blood']
  assert.equal(pick(u, hand), 'comet')
  u.build = ['goldblade']
  assert.equal(pick(u, hand), 'mysticPunch')
  u.build = ['dawn', 'tome']
  assert.equal(pick(u, ['conduit', 'mysticPunch', 'blood']), 'mysticPunch')
  u.build = []
  u.augments = ['fountain', 'duality', 'marksmage']
  assert.equal(pick(u, hand), 'mysticPunch')
})

test('Marksmage looks only two purchases ahead and recognizes AP from another card', () => {
  const u = seat('mouse')
  u.level = 11
  const hand: Augment[] = ['marksmage', 'chain', 'celestial']
  u.build = ['pedals', 'volt', 'goldblade']
  assert.equal(pick(u, hand), 'chain')
  u.items = ['pedals']
  refresh(u)
  assert.equal(pick(u, hand), 'marksmage')
  u.build = []
  u.augments = ['deft', 'duality']
  assert.equal(pick(u, hand), 'marksmage')
})

test('melee conversion respects range investment, AP kits and an established hat stack', () => {
  const hand: Augment[] = ['drawSword', 'blood', 'hatter']
  const u = seat('rabbit')
  u.level = 15
  assert.equal(pick(u, hand, 'brawler'), 'drawSword')
  u.augments = ['deft', 'scoped', 'tempo']
  assert.equal(pick(u, hand, 'brawler'), 'blood')
  const fish = seat('fish')
  fish.level = 15
  assert.equal(pick(fish, hand, 'brawler'), 'blood')
  u.hats = 4
  assert.equal(pick(u, ['symphony', 'mysticPunch', 'hatter'], 'brawler'), 'hatter')
})

test('a takeover chooses from the redrawn hand without spending rerolls or advancing combat RNG', () => {
  const match = () =>
    new Game({
      mode: 'aram',
      seed: 31,
      players: [{ hero: 'egg', lane: 'mid', name: 'Egg', team: 0, spell: 'heal' }],
    })
  const g = match()
  const [u] = g.world.roster
  u.offer = { level: 3, choices: ['slap', 'firstAid', 'frost'], roll: 1, until: 0 }
  u.rerolls = 1
  const before = structuredClone(u)
  bridgeTurn(g, u, 31)
  assert.deepEqual(u, before)
  g.setBot(u.id, true)
  g.world.time = u.offer.until
  bridgeTurn(g, u, 31)
  assert.deepEqual(u.augments, ['firstAid'])
  assert.equal(u.rerolls, 1)
  assert.equal(u.offer, undefined)
  assert.equal(g.random(), match().random())
})
