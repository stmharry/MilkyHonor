import { clamp } from '../../sim/math.ts'
import type { Frame } from '../../sim/types.ts'

// Cover a missed player packet or a late 10 Hz spectator snapshot, then hold.
const maxLead = 0.15

export class EffectsClock {
  private mode?: Frame['mode']
  private tick = -1
  private time = 0
  private age = 0
  now = 0
  previous?: number

  update({ mode, tick, time }: Pick<Frame, 'mode' | 'tick' | 'time'>, dt: number): number {
    const elapsed = Number.isFinite(dt) && dt > 0 ? dt : 0
    if (mode !== this.mode || tick < this.tick || time < this.time || time - this.now > 0.25) {
      // Start a new timeline on a seek, restart or reconnect.
      this.previous = undefined
      this.age = 0
      this.now = time
    } else {
      this.previous = this.now
      // The crystal finale advances time even while the winning tick is fixed.
      this.age = time === this.time ? this.age + elapsed : 0
      const predicted = this.now + elapsed
      const error = time + this.age - predicted
      // Slew toward packet time without playing backwards or snapping on a batch.
      const correction = clamp(error * (1 - Math.exp(-10 * elapsed)), -0.35 * elapsed, 0.35 * elapsed)
      this.now = Math.min(time + maxLead, predicted + correction)
    }
    this.mode = mode
    this.tick = tick
    this.time = time
    return this.now
  }
}
