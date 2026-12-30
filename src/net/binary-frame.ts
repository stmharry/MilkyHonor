import {
  MODES,
  type Frame,
  type GameEvent,
  type Shot,
  type Side,
  type Unit,
  type Wall,
  type Zone,
} from '../sim/types.ts'
import { readEvents, readTag, writeEvents, writeTag } from './binary-events.ts'
import type { Reader, Writer } from './binary-io.ts'
import { readPatch, readUnit, writePatch, writeUnit } from './binary-units.ts'
import { limits, type Changes, type Delta, type Spawn, type UnitChanges } from './delta.ts'
import { checkEvents, checkHeader, checkRoster, identifier } from './wire.ts'

type Header = Pick<Frame, 'tick' | 'time' | 'mode' | 'winner'>
type Put<T> = (w: Writer, row: T, now: number) => void
type Get<T> = (r: Reader, now: number) => T

function list<T>(w: Writer, rows: T[], limit: number, put: Put<T>, now = 0) {
  if (rows.length > limit) throw Error('Oversized collection')
  w.uint(rows.length)
  for (const row of rows) put(w, row, now)
}
function read<T>(r: Reader, limit: number, get: Get<T>, now = 0) {
  const rows: T[] = []
  for (let i = r.uint(limit); i; i--) rows.push(get(r, now))
  return rows
}

function writeId(w: Writer, id: number) {
  if (!identifier(id)) throw Error('Invalid entity ID')
  w.uint(id)
}
function readId(r: Reader) {
  const id = r.uint()
  if (!id) throw Error('Invalid entity ID')
  return id
}

function side(r: Reader) {
  return r.uint(2) as Side
}
function writeWall(w: Writer, v: Wall) {
  writeId(w, v.id)
  w.byte(v.side)
  w.point(v)
  w.uint(Math.round(v.r * 1000))
  w.uint(Math.round(v.until * 1000))
}
function readWall(r: Reader): Wall {
  return { id: readId(r), side: side(r), ...r.point(), r: r.uint() / 1000, until: r.uint() / 1000 }
}
function writeZone(w: Writer, v: Zone) {
  writeId(w, v.id)
  w.byte(v.team + (v.hidden === undefined ? 0 : v.hidden ? 6 : 3))
  w.uint(v.source)
  writeTag(w, v.tag)
  w.point(v)
  w.uint(Math.round(v.r * 1000))
  w.uint(Math.round(v.start * 1000))
  w.uint(Math.round(v.until * 1000))
}
function readZone(r: Reader): Zone {
  const id = readId(r),
    flags = r.uint(8)
  return {
    id,
    team: (flags % 3) as Side,
    ...(flags >= 3 ? { hidden: flags >= 6 } : {}),
    source: r.uint(),
    tag: readTag(r),
    ...r.point(),
    r: r.uint() / 1000,
    start: r.uint() / 1000,
    until: r.uint() / 1000,
  }
}

// The containing packet's authoritative time is the spawn/reveal anchor.
// A keyframe restarts any in-flight visual at its captured current position.
function writeShot(w: Writer, v: Shot) {
  writeId(w, v.id)
  w.byte(v.team)
  w.uint(v.source)
  w.uint(v.target)
  writeTag(w, v.tag)
  w.point(v)
  w.point(v.end)
  w.uint(Number.isInteger(v.speed) ? 2 * v.speed : 2 * Math.round(v.speed * 1000) + 1)
}
function readShot(r: Reader): Shot {
  const id = readId(r),
    team = side(r),
    source = r.uint(),
    target = r.uint(),
    tag = readTag(r)
  const p = r.point(),
    end = r.point(),
    speed = r.uint()
  return { id, team, source, target, tag, ...p, end, speed: speed % 2 ? (speed - 1) / 2000 : speed / 2 }
}

// A ranged basic attack and its projectile normally carry identical launch
// data. Reference only an exact match in this packet's already-filtered cues.
// Newly visible shots and custom projectiles always have an independent form.
function launch(w: Writer, s: Spawn, events: GameEvent[], time: number) {
  if (s.spawnTime !== time) throw Error('Invalid projectile clock')
  const index = events.findIndex(
    (e) =>
      e.type === 'attack' &&
      e.source === s.source &&
      e.target === s.target &&
      e.team === s.team &&
      e.tag === s.tag &&
      e.x === s.x &&
      e.z === s.z &&
      e.to?.x === s.end.x &&
      e.to.z === s.end.z,
  )
  w.uint(index + 1)
  if (index < 0) return writeShot(w, s)
  writeId(w, s.id)
  w.uint(Number.isInteger(s.speed) ? 2 * s.speed : 2 * Math.round(s.speed * 1000) + 1)
}

function takeLaunch(r: Reader, events: GameEvent[], spawnTime: number): Spawn {
  const index = r.uint(events.length)
  if (!index) return { ...readShot(r), spawnTime }
  const e = events[index - 1]
  if (e.type !== 'attack' || !e.to || !e.tag) throw Error('Invalid projectile anchor')
  const id = readId(r),
    speed = r.uint()
  return {
    id,
    team: e.team,
    source: e.source,
    target: e.target,
    tag: e.tag,
    x: e.x,
    z: e.z,
    end: e.to,
    speed: speed % 2 ? (speed - 1) / 2000 : speed / 2,
    spawnTime,
  }
}

// The upper three bits carry the usual tick distance (one for players,
// two for TV). Seven escapes to a varint for a wider gap.
function writeHeader(w: Writer, f: Header, gap = 0) {
  const winner = f.winner === null ? 0 : f.winner + 1
  const mode = MODES.indexOf(f.mode)
  const ms = Math.round(f.time * 1000)
  if (mode < 0 || !Number.isFinite(f.time) || f.time < 0 || winner < 0 || winner > 2) throw Error('Invalid header')
  if (!Number.isSafeInteger(gap) || gap < 0) throw Error('Invalid frame distance')
  w.uint(f.tick)
  w.byte(mode | (winner << 2) | (ms === f.tick * 50 ? 0 : 16) | (Math.min(7, gap) << 5))
  if (ms !== f.tick * 50) w.uint(ms)
  if (gap >= 7) w.uint(gap)
  return ms
}
function readHeader(r: Reader): Header & { gap: number } {
  const tick = r.uint(0xffffffff),
    flags = r.byte(),
    mode = MODES[flags & 3]
  const win = (flags >> 2) & 3
  const time = flags & 16 ? r.uint() / 1000 : tick / 20
  const gap = flags >> 5 === 7 ? r.uint(tick) : flags >> 5
  if (!mode || win === 3 || gap > tick || (flags >> 5 === 7 && gap < 7)) throw Error('Invalid header')
  return { tick, mode, time, gap, winner: win === 0 ? null : win === 1 ? 0 : 1 }
}
function pair(w: Writer, pair: [number, number], scale = 1000) {
  w.uint(Math.round(pair[0] * scale))
  w.uint(Math.round(pair[1] * scale))
}
function readPair(r: Reader, scale = 1000): [number, number] {
  return [r.uint() / scale, r.uint() / scale]
}
const putRune = (w: Writer, n: number) => w.uint(Math.round(n * 1000))
const getRune = (r: Reader) => r.uint() / 1000

export function writeFrame(w: Writer, frame: Frame) {
  checkHeader(frame)
  const now = writeHeader(w, frame)
  pair(w, frame.kills, 1)
  pair(w, frame.vanguard)
  pair(w, frame.tyrant)
  list(w, frame.runes, 64, putRune)
  list(w, frame.units, limits.units, writeUnit, now)
  const seen = new Set(frame.units.map((u) => u.id))
  checkRoster(frame.roster)
  w.uint(frame.roster.length)
  for (const u of frame.roster) {
    if (seen.has(u.id)) w.uint(u.id)
    else {
      w.byte(0)
      writeUnit(w, u, now)
    }
  }
  list(w, frame.shots, limits.shots, writeShot)
  list(w, frame.zones, limits.zones, writeZone)
  list(w, frame.walls, limits.walls, writeWall)
  writeEvents(w, frame.events, frame.time)
}
export function readFrame(r: Reader): Frame {
  const { gap, ...header } = readHeader(r),
    now = Math.round(header.time * 1000)
  if (gap) throw Error('Invalid keyframe distance')
  const kills = readPair(r, 1),
    vanguard = readPair(r),
    tyrant = readPair(r),
    runes = read(r, 64, getRune)
  const units = read(r, limits.units, readUnit, now)
  const visible = new Map(units.map((u) => [u.id, u]))
  if (visible.size !== units.length) throw Error('Duplicate unit ID')
  const roster: Unit[] = []
  for (let i = r.uint(limits.roster); i; i--) {
    const id = r.uint()
    const row = id ? visible.get(id) : readUnit(r, now)
    if (!row || (!id && visible.has(row.id))) throw Error('Invalid scoreboard reference')
    roster.push(row)
  }
  checkRoster(roster)
  const shots = read(r, limits.shots, readShot),
    zones = read(r, limits.zones, readZone),
    walls = read(r, limits.walls, readWall)
  for (const rows of [shots, zones, walls]) {
    if (new Set(rows.map((row) => row.id)).size !== rows.length) throw Error('Duplicate object ID')
  }
  const events = checkEvents(readEvents(r, header.time), roster, header.time, visible)
  const frame = { ...header, kills, vanguard, tyrant, runes, units, roster, shots, zones, walls, events }
  checkHeader(frame)
  return frame
}

function changed<T>(set: Changes<T>) {
  return set.added.length || set.removed.length
}
function putChanges<T>(w: Writer, set: Changes<T>, max: number, put: Put<T>, now = 0) {
  // The two low bits flag a removal list and explicit insertion slots.
  w.uint(set.added.length * 4 + (set.removed.length ? 1 : 0) + (set.at ? 2 : 0))
  if (set.removed.length) list(w, set.removed, max, writeId)
  if (set.at) for (const slot of set.at) w.uint(slot)
  for (const row of set.added) put(w, row, now)
}
function changes<T>(r: Reader, present: number, max: number, get: Get<T>, now = 0): Changes<T> {
  if (!present) return { added: [], removed: [] }
  const head = r.uint(max * 4 + 3),
    n = head >> 2
  const removed = head & 1 ? read(r, max, readId) : []
  const result: Changes<T> = { added: [], removed }
  if (head & 2) {
    result.at = []
    for (let i = 0; i < n; i++) result.at.push(r.uint(max - 1))
  }
  for (let i = 0; i < n; i++) result.added.push(get(r, now))
  return result
}

const UPDATE = 1,
  EVENTS = 2,
  SHOTS = 4,
  UNITS = 8,
  ROSTER = 16,
  FORGET = 32,
  SCORES = 64,
  WALLS = 128,
  ZONES = 256,
  KILLS = 512,
  RUNES = 1024,
  VANGUARD = 2048,
  TYRANT = 4096
export function writeDelta(w: Writer, d: Delta) {
  const now = writeHeader(w, d, d.tick - d.base)
  const mask =
    (d.units.updated.length ? UPDATE : 0) |
    (d.events.length ? EVENTS : 0) |
    (changed(d.shots) ? SHOTS : 0) |
    (changed(d.units) ? UNITS : 0) |
    (changed(d.roster) ? ROSTER : 0) |
    (d.forget.length ? FORGET : 0) |
    (d.roster.updated.length ? SCORES : 0) |
    (changed(d.walls) ? WALLS : 0) |
    (changed(d.zones) ? ZONES : 0) |
    (d.kills ? KILLS : 0) |
    (d.runes ? RUNES : 0) |
    (d.vanguard ? VANGUARD : 0) |
    (d.tyrant ? TYRANT : 0)
  w.uint(mask)
  if (mask & UPDATE) list(w, d.units.updated, limits.units, writePatch, now)
  if (mask & UNITS) putChanges(w, d.units, limits.units, writeUnit, now)
  if (mask & SCORES) list(w, d.roster.updated, limits.roster, writePatch, now)
  if (mask & ROSTER) putChanges(w, d.roster, limits.roster, writeUnit, now)
  if (mask & EVENTS) writeEvents(w, d.events, d.time)
  if (mask & FORGET) list(w, d.forget, limits.events, writeId)
  if (mask & SHOTS) putChanges(w, d.shots, limits.shots, (w, s) => launch(w, s, d.events, d.time))
  if (mask & WALLS) putChanges(w, d.walls, limits.walls, writeWall)
  if (mask & ZONES) putChanges(w, d.zones, limits.zones, writeZone)
  if (d.kills) pair(w, d.kills, 1)
  if (d.runes) list(w, d.runes, 64, putRune)
  if (d.vanguard) pair(w, d.vanguard)
  if (d.tyrant) pair(w, d.tyrant)
}

export function readDelta(r: Reader): Delta {
  const { gap, ...header } = readHeader(r),
    now = Math.round(header.time * 1000)
  const base = header.tick - gap
  const mask = r.uint(8191)
  function actors(updates: number, additions: number, max: number): UnitChanges {
    const updated = mask & updates ? read(r, max, readPatch, now) : []
    return { ...changes(r, mask & additions, max, readUnit, now), updated }
  }
  const units = actors(UPDATE, UNITS, limits.units)
  const roster = actors(SCORES, ROSTER, limits.roster)
  const events = mask & EVENTS ? readEvents(r, header.time) : []
  const forget = mask & FORGET ? read(r, limits.events, readId) : []
  const shots = changes(r, mask & SHOTS, limits.shots, (reader) => takeLaunch(reader, events, header.time))
  const walls = changes(r, mask & WALLS, limits.walls, readWall)
  const zones = changes(r, mask & ZONES, limits.zones, readZone)
  const d: Delta = { ...header, base, units, roster, events, forget, shots, walls, zones }
  if (mask & KILLS) d.kills = readPair(r, 1)
  if (mask & RUNES) d.runes = read(r, 64, getRune)
  if (mask & VANGUARD) d.vanguard = readPair(r)
  if (mask & TYRANT) d.tyrant = readPair(r)
  return d
}
