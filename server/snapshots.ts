import type { Frame, GameEvent, Score, Shot, Unit } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { fields } from '../src/net/binary-units.ts'
import {
  scoreFields,
  type Changes,
  type Delta,
  type Spawn,
  type UnitChanges,
  type UnitPatch,
} from '../src/net/delta.ts'
import { activeEvent, advanceShot, advanceUnit, angle, facing, millis, type Clock } from '../src/net/projection.ts'

type Fields = Record<string, unknown>

// Game.view retains mutable engine references. Copy each changed branch into
// detached storage once, then share it across the player baseline and tape.
// Rounding never touches the engine, including buff timers or collision math.
function snapshot(value: unknown, old: unknown, key: string): unknown {
  if (value === old) return old
  if (typeof value === 'number') {
    if (Number.isInteger(value)) return value || 0
    const scale = key === 'x' || key === 'z' ? 100 : key === 'max' ? 10 : 1000
    const n = Math.round(value * scale) / scale || 0
    // A sliver of actual health cannot look like a death to the renderer.
    return key === 'hp' && value > 0 && n < 0.1 ? 0.1 : n
  }
  if (value === null || typeof value !== 'object') return value
  if (key === 'dir') return facing(angle(value as Unit['dir']))
  if (Array.isArray(value)) {
    const prev = Array.isArray(old) ? old : undefined
    let out: unknown[] | undefined
    for (let i = 0; i < value.length; i++) {
      const v = snapshot(value[i], prev?.[i], key)
      if (!out && (!prev || v !== prev[i])) out = prev?.slice(0, i) ?? []
      if (out) out.push(v)
    }
    return out ?? (prev?.length === value.length ? prev : (prev?.slice(0, value.length) ?? []))
  }
  const source = value as Fields
  const prev = old as Fields | undefined
  let out: Fields | undefined
  for (const k in source) {
    const v = snapshot(source[k], prev?.[k], key === 'stats' && (k === 'hp' || k === 'mp') ? 'max' : k)
    if (v !== prev?.[k]) {
      out ??= { ...prev }
      if (v === undefined) delete out[k]
      else out[k] = v
    }
  }
  // Only highlights can disappear from a score. Skip the deletion pass
  // for the common nine-field score and other fixed numeric records.
  if (prev && key !== 'stats' && key !== 'dir' && key !== 'spawn' && (key !== 'score' || prev.highlights !== undefined))
    for (const k in prev)
      if (!Object.hasOwn(source, k)) {
        out ??= { ...prev }
        delete out[k]
      }
  return out ?? prev ?? {}
}

function counters(before: Unit['state'], next: Unit['state']) {
  const edits: Record<string, number | null> = {}
  for (const key in next) if (before[key] !== next[key]) edits[key] = next[key]
  for (const key in before) if (!Object.hasOwn(next, key)) edits[key] = null
  return edits
}

function scores(before: Score, next: Score) {
  const changed: Partial<Score> = {}
  for (const k of scoreFields) if (before[k] !== next[k]) changed[k] = next[k] ?? 0
  return changed
}

// Compare against the exact value the receiver will have at this tick.
// Including the projections in history makes any full snapshot a valid base.
function updateUnit(live: Unit, before: Unit, from: Clock, to: Clock, changes: UnitPatch[], hidden = false): Unit {
  const predicted = advanceUnit(before, from, to, hidden)
  const wave =
    live.kind === 'melee' ||
    live.kind === 'ranged' ||
    live.kind === 'siege' ||
    live.kind === 'super' ||
    live.kind === 'vanguard'
  const tolerance = wave || live.team === 2 ? 0.14 : 0.027
  const coast =
    (live.moving || wave || live.team === 2) &&
    live.moving === before.moving &&
    live.target === before.target &&
    live.state.node === before.state.node &&
    (live.x - predicted.x) ** 2 + (live.z - predicted.z) ** 2 <= tolerance * tolerance
  const passive =
    to.tick % 20 &&
    live.lastHitAt === before.lastHitAt &&
    live.lastCastAt === before.lastCastAt &&
    millis(live.score.taken) === before.score.taken &&
    millis(live.score.healed) === before.score.healed
  let patch: UnitPatch | undefined
  let next: Fields | undefined
  for (const key of fields) {
    const current = live[key],
      old = predicted[key]
    if (current === old) continue
    if ((key === 'x' || key === 'z') && coast) continue
    if (
      passive &&
      (key === 'hp' || key === 'mp') &&
      live[key] > 0 &&
      live[key] < live.stats[key] &&
      Math.abs(live[key] - predicted[key]) < 0.02
    )
      continue
    if (key === 'dir' && wave && coast && live.dir.x * before.dir.x + live.dir.z * before.dir.z > 0.999) continue
    const value = snapshot(current, old, key)
    if (value === old) continue
    next ??= predicted === before ? { ...predicted } : (predicted as unknown as Fields)
    patch ??= { id: live.id }
    if (value === undefined) delete next[key]
    else next[key] = value
    if (key === 'score') patch.score = scores(old as Score, value as Score)
    else if (key === 'state') patch.state = counters(old as Unit['state'], value as Unit['state'])
    else (patch as Fields)[key] = value ?? null
  }
  if (patch) changes.push(patch)
  return next ? (next as unknown as Unit) : predicted
}

// Build detached rows with the same property layout as the decoder. This
// avoids dictionary-mode objects when projecting a large wave on each tick.
function initial(live: Unit): Unit {
  return snapshot(live, unit(live.id, live.kind, live.team, { x: 0, z: 0 }), '') as Unit
}

function unitChanges(): UnitChanges {
  return { added: [], removed: [], updated: [] }
}
function changes<T>(): Changes<T> {
  return { added: [], removed: [] }
}

// Game arrays keep insertion order for surviving rows. Revealed actors may
// need to regain a former slot, even when several neighbors disappeared.
function order<T extends { id: number }>(rows: T[], diff: Changes<{ id: number }>) {
  const additions = diff.added
  if (!additions.length) return
  const first = rows.length - additions.length
  if (rows[first].id === additions[0].id) return
  const slots: number[] = []
  for (let i = 0; i < rows.length && slots.length < additions.length; i++) {
    if (rows[i].id === additions[slots.length].id) slots.push(i)
  }
  diff.at = slots
}

function scenery<T extends { id: number }>(source: T[], previous: T[] | undefined, diff: Changes<T>): T[] {
  if (!source.length && !previous?.length) return previous ?? []
  const rows = source.map((live) => {
    const old = previous?.find((row) => row.id === live.id)
    const row = snapshot(live, old, '') as T
    if (row !== old) {
      if (old) diff.removed.push(old.id)
      diff.added.push(row)
    }
    return row
  })
  if (previous) for (const old of previous) if (!source.some((v) => v.id === old.id)) diff.removed.push(old.id)
  order(rows, diff)
  return rows
}

function projectiles(
  frame: Frame,
  previous: Frame | undefined,
  visible: Map<number, Unit>,
  diff: Changes<Spawn>,
): Shot[] {
  const before = previous?.shots
  if (!frame.shots.length && !before?.length) return before ?? []
  const rows = frame.shots.map((live) => {
    const old = before?.find((row) => row.id === live.id)
    // On conceal/reveal replace the entire targeting record, including end.
    if (old?.target === live.target) return advanceShot(old, visible.get(old.target), frame.time - previous!.time)
    if (old) diff.removed.push(old.id)
    const shot = snapshot(live, undefined, '') as Shot
    diff.added.push({ ...shot, spawnTime: frame.time })
    return shot
  })
  if (before) for (const s of before) if (!frame.shots.some((v) => v.id === s.id)) diff.removed.push(s.id)
  order(rows, diff)
  return rows
}

// Event IDs are monotonic. Normal expiry costs no bytes. A loss of sight
// retires a cue early, including a previously visible endpoint. A sticker
// has no coordinates and can appear again when its anchor is revealed.
function cues(frame: Frame, previous: Frame | undefined, d: Delta) {
  const old = previous?.events ?? []
  const next: GameEvent[] = []
  let i = 0
  function retire(e: GameEvent) {
    if (activeEvent(e, d.time)) d.forget.push(e.id)
  }
  for (const e of frame.events) {
    while (i < old.length && old[i].id < e.id) retire(old[i++])
    if (old[i]?.id === e.id) {
      const row = old[i++]
      if (row.target !== e.target || (row.to && !e.to) || (e.x === -1 && row.x !== -1)) retire(row)
      else if (activeEvent(row, d.time)) next.push(row)
    } else if (!previous || e.type === 'sticker' || e.time >= previous.time) {
      const row = snapshot(e, undefined, '') as GameEvent
      d.events.push(row)
      next.push(row)
    }
  }
  while (i < old.length) retire(old[i++])
  return next
}

export class Snapshots {
  current?: Frame
  private visible = new Map<number, Unit>()
  private hidden = new Map<number, Unit>()

  update(frame: Frame): Delta {
    const previous = this.current
    const clock = { tick: frame.tick, time: millis(frame.time), mode: frame.mode, winner: frame.winner }
    const d: Delta = {
      ...clock,
      base: previous?.tick ?? -1,
      units: unitChanges(),
      roster: unitChanges(),
      shots: changes(),
      walls: changes(),
      zones: changes(),
      events: [],
      forget: [],
    }
    const visible = new Map<number, Unit>(),
      hidden = new Map<number, Unit>()
    const units = frame.units.map((live) => {
      const old = this.visible.get(live.id)
      const row = old ? updateUnit(live, old, previous!, clock, d.units.updated) : initial(live)
      if (!old) d.units.added.push(row)
      visible.set(row.id, row)
      return row
    })
    for (const id of this.visible.keys()) if (!visible.has(id)) d.units.removed.push(id)
    order(units, d.units)
    const roster = frame.roster.map((live) => {
      const actor = visible.get(live.id)
      if (actor) return actor
      const old = this.hidden.get(live.id)
      const row = old ? updateUnit(live, old, previous!, clock, d.roster.updated, true) : initial(live)
      if (!old) d.roster.added.push(row)
      hidden.set(live.id, row)
      return row
    })
    const changed: Partial<Pick<Frame, 'kills' | 'runes' | 'tyrant' | 'vanguard'>> = d
    const meta = <K extends keyof typeof changed>(key: K): Frame[K] => {
      const value = snapshot(frame[key], previous?.[key], key) as Frame[K]
      if (value !== previous?.[key]) changed[key] = value
      return value
    }
    this.current = {
      ...clock,
      units,
      roster,
      kills: meta('kills'),
      runes: meta('runes'),
      vanguard: meta('vanguard'),
      tyrant: meta('tyrant'),
      events: cues(frame, previous, d),
      shots: projectiles(frame, previous, this.visible, d.shots),
      walls: scenery(frame.walls, previous?.walls, d.walls),
      zones: scenery(frame.zones, previous?.zones, d.zones),
    }
    this.visible = visible
    this.hidden = hidden
    return d
  }
}
