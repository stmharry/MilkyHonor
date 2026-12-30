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

const phone = { width: 568, height: 320 }

test('emotes follow only the matching visible hero projection, even with reused scratch', () => {
  const hero = { id: 1, team: 0 as const, x: 200.25, y: 110.75 }
  const bar: FieldBox = { x: 150, y: 110, w: 100, h: 25, hero }
  const point = { x: 0, y: 0 }
  const tags: SignalId[] = ['shoes', 'red', 'treat', 'wait', 'nice', 'ult']
  for (const tag of tags) {
    const [e] = activeSignals([signal({ tag })], 10, 'full')
    assert.equal(emoteAnchor(e, [bar], point), point)
    assert.deepEqual(point, { x: hero.x, y: hero.y })
    assert.equal(emoteAnchor(e, [], point), undefined)
    assert.equal(emoteAnchor(e, [{ ...bar, hero: { ...hero, team: 1 } }], point), undefined)
    assert.equal(emoteAnchor(e, [{ ...bar, hero: { ...hero, id: 2 } }], point), undefined)
  }
})

test('moving clumps and displaced plates never move speech off its fractional anchor', () => {
  const [e] = activeSignals([signal({ tag: 'nice' })], 10, 0)
  const hero = { id: 1, team: 0 as const, x: 240, y: 160 }
  const owner = { x: 185, y: 160, w: 110, h: 32, hero }
  const ally = { ...owner, hero: { ...hero, id: 2 } }
  const minion = { x: 100, y: 130, w: 36, h: 17 }
  const scratch = placeBeacon(hero, 120, 25, true, phone, [])!
  for (let i = 0; i < 160; i++) {
    hero.x += 0.25
    hero.y -= 0.125
    minion.x += 2
    ally.y = 100 + (i % 48)
    owner.x = i % 2 ? 130 : 190
    owner.y = i % 3 ? 130 : 165
    owner.w = i % 5 ? 110 : 160
    const bars = i % 4 ? [minion, ally, owner] : [owner]
    const at = emoteAnchor(e, bars)!
    assert.equal(placeBeacon(at, 120, 25, true, phone, bars, scratch), scratch)
    assert.equal(scratch.x, hero.x - 60)
    assert.equal(scratch.y, hero.y - 35)
  }
})

test('speech clears active pins and speech continuously at the sides and upper edge', () => {
  for (const speech of [false, true]) {
    const first = placeBeacon({ x: 280, y: 200 }, 120, 25, speech, phone, [])!
    let prev
    for (let x = 130; x <= 430; x += 0.25) {
      const box = placeBeacon({ x, y: first.y + 35 }, 120, 25, true, phone, [first])
      assert.ok(box)
      assert.ok(box.x + box.w <= first.x || box.x >= first.x + first.w || box.y + box.h <= first.y)
      if (prev) {
        assert.ok(Math.abs(box.y - prev.y) <= 0.5)
        assert.ok(Math.abs(box.x - prev.x) <= 0.5)
      }
      prev = box
    }
    const at = { x: 280, y: first.y + 0.25 }
    const before = placeBeacon(at, 120, 25, true, phone, [first])!
    const after = placeBeacon({ ...at, y: at.y + 1 }, 120, 25, true, phone, [first])!
    assert.ok(after.y >= before.y && after.y - before.y <= 1)
  }
})

test('phone speech stays on screen and stacking stays bounded', () => {
  const at = { x: 560, y: 160 }
  const first = placeBeacon(at, 120, 25, true, phone, [])!
  assert.equal(first.x + first.w, phone.width - 6)
  const next = placeBeacon(at, 120, 25, true, phone, [first])!
  assert.ok(next.y + next.h < first.y)
  const third = placeBeacon(at, 120, 25, true, phone, [first, next])!
  assert.ok(third.y >= 44 && third.y + third.h < next.y)
  assert.equal(placeBeacon(at, 120, 25, true, phone, [first, next, third]), undefined)
  const corner = placeBeacon({ x: 0, y: 40 }, 120, 25, true, phone, [])!
  assert.deepEqual([corner.x, corner.y], [6, 44])
  assert.equal(placeBeacon({ x: -1, y: 40 }, 120, 25, true, phone, []), undefined)
})

test('ground pins still avoid bars, reject offscreen anchors and flip near the top', () => {
  const at = { x: 560, y: 160 }
  const bar = { x: 400, y: 0, w: 168, h: 210 }
  const pin = placeBeacon(at, 120, 25, false, phone, [bar])
  assert.equal(pin, undefined)
  assert.equal(placeBeacon({ ...at, x: -1 }, 120, 25, false, phone, []), undefined)
  const edge = placeBeacon({ x: 1, y: 40 }, 120, 25, false, phone, [])
  assert.ok(edge && edge.below && edge.x > 0 && edge.y > 40)
})
