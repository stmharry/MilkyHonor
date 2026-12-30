import assert from 'node:assert/strict'
import test from 'node:test'
import { Snapshots } from '../server/snapshots.ts'
import { validate } from '../server/validation.ts'
import { decodeReply, encodeReply, expand, frequent, VERSION } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { stickerIds } from '../src/sim/stickers.ts'
import type { Frame, GameEvent } from '../src/sim/types.ts'

test('v17 accepts only standalone sequenced preset stickers and boolean auto-emote preferences', () => {
  assert.equal(VERSION, 17)
  const valid = (input: unknown, extra: object = {}) =>
    validate({ v: VERSION, type: 'input', seq: 1, input, ...extra }, new Set())
  const at = { x: 1, z: 0 }
  const signal = { signal: { id: 'nice' } }
  const action = { action: { type: 'attack' } }
  assert(valid(signal))
  assert(valid({ move: at, ...action }))
  assert(valid({ go: at }))
  for (const sticker of stickerIds) assert(valid({ sticker }), sticker)
  for (const input of [{ sticker: 'gg' }, { autoEmote: true }, { autoEmote: false }]) {
    assert(valid(input))
    for (const extra of [{ v: 16 }, { seq: 0 }, { seq: 1.5 }, { type: 'sticker' }, { source: 1 }])
      assert(!valid(input, extra))
    for (const extra of [
      signal,
      action,
      { move: at },
      { go: at },
      { at },
      { x: 1 },
      { text: 'hello' },
      { team: 0 },
      { source: 1 },
    ])
      assert(!valid({ ...input, ...extra }))
  }
  assert(!valid({ sticker: 'gg', autoEmote: false }))
  for (const sticker of [
    'constructor',
    '__proto__',
    'nice',
    'GG',
    'hello',
    '',
    1,
    null,
    ['gg'],
    { id: 'gg' },
  ])
    assert(!valid({ sticker }))
  for (const autoEmote of [0, 1, 'true', 'false', null, {}, []]) assert(!valid({ autoEmote }))
  assert(!valid({ signal: { id: 'gg' } }))
  assert(!valid({ action: { type: 'sticker', tag: 'gg' } }))
})

function baseline(frame: Frame) {
  const reply = decodeReply(encodeReply({ type: 'frame', ack: 0, id: frame.roster[0].id, frame }))
  assert(reply.type === 'frame')
  return reply.frame
}

test('full frames and deltas accept only location-free stickers from a hero on the stated team', () => {
  const game = new Game({ mode: 'duel', players: [] })
  const hidden = game.view(0)
  const rival = hidden.roster.find((u) => u.team === 1)!
  assert(!hidden.units.some((u) => u.id === rival.id))
  Object.assign(game.get(rival.id)!, { x: 6, z: 15 })
  const frame = game.view(0)
  assert(frame.units.some((u) => u.id === rival.id))
  const tower = frame.units.find((u) => u.kind === 'tower')!
  const event: GameEvent = {
    id: 1,
    time: frame.time,
    type: 'sticker',
    source: rival.id,
    team: 1,
    target: 0,
    tag: 'gg',
    x: -1,
    z: -1,
  }
  assert.throws(() => baseline({ ...hidden, events: [event] }), /Invalid sticker event/)
  const events = stickerIds.map((tag, i) => ({ ...event, tag, id: i + 1 }))
  assert.deepEqual(baseline({ ...frame, events }).events, events)
  const ally = frame.roster.find((u) => u.team === 0)!
  const broadcast = (sticker: GameEvent) =>
    decodeReply(
      encodeReply({
        type: 'broadcast',
        code: '1234',
        timeline: { gold: [], events: [] },
        frame: { ...frame, events: [sticker] },
      }),
    )
  assert.equal(broadcast({ ...event, source: ally.id, team: 0 }).type, 'broadcast')
  assert.throws(() => broadcast({ ...event, tag: undefined }), /Invalid sticker event/)

  const feed = new Snapshots()
  feed.update({ ...frame, events: [event] })
  const before = feed.current!
  const delta = feed.update({
    ...frame,
    tick: frame.tick + 1,
    events: [event],
  })
  assert.deepEqual(delta.events, [event.id])
  assert.deepEqual(expand(before, delta).events, [event])
  assert.deepEqual(expand(before, { ...delta, events }).events, events)
  assert.throws(() => expand(before, { ...delta, roster: [] }), /Invalid sticker event/)
  for (const fields of [
    { tag: 'hello' },
    { tag: 'constructor' },
    { tag: null },
    { tag: ['gg'] },
    { id: 0 },
    { source: 0 },
    { source: 99999 },
    { source: tower.id, team: tower.team },
    { team: 0 },
    { team: 2 },
    { target: rival.id },
    { x: 0 },
    { z: 1 },
    { time: -1 },
    { time: frame.time + 1 },
    { to: { x: 1, z: 0 } },
    { amount: 0 },
    { text: 'gg' },
    { autoEmote: true },
  ]) {
    const bad = { ...event, ...fields } as GameEvent
    assert.throws(() => baseline({ ...frame, events: [bad] }))
    assert.throws(() => expand(before, { ...delta, events: [bad] }))
    assert.throws(() => expand(before, { ...delta, events: [[event.id, 0, fields]] }))
  }
  const x = 1 << frequent.indexOf('x')
  assert.throws(() => expand(before, { ...delta, events: [[event.id, x, 0]] }), /Invalid sticker event/)
  assert.deepEqual(before.events, [event])
})
