import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { GameEvent, SignalId } from '../src/sim/types.ts'
import { activeSignals, emoteAnchor, placeBeacon, type FieldBox } from '../src/view/beacons.ts'

const signal = (overrides: Partial<GameEvent> = {}): GameEvent => ({
  id: 1,
  time: 10,
  source: 1,
  team: 0,
  target: 0,
  x: 24,
  z: 42,
  type: 'signal',
  tag: 'beacon',
  ...overrides,
})

test('team views only see friendly signals, full view preserves both team identities', () => {
  const events = [
    signal(),
    signal({ id: 2, source: 2, team: 1, tag: 'nice' }),
    signal({ id: 3, source: 3, team: 2 }),
  ]
  assert.deepEqual(
    activeSignals(events, 10, 0).map((e) => e.tag),
    ['beacon'],
  )
  assert.deepEqual(
    activeSignals(events, 10, 1).map((e) => e.tag),
    ['nice'],
  )
  assert.deepEqual(
    activeSignals(events, 10, 'full').map((e) => e.team),
    [1, 0],
  )
})

test('the newest signal replaces both emotes and ground pins from the same sender', () => {
  const events = [
    signal({ id: 4, tag: 'shoes' }),
    signal({ id: 3, tag: 'gather' }),
    signal({ id: 5, time: 9, tag: 'retreat' }),
    signal({ id: 6, time: 11 }),
  ]
  assert.deepEqual(activeSignals(events, 10, 0), [events[0]])
  assert.deepEqual(activeSignals(events, 11, 0), [events[3]])
  const burst = Array.from({ length: 30 }, (_, i) => signal({ source: i + 1, id: i + 1 }))
  assert.deepEqual(activeSignals(burst, 10, 'full'), burst.slice(-10).reverse())
})

test('reused beacon storage keeps the newest ten distinct senders across reordered frames', () => {
  const events = Array.from({ length: 14 }, (_, i) => signal({ source: i + 1, id: i + 1 }))
  const latest = signal({ source: 9, id: 22, time: 10.5 })
  const report = [signal({ x: NaN }), ...events, latest, events[8], signal({ source: 3, id: 33, time: 10.2 })]
  const order = [22, 33, 14, 13, 12, 11, 10, 8, 7, 6]
  const stored = activeSignals(report, 11, 'full')
  assert.deepEqual(stored.map(e => e.id), order)
  assert.equal(activeSignals(report.slice().reverse(), 11, 'full', stored), stored)
  assert.deepEqual(stored.map(e => e.id), order)
  assert.equal(activeSignals(report, 11, 1, stored), stored)
  assert.equal(stored.length, 0)
  assert.equal(activeSignals([latest], 11, 0, stored)[0], latest)
  assert.equal(activeSignals(report, 13, 0, stored).length, 0)
})

test('expired, malformed, redacted and unrelated events never become pins', () => {
  const events = [
    signal({ time: 0 }),
    signal({ time: NaN }),
    signal({ x: -1 }),
    signal({ z: -1 }),
    signal({ x: Infinity }),
    signal({ z: NaN }),
    signal({ tag: 'unknown' }),
    signal({ type: 'effect' }),
    signal({ source: 0 }),
  ]
  assert.deepEqual(activeSignals(events, 10, 'full'), [])
  assert.equal(activeSignals([signal({ time: 0 })], 2.39, 0).length, 1)
  assert.equal(activeSignals([signal({ time: 0 })], 2.4, 0).length, 0)
})

test('emotes move with a matching visible hero label and disappear without it', () => {
  const bar: FieldBox = { x: 150, y: 110, w: 100, h: 25, hero: { id: 1, team: 0 } }
  const tags: SignalId[] = ['shoes', 'red', 'treat', 'wait', 'nice', 'ult']
  for (const tag of tags) {
    const [e] = activeSignals([signal({ tag })], 10, 'full')
    assert.equal(emoteAnchor(e, []), undefined)
    assert.equal(emoteAnchor(e, [{ ...bar, hero: { id: 1, team: 1 } }]), undefined)
    assert.equal(emoteAnchor(e, [{ ...bar, hero: { id: 2, team: 0 } }]), undefined)
    assert.deepEqual(emoteAnchor(e, [bar]), { x: 200, y: 110 })
    assert.deepEqual(emoteAnchor(e, [{ ...bar, x: 180, y: 95 }]), { x: 230, y: 95 })
  }
})

test('phone layout protects bars and earlier bubbles and drops obstructed or offscreen anchors', () => {
  const phone = { width: 568, height: 320 }
  const at = { x: 560, y: 160 }
  const bar = { x: 510, y: 160, w: 100, h: 32 }
  const first = placeBeacon(at, 120, 25, true, phone, [bar])
  assert.ok(first && first.x + first.w < phone.width && first.y + first.h < bar.y)
  const next = placeBeacon(at, 120, 25, true, phone, [bar, first])
  assert.ok(next && next.y + next.h < first.y)
  assert.equal(placeBeacon(at, 120, 25, true, phone, [{ x: 400, y: 0, w: 168, h: 210 }]), undefined)
  assert.equal(placeBeacon({ ...at, x: -1 }, 120, 25, false, phone, []), undefined)
  const edge = placeBeacon({ x: 1, y: 40 }, 120, 25, false, phone, [])
  assert.ok(edge && edge.below && edge.x > 0 && edge.y > 40)
})
