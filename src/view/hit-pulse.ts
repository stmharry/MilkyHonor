import type { Frame, GameEvent, Unit } from '../sim/types.ts'

const duration = 0.12

function visibleTarget(frame: Frame, e: GameEvent) {
  if (!e.target || e.x < 0 || e.z < 0) return false
  for (let i = 0; i < frame.units.length; i++) {
    const u = frame.units[i]
    if (u.id === e.target)
      return u.team !== e.team && u.x >= 0 && u.z >= 0 && (e.type !== 'kill' || u.kind === 'hero')
  }
  return false
}

/** Consume confirmed events on the match clock. Release the punch at render rate. */
export class HitPulse {
  private time = -1
  private seen = 0
  private assists = 0
  private suspended = false
  private last = -Infinity
  private peak = 0
  private remaining = 0

  update(frame: Frame, me: Unit, dt: number, enabled: boolean): number {
    const { time, events } = frame
    const previous = this.time
    let credits = me.score.assists - this.assists
    const reset = previous < 0 || time < previous || time - previous > 0.35
    const quiet =
      reset || !enabled || this.suspended || !(dt > 0 && dt <= 0.25) ||
      me.hp <= 0 || me.bot || me.kind !== 'hero' || frame.winner !== null

    // The socket can reopen on the frozen frame, before its replacement arrives.
    this.suspended = !enabled || (this.suspended && time === previous)
    this.time = time
    this.assists = me.score.assists
    // Preserve the high-water mark across older packets. Warmup at tick
    // zero must never reserve event IDs from the real match.
    const through = this.seen
    this.seen = time === 0 ? 0 : Math.max(through, events.at(-1)?.id ?? 0)
    if (quiet) {
      this.last = -Infinity
      this.remaining = 0
      return 0
    }

    let strength = 0
    let visibleAssist = false
    // Local input can append events without advancing the simulation tick.
    for (let i = events.length - 1; i >= 0 && events[i].id > through; i--) {
      const e = events[i]
      if (e.team !== me.team) continue
      const fresh = e.time > 0 && e.time >= previous && e.time <= time && time - e.time <= 0.15
      if (e.source !== me.id) {
        // Credits are totals. A concealed kill in the same batch could own one.
        if (credits > 0 && e.type === 'kill' && !e.solo) {
          if (fresh && visibleTarget(frame, e)) visibleAssist = true
          else credits--
        }
      } else if (fresh && e.type === 'kill' && visibleTarget(frame, e)) {
        strength = 1
        break
      } else if (fresh && e.type === 'hit' && (e.crit || e.slot === 2) && visibleTarget(frame, e)) {
        strength = Math.max(strength, e.slot === 2 ? 0.75 : 0.5)
      }
    }
    if (visibleAssist && credits > 0) strength = 1

    this.remaining = Math.max(0, this.remaining - dt)
    if (strength) {
      // A barrage gets one accent. Only a stronger impact can interrupt it.
      if (time - this.last >= 0.2 || strength > this.peak) {
        this.peak = strength
        this.remaining = duration
      }
      this.last = time
    }
    return this.peak * (this.remaining / duration) ** 2
  }
}
