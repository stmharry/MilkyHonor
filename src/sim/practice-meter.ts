import type { DamageType } from './kit.ts'
import { STEP } from './units.ts'

const SECOND = Math.round(1 / STEP)
const IDLE = 3 * SECOND

export class PracticeMeter {
  dps = 0
  total = 0
  last = 0
  type: DamageType = 'physical'

  private readonly buckets = new Float64Array(SECOND)
  private cursor = 0
  private lastHit?: number

  hit(tick: number, amount: number, type: DamageType): void {
    if (!(amount > 0)) return
    // Damage arrives before the end-of-tick advance. Expire the old slot first.
    this.advance(tick)
    this.cursor = this.lastHit = tick
    this.buckets[tick % SECOND] += amount
    this.dps += amount
    this.total += amount
    this.last = amount
    this.type = type
  }

  advance(tick: number): boolean {
    if (this.lastHit === undefined) return false
    if (tick - this.lastHit >= IDLE) {
      this.clear()
      return true
    }
    // One slot per tick in play, at most one full ring if ticks were skipped.
    if (tick - this.cursor >= SECOND) {
      this.buckets.fill(0)
      this.dps = 0
      this.cursor = tick
    }
    while (this.cursor < tick) {
      const slot = ++this.cursor % SECOND
      this.dps -= this.buckets[slot]
      this.buckets[slot] = 0
    }
    return false
  }

  clear(): void {
    this.buckets.fill(0)
    this.cursor = this.dps = this.total = this.last = 0
    this.lastHit = undefined
    this.type = 'physical'
  }
}
