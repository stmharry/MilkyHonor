import assert from 'node:assert/strict'
import test from 'node:test'
import type { ActionPlan } from '../src/net/feedback.ts'
import { planAction } from '../src/net/plan-action.ts'
import { Game } from '../src/sim/game.ts'
import { quote } from '../src/sim/items.ts'
import { pos } from '../src/sim/math.ts'
import { HERO_IDS, SPELLS, type Action, type HeroId } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'

function duel(hero: HeroId = 'frog', distance = 2) {
  const g = new Game({
    mode: 'duel',
    players: [
      { team: 0, lane: 'mid', hero, name: 'A', spell: 'flash' },
      { team: 1, lane: 'mid', hero: 'fish', name: 'B', spell: 'heal' },
    ],
  })
  const [me, foe] = g.world.roster
  g.world.time = 11
  Object.assign(me, { x: 28, z: 15 })
  Object.assign(foe, { x: 28 + distance, z: 15 })
  return { g, me, foe }
}

function freeze(value: unknown) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return
  Object.freeze(value)
  for (const child of Object.values(value)) freeze(child)
}

// Compare against the real server order, including its first synchronous
// displacement. Leave arrival callbacks and match-clock ticks for the server.
function compare(g: Game, action: Action) {
  const frame = structuredClone(g.view(0))
  freeze(frame)
  const me = g.world.roster[0]
  const plan = planAction(frame, frame.units[0], action, 42)
  const before = g.world.events.length
  const c = g.combat.context(me)
  const { dash, move } = c
  let motion: ActionPlan['motion']
  c.dash = (u, to, duration, through = false, arrive) => {
    if (u === me) motion ??= { to: pos(to), duration, through }
    dash(u, to, duration, through, arrive)
  }
  c.move = (u, to, through = false) => {
    move(u, to, through)
    if (u === me) motion ??= { to: pos(u), duration: 0, through }
  }
  g.input(me.id, { action })
  if (['attack', 'last', 'push'].includes(action.type)) g.orders.tick(me)
  c.dash = dash
  c.move = move
  const event = g.world.events
    .slice(before)
    .find(
      (e) =>
        e.source === me.id &&
        (['cast', 'attack', 'spell', 'recall', 'buy'].includes(e.type) ||
          (e.type === 'effect' && e.tag?.startsWith('item-'))),
    )
  const label = me.hero + ' ' + JSON.stringify(action)
  assert.deepEqual(plan?.event, event && { ...event, id: -42 }, label)
  assert.deepEqual(plan?.motion, motion, label)
  if (event?.type === 'cast' || event?.type === 'attack') assert.deepEqual(plan?.facing, me.dir, label)
  if (event?.type === 'attack') assert.equal(plan?.ranged, me.stats.range > 3)
  return plan
}

test('each hero and slot matches the cast, facing and first displacement on a frozen view', () => {
  for (const hero of HERO_IDS) {
    for (const slot of [0, 1, 2] as const) {
      const { g, me, foe } = duel(hero)
      const ally = (hero === 'egg' && slot === 2) || (hero === 'bottle' && slot === 0)
      const plan = compare(g, { type: 'skill', slot, aim: { x: 42, z: 17 }, target: ally ? me.id : foe.id })
      assert.equal(plan?.event.type, 'cast', hero + slot)
    }
    assert(compare(duel(hero).g, { type: 'attack' }))
  }
})

test('movement depends on hits, recasts and copied skills', () => {
  for (const distance of [2, 12]) {
    const { g } = duel('powder', distance)
    const plan = compare(g, { type: 'skill', slot: 0, aim: { x: 29, z: 15 } })
    assert.equal(plan?.motion?.duration, distance === 2 ? undefined : 0.4)
  }
  const { g, me } = duel('tea')
  const cast: Action = { type: 'skill', slot: 0, aim: { x: 25, z: 14 } }
  assert(!compare(g, cast)?.motion)
  me.cd[0] = 0
  g.world.time += 0.5
  assert.equal(compare(g, cast)?.motion?.duration, 0)

  const copy = duel('little')
  copy.foe.hero = 'frog'
  copy.g.input(copy.foe.id, { action: { type: 'skill', slot: 1 } })
  assert.equal(compare(copy.g, { type: 'skill', slot: 1, aim: { x: 27, z: 12 } })?.motion?.duration, 0.25)
})

test('root blocks dash-aim skills but allows Skyfall, and Dog waits for the chase windup', () => {
  const { g, me } = duel()
  me.buffs.root = { until: 12, source: 2, value: 1 }
  assert.equal(compare(g, { type: 'skill', slot: 1 }), undefined)
  assert.equal(compare(g, { type: 'skill', slot: 2 })?.motion?.duration, 0.55)
  const dog = duel('dog', 6)
  const plan = compare(dog.g, { type: 'skill', slot: 2 })
  assert.equal(plan?.event.target, dog.foe.id)
  assert.equal(plan?.motion, undefined)
})

test('trap placement cannot expire a mine on the input frame', () => {
  const { g, me } = duel('trickster')
  for (let i = 0; i < 4; i++)
    g.world.zones.push({
      ...pos(me),
      r: 1,
      id: g.uid(),
      team: 0,
      tag: 'trickster-mine',
      source: me.id,
      start: i,
      until: 20,
    })
  assert(compare(g, { type: 'skill', slot: 0 }))
  assert.equal(g.world.zones[0].until, g.world.time)
})

test('attack priority precedes reach, while last and push select their own targets', () => {
  for (const type of ['attack', 'last', 'push'] as const) {
    const { g, me, foe } = duel('mouse', 5)
    const near = unit(g.uid(), 'melee', 1, { x: 29, z: 15 })
    const low = unit(g.uid(), 'ranged', 1, { x: 31, z: 15 })
    low.hp = 1
    g.add(near)
    g.add(low)
    const tower = g.world.units.find((u) => u.team === 1 && u.kind === 'tower')!
    tower.x = me.x + 4
    const expected = { attack: foe, last: low, push: tower }
    assert.equal(compare(g, { type })?.event.target, expected[type].id)
  }
  const { g, me } = duel('frog', 6)
  const creep = unit(g.uid(), 'melee', 1, { x: 29, z: 15 })
  g.add(creep)
  assert.equal(compare(g, { type: 'attack' }), undefined)
  me.state.lock = creep.id
  assert.equal(compare(g, { type: 'attack' })?.event.target, creep.id)
  assert.equal(compare(g, { type: 'attack' }), undefined)
})

test('lock-ons respect vision, manual aim, range and ally fallback', () => {
  for (const type of ['attack', 'skill', 'spell'] as const) {
    const { g, me, foe } = duel('cat', 3)
    me.spell = 'smite'
    foe.buffs.stealth = { until: 20, source: foe.id, value: 1 }
    assert(!g.view(0).units.some((u) => u.id === foe.id))
    assert.equal(compare(g, { type, target: foe.id, ...(type === 'skill' ? { slot: 0 } : {}) }), undefined)
  }
  const { g, foe } = duel('cat', 11)
  assert.equal(compare(g, { type: 'skill', slot: 0, target: foe.id }), undefined)
  foe.x = 30
  const creep = unit(g.uid(), 'melee', 1, { x: 33, z: 15 })
  g.add(creep)
  assert.equal(compare(g, { type: 'skill', slot: 0, aim: pos(creep) })?.event.target, creep.id)
  const ally = duel('bottle')
  assert.deepEqual(compare(ally.g, { type: 'skill', slot: 0, target: ally.foe.id })?.event.to, pos(ally.me))
})

test('crowd control, cooldowns, cast lockout, death and resources gate the same orders', () => {
  const dash: Action = { type: 'skill', slot: 1 }
  for (const key of ['stun', 'airborne', 'stasis', 'taunt', 'root', 'silence'] as const) {
    const { g, me } = duel()
    me.buffs[key] = { until: 12, source: 2, value: 1 }
    assert.equal(compare(g, dash), undefined)
    me.spell = 'cleanse'
    assert.equal(compare(g, { type: 'spell' })?.event.tag, key === 'stasis' ? undefined : 'cleanse')
  }
  const { g, me } = duel()
  me.cd[1] = me.spellCd = me.activeCd = me.healCd = 1
  me.items.push('sky')
  for (const action of [dash, { type: 'spell' }, { type: 'active' }, { type: 'heal' }] as const)
    assert.equal(compare(g, action), undefined)
  me.cd[1] = 0
  me.lastCastAt = g.world.time - 0.1
  assert.equal(compare(g, dash), undefined)
  me.lastCastAt = 0
  me.mp = 0
  assert.equal(compare(g, dash), undefined)
  me.hp = 0
  assert.equal(compare(g, { type: 'recall' }), undefined)
  assert.equal(compare(g, { type: 'attack' }), undefined)
})

test('spells, restore, recall and item activations use the initiating event', () => {
  for (const spell of SPELLS) {
    const { g, me } = duel()
    me.spell = spell
    me.hp -= 100
    const mob = unit(g.uid(), 'red', 2, { x: 31, z: 16 })
    g.add(mob)
    const plan = compare(g, { type: 'spell' })
    assert.equal(plan?.event.tag, spell)
    if (spell === 'smite') assert.deepEqual(plan.event.to, pos(mob))
  }
  const { g, me } = duel()
  me.hp -= 300
  assert.equal(compare(g, { type: 'heal' })?.event.tag, 'restore')
  assert.equal(compare(g, { type: 'recall' })?.event.type, 'recall')
  assert.equal(compare(g, { type: 'active' }), undefined)
  for (const id of ['horn', 'bucket', 'sky', 'stasis']) {
    const item = duel()
    item.me.items.push(id)
    assert.equal(compare(item.g, { type: 'active' })?.event.tag, 'item-' + id)
  }
})

test('Flash keeps the event aim and constrains the blink landing at walls', () => {
  const { g, me } = duel()
  g.world.walls.push({ x: 32.8, z: 15, side: 0, r: 0.7, until: 19, id: g.uid() })
  const flash: Action = { type: 'spell', aim: { x: 60, z: 15 } }
  me.buffs.root = { until: 12, value: 1, source: 2 }
  assert.equal(compare(g, flash), undefined)
  delete me.buffs.root
  const plan = compare(g, flash)!
  assert.deepEqual(plan.event.to, { x: 33, z: 15 })
  assert.notDeepEqual(plan.motion?.to, plan.event.to)
  assert.deepEqual(plan.facing, { x: 1, z: 0 })
})

test('shop uses discounted component prices even while dead and rejects invalid transactions', () => {
  const { g, me } = duel('mouse')
  me.hp = 0
  me.items = ['knife']
  const item = 'axe'
  me.gold = quote(me, item, true).cost - 1
  assert.equal(compare(g, { type: 'buy', item }), undefined)
  me.gold++
  assert.equal(compare(g, { type: 'buy', item })?.event.amount, 1)
  assert.equal(compare(g, { type: 'sell', index: me.items.indexOf(item) })?.event.amount, -1)
  assert.equal(compare(g, { type: 'sell', index: 5 }), undefined)
  assert.equal(compare(g, { type: 'buy', item: 'constructor' }), undefined)
})

test('malformed and control-only inputs produce no feedback', () => {
  const { g, me } = duel()
  const frame = g.view(0)
  for (const action of [
    { type: 'skill' },
    { type: 'skill', slot: 3 },
    { type: 'skill', slot: 0, aim: { x: NaN, z: 1 } },
    { type: 'spell', aim: { x: 0, z: Infinity } },
    { type: 'attack', target: -1 },
    { type: 'lock', target: 2 },
    { type: 'stop' },
  ] as Action[])
    assert.equal(planAction(frame, me, action, 1), undefined)
  assert.equal(planAction(frame, me, { type: 'recall' }, 0), undefined)
  frame.winner = 0
  assert.equal(planAction(frame, me, { type: 'recall' }, 1), undefined)
})
