import assert from 'node:assert/strict'
import test from 'node:test'
import { Snapshots } from '../server/snapshots.ts'
import { decodeReply, encodeReply, expand, type Reply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { pos } from '../src/sim/math.ts'
import type { Frame, Mode, Team, Unit } from '../src/sim/types.ts'

function match(mode: Mode, team: Team = 0) {
  const game = new Game({
    mode,
    seed: 157,
    players: [
      { team: 0, hero: 'mouse', name: 'Blue', lane: 'mid', spell: 'flash' },
      { team: 1, hero: 'soy', name: 'Red', lane: 'mid', spell: 'flash' },
    ],
  })
  const { roster } = game.world
  return { game, team, me: roster[team], foe: roster[1 - team] }
}

function binary(reply: Reply) {
  const bytes = encodeReply(reply)
  assert(bytes instanceof Uint8Array)
  return Uint8Array.from(bytes)
}

function subscribe({ game, team, me }: ReturnType<typeof match>) {
  const feed = new Snapshots()
  function baseline() {
    const bytes = binary({ type: 'frame', id: me.id, ack: 0, frame: feed.current! })
    const reply = decodeReply(bytes)
    assert(reply.type === 'frame')
    assert.deepEqual(reply.frame, feed.current)
    return { bytes, frame: reply.frame }
  }

  feed.update(game.view(team))
  const initial = baseline()
  let live = initial.frame
  let fresh = initial.frame
  function next() {
    game.world.time = ++game.world.tick / 20
    const bytes = binary({ type: 'delta', ack: 0, delta: feed.update(game.view(team)) })
    const reply = decodeReply(bytes)
    assert(reply.type === 'delta')
    // A reconnect starts from the projected mirror at the previous tick.
    // Its first delta must yield the same state as uninterrupted playback.
    live = expand(live, reply.delta)
    assert.deepEqual(expand(fresh, reply.delta), live)
    const full = baseline()
    fresh = full.frame
    assert.deepEqual(live, fresh)
    return { frame: live, delta: reply.delta, packets: { frame: full.bytes, delta: bytes } }
  }
  return { initial, next }
}

function hidden(frame: Frame, foe: Unit) {
  assert(!frame.units.some((u) => u.id === foe.id))
  const row = frame.roster.find((u) => u.id === foe.id)!
  assert.deepEqual(pos(row), { x: -1, z: -1 })
  assert.deepEqual(row.dir, { x: 0, z: 0 })
  assert.equal(row.moving, false)
  assert.equal(row.hp, row.stats.hp)
  assert.equal(row.lastSlot, 0)
  assert.equal(row.target, 0)
  assert.deepEqual(row.buffs, {})
  return row
}

test('hidden combat changes leave Classic frames and deltas identical while public scores advance', () => {
  const control = match('classic', 1)
  const changed = match('classic', 1)
  const { foe, me } = changed
  Object.assign(foe, {
    x: 15,
    z: 95,
    moving: true,
    dir: { x: 1, z: 0 },
    target: me.id,
    hp: 123,
    mp: 45,
    shield: 80,
    shieldUntil: 3,
    lastSlot: 2,
    lastCastAt: 0,
    attackCd: 0.8,
    cd: [2, 3, 4],
    gold: 17,
    xp: 52,
    recallUntil: 5,
  })
  foe.buffs.slow = { source: me.id, until: 2, value: 0.3 }
  foe.state.lock = me.id
  me.target = foe.id
  const a = subscribe(control)
  const b = subscribe(changed)
  assert.deepEqual(b.initial.bytes, a.initial.bytes)
  hidden(b.initial.frame, foe)

  foe.x += 3
  foe.hp = 1
  foe.lastSlot = 1
  foe.cd[1] = 8
  foe.buffs.slow.value = 0.5
  assert.deepEqual(b.next().packets, a.next().packets)

  for (const side of [control, changed]) {
    side.game.world.kills[0] = side.foe.score.kills = side.foe.state.streak = 3
    side.foe.score.earned = 1200
    side.foe.items = ['echo']
  }
  const scored = b.next()
  assert.deepEqual(scored.packets, a.next().packets)
  const row = hidden(scored.frame, foe)
  assert.deepEqual(row.state, { streak: 3 })
  assert.deepEqual(row.score, foe.score)
  assert.deepEqual(row.items, foe.items)
  assert.deepEqual(scored.frame.kills, [3, 0])
})

test('private ARAM redraws change neither enemy frames nor deltas in sight or in fog', () => {
  const control = match('aram')
  const changed = match('aram')
  const { game, foe } = changed
  const redraw = (roll: number) => game.input(foe.id, { action: { type: 'reroll', level: 3, roll } })
  redraw(0)
  assert.notDeepEqual(foe.offer?.choices, control.foe.offer?.choices)
  const a = subscribe(control)
  const b = subscribe(changed)
  assert.deepEqual(b.initial.bytes, a.initial.bytes)
  assert.equal(hidden(b.initial.frame, foe).offer, undefined)
  for (const side of [control, changed]) Object.assign(side.foe, pos(side.me))
  const seen = b.next()
  assert.deepEqual(seen.packets, a.next().packets)
  const rival = seen.frame.units.find((u) => u.id === foe.id)!
  assert.equal(rival.offer, undefined)
  assert.equal(rival.rerolls, undefined)
  assert.deepEqual(seen.frame.roster[0].offer, changed.me.offer)
  redraw(1)
  assert.equal(foe.rerolls, 0)
  assert.deepEqual(b.next().packets, a.next().packets)
  for (const side of [control, changed]) Object.assign(side.foe, side.foe.spawn)
  const fog = b.next()
  assert.deepEqual(fog.packets, a.next().packets)
  assert.equal(hidden(fog.frame, foe).rerolls, undefined)
})

test('fully hidden shots, zones and events produce no packet differences until a sticker becomes visible', () => {
  const control = match('duel')
  const changed = match('duel')
  const { game, me, foe } = changed
  const cast = game.combat.context(foe)
  cast.projectile('soy', me, 21, () => {})
  cast.zone('soy-fog', foe, 2, 1.8, 0.5, () => {})
  cast.fx('item-echo', foe, 2.8)
  game.input(foe.id, { sticker: 'gg' })
  const a = subscribe(control)
  const b = subscribe(changed)
  assert.deepEqual(b.initial.bytes, a.initial.bytes)
  game.world.shots[0].x -= 1
  game.world.zones[0].r += 1
  game.event('cast', foe, foe, { tag: 'soy', slot: 1, to: pos(foe) })
  const fog = b.next()
  assert.deepEqual(fog.packets, a.next().packets)
  assert.deepEqual(fog.frame.shots, [])
  assert.deepEqual(fog.frame.zones, [])
  assert.deepEqual(fog.frame.events, [])

  const sticker = game.world.events.find((e) => e.type === 'sticker')!
  // The rival's earlier sticker must survive a newer visible event ID.
  game.input(me.id, { sticker: 'sly' })
  const ally = game.world.events.at(-1)!
  assert.equal(ally.source, me.id)
  assert.deepEqual(b.next().frame.events, [ally])
  foe.x = 8
  const reveal = b.next()
  assert.deepEqual(reveal.delta.events, [sticker])
  assert.deepEqual(
    reveal.frame.events.filter((e) => e.source === foe.id),
    [sticker],
  )
  assert.deepEqual(pos(sticker), { x: -1, z: -1 })
  const held = b.next()
  assert.deepEqual(held.delta.events, [])
  assert.deepEqual(held.frame.events, reveal.frame.events)
})

test('entering brush clears stale targets, linked effects and stickers before a fresh reveal', () => {
  const side = match('duel')
  const { game, me, foe } = side
  Object.assign(me, { x: 28, z: 15, target: foe.id })
  Object.assign(foe, { x: 32, z: 15, target: me.id, moving: true, hp: 625, lastSlot: 2 })
  const cast = game.combat.context(me)
  cast.projectile('mouse', foe, 21, () => {})
  cast.fx('item-volt', me, 0.3, foe)
  game.event('attack', me, me, { target: foe.id, to: pos(foe), tag: 'mouse' })
  game.input(foe.id, { sticker: 'smug' })
  const feed = subscribe(side)
  const seen = feed.initial.frame
  assert.equal(seen.roster[0].target, foe.id)
  assert.equal(seen.shots[0].target, foe.id)
  assert.deepEqual(seen.events.find((e) => e.type === 'attack')?.to, pos(foe))
  assert.equal(seen.events.find((e) => e.type === 'effect')?.target, foe.id)
  const sticker = seen.events.find((e) => e.type === 'sticker')
  assert(sticker)

  foe.z = 20
  game.world.shots[0].end = pos(foe)
  const fog = feed.next()
  assert(fog.delta.units.removed.includes(foe.id))
  hidden(fog.frame, foe)
  assert.equal(fog.frame.roster[0].target, 0)
  const shot = fog.frame.shots[0]
  assert.equal(shot.target, 0)
  assert.deepEqual(shot.end, pos(shot))
  assert(!fog.frame.events.some((e) => e.type === 'sticker' || e.type === 'effect' || e.target === foe.id || e.to))

  Object.assign(foe, { x: 33, z: 15, moving: false, hp: 410, lastSlot: 1 })
  game.world.shots[0].end = pos(foe)
  const reveal = feed.next()
  const body = reveal.frame.units.find((u) => u.id === foe.id)!
  assert(reveal.delta.units.added.some((u) => u.id === foe.id))
  assert.equal(reveal.frame.roster[1], body)
  assert.deepEqual(pos(body), pos(foe))
  assert.equal(body.hp, 410)
  assert.equal(body.lastSlot, 1)
  assert.deepEqual(
    reveal.frame.events.filter((e) => e.type === 'sticker'),
    [sticker],
  )
  assert.equal(seen.shots[0].target, foe.id)
  assert.equal(seen.roster[1].hp, 625)
})
