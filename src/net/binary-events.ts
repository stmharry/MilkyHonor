import { shutdownBounty } from '../sim/bounty.ts'
import { stickerIds } from '../sim/stickers.ts'
import { HERO_IDS, SPELLS, type EventType, type GameEvent, type Side, type Slot, type Vec } from '../sim/types.ts'
import type { GoldPoint, Highlight, Timeline } from '../broadcast/types.ts'
import type { Reader, Writer } from './binary-io.ts'
import { augmentIds, itemIds, kinds, signals } from './vocabulary.ts'

// Event list: uint count, then one record per event.
//   byte 0  kind * 3 + team (6 bits), ID follows the previous one, same time as the previous one
//   byte 1  same source, same target, position mode (2), destination mode (2), field shape (2)
//   then only what those bits leave open: ID step, time step, source, target,
//   position, destination, field mask, tag and the remaining values.
// The first event follows ID 0 and the frame time. Timelines start at time 0.

/** Kit effects, damage sources, zones and shots. Every entry costs one byte. */
const kitTags = {
  frog: 'ready chin jab cross roll counter skyfall impact',
  powder: 'pose lasso suplex grip sunset slam',
  bean: 'roll shell dune wave bounce',
  sigma: 'beat vault cross step clock freeze rewind',
  dog: 'bite scent pounce tear address deliver gust',
  cat: 'backstab vault ambush pounce shadow snow finish',
  mouse: 'dividend coin wave rain coins',
  rabbit: 'refill parcel express hop relay',
  rooster: 'down feather cyclone glide warning gust',
  fish: 'arrow dive tide freeze',
  soy: 'fog vial splash slide cauldron',
  tea: 'swap double wave mirage burst',
  little: 'valley copy footprint stomp',
  egg: 'shell sunrise guard dawn revive',
  veil: 'tear dart warning whip fade cross execute return',
  bottle: 'drip pulse spill warmth lanterns',
  trickster: 'whiff slip mist mine poison pop bloom bloom-tell',
  mai: 'cotton bite rip stink spray splash',
} as const satisfies Record<(typeof HERO_IDS)[number], string>

const tags: readonly string[] = [
  ...new Set([
    ...HERO_IDS,
    ...kinds,
    ...SPELLS,
    ...HERO_IDS.flatMap((hero) => kitTags[hero].split(' ').map((name) => hero + '-' + name)),
    // Bridge damage and the two augment effects which are not card IDs.
    ...['thorn', 'burst', 'wake', 'spellwake', 'comet', 'marksmage', 'phantom', 'chain', 'conduit'].map(
      (id) => 'augment-' + id,
    ),
    ...['restore', 'return', 'fountain', 'shrine', 'rally', 'cappa', 'lead'],
    // Neutral names used by the local previews, scripted fights and tests.
    ...['basic', 'attack', 'coin', 'arrow', 'mist', 'test-zone'],
  ]),
]
const itemTags = itemIds.map((id) => 'item-' + id)
const augmentTags = augmentIds.map((id) => 'augment-' + id)

type Table = { list: readonly string[]; index: ReadonlyMap<string, number> }
function table(list: readonly string[]): Table {
  const index = new Map(list.map((tag, i) => [tag, i]))
  if (list.length > 256 || index.size !== list.length) throw Error('Invalid tag table')
  return { list, index }
}
const base = table(tags)
const itemTable = table(itemTags)

function putTag(w: Writer, { index }: Table, tag: string) {
  const i = index.get(tag)
  if (i === undefined) throw Error('Unknown tag')
  w.byte(i)
}
function takeTag(r: Reader, { list }: Table) {
  const tag = list[r.byte()]
  if (tag === undefined) throw Error('Unknown tag')
  return tag
}
/** Shot and zone tags. */
export function writeTag(w: Writer, tag: string): void {
  putTag(w, base, tag)
}
export function readTag(r: Reader): string {
  return takeTag(r, base)
}

// Optional fields. The slot is stored in place, a boolean needs two bits to
// tell false from absent, and the rest announce a value after the tag.
const TAG = 1,
  AMOUNT = 2,
  RADIUS = 4,
  SLOT = 8, // times slot + 1
  STREAK = 1 << 7,
  MULTI = 1 << 8,
  SHUTDOWN = 1 << 9,
  BOUNTY = 1 << 10,
  SWING = 1 << 27,
  LIMIT = 1 << 28
const flags = [
  ['crit', 5],
  ['first', 11],
  ['ace', 13],
  ['solo', 15],
  ['ambush', 17],
  ['steal', 19],
  ['rivalry', 21],
  ['flawless', 23],
  ['comeback', 25],
] as const
type Flag = (typeof flags)[number][0]
const flagShift = new Map<string, number>(flags)
const no = (flag: Flag) => 1 << flagShift.get(flag)!
const yes = (flag: Flag) => 2 << flagShift.get(flag)!

// Up to three usual field sets need no mask. Shape 3 spells it out.
// A type can have several tag tables, tried in order. They share its shapes.
type Family = { type: EventType; tags: Table; shapes: readonly number[] }
const effects = [TAG | RADIUS, TAG]
const hits = [TAG | AMOUNT | no('crit'), TAG | AMOUNT, TAG | AMOUNT | yes('crit')]
const families: readonly Family[] = [
  { type: 'attack', tags: base, shapes: [TAG] },
  { type: 'hit', tags: base, shapes: hits },
  { type: 'hit', tags: itemTable, shapes: hits },
  { type: 'effect', tags: base, shapes: effects },
  { type: 'effect', tags: itemTable, shapes: effects },
  { type: 'effect', tags: table(augmentTags), shapes: effects },
  { type: 'cast', tags: base, shapes: [1, 2, 3].map((slot) => TAG | RADIUS | (slot * SLOT)) },
  { type: 'heal', tags: base, shapes: [AMOUNT] },
  { type: 'shield', tags: base, shapes: [AMOUNT] },
  { type: 'spell', tags: base, shapes: [TAG, TAG | RADIUS] },
  { type: 'buy', tags: table(itemIds), shapes: [TAG | AMOUNT] },
  { type: 'recall', tags: base, shapes: [0] },
  { type: 'respawn', tags: base, shapes: [0, TAG] },
  { type: 'wave', tags: base, shapes: [AMOUNT] },
  { type: 'kill', tags: base, shapes: [0] },
  { type: 'tower', tags: base, shapes: [TAG] },
  { type: 'objective', tags: base, shapes: [TAG | no('steal'), TAG | yes('steal')] },
  { type: 'end', tags: base, shapes: [0] },
  { type: 'rune', tags: base, shapes: [TAG] },
  { type: 'signal', tags: table(signals), shapes: [TAG, TAG | AMOUNT] },
  { type: 'sticker', tags: table(stickerIds), shapes: [TAG] },
]
const byType = new Map<string, number[]>()
families.forEach(({ type }, i) => byType.set(type, [...(byType.get(type) ?? []), i]))

const EXPLICIT = 3 // field shape, when the mask is spelled out
// The last places seen in this list stand in for most repeated coordinates.
const At = { Given: 0, Source: 1, Target: 2, Hidden: 3 } as const // Hidden is -1, -1
const To = { None: 0, Given: 1, Target: 2, Near: 3 } as const // Near packs both axes into three bytes
const NEAR = 2047 // 20.47 m
const EDGE = 25_600
const MAX_EVENTS = 4096
const MAX_GOLD = 16_384

// Work in the integers of the wire. Only the final step returns to decimals.
// Adding zero turns -0 into 0 and keeps NaN invalid.
const milli = (n: number) => Math.round(n * 1000) + 0
function centi(n: number) {
  const v = Math.round(n * 100) + 0
  if (!(Math.abs(v) <= EDGE)) throw Error('Invalid coordinate')
  return v
}
const serial = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0

// One varint with a spare low bit. Round values take the short form.
function putScaled(w: Writer, value: number, unit: number, signed: boolean) {
  const n = milli(value)
  // Leave room for the sign and the spare bit.
  if (!Number.isSafeInteger(n * 4) || (!signed && n < 0)) throw Error('Invalid event value')
  if (n >= 0 && n % unit === 0) w.uint((n / unit) * 2)
  else w.uint((signed ? (n < 0 ? -2 * n - 1 : 2 * n) : n) * 2 + 1)
}
function takeScaled(r: Reader, unit: number, signed: boolean) {
  const raw = r.uint()
  const n = Math.floor(raw / 2)
  let value = n * unit
  if (raw % 2) value = !signed ? n : n % 2 ? -(n + 1) / 2 : n / 2
  if (!Number.isSafeInteger(value * 4)) throw Error('Invalid event value')
  return value / 1000
}

// Milliseconds since the last timestamp, or whole simulation ticks.
function putStep(w: Writer, step: number) {
  if (!Number.isSafeInteger(step * 4)) throw Error('Invalid event time')
  const tick = step % 50 === 0
  w.int(tick ? (step / 50) * 2 : step * 2 + (step < 0 ? -1 : 1))
}
function takeTime(r: Reader, from: number) {
  const raw = r.int()
  const time = from + (raw % 2 ? (raw - Math.sign(raw)) / 2 : (raw / 2) * 50)
  if (time < 0 || !Number.isSafeInteger(time * 4)) throw Error('Invalid event time')
  return time
}

const publicMoments = new Set<EventType>(['kill', 'rune', 'tower', 'objective', 'end'])
const lead = (e: Highlight) => e.type === 'effect' && e.tag === 'lead'

// Both ends apply the same rules. Sticker visibility and the roster need the
// surrounding frame, so checkEvents still follows on the assembled snapshot.
function check(e: Highlight, timeline: boolean) {
  const claim = shutdownBounty(e.shutdown)
  if (
    !Number.isSafeInteger(e.id) ||
    !(e.id > 0 || (e.id < 0 && timeline && lead(e))) ||
    !serial(e.source) ||
    !serial(e.target) ||
    !(e.team === 0 || e.team === 1 || e.team === 2) ||
    !(e.time >= 0) ||
    (e.streak !== undefined && !serial(e.streak)) ||
    (e.multi !== undefined && !serial(e.multi)) ||
    (e.shutdown !== undefined && (e.type !== 'kill' || !serial(e.shutdown) || !claim)) ||
    (e.bounty !== undefined && (!claim || e.bounty !== claim)) ||
    (e.slot !== undefined && e.slot !== 0 && e.slot !== 1 && e.slot !== 2)
  )
    throw Error('Invalid event')
  if (e.swing !== undefined || e.comeback !== undefined)
    if (!timeline || !lead(e) || (e.swing !== undefined && !Number.isSafeInteger(e.swing))) throw Error('Invalid lead')
  if (timeline && !publicMoments.has(e.type) && !lead(e)) throw Error('Private timeline event')
}
function checkSticker(e: GameEvent, mask: number) {
  if (mask !== TAG || !e.source || e.target || e.team === 2 || e.x !== -1 || e.z !== -1 || e.to)
    throw Error('Invalid sticker event')
}

/** Collect the optional fields. Fail on anything that has no place on the wire. */
function fields(e: Highlight) {
  let mask = 0
  for (const key in e) {
    const value = e[key as keyof Highlight]
    if (value === undefined) continue
    switch (key) {
      case 'id':
      case 'time':
      case 'type':
      case 'source':
      case 'target':
      case 'team':
      case 'x':
      case 'z':
      case 'to':
        break
      case 'tag':
        mask |= TAG
        break
      case 'amount':
        mask |= AMOUNT
        break
      case 'radius':
        mask |= RADIUS
        break
      case 'slot':
        mask |= ((value as Slot) + 1) * SLOT
        break
      case 'streak':
        mask |= STREAK
        break
      case 'multi':
        mask |= MULTI
        break
      case 'shutdown':
        mask |= SHUTDOWN
        break
      case 'bounty':
        mask |= BOUNTY
        break
      case 'swing':
        mask |= SWING
        break
      default: {
        const shift = flagShift.get(key)
        if (shift === undefined || typeof value !== 'boolean') throw Error('Invalid event field')
        mask |= (value ? 2 : 1) << shift
      }
    }
  }
  return mask
}

type Spot = { x: number; z: number } // hundredths of a metre
const same = (a: Spot, b?: Spot) => !!b && a.x === b.x && a.z === b.z
const hidden = (p: Spot) => p.x === -100 && p.z === -100

/** What both ends know from the events already read in this list. */
class Trail {
  id = 0
  source = 0
  target = 0
  time: number // milliseconds
  readonly places = new Map<number, Spot>()
  constructor(time: number) {
    this.time = time
  }
  next(e: GameEvent, time: number, at: Spot, to?: Spot) {
    this.id = e.id
    this.source = e.source
    this.target = e.target
    this.time = time
    if (hidden(at)) return
    // These happen to somebody. All other events start at their source.
    const struck =
      e.type === 'hit' || e.type === 'heal' || e.type === 'shield' || e.type === 'kill' || e.type === 'respawn'
    if (!struck) this.places.set(e.source, at)
    else if (e.target) this.places.set(e.target, at)
    if (to && e.target) this.places.set(e.target, to)
  }
}

function putSpot(w: Writer, p: Spot) {
  w.coord(p.x / 100)
  w.coord(p.z / 100)
}
function takeSpot(r: Reader): Spot {
  const x = centi(r.coord())
  return { x, z: centi(r.coord()) }
}
const point = (p: Spot): Vec => ({ x: p.x / 100, z: p.z / 100 })

function writeList(w: Writer, events: readonly Highlight[], start: number, timeline: boolean) {
  if (!Array.isArray(events) || events.length > MAX_EVENTS) throw Error('Invalid events')
  w.uint(events.length)
  const trail = new Trail(start)
  for (const e of events) {
    check(e, timeline)
    const mask = fields(e)
    if (e.type === 'sticker') checkSticker(e, mask)
    const options = byType.get(e.type)
    if (!options) throw Error('Invalid event type')
    const kind = e.tag === undefined ? options[0] : options.find((i) => families[i].tags.index.has(e.tag!))
    if (kind === undefined) throw Error('Unknown tag')
    const family = families[kind]

    const time = milli(e.time)
    if (!timeline && time > start) throw Error('Future event')
    const at = { x: centi(e.x), z: centi(e.z) }
    const to = e.to && { x: centi(e.to.x), z: centi(e.to.z) }
    const { places } = trail
    const place = hidden(at)
      ? At.Hidden
      : same(at, places.get(e.target))
        ? At.Target
        : same(at, places.get(e.source))
          ? At.Source
          : At.Given
    const dx = to ? to.x - at.x : 0
    const dz = to ? to.z - at.z : 0
    const goal = !to
      ? To.None
      : same(to, places.get(e.target))
        ? To.Target
        : Math.abs(dx) <= NEAR && Math.abs(dz) <= NEAR
          ? To.Near
          : To.Given
    const usual = family.shapes.indexOf(mask)
    const shape = usual < 0 ? EXPLICIT : usual
    const follows = e.id === trail.id + 1
    const sameTime = time === trail.time
    const sameSource = e.source === trail.source
    const sameTarget = e.target === trail.target

    w.byte(((kind * 3 + e.team) << 2) | (follows ? 2 : 0) | (sameTime ? 1 : 0))
    w.byte((sameSource ? 1 : 0) | (sameTarget ? 2 : 0) | (place << 2) | (goal << 4) | (shape << 6))
    if (!follows) w.int(e.id - trail.id)
    if (!sameTime) putStep(w, time - trail.time)
    if (!sameSource) w.uint(e.source)
    if (!sameTarget) w.uint(e.target)
    if (place === At.Given) putSpot(w, at)
    if (to && goal === To.Given) putSpot(w, to)
    else if (goal === To.Near) {
      const packed = (dx + 2048) * 4096 + dz + 2048
      w.byte(packed >> 16)
      w.byte((packed >> 8) & 255)
      w.byte(packed & 255)
    }
    if (shape === EXPLICIT) w.uint(mask)
    if (mask & TAG) putTag(w, family.tags, e.tag!)
    if (mask & AMOUNT) putScaled(w, e.amount!, 1000, true)
    if (mask & RADIUS) putScaled(w, e.radius!, 50, false)
    if (mask & STREAK) w.uint(e.streak!)
    if (mask & MULTI) w.uint(e.multi!)
    if (mask & SHUTDOWN) w.uint(e.shutdown!)
    if (mask & BOUNTY) w.uint(e.bounty!)
    if (mask & SWING) w.int(e.swing!)
    trail.next(e, time, at, to)
  }
}

function readList(r: Reader, start: number, timeline: boolean, clock?: number): Highlight[] {
  const count = r.uint(MAX_EVENTS)
  // Two header bytes are the least any event takes.
  if (count * 2 > r.remaining) throw Error('Truncated events')
  const trail = new Trail(start)
  const events: Highlight[] = []
  for (let i = 0; i < count; i++) {
    const head = r.byte()
    const bits = r.byte()
    const family = families[Math.floor((head >> 2) / 3)]
    if (!family) throw Error('Invalid event type')
    const id = trail.id + (head & 2 ? 1 : r.int())
    const time = head & 1 ? trail.time : takeTime(r, trail.time)
    if (!timeline && time > start) throw Error('Future event')
    const source = bits & 1 ? trail.source : r.uint()
    const target = bits & 2 ? trail.target : r.uint()

    const place = (bits >> 2) & 3
    const at =
      place === At.Given
        ? takeSpot(r)
        : place === At.Hidden
          ? { x: -100, z: -100 }
          : trail.places.get(place === At.Source ? source : target)
    if (!at) throw Error('Unknown event position')
    const goal = (bits >> 4) & 3
    let to: Spot | undefined
    if (goal === To.Given) to = takeSpot(r)
    else if (goal === To.Target) to = trail.places.get(target)
    else if (goal === To.Near) {
      const packed = r.byte() * 65_536 + r.byte() * 256 + r.byte()
      to = { x: at.x + (packed >> 12) - 2048, z: at.z + (packed & 4095) - 2048 }
      if (Math.abs(to.x) > EDGE || Math.abs(to.z) > EDGE) throw Error('Invalid coordinate')
    }
    if (goal !== To.None && !to) throw Error('Unknown event destination')

    const shape = bits >> 6
    const mask = shape === EXPLICIT ? r.uint(LIMIT - 1) : family.shapes[shape]
    if (mask === undefined) throw Error('Invalid event shape')
    const e: Highlight = {
      id,
      // Never round a current event past an uneven frame time.
      time: clock !== undefined && time === start ? clock : time / 1000,
      type: family.type,
      source,
      target,
      team: ((head >> 2) % 3) as Side,
      x: at.x / 100,
      z: at.z / 100,
    }
    if (to) e.to = point(to)
    if (mask & TAG) e.tag = takeTag(r, family.tags)
    if (mask & AMOUNT) e.amount = takeScaled(r, 1000, true)
    if (mask & RADIUS) e.radius = takeScaled(r, 50, false)
    const slot = (mask >> 3) & 3
    if (slot) e.slot = (slot - 1) as Slot
    if (mask & STREAK) e.streak = r.uint()
    if (mask & MULTI) e.multi = r.uint()
    if (mask & SHUTDOWN) e.shutdown = r.uint()
    if (mask & BOUNTY) e.bounty = r.uint()
    if (mask & SWING) e.swing = r.int()
    for (const [name, shift] of flags) {
      const value = (mask >> shift) & 3
      if (value === 3) throw Error('Invalid event flag')
      if (value) e[name] = value === 2
    }
    check(e, timeline)
    if (e.type === 'sticker') checkSticker(e, mask)
    trail.next(e, time, at, to)
    events.push(e)
  }
  return events
}

const checkClock = (time: number) => {
  if (!(time >= 0) || !Number.isSafeInteger(milli(time) * 4)) throw Error('Invalid frame time')
  return milli(time)
}

/** Events of one frame at `time`. Pass the same time to `readEvents`. */
export function writeEvents(w: Writer, events: GameEvent[], time: number): void {
  writeList(w, events, checkClock(time), false)
}
export function readEvents(r: Reader, time: number): GameEvent[] {
  return readList(r, checkClock(time), false, time)
}

function checkGold(p: GoldPoint) {
  if (!(p.time >= 0) || !serial(p.blue) || !serial(p.red)) throw Error('Invalid gold sample')
}

/** Observer history. The tape already limits it to the delayed clock. */
export function writeTimeline(w: Writer, timeline: Timeline): void {
  const { seed, gold, events } = timeline
  if (seed !== undefined && (!serial(seed) || seed > 0xffffffff)) throw Error('Invalid timeline seed')
  if (!Array.isArray(gold) || gold.length > MAX_GOLD) throw Error('Invalid gold samples')
  w.bool(seed !== undefined)
  if (seed !== undefined) w.uint(seed)
  w.uint(gold.length)
  let time = 0
  let blue = 0
  let red = 0
  for (const p of gold) {
    checkGold(p)
    const now = milli(p.time)
    putStep(w, now - time)
    w.int(p.blue - blue)
    w.int(p.red - red)
    time = now
    blue = p.blue
    red = p.red
  }
  writeList(w, events, 0, true)
}
export function readTimeline(r: Reader): Timeline {
  const seed = r.bool() ? r.uint(0xffffffff) : undefined
  const count = r.uint(MAX_GOLD)
  if (count * 3 > r.remaining) throw Error('Truncated gold samples')
  const gold: GoldPoint[] = []
  let time = 0
  let blue = 0
  let red = 0
  for (let i = 0; i < count; i++) {
    time = takeTime(r, time)
    blue += r.int()
    red += r.int()
    const sample = { time: time / 1000, blue, red }
    checkGold(sample)
    gold.push(sample)
  }
  const events = readList(r, 0, true)
  return seed === undefined ? { gold, events } : { seed, gold, events }
}
