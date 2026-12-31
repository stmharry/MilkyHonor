import { dot, norm } from '../sim/math.ts'
import { isSocial } from '../sim/stickers.ts'
import type { Input, Vec } from '../sim/types.ts'
import { moveKey } from './binary-input.ts'

// Allow for normalization and dot product rounding at exactly 12 degrees.
const threshold = Math.cos((12 * Math.PI) / 180) + 4 * Number.EPSILON

type Prediction = {
  apply(cmd: Input, seq: number): void
  discard(seq: number): void
}

/** Predict each distinct stick sample immediately. Only a small turn can be
 * waiting for the socket, and only that prediction can be superseded. */
export class TurnStream {
  private last?: Vec
  private lastKey?: number
  private sentAt = 0
  private stable = false
  private fast = false
  private waiting?: { cmd: Input; seq: number; key: number; move: Vec }
  private send: (cmd: Input, seq: number) => void
  private prediction?: Prediction

  constructor(send: (cmd: Input, seq: number) => void, prediction?: Prediction) {
    this.send = send
    this.prediction = prediction
  }

  setStable(stable: boolean): void {
    this.stable = stable
  }

  setSpeed(speed: number): void {
    this.fast = speed > 9
  }

  private get next() {
    // Changing the window keeps the time already spent waiting.
    return this.sentAt + (this.fast ? 0.008 : this.stable ? 0.016 : 0.022)
  }

  private discard() {
    if (!this.waiting) return
    this.prediction?.discard(this.waiting.seq)
    this.waiting = undefined
  }

  input(cmd: Input, seq: number, now: number) {
    if (cmd.move && !cmd.action && !cmd.go && !isSocial(cmd)) {
      const key = moveKey(cmd.move)
      // Returning to the last wire heading withdraws a still-unsent nudge.
      if (key === this.lastKey) return this.discard()
      const move = key ? norm(cmd.move) : undefined
      const hold = move && this.last && now < this.next && dot(this.last, move) > threshold
      // Two headings in one wire cell can straddle the 12° threshold.
      if (key === this.waiting?.key) return this.flush(now, !hold)
      this.discard()
      this.prediction?.apply(cmd, seq)
      if (hold) {
        this.waiting = { cmd, seq, key, move }
        return
      }
      this.lastKey = key
      this.last = move
      this.sentAt = now
    } else {
      if (cmd.move || cmd.go || cmd.action?.type === 'stop' || cmd.action?.type === 'recall')
        this.discard()
      else this.flush(now, true)
      // Even an identical stick can cancel a new chase or recall. A flick
      // must reach the host before its release, even inside the hold window.
      if (cmd.move || cmd.go || cmd.action) {
        this.last = undefined
        this.lastKey = undefined
      }
      this.prediction?.apply(cmd, seq)
    }
    this.send(cmd, seq)
  }

  flush(now: number, force = false) {
    const sample = this.waiting
    if (!sample || (!force && now < this.next)) return
    this.waiting = undefined
    this.last = sample.move
    this.lastKey = sample.key
    this.sentAt = now
    this.send(sample.cmd, sample.seq)
  }

  reset() {
    this.waiting = undefined
    this.last = undefined
    this.lastKey = undefined
    this.sentAt = 0
    this.stable = false
    this.fast = false
  }
}
