import type { Frame, GameEvent, Score, Shot, Unit, Wall, Zone } from '../sim/types.ts'
import { activeEvent, advanceShot, advanceUnit, type Clock } from './projection.ts'
import { checkEvents, checkHeader, checkRoster, checkUnit, identifier } from './wire.ts'

export type UnitField = Exclude<keyof Unit, 'dummy' | 'id'>
export type UnitPatch = {
  id: number
  score?: Partial<Score>
  state?: Record<string, number | null>
} & { [K in Exclude<UnitField, 'score' | 'state'>]?: Unit[K] | (undefined extends Unit[K] ? null : never) }

export interface Changes<T> {
  added: T[]
  removed: number[]
  // Only necessary for insertions before a surviving row, e.g. after fog.
  at?: number[]
}
export interface UnitChanges extends Changes<Unit> {
  updated: UnitPatch[]
}
export interface Spawn extends Shot {
  spawnTime: number
}
export type Delta = Clock &
  Pick<Frame, 'winner'> &
  Partial<Pick<Frame, 'kills' | 'runes' | 'vanguard' | 'tyrant'>> & {
    base: number
    units: UnitChanges
    roster: UnitChanges
    walls: Changes<Wall>
    zones: Changes<Zone>
    shots: Changes<Spawn>
    events: GameEvent[]
    forget: number[]
  }

export const limits = { units: 1024, roster: 10, walls: 256, zones: 1024, shots: 2048, events: 4096 }

export const scoreFields = [
  'damage',
  'taken',
  'earned',
  'lastHits',
  'healed',
  'towers',
  'kills',
  'deaths',
  'assists',
  'highlights',
] as const satisfies readonly (keyof Score)[]

function patchUnit(u: Unit, patch: UnitPatch) {
  const { id, score, state, ...fields } = patch
  if (
    u.id !== id ||
    patch.kind !== undefined ||
    patch.team !== undefined ||
    patch.hero !== undefined ||
    (!score && !state && !Object.keys(fields).length)
  )
    throw Error('Invalid unit patch')
  const next = { ...u, ...fields } as Unit
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) if (fields[key] === null) delete next[key]
  if (state) {
    next.state = { ...u.state }
    for (const k in state) {
      const value = state[k]
      if (value === null) delete next.state[k]
      else next.state[k] = value
    }
    if (Object.keys(next.state).length > 128) throw Error('Oversized unit state')
  }
  if (score) {
    next.score = { ...next.score, ...score }
    if (score.highlights === 0) delete next.score.highlights
  }
  return checkUnit(next)
}

function unique<T extends { id: number }>(rows: T[]): Map<number, T> {
  const byId = new Map<number, T>()
  for (const row of rows) {
    if (!identifier(row.id) || byId.has(row.id)) throw Error('Duplicate or invalid ID')
    byId.set(row.id, row)
  }
  return byId
}

function insert<T extends { id: number }>(rows: T[], added: T[], at?: number[]) {
  if (!at) return rows.concat(added)
  let last = -1
  if (at.length !== added.length) throw Error('Invalid insertion count')
  for (let i = 0; i < added.length; i++) {
    const slot = at[i]
    if (slot <= last || slot > rows.length) throw Error('Invalid insertion')
    rows.splice(slot, 0, added[i])
    last = slot
  }
  return rows
}

// The scoreboard is fixed for the round. A visible row always aliases the
// field object. On loss of sight only a fresh, redacted row is admissible.
function scoreboard(previous: Frame, delta: Delta, visible: Map<number, Unit>) {
  const changes = delta.roster
  if (changes.removed.length || changes.at) throw Error('Invalid roster transition')
  const replacements = unique(changes.added)
  const patches = unique(changes.updated)
  const rows = previous.roster.map((u) => {
    const actor = visible.get(u.id)
    if (actor) return actor
    const hidden = replacements.get(u.id)
    if (hidden) {
      replacements.delete(u.id)
      if (hidden.hero !== u.hero || hidden.team !== u.team) throw Error('Invalid roster identity')
      return checkUnit(hidden)
    }
    if (previous.units.some((v) => v.id === u.id)) throw Error('Missing scoreboard replacement')
    const projected = advanceUnit(u, previous, delta, true)
    const patch = patches.get(u.id)
    if (!patch) return projected
    patches.delete(u.id)
    return patchUnit(projected, patch)
  })
  if (patches.size || replacements.size) throw Error('Invalid roster change')
  checkRoster(rows)
  return rows
}

function apply<T extends { id: number }>(before: T[], changes: Changes<T>, max: number, project?: (row: T) => T) {
  const { added, removed, at } = changes
  if (before.length + added.length - removed.length > max) throw Error('Oversized collection')
  if (!removed.length && !added.length && !project && !at) return before
  const drop = new Set(removed)
  if (drop.size !== removed.length) throw Error('Duplicate removal')
  const kept: T[] = []
  for (const row of before) {
    if (drop.delete(row.id)) continue
    kept.push(project ? project(row) : row)
  }
  if (drop.size) throw Error('Missing entity')
  const next = insert(kept, added, at)
  if (added.length) unique(next)
  return next
}

function append(previous: Frame, delta: Delta) {
  const revoke = new Set(delta.forget)
  const rows = previous.events.filter((e) => !revoke.delete(e.id) && activeEvent(e, delta.time))
  if (revoke.size) throw Error('Unknown event')
  if (!delta.events.length) return rows
  if (rows.length + delta.events.length > limits.events) throw Error('Too many events')
  const next = rows.concat(delta.events)
  // A coordinate-free sticker may first become visible after a newer event.
  if (rows.length && delta.events[0].id <= rows.at(-1)!.id) next.sort((a, b) => a.id - b.id)
  for (let i = 1; i < next.length; i++) if (next[i].id <= next[i - 1].id) throw Error('Invalid event order')
  return next
}

export function expand(previous: Frame, delta: Delta): Frame {
  const {
    base,
    units: changes,
    roster: _scores,
    walls,
    zones,
    shots,
    events: _events,
    forget: _forget,
    ...header
  } = delta
  if (previous.tick !== base) throw Error('Missing baseline')
  if (delta.mode !== previous.mode || delta.tick < base || delta.time < previous.time) throw Error('Wrong match')
  const next = { ...previous, ...header }
  checkHeader(next)
  const patches = unique(changes.updated)
  for (const row of changes.added) checkUnit(row)
  next.units = apply(previous.units, changes, limits.units, (u) => {
    const row = advanceUnit(u, previous, delta)
    const patch = patches.get(u.id)
    if (!patch) return row
    patches.delete(u.id)
    return patchUnit(row, patch)
  })
  if (patches.size) throw Error('Missing unit baseline')
  const visible = unique(next.units)
  next.roster = scoreboard(previous, delta, visible)
  next.walls = apply(previous.walls, walls, limits.walls)
  next.zones = apply(previous.zones, zones, limits.zones)
  const spawns = shots.added.map(({ spawnTime, ...shot }) => {
    if (spawnTime !== next.time) throw Error('Invalid projectile clock')
    return shot
  })
  const elapsed = delta.time - previous.time
  next.shots = apply(previous.shots, { ...shots, added: spawns }, limits.shots, (s) =>
    advanceShot(
      s,
      previous.units.find((u) => u.id === s.target),
      elapsed,
    ),
  )
  next.events = checkEvents(append(previous, delta), next.roster, delta.time, visible)
  return next
}
