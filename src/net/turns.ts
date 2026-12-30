import { dot, len, norm } from '../sim/math.ts'
import { isSocial } from '../sim/stickers.ts'
import type { Input, Vec } from '../sim/types.ts'

// Allow for normalization and dot product rounding at exactly 12 degrees.
const threshold = Math.cos((12 * Math.PI) / 180) + 4 * Number.EPSILON

/** Prediction sees every direction. Only the socket skips tiny intermediate
 * nudges. A trailing sample is drained by the render clock, or before any
 * non-movement input so a cast never overtakes the heading it used. */
export class TurnStream {
  private last?: Vec
  private sentAt = 0
  private stable = false
  private waiting?: { cmd: Input; seq: number }
  private send: (cmd: Input, seq: number) => void

  constructor(send: (cmd: Input, seq: number) => void) {
    this.send = send
  }

  setStable(stable: boolean): void {
    this.stable = stable
  }

  private get next() {
    // Changing the window keeps the time already spent waiting.
    return this.sentAt + (this.stable ? 0.016 : 0.022)
  }

  input(cmd: Input, seq: number, now: number) {
    const move = cmd.move && len(cmd.move) > 0.02 ? norm(cmd.move) : undefined
    const pureMove = move && !cmd.action && !cmd.go && !isSocial(cmd)
    if (pureMove && this.last && now < this.next && dot(this.last, move) > threshold) {
      this.waiting = { cmd, seq }
      return
    }
    if (cmd.move || cmd.go || cmd.action?.type === 'stop' || cmd.action?.type === 'recall') {
      this.waiting = undefined
      this.last = move
      this.sentAt = now
    } else this.flush(now, true)
    this.send(cmd, seq)
  }

  flush(now: number, force = false) {
    const sample = this.waiting
    if (!sample || (!force && now < this.next)) return
    this.waiting = undefined
    this.last = norm(sample.cmd.move!)
    this.sentAt = now
    this.send(sample.cmd, sample.seq)
  }

  reset() {
    this.waiting = undefined
    this.last = undefined
    this.sentAt = 0
    this.stable = false
  }
}
