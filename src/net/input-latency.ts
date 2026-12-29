import { SampleWindow } from './samples.ts'

const capacity = 64

/** Time from a socket write to the first snapshot confirming its application. */
export class InputLatency {
  private samples = new SampleWindow()
  private sequences = new Float64Array(capacity)
  private times = new Float64Array(capacity)
  private head = 0
  private size = 0
  private lastSent = 0
  private lastAck = 0
  private lastMs = 0
  private phase = 0

  sent(seq: number, nowMs: number) {
    if (!Number.isSafeInteger(seq) || seq <= this.lastSent || seq <= this.lastAck) return
    if (!Number.isFinite(nowMs) || nowMs < this.lastMs) return
    this.lastSent = seq
    this.lastMs = nowMs
    // TurnStream coalesces movement, so count writes independently of sequence gaps.
    const sample = this.phase === 0
    this.phase = (this.phase + 1) % 4
    if (!sample) return

    const slot = (this.head + this.size) % capacity
    this.sequences[slot] = seq
    this.times[slot] = nowMs
    if (this.size === capacity) this.head = (this.head + 1) % capacity
    else this.size++
  }

  acknowledge(ack: number, nowMs: number) {
    if (!Number.isSafeInteger(ack) || ack <= this.lastAck) return
    if (!Number.isFinite(nowMs) || nowMs < this.lastMs) return
    this.lastAck = ack
    this.lastMs = nowMs
    while (this.size && this.sequences[this.head] <= ack) {
      this.samples.add(nowMs - this.times[this.head])
      this.head = (this.head + 1) % capacity
      this.size--
    }
  }

  reset() {
    this.samples.reset()
    this.head = 0
    this.size = 0
    this.lastSent = 0
    this.lastAck = 0
    this.lastMs = 0
    this.phase = 0
  }

  snapshot() {
    return this.samples.snapshot()
  }
}
