import assert from 'node:assert/strict'
import test from 'node:test'
import { Snapshots } from '../server/snapshots.ts'
import { decodeReply, encodeReply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { buy } from '../src/sim/items.ts'
import { arenas } from '../src/sim/maps.ts'
import type { Stats, Unit } from '../src/sim/types.ts'
import { refresh, unit } from '../src/sim/units.ts'
import { buyDelta } from '../src/ui/hud/buy-delta.ts'

function shopper(...items: string[]) {
  const u = unit(1, 'hero', 0, arenas.aram.bases[0])
  u.hero = 'frog'
  u.items = items
  refresh(u, true)
  return u
}

function checkPurchase(u: Unit, id: string) {
  const original = structuredClone(u)
  const result = buyDelta(u, id)
  assert.deepEqual(u, original)
  original.gold = 10000
  assert.ok(buy(original, id))
  refresh(original)
  for (const key of Object.keys(u.stats) as (keyof Stats)[]) {
    const value = (s: Stats) => (key === 'interval' ? 1 / s.interval : s[key])
    const expected = value(original.stats) - value(u.stats)
    if (Math.abs(expected) < 1e-9) assert.equal(result[key], undefined, id + ' ' + key)
    else assert.ok(Math.abs(result[key]! - expected) < 1e-9, id + ' ' + key)
  }
  return result
}

test('an unfunded upgrade consumes exact duplicate components even in a full inventory', () => {
  const u = shopper('knife', 'timer', 'cleaver', 'knife', 'knife', 'bun')
  assert.equal(buy(u, 'glaive'), false)
  assert.deepEqual(checkPurchase(u, 'glaive'), { ad: 18 })
  assert.deepEqual(buyDelta(u, 'page'), {})
  const hammer = checkPurchase(shopper('drill', 'cleaver'), 'hammer')
  assert.deepEqual(hammer, { ad: 13, penetration: -6, percentPen: 0.35 })
})

test('attack rate, crit damage, boots and magic penetration use effective units', () => {
  const u = shopper('whisk', 'flippers')
  const pedals = checkPurchase(u, 'pedals')
  assert.ok(Math.abs(pedals.interval! - 0.13 / shopper().stats.interval) < 1e-9)
  assert.ok(Math.abs(pedals.speed! - 0.34) < 1e-9)
  assert.equal(checkPurchase(shopper('page'), 'yogurt').magicPen, 14)
  assert.ok(Math.abs(checkPurchase(shopper('pearl', 'pearl'), 'edge').critDamage! - 0.33) < 1e-9)
})

test('caps limit gains and suppress unchanged stats and duplicate unique bonuses', () => {
  const haste = checkPurchase(shopper('chalice', 'chalice', 'heart'), 'timer')
  assert.ok(Math.abs(haste.haste! - 0.02) < 1e-9)
  assert.deepEqual(checkPurchase(shopper('edge', 'edge', 'edge', 'edge', 'edge'), 'edge'), { ad: 56 })
  assert.deepEqual(checkPurchase(shopper('drinker', 'drinker', 'drinker'), 'straw'), {})
  assert.equal(
    checkPurchase(shopper('cauldron', 'cauldron', 'cauldron', 'cauldron'), 'boba').spellVamp,
    undefined,
  )
  assert.equal(checkPurchase(shopper('hammer', 'hammer'), 'dawn').percentPen, undefined)
  assert.ok(Math.abs(checkPurchase(shopper('void'), 'void').percentMagicPen! - 0.09) < 1e-9)
})

test('hat purchases and AP conversions include multipliers, stacks and the hat speed cap', () => {
  const u = shopper('notes', 'notes', 'prophecy', 'whisk', 'bun', 'timer')
  u.hats = 11
  u.augments = ['hatter', 'tapDancer', 'bunker', 'withHaste']
  u.augmentStacks = { tapDancer: 3 }
  refresh(u)
  const hat = checkPurchase(u, 'cappa')
  assert.equal(hat.hp, 150)
  assert.ok(hat.speed! > 0 && hat.interval! > 0)
  const cap = checkPurchase(u, 'cap')
  assert.ok(cap.ap! > 96 && cap.armor! > 0 && cap.mr! > 0)
  u.hats = 15
  refresh(u)
  assert.deepEqual(checkPurchase(u, 'cappa'), { ad: 16, ap: 24, hp: 150 })
})

test('adaptive force can switch stats without changing live buffs, state or shields', () => {
  const u = shopper()
  u.hats = 0
  u.augments = ['slap']
  u.augmentStacks = { slap: 2 }
  refresh(u)
  u.buffs.drinker = { source: u.id, value: 50, until: 10 }
  u.shield = 50
  const result = checkPurchase(u, 'page')
  assert.ok(result.ad! < 0)
  assert.equal(result.ap, 43)
})

test('planning respects trade restrictions, the ARAM fountain latch and death', () => {
  const u = shopper('grip', 'stasis')
  u.state.shellUses = 2
  for (const id of ['missing', 'constructor', 'empty', 'cappa', 'pedals', 'sky', 'shell'])
    assert.deepEqual(buyDelta(u, id), {}, id)
  u.hats = 0
  u.state.aramLeftBase = 1
  assert.deepEqual(buyDelta(u, 'knife'), {})
  u.hp = 0
  assert.deepEqual(checkPurchase(u, 'knife'), { ad: 12 })
})

test('rounded online player sheets retain runes and locks and introduce no spurious changes', () => {
  const game = new Game({
    mode: 'duel',
    difficulty: 'easy',
    players: [{ team: 0, lane: 'mid', name: 'P1', hero: 'frog', spell: 'flash', runes: ['magic', 'haste'] }],
  })
  const u = game.world.roster[0]
  u.level = 8
  u.items = ['whisk', 'prophecy']
  u.state.shellUses = 2
  refresh(u)
  const history = new Snapshots()
  history.update(game.view(0))
  const reply = decodeReply(encodeReply({ type: 'frame', frame: history.current!, ack: 0, id: u.id }))
  assert.ok(reply.type === 'frame')
  const player = reply.frame.roster.find((hero) => hero.id === u.id)!
  assert.notEqual(player.stats.interval, u.stats.interval)
  assert.deepEqual(player.runes, u.runes)
  assert.deepEqual(buyDelta(player, 'shell'), {})
  assert.deepEqual(buyDelta(player, 'cap'), checkPurchase(u, 'cap'))
})
