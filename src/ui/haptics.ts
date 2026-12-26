import type { Bridge } from '../bridge.ts'
import { hasMotor, vibratePad } from './gamepad.ts'
import { prefs } from '../prefs.ts'
import type { Frame } from '../sim/types.ts'

export function canVibrate() {
  try {
    return hasMotor() || typeof navigator.vibrate === 'function'
  } catch {
    return false
  }
}

// Only the simulation's event log confirms an action. Predicted cues can be
// rejected, and the same two seconds of history travel with many snapshots.
export class Haptics {
  private seen = 0
  private tick = -1
  private time = 0
  private lastDraw = 0
  private resuming = false

  constructor(private pulse = vibratePad) {}

  update(f: Frame, b: Bridge) {
    if (f.tick < this.tick || f.time < this.time) return
    const now = performance.now()
    const suspended = b.reconnecting || document.hidden
    const gap = now - this.lastDraw > 1000 || f.time - this.time > 1
    const seed = this.tick < 0 || suspended || gap || this.resuming
    // The socket may reopen before the first replacement snapshot arrives.
    this.resuming = suspended || ((gap || this.resuming) && f.tick === this.tick)
    this.tick = f.tick
    this.time = f.time
    this.lastDraw = now

    const previous = this.seen
    const enabled = !seed && prefs.haptics && !prefs.muted
    let tap = false,
      power = 0
    for (let i = f.events.length - 1; i >= 0; i--) {
      const e = f.events[i]
      if (e.id <= 0) continue
      if (e.id <= previous) break
      this.seen = Math.max(this.seen, e.id)
      if (!enabled || e.time > f.time || f.time - e.time > 0.35) continue
      if (e.type === 'end' && f.winner !== null) power = 0.58
      if (f.winner !== null) continue
      if (e.type === 'tower') power = Math.max(power, 0.32)
      if (e.source !== b.id || e.team !== b.team) continue
      if (e.type !== 'cast' && e.type !== 'kill') continue
      const me = b.me()
      if (me.bot || me.id !== b.id || !me.hero) continue
      if (e.type === 'cast') {
        // Little can echo another hero's skill after the original cast.
        if (e.tag && e.tag !== me.hero) continue
        if (e.slot !== 0 && e.slot !== 1 && e.slot !== 2) continue
      } else if (!f.roster.some((u) => u.id === e.target && u.kind === 'hero' && u.team !== b.team)) continue
      if (e.type === 'kill' || e.slot === 2) power = Math.max(power, e.type === 'kill' ? 0.45 : 0.26)
      tap = true
    }
    // One pulse per frame, even if a skill and its kill arrive together.
    if (power) this.pulse(power, power > 0.5 ? 165 : power > 0.3 ? 95 : 65)
    if (tap) {
      try {
        navigator.vibrate?.(10)
      } catch {
        // Some embedded browsers expose the API but deny access.
      }
    }
  }
}
