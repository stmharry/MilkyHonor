/** Gate presentation only. Input and simulation still run on every animation frame. */
export class FramePacer {
  private cap?: 30 | 60
  private next = 0
  private last = 0

  reset(): void {
    this.cap = undefined
  }

  present(timeMs: number, cap: 30 | 60): boolean {
    if (!Number.isFinite(timeMs)) return false
    const period = 1000 / cap
    const late = timeMs - this.next
    // Keep the ideal deadline across uneven refresh intervals (e.g. 60 FPS
    // on a 90 Hz panel), allowing for timestamp jitter at the boundary.
    const tolerance = 1.5
    if (this.cap === cap && late < -tolerance) return false
    // A panel running just below its nominal rate (e.g. 59.94 Hz) can be
    // perfectly steady yet drift far enough to trigger a catch-up draw.
    const steady = Math.abs(timeMs - this.last - period) <= tolerance
    if (this.cap !== cap || late >= period - tolerance || (steady && late > 4 * tolerance)) this.next = timeMs
    this.cap = cap
    this.last = timeMs
    this.next += period
    return true
  }
}
