import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openingGate } from '../src/sim/rules.ts'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { recommended } from '../src/sim/items.ts'
import { pos } from '../src/sim/math.ts'
import { addPlayer, refresh } from '../src/sim/units.ts'
import type { HeroId, PickConfig, Slot, Team } from '../src/sim/types.ts'
import { ability } from '../src/sim/bots/abilities.ts'

const pick = (hero: HeroId, team: Team): PickConfig => ({
  hero,
  team,
  lane: 'mid',
  spell: 'flash',
  name: hero,
})
function duel(enemy: HeroId = 'mouse') {
  const g = new Game({ mode: 'duel', players: [pick('veil', 0), pick(enemy, 1)], seed: 22 })
  while (g.world.time < openingGate(g.world.mode)) g.step()
  const [u, v] = g.world.roster
  Object.assign(u, { x: 25, z: 15 })
  Object.assign(v, { x: 31, z: 15 })
  const tick = (n: number) => {
    while (n-- > 0) g.step()
  }
  const cast = (slot: Slot, aim = pos(v)) =>
    g.input(u.id, { action: { type: 'skill', slot, target: v.id, aim } })
  const events = () => g.world.events.filter((e) => e.type === 'hit' && e.source === u.id)
  return { g, u, v, tick, cast, events }
}

test('Veil is a thinner, faster melee assassin than Cat and builds for burst', () => {
  const { veil, cat } = heroes
  assert.equal(veil.role, 'assassin')
  assert.deepEqual(veil.lanes, ['jungle'])
  assert.ok(veil.hp < cat.hp * 0.9 && veil.armor < cat.armor && veil.mr < cat.mr)
  assert.ok(veil.speed > cat.speed && veil.ad / veil.interval > (1.14 * cat.ad) / cat.interval)
  assert.deepEqual(recommended('veil'), ['juicer', 'slippers', 'axe', 'chin', 'glaive', 'preserve'])
  assert.deepEqual(recommended('veil', 'duel'), ['axe', 'slippers', 'chin', 'edge', 'glaive', 'preserve'])
  const { g, u, v } = duel('cat')
  const cut = g.combat.damage(v, u, 126)
  const scratch = g.combat.damage(u, v, 126)
  assert.ok(cut / u.stats.hp > scratch / v.stats.hp)
})

test('leaving brush grants one armor-shredding basic and re-entry cannot spam it', () => {
  const { g, u, v, tick } = duel()
  Object.assign(u, { x: 22, z: 9 })
  tick(1)
  Object.assign(u, { x: 22, z: 12 })
  Object.assign(v, { x: 22, z: 14 })
  tick(1)
  g.combat.attack(u, v)
  assert.ok(u.buffs.haste && v.buffs.shred)
  assert.equal(u.state.veilReady, 0)
  assert.equal(u.state.veilAmbush, 0)
  assert.ok(g.world.events.some((e) => e.tag === 'veil-tear'))
  Object.assign(u, { x: 22, z: 9 })
  tick(2)
  assert.equal(u.state.veilAmbush, 0)
})

test('Hem Through Walls crosses terrain, damages each foe along the swept path once and readies a basic', () => {
  const { g, u, v, tick, cast, events } = duel()
  u.attackCd = 0.75
  const w = addPlayer(g.uid(), pick('dog', 1), g.arena)
  Object.assign(w, { x: 26.8, z: 15 })
  g.add(w)
  g.world.walls.push({ x: 28.6, z: 15, r: 0.85, until: g.world.time + 2, side: 1, id: g.uid() })
  cast(0, { x: 32, z: 15 })
  tick(5)
  assert.ok(u.x > 30)
  assert.equal(u.attackCd, 0)
  assert.deepEqual(
    events()
      .filter((e) => e.tag === 'veil-dart')
      .map((e) => e.target)
      .sort(),
    [v.id, w.id].sort(),
  )
  assert.equal(g.world.walls.length, 1)
  g.combat.attack(u, v)
  assert.ok(v.buffs.shred)
})

test('a nearby ally protects the target from isolated whip damage and stepping aside dodges it', () => {
  const solo = duel(),
    group = duel(),
    miss = duel()
  const friend = addPlayer(group.g.uid(), pick('dog', 1), group.g.arena)
  Object.assign(friend, { x: 30, z: 18 })
  group.g.add(friend)
  group.g.world.roster.push(friend)
  solo.cast(1)
  group.cast(1)
  miss.cast(1)
  miss.tick(2)
  assert.equal(miss.events().length, 0)
  miss.v.z += 2
  for (const match of [miss, solo, group]) match.tick(6)
  assert.equal(miss.events().length, 0)
  assert.ok(solo.events()[0].amount! > 1.27 * group.events()[0].amount!)
  assert.equal(solo.v.buffs.slow?.value, 0.5)
})

test('an isolated carry falls to the full combo with a starter knife. A tank survives it', () => {
  for (const hero of ['mouse', 'bean'] as const) {
    const { g, u, v, tick, cast, events } = duel(hero)
    u.items = ['knife']
    refresh(u)
    cast(0)
    tick(5)
    g.combat.attack(u, v)
    cast(1)
    tick(6)
    cast(2)
    assert.ok(u.buffs.untargetable)
    assert.equal(g.combat.damage(v, u, 9999), 0)
    tick(11)
    assert.ok(!u.buffs.untargetable && u.buffs.haste)
    assert.deepEqual(
      events().map((e) => e.tag),
      ['veil-dart', 'veil', 'veil-whip', 'veil-cross', 'veil-execute'],
    )
    assert.equal(v.hp === 0, hero === 'mouse', hero + ' hp ' + v.hp)
    assert.equal(u.cd[0] === 0, hero === 'mouse')
    const before = u.hp
    g.combat.damage(v, u, 500)
    assert.ok(u.hp < before)
  }
})

test('an escaped target cannot be followed to its fountain by the cross slash', () => {
  const { u, v, cast, tick, events } = duel()
  u.cd[0] = 5
  cast(2)
  tick(4)
  Object.assign(v, { x: 58, z: 15 })
  tick(6)
  assert.deepEqual(
    events().map((e) => e.tag),
    ['veil-cross'],
  )
  assert.ok(u.x < 36 && u.cd[0] > 0)
})

test('Veil AI opens with a dash, waits for the primed basic, then whips, executes or escapes', () => {
  const { u, v, g } = duel()
  const base = {
    u,
    f: g.world,
    foe: v,
    target: v,
    friends: [u],
    escape: { x: 19, z: 15 },
    difficulty: 'normal' as const,
    safe: () => true,
    danger: false,
    retreat: false,
  }
  assert.equal(ability(base)?.slot, 0)
  v.x = u.x + 2
  u.state.veilReady = g.world.time + 2
  assert.equal(ability(base), undefined)
  u.state.veilReady = 0
  u.cd[0] = 4
  assert.equal(ability(base)?.slot, 1)
  v.hp = 120
  assert.equal(ability(base)?.slot, 2)
  u.cd[0] = 0
  assert.deepEqual(ability({ ...base, retreat: true })?.aim, base.escape)
})

test('a minion can screen a carry and hard control can interrupt the tail windup', () => {
  const solo = duel(),
    guarded = duel(),
    stunned = duel()
  const minion = addPlayer(guarded.g.uid(), pick('dog', 1), guarded.g.arena)
  Object.assign(minion, { x: 28, z: 15, kind: 'melee', hero: undefined })
  guarded.g.add(minion)
  for (const fight of [solo, guarded, stunned]) fight.cast(1)
  stunned.u.buffs.stun = { source: stunned.v.id, until: stunned.g.world.time + 1, value: 1 }
  for (const fight of [solo, guarded, stunned]) fight.tick(6)
  assert.equal(stunned.events().length, 0)
  assert.deepEqual(
    guarded.events().map((e) => e.target),
    [minion.id, guarded.v.id],
  )
  assert.ok(guarded.events()[1].amount! < solo.events()[0].amount! * 0.4)
})
