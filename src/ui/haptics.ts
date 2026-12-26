import type { Bridge } from '../bridge.ts'
import { prefs } from '../prefs.ts'
import type { Frame } from '../sim/types.ts'

export function canVibrate() {
  try {
    return typeof navigator.vibrate === 'function'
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
    const enabled = !seed && prefs.haptics && !prefs.muted && f.winner === null
    for (let i = f.events.length - 1; i >= 0; i--) {
      const e = f.events[i]
      if (e.id <= 0) continue
      if (e.id <= previous) break
      this.seen = Math.max(this.seen, e.id)
      if (!enabled || e.source !== b.id || e.team !== b.team || e.time > f.time || f.time - e.time > 0.35)
        continue
      if (e.type !== 'cast' && e.type !== 'kill') continue
      const me = b.me()
      if (me.bot || me.id !== b.id || !me.hero) continue
      if (e.type === 'cast') {
        // Little can echo another hero's skill after the original cast.
        if (e.tag && e.tag !== me.hero) continue
        if (e.slot !== 0 && e.slot !== 1 && e.slot !== 2) continue
      } else if (!f.roster.some((u) => u.id === e.target && u.kind === 'hero' && u.team !== b.team)) continue
      // One tap per draw, even if a skill and its kill arrive together.
      try {
        navigator.vibrate?.(10)
      } catch {
        // Some embedded browsers expose the API but deny access.
      }
      return
    }
  }
}
