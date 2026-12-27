import assert from 'node:assert/strict'
import test from 'node:test'
import { Game, STEP } from '../src/sim/game.ts'
import { pos } from '../src/sim/math.ts'
import type { Frame } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { fieldView } from '../src/broadcast/heat.ts'

const match = () => new Game({ mode: 'classic', players: [], seed: 186 })

for (const cover of ['brush', 'stealth'] as const) {
  test('blind hits, impact bursts and item links respect ' + cover + ' on the field and team TV', () => {
    const g = new Game({ mode: 'duel', players: [], seed: 186 })
    const [me, foe] = g.world.roster
    g.world.time = 30
    Object.assign(me, { x: 32, z: 15 })
    Object.assign(foe, { x: cover === 'brush' ? 32 : 37, z: cover === 'brush' ? 20 : 15 })
    const c = g.combat.context(me)
    if (cover === 'stealth') g.combat.apply(foe, foe, 'stealth', 5)
    assert(!g.view(0).units.some((u) => u.id === foe.id))
    me.items = ['ice', 'echo', 'blazing']
    c.damage(foe, 50, { type: 'magic', skill: true })
    c.fx('item-volt', me, 0.3, foe)
    c.fx('item-echo', foe, 2.8)
    const full = g.world
    assert(full.events.some((e) => e.type === 'hit'))
    const views = () => [g.view(0), fieldView(g.arena, full, 0)]
    for (const f of views()) {
      assert(!f.events.some((e) => e.x === foe.x && e.z === foe.z))
      assert(!f.events.some((e) => e.to?.x === foe.x && e.to.z === foe.z))
      assert(!f.events.some((e) => e.target === foe.id))
    }
    g.event('kill', me, foe, { target: foe.id, shutdown: 5, bounty: 200 })
    const bulletin = g.view(0).events.at(-1)!
    assert.deepEqual([bulletin.type, bulletin.bounty, bulletin.x, bulletin.z], ['kill', 200, -1, -1])
    g.combat.apply(me, foe, 'reveal', 1)
    Object.assign(me, { x: foe.x - 1, z: foe.z })
    for (const f of views()) {
      assert(f.events.some((e) => e.type === 'hit' && e.target === foe.id))
      assert(f.events.some((e) => e.tag === 'item-echo' && e.x === foe.x))
      assert(f.events.some((e) => e.tag === 'item-volt' && e.to?.z === foe.z))
    }
    assert.equal(full.events.find((e) => e.tag === 'item-volt')!.to?.x, foe.x)
    assert.equal(g.view(0).events.at(-1)!.x, foe.x)
  })
}

test('visible slots track this observation, including targets and reordered scoreboard entries', () => {
  const g = match()
  const { units, roster, shots } = g.world
  const me = roster[0],
    enemy = roster[5]
  const home = pos(enemy)
  units.reverse()
  Object.assign(enemy, pos(me), { gold: 1000, recap: { at: 0, total: 1, rows: [] } })
  shots.push({
    ...pos(me),
    id: g.uid(),
    team: 0,
    source: me.id,
    target: enemy.id,
    tag: 'basic',
    end: home,
    speed: 1,
  })
  g.event('attack', me, me, { target: enemy.id, to: home })
  const seen = g.view(0)
  assert.equal(
    seen.roster[5],
    seen.units.find((u) => u.id === enemy.id),
  )
  assert.equal(seen.roster[5].gold, 0)
  assert.ok(!('recap' in seen.roster[5]))
  assert.equal(seen.shots[0].target, enemy.id)
  assert.equal(seen.events[0].target, enemy.id)

  Object.assign(enemy, home)
  const hidden = g.view(0)
  const bot = g.view(0, true)
  for (const f of [hidden, bot]) {
    assert.ok(!f.units.some((u) => u.id === enemy.id))
    assert.equal(f.shots[0].target, 0)
    assert.deepEqual(f.shots[0].end, pos(me))
  }
  assert.equal(hidden.events[0].target, 0)
  assert.equal(hidden.events[0].to, undefined)
  assert.equal(hidden.roster[5].x, -1)
  assert.ok(!('recap' in hidden.roster[5]))
  assert.ok(!bot.roster.some((u) => u.id === enemy.id))
  assert.equal(seen.shots[0].target, enemy.id)
  assert.equal(seen.roster[5].x, me.x)
})

test('each bot observes earlier actions with fresh, recap-free heroes and the same team visibility', () => {
  const g = match()
  const first = g.world.roster[0]
  first.hp = 100
  const frames: Frame[] = []
  g['bots'].think = (f, arena, u) => {
    if (u.team !== first.team) return {}
    frames.push(f)
    if (u === first) {
      u.recap = { at: 0, total: 1, rows: [] }
      return { action: { type: 'heal' } }
    }
    return {}
  }
  g.step()
  assert.equal(frames.length, 5)
  const [before, after] = frames
  assert.notEqual(before.units, after.units)
  assert.notEqual(before.roster, after.roster)
  assert.notEqual(before.roster[0], after.roster[0])
  assert.ok(after.roster[0].hp > before.roster[0].hp)
  assert.equal(before.roster[0].healCd, 0)
  assert.equal(after.roster[0].healCd, 35)
  for (const f of frames) {
    assert.deepEqual(f.events, [])
    assert.deepEqual(
      f.roster.map((u) => u.id),
      g.players.slice(0, 5),
    )
    for (const hero of f.roster) {
      assert.equal(
        hero,
        f.units.find((u) => u.id === hero.id),
      )
      assert.notEqual(hero, g.get(hero.id))
      assert.ok(!('recap' in hero))
    }
  }
})

test('queued moves share only unchanged, frozen hero observations until a cast', () => {
  const g = match()
  const frames: Frame[] = []
  g['bots'].think = (f, arena, u) => {
    if (u.team !== 0) return {}
    frames.push(f)
    if (frames.length === 3) return { action: { type: 'skill', slot: 1 } }
    return { go: { x: 15, z: 16 } }
  }
  g.step()
  const [first, second, third, fourth] = frames
  assert.equal(first.roster[4], second.roster[4])
  assert.equal(second.roster[4], third.roster[4])
  assert.notEqual(first.roster[0], second.roster[0])
  assert.notEqual(third.roster[4], fourth.roster[4])
  assert.equal(Reflect.set(first.roster[4], 'hp', 0), false)
  assert.ok(second.roster[4].hp > 0)
  assert.notEqual(g.view(0, true).roster[4], fourth.roster[4])
})

test('simultaneous expirations preserve order and leave retained view lists intact', () => {
  const g = match()
  const me = g.world.roster[0]
  const added = [STEP, 0, STEP, 1].map((expires) => {
    const u = unit(g.uid(), 'melee', 0, me)
    u.expires = expires
    g.add(u)
    g.event('effect', me, me, { time: expires === STEP ? -3 : 0, tag: String(u.id) })
    return u.id
  })
  const retained = g.view(0)
  g.step()
  assert.deepEqual(
    g.world.units.slice(-2).map((u) => u.id),
    [added[1], added[3]],
  )
  assert.deepEqual(
    g.world.events.slice(0, 2).map((e) => e.tag),
    [String(added[1]), String(added[3])],
  )
  assert.equal(g.get(added[0]), undefined)
  assert.equal(g.get(added[2]), undefined)
  assert.deepEqual(
    retained.units.slice(-4).map((u) => u.id),
    added,
  )
  assert.deepEqual(
    retained.events.map((e) => e.tag),
    added.map(String),
  )
})

test('soldiers rank waves ahead of buildings and heroes, resolving equal distances in spawn order', () => {
  const g = new Game({ mode: 'duel', players: [], seed: 1 })
  const field = g['field']
  const soldier = unit(g.uid(), 'melee', 0, { x: 32, z: 15 })
  soldier.stats.range = 5 // keep the observing unit stationary across the choices
  g.add(soldier)
  const hero = g.world.roster[1]
  Object.assign(hero, { x: 33, z: 15 })
  const tower = g.world.units.find((u) => u.team === 1 && u.kind === 'tower')!
  Object.assign(tower, { x: 35, z: 15 })
  const first = unit(g.uid(), 'ranged', 1, { x: 36, z: 15 })
  const second = unit(g.uid(), 'siege', 1, { x: 28, z: 15 })
  g.add(first)
  g.add(second)
  const choose = () => {
    soldier.target = 0
    field.soldier(soldier)
    return soldier.target
  }
  assert.equal(choose(), first.id)
  second.x = 29
  field.soldier(soldier)
  assert.equal(soldier.target, first.id, 'retain a valid current target')
  assert.equal(choose(), second.id)
  first.hp = second.hp = 0
  assert.equal(choose(), tower.id)
  tower.hp = 0
  assert.equal(choose(), hero.id)
})

test('tower aggro and vision precede distance, including the outer edge of attack range', () => {
  const g = new Game({ mode: 'duel', players: [], seed: 1 })
  const tower = g.world.units.find((u) => u.team === 0 && u.kind === 'tower')!
  Object.assign(tower, { x: 32, z: 15 })
  const hero = g.world.roster[1]
  Object.assign(hero, { x: 33, z: 15 })
  const minion = unit(g.uid(), 'ranged', 1, { x: 36, z: 15 })
  g.add(minion)
  const choose = () => {
    tower.attackCd = 0
    g['field'].tower(tower)
    return tower.target
  }
  assert.equal(choose(), minion.id)
  tower.state.angry = 1
  tower.state.offender = hero.id
  assert.equal(choose(), hero.id)
  hero.buffs.untargetable = { until: 1, value: 1, source: hero.id }
  minion.r = 1
  tower.stats.range = 5
  minion.x = 38
  assert.equal(choose(), minion.id)
  minion.x += 0.001
  assert.equal(choose(), 0)
})
