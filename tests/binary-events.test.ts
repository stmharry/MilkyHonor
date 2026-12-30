import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import type { Highlight, Timeline } from '../src/broadcast/types.ts'
import { readEvents, readTag, readTimeline, writeEvents, writeTag, writeTimeline } from '../src/net/binary-events.ts'
import { Reader, Writer } from '../src/net/binary-io.ts'
import { augments } from '../src/sim/augments.ts'
import { Game } from '../src/sim/game.ts'
import { items } from '../src/sim/items.ts'
import { signalWords } from '../src/sim/signals.ts'
import { stickerIds } from '../src/sim/stickers.ts'
import { HERO_IDS, SPELLS, type EventType, type GameEvent, type Kind } from '../src/sim/types.ts'

const TIME = 60
const event = (fields: Partial<Highlight> = {}): Highlight => ({
  id: 1,
  time: TIME,
  type: 'attack',
  source: 3,
  target: 700,
  team: 0,
  x: 40.25,
  z: 51.5,
  ...fields,
})
const sticker = (fields: Partial<GameEvent> = {}) =>
  event({ type: 'sticker', tag: 'gg', target: 0, x: -1, z: -1, ...fields }) as GameEvent

function encode(events: GameEvent[], time = TIME) {
  const w = new Writer()
  writeEvents(w, events, time)
  return w.finish()
}
function decode(bytes: Uint8Array, time = TIME) {
  const r = new Reader(bytes)
  const events = readEvents(r, time)
  r.done()
  return events
}
const trip = (events: GameEvent[], time = TIME) => decode(encode(events, time), time)
function tripTimeline(timeline: Timeline) {
  const w = new Writer()
  writeTimeline(w, timeline)
  const r = new Reader(w.finish())
  const out = readTimeline(r)
  r.done()
  return out
}
function patch(bytes: Uint8Array, at: number, value: number) {
  const copy = bytes.slice()
  copy[at] = value
  return copy
}
const milli = (n: number) => Math.round(n * 1000) / 1000 + 0
const centi = (n: number) => Math.round(n * 100) / 100 + 0
/** The JSON view of an event at wire precision. */
function rounded(e: GameEvent): GameEvent {
  const out = JSON.parse(JSON.stringify(e)) as GameEvent
  out.time = milli(e.time)
  out.x = centi(e.x)
  out.z = centi(e.z)
  if (e.to) out.to = { x: centi(e.to.x), z: centi(e.to.z) }
  if (e.amount !== undefined) out.amount = milli(e.amount)
  if (e.radius !== undefined) out.radius = milli(e.radius)
  return out
}

test('ordinary combat stays compact and a melee hit reuses its attack', () => {
  const attack = event({ id: 4000, source: 650, to: { x: 41.5, z: 52.25 }, tag: 'melee' }) as GameEvent
  const hit = event({
    id: 4001,
    source: 650,
    type: 'hit',
    tag: 'melee',
    amount: 63,
    crit: false,
    ...attack.to,
  }) as GameEvent
  assert.deepEqual(trip([attack, hit]), [attack, hit])
  assert(encode([attack]).length <= 17)
  assert.equal(encode([attack, hit]).length - encode([attack]).length, 4)
  assert.equal(encode([]).length, 1)
})

test('every event type and optional field survives, including false and absent flags', () => {
  const cases: Partial<GameEvent>[] = [
    { type: 'cast', tag: 'frog', slot: 0, radius: 0.55, target: 0, to: { x: 48.5, z: 51 } },
    { type: 'cast', tag: 'mai', slot: 2, radius: 4 },
    { type: 'cast', slot: 1 },
    { type: 'attack', tag: 'tower', to: { x: 90.12, z: 3.07 } },
    { type: 'attack' },
    { type: 'hit', tag: 'mouse', amount: 9000, crit: true },
    { type: 'hit', tag: 'fish-freeze', amount: 412, slot: 2 },
    { type: 'hit', amount: 12.345 },
    { type: 'heal', amount: 64 },
    { type: 'shield', amount: 1 },
    { type: 'effect', tag: 'item-mirror_eye', radius: 7.25 },
    { type: 'effect', tag: 'augment-goose', radius: 2 },
    { type: 'effect', tag: 'cappa', radius: 1.501 },
    { type: 'spell', tag: 'restore' },
    { type: 'spell', tag: 'heal', radius: 6 },
    { type: 'buy', tag: 'cappa', amount: 1 },
    { type: 'buy', tag: 'axe', amount: -1 },
    { type: 'recall' },
    { type: 'respawn' },
    { type: 'respawn', tag: 'return' },
    { type: 'wave', amount: 12 },
    { type: 'rune', tag: 'rally' },
    { type: 'tower', tag: 'crystal' },
    { type: 'objective', tag: 'overlord', steal: false },
    { type: 'objective', tag: 'boar', steal: true, team: 2 },
    { type: 'end', team: 1 },
    { type: 'signal', tag: 'beacon' },
    { type: 'kill', first: false, ace: false, solo: true, ambush: false, multi: 1, streak: 1, rivalry: true },
    { type: 'kill', shutdown: 4, bounty: 160, flawless: true, streak: 300, multi: 5, x: -1, z: -1 },
    { type: 'kill', shutdown: 3 },
  ]
  const events = cases.map((fields, i) => event({ id: 10 + i * 3, ...fields }) as GameEvent)
  assert.deepEqual(trip(events), events)
  for (const e of events) assert.deepEqual(trip([e]), [e])
  for (const flag of ['solo', 'ambush', 'steal', 'rivalry', 'flawless', 'crit', 'ace', 'first'] as const)
    for (const value of [true, false, undefined]) {
      const [out] = trip([event({ type: 'kill', [flag]: value }) as GameEvent])
      assert.equal(out[flag], value)
      assert.equal(flag in out, value !== undefined)
    }
  const concealed = { ...event({ type: 'kill' }), x: -1, z: -1, to: undefined } as GameEvent
  assert(!('to' in trip([concealed])[0]))
})

test('times keep millisecond precision and never pass the frame clock', () => {
  const at = (time: number, id: number) => event({ id, time }) as GameEvent
  const events = [at(57.6, 1), at(57.6, 2), at(58.123, 3), at(58.05, 9), at(60, 7)]
  assert.deepEqual(trip(events), events)
  const uneven = 12.3454
  assert.equal(trip([at(uneven, 1)], uneven)[0].time, uneven)
  assert.equal(trip([at(12.34501, 1)], uneven)[0].time, uneven)
  assert.equal(trip([at(12.3436, 1)], uneven)[0].time, 12.344)
  assert.throws(() => encode([at(60.05, 1)]), /Future/)
  // One tick before the frame, turned into one tick after it.
  const late = encode([at(59.95, 1)])
  assert.equal(late[3], 3)
  assert.throws(() => decode(patch(late, 3, 4)), /Future/)
  assert.throws(() => encode([at(-1, 1)]))
  assert.throws(() => encode([at(NaN, 1)]))
})

test('a real five-versus-five match round-trips for both teams and the observer', () => {
  for (const mode of ['classic', 'aram'] as const) {
    const game = new Game({ mode, players: [], seed: 157 })
    const seen = new Set<EventType>()
    let bytes = 0
    let count = 0
    let last = 0
    for (let i = 0; i < 20 * 60; i++) {
      game.step()
      const { time } = game.world
      const views = i % 40 ? [game.view(0)] : [game.view(0), game.view(1), game.world]
      for (const [n, frame] of views.entries()) {
        const fresh = i % 40 ? frame.events.filter((e) => e.id > last) : frame.events
        const wire = encode(fresh, time)
        assert.deepEqual(decode(wire, time), fresh.map(rounded))
        if (!n && i % 40) {
          bytes += wire.length - 1
          count += fresh.length
        }
      }
      for (const e of game.world.events) seen.add(e.type)
      last = Math.max(last, game.world.events.at(-1)?.id ?? 0)
    }
    assert(seen.has('attack') && seen.has('hit') && seen.has('cast') && seen.has('effect'))
    assert(count > 100 && bytes / count < 16, `${mode}: ${bytes / count} bytes per event`)
  }
})

test('one byte covers every tag the simulation can emit', () => {
  // Collect the literals from source, so a new effect cannot miss the table.
  const root = new URL('../src/sim/', import.meta.url)
  const heroes = HERO_IDS.join('|')
  const found = new Set<string>()
  for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.ts')) continue
    const source = readFileSync(new URL(file, root), 'utf8')
    for (const [, tag] of source.matchAll(new RegExp(`'((?:${heroes}|item|augment)-[\\w-]+)'`, 'g'))) found.add(tag)
    for (const [, tag] of source.matchAll(/\b(?:tag: *|(?:fx|zone|projectile)\()'([^']+)'/g))
      if (!tag.endsWith('-')) found.add(tag)
  }
  assert(found.size > 150)
  const kinds: Kind[] = [
    'hero',
    'clone',
    'tower',
    'crystal',
    'melee',
    'ranged',
    'siege',
    'super',
    'vanguard',
    'red',
    'blue',
    'sprite',
    'tyrant',
    'overlord',
    'boar',
    'wisp',
  ]
  const common = [
    ...HERO_IDS,
    ...kinds,
    ...SPELLS,
    'restore',
    'return',
    'fountain',
    'shrine',
    'rally',
    'lead',
    'basic',
    'attack',
    'coin',
    'arrow',
    'mist',
    'test-zone',
    ...[...found].filter((tag) => !tag.startsWith('item-') && tag !== 'augment-frost' && tag !== 'augment-reload'),
  ]
  for (const tag of common) {
    const w = new Writer()
    writeTag(w, tag)
    const bytes = w.finish()
    assert.equal(bytes.length, 1, tag)
    assert.equal(readTag(new Reader(bytes)), tag)
  }
  const carries = (type: EventType, list: Iterable<string>) => {
    const plain = encode([event({ type }) as GameEvent]).length
    for (const tag of list) {
      const e = event({ type, tag }) as GameEvent
      assert.deepEqual(trip([e]), [e])
      // At most the tag itself and a one-byte field mask.
      assert(encode([e]).length <= plain + 2, tag)
    }
  }
  const itemTags = Object.keys(items).map((id) => 'item-' + id)
  carries('effect', [...found, ...common, ...itemTags, ...Object.keys(augments).map((id) => 'augment-' + id)])
  carries('hit', [...common, ...itemTags])
  carries('buy', [...Object.keys(items), 'cappa'])
  carries('signal', Object.keys(signalWords))
  for (const tag of stickerIds) assert.deepEqual(trip([sticker({ tag })]), [sticker({ tag })])
})

test('unknown tags and private fields fail instead of disappearing', () => {
  for (const tag of ['', 'constructor', '__proto__', '<script>', 'item-nothing']) {
    assert.throws(() => writeTag(new Writer(), tag), /Unknown tag/)
    for (const type of ['effect', 'buy', 'signal', 'sticker'] as const)
      assert.throws(() => encode([event({ type, tag }) as GameEvent]), Error)
  }
  assert.throws(() => encode([{ ...event(), text: 'PRIVATE' } as GameEvent]), /field/)
  assert.throws(() => encode([{ ...event(), crit: 1 } as unknown as GameEvent]), /field/)
  assert.throws(() => encode([event({ swing: 4 }) as GameEvent]), /lead/)
  assert.throws(() => readTag(new Reader(Uint8Array.of(255))), /Unknown tag/)
})

test('stickers hold a source, an icon and nothing else', () => {
  assert.deepEqual(trip([sticker()]), [sticker()])
  assert(encode([sticker()]).length <= 5)
  const extras: Partial<GameEvent>[] = [
    { x: 4 },
    { z: 4 },
    { target: 2 },
    { source: 0 },
    { team: 2 },
    { to: { x: 1, z: 1 } },
    { tag: undefined },
    { tag: 'beacon' },
    { amount: 0 },
    { radius: 1 },
    { slot: 0 },
    { crit: false },
    { ace: false },
    { streak: 0 },
    { time: TIME + 1 },
  ]
  for (const extra of extras) assert.throws(() => encode([sticker(extra)]), Error, JSON.stringify(extra))
  assert.throws(() => encode([{ ...sticker(), text: 'hello' } as GameEvent]))
  // The receiver does not trust the sender. Point the header at a place
  // instead of the fixed mark, then spell out an extra field.
  const [count, head, bits, source, tag] = encode([sticker()])
  assert.deepEqual(decode(Uint8Array.of(count, head, bits, source, tag)), [sticker()])
  const moved = Uint8Array.of(count, head, bits & ~12, source, 1, 0, 1, 0, tag)
  const extended = Uint8Array.of(count, head, bits | 192, source, 3, tag, 2)
  for (const bytes of [moved, extended]) assert.throws(() => decode(bytes), /Invalid sticker event/)
})

test('invalid values and damaged packets are rejected', () => {
  const bad: Partial<GameEvent>[] = [
    { id: 0 },
    { id: -1 },
    { id: 1.5 },
    { source: -1 },
    { target: 0.5 },
    { x: NaN },
    { x: 256.01 },
    { z: -Infinity },
    { to: { x: 0, z: 300 } },
    { amount: NaN },
    { amount: Infinity },
    { radius: -1 },
    { slot: 3 as 2 },
    { streak: -1 },
    { multi: 1.2 },
    { shutdown: 4 },
    { type: 'kill', shutdown: 2 },
    { type: 'kill', shutdown: 4, bounty: 1 },
    { bounty: 120 },
    { team: 3 as 2 },
    { type: 'unknown' as 'end' },
  ]
  for (const fields of bad) assert.throws(() => encode([event(fields) as GameEvent]), Error, JSON.stringify(fields))
  const list = [
    event({ to: { x: 42, z: 50 }, tag: 'frog' }),
    event({ id: 2, type: 'kill', first: true, shutdown: 5, bounty: 200, multi: 2 }),
    event({ id: 5, type: 'cast', tag: 'veil', slot: 1, radius: 1.35, time: 59.95 }),
  ] as GameEvent[]
  const bytes = encode(list)
  for (let n = 0; n < bytes.length; n++) assert.throws(() => decode(bytes.slice(0, n)), Error, `${n} bytes`)
  assert.throws(() => decode(Uint8Array.of(255, 31)), /Truncated/)
  // Any single damaged byte either fails or still yields a valid list.
  for (let i = 0; i < bytes.length; i++)
    for (let value = 0; value < 256; value++) {
      let events: GameEvent[]
      try {
        events = decode(patch(bytes, i, value))
      } catch {
        continue
      }
      for (const e of events)
        assert(e.id > 0 && e.time >= 0 && e.time <= TIME && Math.abs(e.x) <= 256 && Math.abs(e.z) <= 256)
      assert.deepEqual(trip(events), events)
    }
})

test('timelines keep their seed, gold and signed lead changes', () => {
  const timeline: Timeline = {
    seed: 4294967295,
    gold: [
      { time: 0, blue: 0, red: 0 },
      { time: 5, blue: 310, red: 295 },
      { time: 10, blue: 900, red: 1400 },
      { time: 12.35, blue: 960, red: 1390 },
    ],
    events: [
      event({ id: 41, time: 4.2, type: 'kill', first: true, solo: false, multi: 1, streak: 1 }),
      event({
        id: -1,
        time: 5,
        type: 'effect',
        tag: 'lead',
        source: 0,
        target: 0,
        team: 1,
        x: 0,
        z: 0,
        swing: -521,
        comeback: false,
      }),
      event({ id: 77, time: 8, type: 'rune', tag: 'shrine' }),
      event({
        id: -2,
        time: 10,
        type: 'effect',
        tag: 'lead',
        source: 0,
        target: 0,
        x: 0,
        z: 0,
        swing: 804,
        comeback: true,
      }),
      event({ id: 90, time: 12.35, type: 'tower', tag: 'crystal' }),
      event({ id: 91, time: 12.35, type: 'end' }),
    ],
  }
  assert.deepEqual(tripTimeline(timeline), timeline)
  const { gold, events } = timeline
  assert.deepEqual(tripTimeline({ gold, events }), { gold, events })
  assert.deepEqual(tripTimeline({ gold: [], events: [] }), { gold: [], events: [] })
  const samples = Array.from({ length: 480 }, (_, i) => ({ time: i * 5, blue: i * 263, red: i * 251 }))
  const w = new Writer()
  writeTimeline(w, { gold: samples, events: [] })
  assert(w.finish().length <= 6 * samples.length + 4)

  const rejects = (changes: Partial<Timeline>) => assert.throws(() => tripTimeline({ ...timeline, ...changes }))
  rejects({ seed: -1 })
  rejects({ seed: 2 ** 32 })
  rejects({ gold: [{ time: 1, blue: 0.5, red: 0 }] })
  rejects({ gold: [{ time: -1, blue: 0, red: 0 }] })
  rejects({ gold: [{ time: 1, blue: 0, red: -3 }] })
  rejects({ events: [event({ id: -1, type: 'kill' })] })
  rejects({ events: [event({ type: 'kill', swing: 5 })] })
  for (const type of ['buy', 'signal', 'cast', 'effect'] as const) rejects({ events: [event({ type })] })
  rejects({ events: [sticker()] })
})
