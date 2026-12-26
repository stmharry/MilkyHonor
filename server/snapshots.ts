import type { Frame, Unit } from '../src/sim/types.ts'
import { frequent, packField, packUnit, type Change, type Delta } from '../src/net/protocol.ts'

type Fields = Record<string, unknown>
const bits = new Map<string, number>(frequent.map((key, i) => [key, 1 << i]))

// Game.view retains mutable engine references. Copy each changed branch into
// detached storage once, then share it across the player baseline and tape.
// Rounding never touches the engine, including buff timers or collision math.
function snapshot(value: unknown, old: unknown, key: string): unknown {
  if (typeof value === 'number') {
    if (Number.isInteger(value)) return value || 0
    const scale =
      key === 'x' || key === 'z' || key.endsWith('Cd') || key === 'cd'
        ? 100
        : key === 'hp' || key === 'mp' || key === 'shield' || key === 'gold'
          ? 10
          : 1000
    const n = Math.round(value * scale) / scale || 0
    // A sliver of actual health cannot look like a death to the renderer.
    return key === 'hp' && value > 0 && n === 0 ? 0.1 : n
  }
  if (value === null || typeof value !== 'object') return value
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
    const v = snapshot(source[k], prev?.[k], k)
    if (v !== prev?.[k]) {
      out ??= { ...prev }
      if (v === undefined) delete out[k]
      else out[k] = v
    }
  }
  if (prev)
    for (const k in prev)
      if (!Object.hasOwn(source, k)) {
        out ??= { ...prev }
        delete out[k]
      }
  return out ?? prev ?? {}
}

function delta<T extends { id: number }>(row: T, before: T | undefined, unit: boolean): Change<T> {
  if (row === before) return row.id
  if (!before) return unit ? packUnit(row as unknown as Unit) : row
  for (const key in before) if (!Object.hasOwn(row, key)) return unit ? packUnit(row as unknown as Unit) : row
  let mask = 0
  let extra: Fields | undefined
  for (const key in row)
    if (row[key] !== before[key]) {
      const bit = bits.get(key)
      if (bit) mask |= bit
      else (extra ??= {})[key] = row[key]
    }
  const patch: [number, number, ...unknown[]] = [row.id, mask]
  for (let m = mask; m; m &= m - 1) {
    const key = frequent[31 - Math.clz32(m & -m)]
    patch.push(packField(key, (row as Fields)[key]))
  }
  if (extra) patch.push(extra)
  return patch
}

class Rows<T extends { id: number }> {
  latest = new Map<number, T>()
  rows: T[] = []
  update(source: T[], unit = false, visible?: Map<number, T>): Change<T>[] {
    const changes: Change<T>[] = []
    const next = new Map<number, T>()
    this.rows = []
    for (const live of source) {
      const shared = visible?.get(live.id)
      if (shared) {
        // Store only hidden heroes as roster history. Re-entering fog must
        // replace the row, even if nothing else in the scoreboard changed.
        this.rows.push(shared)
        changes.push(live.id)
        continue
      }
      const before = this.latest.get(live.id)
      const row = snapshot(live, before, '') as T
      next.set(row.id, row)
      this.rows.push(row)
      changes.push(delta(row, before, unit))
    }
    this.latest = next
    return changes
  }
}

export class Snapshots {
  current?: Frame
  private units = new Rows<Unit>()
  private roster = new Rows<Unit>()
  private walls = new Rows<Frame['walls'][number]>()
  private zones = new Rows<Frame['zones'][number]>()
  private shots = new Rows<Frame['shots'][number]>()
  private events = new Rows<Frame['events'][number]>()

  update(frame: Frame): Delta {
    const base = this.current?.tick ?? -1
    const { units, roster, walls, zones, shots, events, ...meta } = frame
    const common = snapshot(meta, undefined, '') as typeof meta
    const patch = {
      ...common,
      base,
      units: this.units.update(units, true),
      roster: this.roster.update(roster, true, this.units.latest),
      walls: this.walls.update(walls),
      zones: this.zones.update(zones),
      shots: this.shots.update(shots),
      events: this.events.update(events),
    }
    this.current = {
      ...common,
      units: this.units.rows,
      roster: this.roster.rows,
      walls: this.walls.rows,
      zones: this.zones.rows,
      shots: this.shots.rows,
      events: this.events.rows,
    }
    return patch
  }
}
