import type { Hit } from './kit.ts'
import type { DamageCause, DamageRow, Slot, Unit } from './types.ts'
import { building, waveUnit } from './units.ts'

function cause(source: Unit, hit: Hit): DamageCause {
  if (building(source)) return 'tower'
  if (source.team === 2) return 'jungle'
  if (waveUnit(source)) return 'minion'
  if (hit.tag?.startsWith('item-')) return 'item'
  if (hit.tag === 'execute' || hit.tag === 'smite') return 'spell'
  // Red burn and Rooster's splash are triggered by basic attacks.
  if (hit.basic || hit.tag === 'red' || hit.tag === 'rooster-down') return 'basic'
  return 'skill'
}

// One bucket per active simulation tick. Merge repeated hits within a tick
// without retaining unit references, arbitrary effect names or coordinates.
type Bucket = { at: number; rows: DamageRow[] }

function add(rows: DamageRow[], row: DamageRow) {
  const match = rows.find((r) => r.source === row.source && r.via === row.via && r.slot === row.slot)
  if (match) match.amount += row.amount
  else rows.push(row)
}

export class DamageLedger {
  private history = new WeakMap<Unit, Bucket[]>()

  private recent(victim: Unit, now: number) {
    const buckets = this.history.get(victim) ?? []
    // Include both endpoints. Allow for subtraction across fractional 20 Hz ticks.
    while (buckets.length && now - buckets[0].at > 8 + 1e-7) buckets.shift()
    return buckets
  }

  record(victim: Unit, now: number, source: Unit, amount: number, hit: Hit, slot?: Slot) {
    if (!(amount > 0)) return
    const buckets = this.recent(victim, now)
    let bucket = buckets.at(-1)
    if (!bucket || bucket.at !== now) {
      bucket = { at: now, rows: [] }
      buckets.push(bucket)
      this.history.set(victim, buckets)
    }
    const via = cause(source, hit)
    const row: DamageRow = { source: source.id, kind: source.kind, via, amount }
    if (source.hero) row.hero = source.hero
    if (via === 'skill' && slot !== undefined) row.slot = slot
    add(bucket.rows, row)
  }

  clear(victim: Unit) {
    this.history.delete(victim)
    delete victim.recap
  }

  finish(victim: Unit, at: number) {
    const rows: DamageRow[] = []
    for (const bucket of this.recent(victim, at))
      for (const row of bucket.rows) add(rows, row)
    this.history.delete(victim)
    if (!rows.length) return
    // Stable ties preserve first-hit order.
    rows.sort((a, b) => b.amount - a.amount)
    const total = rows.reduce((sum, row) => sum + row.amount, 0)
    for (const row of rows) Object.freeze(row)
    Object.freeze(rows)
    victim.recap = Object.freeze({ at, total, rows })
  }
}
