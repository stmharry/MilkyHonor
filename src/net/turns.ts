import { dot, len, norm } from '../sim/math.ts'
import type { Input, Vec } from '../sim/types.ts'

const threshold = Math.cos((12 * Math.PI) / 180)
const period = 0.022

/** Prediction sees every direction. Only the socket skips tiny intermediate
 * nudges. A trailing sample is drained by the render clock, or before any
 * non-movement input so a cast never overtakes the heading it used. */
export class TurnStream {
  private last?: Vec
  private next = 0
  private waiting?: { cmd: Input; seq: number }
  private send: (cmd: Input, seq: number) => void

  constructor(send: (cmd: Input, seq: number) => void) {
    this.send = send
  }

  input(cmd: Input, seq: number, now: number) {
    const move = cmd.move && len(cmd.move) > 0.02 ? norm(cmd.move) : undefined
    if (move && !cmd.action && !cmd.go && this.last && dot(this.last, move) >= threshold && now < this.next) {
      this.waiting = { cmd, seq }
      return
    }
    if (cmd.move || cmd.go || cmd.action?.type === 'stop' || cmd.action?.type === 'recall') {
      this.waiting = undefined
      this.last = move
      this.next = now + period
    } else this.flush(now, true)
    this.send(cmd, seq)
  }

  flush(now: number, force = false) {
    const sample = this.waiting
    if (!sample || (!force && now < this.next)) return
    this.waiting = undefined
    this.last = norm(sample.cmd.move!)
    this.next = now + period
    this.send(sample.cmd, sample.seq)
  }

  reset() {
    this.waiting = undefined
    this.last = undefined
    this.next = 0
  }
}
