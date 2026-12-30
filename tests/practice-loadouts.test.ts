import assert from 'node:assert/strict'
import test from 'node:test'
import { priceSheet } from '../scripts/item-value.ts'
import { skillCooldown } from '../src/sim/cooldowns.ts'
import { LocalSession, STEP } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { itemList } from '../src/sim/items.ts'
import { dist } from '../src/sim/math.ts'
import { DIFFICULTIES, HERO_IDS, type PickConfig } from '../src/sim/types.ts'
import { attackReach } from '../src/sim/units.ts'

const pick: PickConfig = {
  hero: 'frog', team: 0, lane: 'mid', name: 'Player', spell: 'flash',
  skin: 'sesame', head: 'sprout', face: 'monocle', back: 'bowtie', recall: 'goldenLotus',
}

function start(hero = pick.hero) {
  const session = new LocalSession({ mode: 'duel', players: [{ ...pick, hero }] }, 'practice')
  const { combat, world } = session.game
  const [me, target] = world.roster
  const advance = (ticks: number) => {
    for (let i = 0; i < ticks; i++) session.advance(STEP)
  }
  return { session, practice: session.practice!, combat, world, me, target, advance }
}

test('the complete shop is available at center, including all role items', () => {
  const equipment = priceSheet(itemList).filter(i => i.tier === 'final' || i.tier === 'shoes')
  assert.equal(equipment.length, 67)
  for (const { id, price } of equipment) {
    const { session, practice, me } = start()
    const initial = me.gold
    practice.command('gold')
    session.input({ action: { type: 'buy', item: id } })
    assert.deepEqual(me.items, [id], id)
    assert.equal(me.gold, initial + 5000 - price, id)
    session.dispose()
  }
})

test('all 18 heroes keep their outfits, can attack from spawn and can cast each skill for free', () => {
  assert.equal(HERO_IDS.length, 18)
  for (const id of HERO_IDS) {
    const { session, me, target, combat, practice, advance } = start(id)
    for (const slot of ['skin', 'head', 'face', 'back', 'recall'] as const)
      assert.equal(me[slot], pick[slot], id + ' ' + slot)
    assert.ok(dist(me, target) <= attackReach(me, target), id)
    combat.attack(me, target)
    advance(20)
    assert.ok(practice.meter.total > 0, id)
    practice.command('max')
    practice.command('zeroCd')
    for (const slot of [0, 1, 2] as const) {
      practice.command('reset')
      assert.ok(combat.cast(me, { type: 'skill', slot, target: target.id }), id + ' skill ' + slot)
      assert.equal(me.mp, me.stats.mp, id)
      assert.equal(me.cd[slot], .25, id)
      advance(4)
      assert.ok(me.cd[slot] > 0, id)
      advance(1)
      assert.equal(me.cd[slot], 0, id)
      assert.equal(me.mp, me.stats.mp, id)
      assert.ok(target.hp >= 1 && Number.isFinite(practice.meter.total), id)
    }
    session.dispose()
  }
})

test('the real equipped cooldown returns after free casting, even on a rapid off/on switch', () => {
  const { session, practice, me, combat, advance } = start()
  practice.command('gold')
  session.input({ action: { type: 'buy', item: 'chalice' } })
  const base = heroes.frog.skills[0].cd
  assert.equal(me.stats.haste, 35)
  assert.equal(me.stats.flatCdr, .5)
  const cast = () => combat.cast(me, { type: 'skill', slot: 0 })
  practice.command('zeroCd')
  assert.ok(cast())
  advance(4)
  practice.command('zeroCd')
  practice.command('zeroCd')
  assert.equal(cast(), false)
  advance(1)
  practice.command('zeroCd')
  assert.ok(cast())
  assert.equal(me.cd[0], base / 1.35 - .5)
  assert.equal(me.cd[0], skillCooldown(me, 0, base))
})

test('switching defenses discards delayed punches and resetting removes shots, echoes and queued casts', () => {
  for (const id of ['frog', 'fish', 'tea'] as const) {
    const { session, practice, me, target, combat, advance, world } = start(id)
    assert.ok(combat.cast(me, { type: 'skill', slot: 0, target: target.id }))
    if (id === 'frog') {
      assert.ok(practice.meter.total > 0)
      practice.command(200)
    } else {
      practice.command('reset')
    }
    advance(30)
    assert.deepEqual(world.units, [me, target])
    assert.equal(world.shots.length + world.zones.length + world.walls.length, 0)
    assert.equal(practice.meter.total, 0, id)
    assert.equal(target.hp, target.stats.hp, id)
    const balance = me.gold
    session.dispose()
    practice.command('gold')
    assert.equal(me.gold, balance)
  }
})

test('training rejects ranked, bots and extra seats, and ignores the AI difficulty setting', () => {
  for (const options of [
    { players: [pick], ranked: true },
    { players: [{ ...pick, bot: true }] },
    { players: [pick, { ...pick, team: 1 as const }] },
  ]) {
    const session = new LocalSession({ mode: 'duel', ...options }, 'practice')
    assert.equal(session.practice, undefined)
    assert.ok(!session.game.world.roster.some(u => u.dummy))
    session.dispose()
  }
  for (const difficulty of DIFFICULTIES) {
    const session = new LocalSession({ mode: 'duel', players: [pick], difficulty }, 'practice')
    assert.ok(session.practice)
    assert.ok(session.game.world.roster.every(u => !u.statScale))
    session.dispose()
  }
})

test('a second touch can reset the dummy without interrupting a held movement direction', () => {
  const { session, practice, me, advance } = start()
  const move = { x: -1, z: 0 }
  session.input({ move })
  advance(2)
  const x = me.x
  practice.command('dummy')
  advance(2)
  assert.ok(me.x < x)
  session.input({ move: { x: 0, z: 0 } })
  const stopped = me.x
  advance(2)
  assert.equal(me.x, stopped)
})
