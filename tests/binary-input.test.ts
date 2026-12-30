import assert from 'node:assert/strict'
import test from 'node:test'
import { validate } from '../server/validation.ts'
import { moveKey } from '../src/net/binary-input.ts'
import { decodeCommand, encodeCommand, VERSION } from '../src/net/protocol.ts'
import { actions, signals } from '../src/net/vocabulary.ts'
import { items } from '../src/sim/items.ts'
import { stickerIds } from '../src/sim/stickers.ts'
import type { Action, Input, Signal } from '../src/sim/types.ts'

const shop = new Set(Object.keys(items))
const aim = { x: -256, z: 123.45 }
const go = { x: 0, z: 256 }
const move = { x: -1, z: 0 }

function packet(input: Input, seq = 1) {
  const bytes = encodeCommand({ type: 'input', seq, input })
  assert(bytes instanceof Uint8Array)
  return bytes
}

function roundTrip(input: Input, seq = 1) {
  const bytes = packet(input, seq)
  const cmd = decodeCommand(bytes)
  assert(validate(cmd, shop))
  assert(cmd.type === 'input')
  assert.equal(cmd.seq, seq)
  assert.equal(cmd.v, VERSION)
  return cmd.input
}

test('stick keys match the two signed bytes on the wire, including releases and small turns', () => {
  assert.deepEqual([...packet({ move })], [1, VERSION, 1, 1, 129, 0])
  assert.deepEqual(roundTrip({ move }), { move })
  for (const stick of [move, { x: 0, z: -1 }, { x: -0.6, z: 0.8 }, { x: 0, z: 0 }]) {
    const bytes = packet({ move: stick }, 128)
    assert.equal(bytes.length, 7)
    assert.equal(moveKey(stick), bytes[5] | (bytes[6] << 8))
  }
  assert.equal(moveKey({ x: 0.5, z: -0.25 }), moveKey({ x: 0.501, z: -0.251 }))
  assert.notEqual(moveKey({ x: 0.5, z: -0.25 }), moveKey({ x: 0.51, z: -0.25 }))
  for (const stick of [
    { x: 0.02, z: 0 },
    { x: -0.014, z: 0.014 },
  ]) {
    assert.equal(moveKey(stick), 0)
    assert.deepEqual(roundTrip({ move: stick }), { move: { x: 0, z: 0 } })
  }
  for (const stick of [
    { x: 0.02001, z: 0 },
    { x: -0.018, z: 0.009 },
  ]) {
    const decoded = roundTrip({ move: stick }).move!
    assert(Math.hypot(decoded.x, decoded.z) > 0.02)
    assert.notEqual(moveKey(stick), 0)
  }
})

test('only rounding overflow is normalized and ordinary analog magnitudes survive', () => {
  const stick = { x: Math.SQRT1_2, z: -Math.SQRT1_2 }
  assert.deepEqual([...packet({ move: stick }).slice(-2)], [90, 166])
  const diagonal = roundTrip({ move: stick }).move!
  assert(Math.abs(diagonal.x - stick.x) < 1e-12 && Math.abs(diagonal.z - stick.z) < 1e-12)
  assert.deepEqual(roundTrip({ move: { x: -0.25, z: 0.5 } }), { move: { x: -32 / 127, z: 64 / 127 } })
  for (const invalid of [
    { x: 1, z: 1 },
    { x: 1.001, z: 0 },
    { x: NaN, z: 0 },
    { x: 0, z: Infinity },
  ]) {
    assert.throws(() => moveKey(invalid))
    assert.throws(() => packet({ move: invalid }))
  }
  // Even though its length is below 127 + sqrt(0.5), (127,12) is unreachable.
  for (const [x, z] of [
    [128, 0],
    [0, 128],
    [127, 127],
    [127, 12],
    [165, 91],
  ])
    assert.throws(() => decodeCommand(Uint8Array.of(1, VERSION, 1, 1, x, z)))
})

test('movement and destinations can each accompany an action without losing zero targets or slots', () => {
  for (const type of ['attack', 'last', 'push', 'skill', 'spell', 'active'] as const) {
    const base: Action = type === 'skill' ? { type, slot: 0 } : { type }
    for (const options of [{}, { aim }, { target: 0 }, { aim, target: 0x7fffffff }]) {
      const action = { ...base, ...options }
      for (const input of [{ action }, { move, action }, { go, action }]) assert.deepEqual(roundTrip(input), input)
    }
  }
  assert.deepEqual(roundTrip({ go }, Number.MAX_SAFE_INTEGER), { go })
  assert.deepEqual(roundTrip({ go: { x: 5.124, z: -3.987 } }), { go: { x: 5.12, z: -3.99 } })
})

test('orders, shop trades and bridge hands preserve required and optional values', () => {
  const orders: Action[] = [
    { type: 'heal' },
    { type: 'recall' },
    { type: 'stop' },
    { type: 'lock', target: 0 },
    { type: 'buy', item: 'knife' },
    { type: 'buy', item: 'cappa' },
    { type: 'sell', index: 0 },
    { type: 'swap', from: 'axe', item: 'shell', index: 5 },
    { type: 'augment', level: 3, slot: 2 },
    { type: 'augment', level: 7, slot: 1, roll: 0 },
    { type: 'augment', level: 11, slot: 0, roll: 2 },
    { type: 'reroll', level: 15, roll: 1 },
  ]
  for (const action of orders) assert.deepEqual(roundTrip({ move, action }), { move, action })
})

test('signals, stickers and both preference values remain standalone sequenced inputs', () => {
  for (const id of signals) {
    const signal: Signal = id === 'beacon' ? { id, at: go } : id === 'enemySpell' ? { id, target: 6 } : { id }
    assert.deepEqual(roundTrip({ signal }), { signal })
  }
  for (const sticker of stickerIds) assert.deepEqual(roundTrip({ sticker }), { sticker })
  for (const autoEmote of [false, true]) assert.deepEqual(roundTrip({ autoEmote }), { autoEmote })
})

test('invalid flag combinations and action payloads fail at the wire boundary', () => {
  const invalid: Input[] = [
    {},
    { move, go },
    { move, sticker: 'gg' },
    { signal: { id: 'nice' }, autoEmote: false },
    { signal: { id: 'beacon' } },
    { signal: { id: 'red', at: go } },
    { action: { type: 'lock' } },
    { action: { type: 'heal', target: 0 } },
    { action: { type: 'recall', aim } },
    { action: { type: 'skill' } },
    { action: { type: 'attack', target: 0x80000000 } },
    { action: { type: 'buy', item: 'unknown' } },
    { action: { type: 'sell', index: 6 } },
    { action: { type: 'augment', level: 2, slot: 0 } },
    { action: { type: 'reroll', level: 3, roll: 2 } },
  ]
  for (const input of invalid) assert.throws(() => packet(input))
  for (const payload of [
    [0],
    [3, 0, 0, 0, 0, 0, 0],
    [8, 0, 0, 0, 0],
    [16, 0],
    [33, 0, 0, 0],
    [192, 0],
    [32, 255],
    [64, 255],
    [128, 2],
    [4, 255],
    [4, actions.indexOf('skill'), 3],
    [4, actions.indexOf('lock')],
    [20, actions.indexOf('heal'), 0],
    [12, actions.indexOf('buy'), 0, 0, 0, 0, 0],
    [20, actions.indexOf('lock'), 128, 128, 128, 128, 8],
    [4, actions.indexOf('reroll'), 3, 255],
    [1, 127],
    [1, 127, 0, 0],
  ])
    assert.throws(() => decodeCommand(Uint8Array.of(1, VERSION, 1, ...payload)), String(payload))
})
