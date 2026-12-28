import assert from 'node:assert/strict'
import test from 'node:test'
import { validate } from '../server/validation.ts'
import { Profile, SAVE_KEY, decode, validBuild } from '../src/meta/profile.ts'
import { planAction } from '../src/net/plan-action.ts'
import { VERSION } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { buildPresets, items, replacements, swap, swapQuote } from '../src/sim/items.ts'
import { MODES, type Mode } from '../src/sim/types.ts'
import { discount, refresh } from '../src/sim/units.ts'

const six = ['grip', 'axe', 'chin', 'edge', 'double', 'glaive']
const keys = new Set(Object.keys(items))
function setup(mode: Mode = 'duel') {
  const g = new Game({ mode, seed: 80, players: [
    { name: 'Morning', team: 0, lane: 'mid', spell: 'heal', hero: 'frog' },
  ] })
  const u = g.world.roster[0]
  u.items = [...six]
  u.gold = 8000
  refresh(u, true)
  return { g, u }
}

test('a six-slot swap credits 60% once, applies the team discount and keeps the chosen index', () => {
  for (const id of replacements) for (const sale of [true, false]) for (const slot of [0, 2, 5]) {
    const { u } = setup()
    const from = six[slot]
    const credit = Math.floor(items[from].price * .6)
    const cost = Math.round(items[id].price * (sale ? .97 : 1)) - credit
    assert.deepEqual(swapQuote(u, slot, id, sale), { ok: true, cost, credit })
    assert.deepEqual(u.items, six)
    u.gold = cost - 1
    assert.equal(swap(u, slot, from, id, sale), false)
    assert.deepEqual(u.items, six)
    assert.equal(u.gold, cost - 1)
    u.gold++
    assert.equal(swap(u, slot, from, id, sale), true)
    assert.deepEqual(u.items, six.map((a, i) => i === slot ? id : a))
    assert.equal(u.gold, 0)
    assert.equal(swap(u, slot, from, 'stasis', sale), false)
    assert.equal(u.gold, 0)
  }
})

test('a swap reuses owned components, never consumes unrelated slots and rejects unusable options', () => {
  const { u } = setup()
  u.items[0] = 'timer'
  assert.equal(swap(u, 3, 'edge', 'stasis'), true)
  assert.deepEqual(u.items, ['axe', 'chin', 'stasis', 'double', 'glaive'])
  assert.equal(u.gold, 8000 + Math.floor(.6 * items.edge.price) + items.timer.price - items.stasis.price)
  assert.equal(swap(u, 0, 'axe', 'shell'), false)
  u.items[5] = 'treads'
  const before = structuredClone(u)
  for (const [index, from, id] of [
    [-1, 'stasis', 'shell'], [6, 'stasis', 'shell'], [.3, 'axe', 'shell'], [0, 'axe', 'bloodrage'],
    [2, 'stasis', 'stasis'], [0, 'axe', 'empty'], [0, 'axe', 'toString'], [0, 'axe', 'sprint'],
    [0, 'edge', 'preserve'], [3, 'double', 'stasis'],
  ] as const) assert.equal(swap(u, index, from, id), false, id)
  assert.deepEqual(u, before)
  u.state.shellUses = 2
  u.items[2] = 'empty'
  assert.equal(swapQuote(u, 2, 'shell').ok, false)
  assert.ok(swap(u, 2, 'empty', 'preserve'))
  assert.equal(u.items[2], 'preserve')
})

test('server accepts only bounded, typed swap commands with an expected old item', () => {
  const input = (data: object, v = VERSION) => validate({ v, type: 'input', seq: 4, input: { action: data } }, keys)
  const action = { type: 'swap', item: 'shell', index: 4, from: 'axe' }
  for (const item of replacements) assert.ok(input({ ...action, item, from: 'empty' }))
  assert.ok(input(action))
  assert.ok(!input(action, VERSION - 1))
  for (const bad of [
    { index: 6 }, { index: -1 }, { index: 1.5 }, { from: 'shell' }, { item: 'constructor' },
    { item: 'empty' }, { item: 'sprint' }, { item: 'mirror_eye' },
    { from: '__proto__' }, { price: 0 }, { from: undefined }, { index: '3' }, { item: [] }, { target: 2 },
  ]) assert.ok(!input({ ...action, ...bad }))
})

test('orders, predictions, HP ratios and ARAM windows agree for purchases, stale swaps and dead heroes', () => {
  for (const mode of MODES) {
    const { g, u } = setup(mode)
    const slot = 1
    u.hp *= .48
    u.activeCd = 38
    const action = { type: 'swap', index: slot, from: six[slot], item: 'bloodrage' } as const
    const old = structuredClone(u)
    assert.equal(planAction(g.world, u, action, 1)?.event.tag, 'bloodrage')
    assert.deepEqual(u, old)
    const q = swapQuote(u, slot, action.item, discount(g.world, u.team))
    assert.ok(q.ok)
    if (mode === 'aram') {
      u.state.aramLeftBase = 1
      assert.equal(planAction(g.world, u, action, 2), undefined)
      g.input(u.id, { action })
      assert.deepEqual(u.items, six)
      assert.equal(u.gold, old.gold)
      assert.equal(g.world.events.length, 0)
      delete u.state.aramLeftBase
    }
    g.input(u.id, { action })
    g.input(u.id, { action })
    assert.equal(u.items[slot], action.item)
    assert.ok(Math.abs(u.hp / u.stats.hp - .48) < 1e-8)
    assert.equal(u.activeCd, 38)
    assert.equal(u.gold, old.gold - q.cost)
    assert.equal(g.world.events.length, 1)
    assert.equal(g.world.events[0].tag, action.item)
    if (mode === 'aram') {
      u.hp = 0
      u.state.aramLeftBase = 1
      g.input(u.id, { action: { ...action, item: 'stasis', from: 'bloodrage' } })
      assert.equal(u.items[slot], 'stasis')
      assert.equal(u.hp, 0)
    }
  }
})

test('build constraints apply to all four actives, auras, roaming and jungle starters and boots', () => {
  const valid = (a: string, b: string) => validBuild([a, b, 'axe', 'cap', 'phoenix', 'longnight'])
  for (const active of ['spring', 'mirror_eye', 'sunbow', 'bloodrage']) {
    assert.ok(valid(active, 'twilight'))
    for (const second of ['sky', 'stasis', 'horn', 'bucket', 'spring', 'mirror_eye', 'sunbow', 'bloodrage'])
      assert.equal(valid(active, second), false)
  }
  for (const aura of ['polar', 'banner']) {
    assert.ok(valid(aura, 'bloodrage'))
    assert.ok(!valid(aura, 'bottle'))
    assert.ok(!valid(aura, 'banner'))
  }
  assert.ok(!valid('sprint', 'flippers'))
  assert.ok(!valid('runeblade', 'scoop'))
  assert.ok(!valid('blazing', 'juicer'))
  assert.ok(!valid('empty', 'shadow'))
})

test('existing v1 custom plans, cosmetics, rank and Arcana survive preset switches, reload and restore', () => {
  const saved = {
    version: 1, coins: 237, stars: 22, protection: 14, history: [], owned: ['classic', 'shades'],
    heroes: { frog: { build: six, skin: 'classic', runes: ['magic', 'magic', 'speed'], accessory: 'shades' } },
  }
  let encoded = JSON.stringify(saved)
  const db = {
    getItem(key: string) { assert.equal(key, SAVE_KEY); return encoded },
    setItem(key: string, value: string) { assert.equal(key, SAVE_KEY); encoded = value },
  }
  const p = new Profile(db)
  const { accessory, ...gear } = saved.heroes.frog
  assert.deepEqual(p.save, { ...saved, heroes: { frog: { ...gear, face: accessory } } })
  assert.equal(p.loadout('frog').face, 'shades')
  assert.deepEqual(p.loadout('frog', 'duel').build, six)
  assert.equal(p.presetIndex('frog'), -1)
  assert.equal(p.choosePreset('fish', -1), false)
  for (const i of [0, 1, 2, 3]) {
    assert.ok(p.choosePreset('frog', i))
    assert.equal(p.presetIndex('frog'), i)
    assert.ok(p.prepareRunes('frog', ['guard', 'magic', 'speed']))
    assert.ok(p.equip('frog', { skin: 'classic' }))
    const copy = new Profile(db)
    for (const mode of MODES) {
      const pick = copy.loadout('frog', mode)
      assert.deepEqual(pick.build, buildPresets('frog', mode)[i].build)
      assert.ok(!Object.hasOwn(pick, 'preset'))
      assert.ok(!Object.hasOwn(pick, 'face'))
      assert.ok(!Object.hasOwn(pick, 'accessory'))
      assert.deepEqual(pick.runes, ['guard', 'magic', 'speed'])
    }
    assert.deepEqual(copy.save.heroes.frog!.build, six)
    assert.deepEqual(copy.save.owned, saved.owned)
    assert.equal(copy.save.coins, saved.coins)
    assert.equal(copy.save.stars, saved.stars)
    assert.equal(copy.save.protection, saved.protection)
    assert.ok(copy.hasCustom('frog'))
    assert.ok(copy.choosePreset('frog', -1))
    assert.deepEqual(copy.loadout('frog').build, six)
    assert.ok(p.restore(encoded))
  }
  const before = p.encode()
  for (const preset of [-2, 1.5, 4, Infinity, NaN]) {
    assert.equal(p.choosePreset('frog', preset), false)
    assert.equal(decode(JSON.stringify({ ...saved, heroes: { frog: { ...saved.heroes.frog, preset } } })), undefined)
  }
  assert.equal(p.encode(), before)
})
