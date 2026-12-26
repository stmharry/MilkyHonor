/** Convert simulation times to local paint time. Use the lower edge of a
 * recent window to reject queueing spikes. Old minima must age out even
 * when every subsequent packet is a fraction of a millisecond later. */
export class ArrivalClock {
  private offsets = new Float64Array(20)
  private cursor = 0
  private offset = Infinity
  private last = -Infinity

  reset() {
    this.last = -Infinity
  }

  sample(clock: number, time: number, step: number) {
    const offset = clock - time
    const reset = clock - this.last > 0.5 || step < 0 || step > 0.5
    this.last = clock
    if (reset) {
      this.offset = offset
      this.offsets.fill(offset)
    } else {
      this.offsets[this.cursor] = offset
      this.cursor = (this.cursor + 1) % this.offsets.length
      let low = offset
      for (let i = 0; i < this.offsets.length; i++) low = Math.min(low, this.offsets[i])
      // Accept an earlier packet immediately. Follow a rising floor over
      // several ticks so retiring one old sample cannot jerk the player.
      this.offset = Math.min(offset, this.offset + (low - this.offset) * 0.32)
    }
    return { reset, at: Math.min(clock, time + this.offset) }
  }
}
