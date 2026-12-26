import type { GameEvent, Vec } from '../sim/types.ts'

/** A presentational attempt, confined to the local seat. Never part of the wire frame. */
export interface ActionPlan {
  event: GameEvent // id = -seq. Ordinary server vocabulary including 'spell'/'restore' and 'effect'/'item-*'
  facing?: Vec
  motion?: { to: Vec; duration: number; through: boolean } // duration 0 for an instant blink
  ranged?: boolean
}
export interface ActionCue extends ActionPlan {
  seq: number
  age: number // real elapsed seconds since press, including after confirmation
}
export interface Feedback {
  readonly cues: readonly ActionCue[]
  readonly hiddenEvents: ReadonlySet<number> // replaced authoritative event IDs, for FX and sound only
  readonly quietShots: ReadonlySet<number> // projectile launch sound already heard, still draw the projectile
  readonly attackAge?: number
  readonly castAge?: number
}
