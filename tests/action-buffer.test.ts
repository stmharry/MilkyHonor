import assert from 'node:assert/strict'
import test from 'node:test'
import { BUFFER_TICKS, bufferable } from '../src/sim/action-buffer.ts'
import { Game, LocalSession } from '../src/sim/game.ts'
import type { Action, HeroId, PickConfig } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'

const player: PickConfig = { team: 0, hero: 'frog', spell: 'flash', lane: 'mid', name: 'A' }
const q = { type: 'skill', slot: 0 } as const
const e = { type: 'skill', slot: 1 } as const
const spell = { type: 'spell' } as const

function duel(hero: HeroId = 'frog') {
  const g = new Game({
    mode: 'duel',
    players: [{ ...player, hero }, { ...player, hero: 'fish', team: 1, name: 'B' }],
  })
  g.world.tick = 200
  g.world.time = 10
  const [u, v] = g.world.roster
  Object.assign(u, { x: 28, z: 15 })
  Object.assign(v, { x: 32, z: 15 })
  const send = (action: Action) => g.input(u.id, { action })
  const queued = () => g.orders.queued(u)
  const casts = () => g.world.events.filter((ev) => ev.source === u.id && ev.type === 'cast')
  const step = (ticks = 1) => {
    for (let i = 0; i < ticks; i++) g.step()
  }
  return { g, u, v, send, queued, casts, step }
}

test('prediction only marks viable human edges, without mutating the snapshot', () => {
  const { g, u, v, send, queued } = duel()
  assert.equal(bufferable(u, q, g.world.time), false)
  g.combat.apply(v, u, 'stun', 0.1)
  const before = structuredClone(u)
  for (const action of [{ type: 'attack' }, { type: 'recall' }, { type: 'active' }, { type: 'skill' }] as const)
    assert.equal(bufferable(u, action, g.world.time), false)
  for (const change of [{ hp: 0 }, { mp: 0 }, { bot: true }])
    assert.equal(bufferable({ ...u, ...change }, q, g.world.time), false)
  assert.ok(bufferable(u, q, g.world.time))
  assert.deepEqual(u, before)
  send(q)
  assert.deepEqual(queued(), q)
  u.healCd = 2
  send({ type: 'heal' })
  assert.equal(queued(), undefined)
})

test('human actions wait through control and fire once on the first clear tick', () => {
  for (const key of ['stun', 'airborne', 'root', 'fear', 'taunt', 'stasis'] as const) {
    const { g, u, v, send, queued, casts, step } = duel()
    g.combat.apply(v, u, key, 0.1)
    const action = key === 'root' ? e : q
    assert.ok(bufferable(u, action, g.world.time), key)
    send(action)
    step()
    assert.deepEqual(queued(), action, key)
    assert.equal(casts().length, 0, key)
    step()
    assert.equal(queued(), undefined)
    assert.equal(u.lastCastAt, 10.1, key)
    step(4)
    assert.equal(casts().length, 1, key)
  }
})

test('tick +4 is inclusive and a blocked final attempt expires even while disabled', () => {
  assert.equal(BUFFER_TICKS, 4)
  for (const duration of [0.2, 0.21]) {
    const { g, u, v, send, queued, casts, step } = duel()
    g.combat.apply(v, u, 'stun', duration)
    send(q)
    step(3)
    assert.deepEqual(queued(), q)
    step()
    assert.equal(queued(), undefined)
    step(3)
    assert.deepEqual(casts().map((ev) => ev.time), duration === 0.2 ? [10.2] : [])
  }
})

test('only a new edge extends the deadline, including when multiple blockers overlap', () => {
  const { g, u, v, send, queued, casts, step } = duel()
  g.combat.apply(v, u, 'stun', 0.3)
  send(q)
  step(2)
  u.cd[1] = 0.1
  send(e)
  step(3)
  assert.deepEqual(queued(), e)
  step()
  assert.deepEqual(casts().map((ev) => [ev.time, ev.slot]), [[10.3, 1]])
})

test('the 180 ms cooldown cutoff applies to every slot and survives simultaneous control and refunds', () => {
  for (const action of [q, e, { type: 'skill', slot: 2 }, spell, { type: 'active' }, { type: 'heal' }] as const) {
    const { g, u, v, send, queued, step } = duel()
    u.items.push('sky')
    const set = (cd: number) => {
      u.cd.fill(cd)
      u.activeCd = u.spellCd = u.healCd = cd
    }
    set(0.181)
    g.combat.apply(v, u, 'stun', 0.05)
    assert.equal(bufferable(u, action, g.world.time), false)
    send(action)
    assert.equal(queued(), undefined)
    set(0)
    step(4)
    assert.deepEqual([...u.cd, u.activeCd, u.spellCd, u.healCd], [0, 0, 0, 0, 0, 0])
    set(0.18)
    send(action)
    step(3)
    assert.deepEqual(queued(), action)
    step()
    assert.equal(queued(), undefined)
    const cooldown = action.type === 'skill' ? u.cd[action.slot] :
      action.type === 'active' ? u.activeCd : action.type === 'spell' ? u.spellCd : u.healCd
    assert.ok(cooldown > 1, JSON.stringify(action))
  }
})

test('a new edge replaces the old action and aim, while steering remains independent', () => {
  const { g, u, v, send, queued, casts, step } = duel()
  g.combat.apply(v, u, 'airborne', 0.1)
  send({ type: 'heal' })
  send(spell)
  const aim = { x: 28, z: 20 }
  send({ ...q, aim })
  aim.z = 10
  g.input(u.id, { move: { x: 1, z: 0 } })
  step(2)
  assert.deepEqual(casts().map((ev) => ev.to), [{ x: 28, z: 20 }])
  assert.equal(u.healCd + u.spellCd, 0)
  assert.ok(u.x > 28 && u.moving)
  assert.equal(queued(), undefined)
  u.cd[1] = 0.1
  send(e)
  send(spell) // Flash cancels the pending roll and can follow a skill immediately.
  assert.ok(u.spellCd > 0)
  step(5)
  assert.equal(casts().length, 1)
})

test('a cast or basic holds the next skill for three ticks, independent of attack recovery', () => {
  for (const basic of [false, true]) {
    const { g, u, v, send, queued, step } = duel()
    v.x = 30
    if (basic) g.combat.attack(u, v)
    else send(q)
    send(e)
    step(2)
    assert.deepEqual(queued(), e)
    step()
    assert.equal(u.lastCastAt, 10.15)
    assert.equal(u.lastSlot, 1)
    assert.equal(queued(), undefined)
    if (basic) assert.ok(u.attackCd > 0)
  }
})

test('a dash can outlast the cast lock, and the first grounded tick releases the skill', () => {
  const { u, send, queued, casts, step } = duel()
  send(e)
  step(3)
  send(q)
  step()
  assert.deepEqual(queued(), q)
  step()
  assert.deepEqual(casts().map((ev) => ev.time), [10, 10.25])
  assert.ok(u.cd[0] > 0)
})

test('root still allows ordinary casts, and Cleanse bypasses all locks except stasis and its own cooldown', () => {
  const { g, u, v, send, queued, step } = duel()
  g.combat.apply(v, u, 'root', 1)
  send(q)
  assert.equal(u.lastCastAt, 10)
  send(spell)
  assert.deepEqual(queued(), spell)
  u.spell = 'cleanse'
  g.combat.apply(v, u, 'fear', 1)
  assert.equal(bufferable(u, spell, 10), false)
  send(spell)
  assert.equal(queued(), undefined)
  assert.equal(u.buffs.fear ?? u.buffs.root, undefined)
  assert.equal(u.spellCd, 38)
  u.spellCd = 0.05
  g.combat.apply(u, u, 'stasis', 0.1)
  send(spell)
  step()
  assert.deepEqual(queued(), spell)
  assert.equal(u.spellCd, 0)
  step()
  assert.equal(u.spellCd, 38)
})

test('loss of mana or a sold active discards the edge without retrying', () => {
  const { u, send, queued, step, casts } = duel()
  u.cd[0] = 0.05
  send(q)
  u.mp = 0
  step()
  assert.equal(queued(), undefined)
  u.mp = u.stats.mp
  u.items.push('sky')
  u.activeCd = 0.05
  send({ type: 'active' })
  send({ type: 'sell', index: 0 })
  u.items.push('stasis')
  step(4)
  assert.equal(casts().length + u.activeCd, 0)
})

test('invalid locks cannot switch to a nearby enemy or revive on regaining sight', () => {
  for (const reason of ['range', 'stealth', 'dead', 'missing', 'automatic'] as const) {
    const { g, u, v, send, queued, step, casts } = duel('cat')
    u.cd[0] = 0.1
    send(reason === 'automatic' ? q : { ...q, target: reason === 'missing' ? 12345 : v.id })
    if (reason !== 'missing') assert.equal(queued()?.target, v.id)
    g.add(unit(g.uid(), 'melee', 1, { x: 30, z: 15 }))
    if (reason === 'range') v.x = 38
    if (reason === 'dead') g.down(v, u)
    if (reason === 'stealth' || reason === 'automatic') g.combat.apply(v, v, 'stealth', 0.1)
    step()
    assert.equal(queued(), undefined, reason)
    v.x = 32
    step(4)
    assert.equal(casts().length, 0, reason)
  }
})

test('a lost Smite target cannot redirect the pending spell to a hero', () => {
  const { g, u, send, queued, step } = duel()
  const mob = unit(g.uid(), 'red', 2, { x: 30, z: 15 })
  g.add(mob)
  u.spell = 'smite'
  u.spellCd = 0.05
  send({ ...spell, target: mob.id })
  assert.equal(queued()?.target, mob.id)
  mob.hp = 0
  step()
  assert.equal(u.spellCd, 0)
  assert.equal(queued(), undefined)
})

test('stop, clear, death and bot takeover discard pending inputs, and bots cannot buffer', () => {
  for (const cancel of ['stop', 'clear', 'death', 'bot'] as const) {
    const { g, u, v, send, queued, casts, step } = duel()
    u.cd[0] = 0.05
    send(q)
    assert.deepEqual(queued(), q)
    if (cancel === 'stop') send({ type: 'stop' })
    if (cancel === 'clear') g.orders.clear(u)
    if (cancel === 'death') g.down(u, v)
    if (cancel === 'bot') {
      g.setBot(u.id, true)
      g.orders.input(u, { action: q })
      assert.equal(queued(), undefined)
      g.setBot(u.id, false)
    }
    assert.equal(queued(), undefined)
    step(5)
    assert.equal(casts().length, 0)
  }
})

test('an instant revival discards the old input while a same-life save preserves it and steering', () => {
  for (const save of ['revive', 'shell', 'preserve'] as const) {
    const { g, u, v, send, queued, casts, step } = duel()
    if (save === 'revive') g.combat.apply(u, u, save, 2, 0.4)
    else u.items.push(save)
    g.input(u.id, { move: { x: 1, z: 0 } })
    u.cd[0] = 0.05
    send(q)
    g.combat.damage(v, u, u.stats.hp * 2, { type: 'true' })
    assert.ok(u.hp > 0)
    assert.deepEqual(queued(), save === 'preserve' ? q : undefined)
    step()
    assert.ok(u.moving)
    assert.equal(casts().length, save === 'preserve' ? 1 : 0)
  }
})

test('practice honors its free-cast deadline and resetting clears a pending input', () => {
  const session = new LocalSession({ mode: 'duel', players: [player] }, 'practice')
  const g = session.game
  const u = g.world.roster[0]
  session.practice!.command('zeroCd')
  session.input({ action: q })
  const at = u.lastCastAt
  session.advance(0.1)
  u.mp = 0
  session.input({ action: q })
  assert.deepEqual(g.orders.queued(u), q)
  session.advance(0.15)
  assert.equal(u.lastCastAt, at + 0.25)
  assert.equal(u.mp, u.stats.mp)
  assert.equal(u.cd[0], 0.25)
  session.input({ action: e })
  assert.deepEqual(g.orders.queued(u), e)
  session.practice!.command('reset')
  session.advance(0.25)
  assert.equal(g.orders.queued(u), undefined)
  assert.equal(u.lastCastAt, -100)
  session.dispose()
})
