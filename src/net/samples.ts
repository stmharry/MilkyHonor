/** Numeric-only rolling statistics. Only a diagnostic read copies or sorts. */
export class SampleWindow {
  private values = new Float64Array(128)
  private count = 0
  private next = 0

  add(value: number) {
    if (!Number.isFinite(value) || value < 0) return
    this.values[this.next] = value
    this.next = (this.next + 1) % this.values.length
    if (this.count < this.values.length) this.count++
  }

  reset() {
    this.count = this.next = 0
  }

  snapshot() {
    const samples = this.count
    if (!samples) return { samples, p50: 0, p95: 0, max: 0 }
    const sorted = this.values.slice(0, samples).sort()
    return {
      samples,
      p50: sorted[Math.ceil(samples * 0.5) - 1],
      p95: sorted[Math.ceil(samples * 0.95) - 1],
      max: sorted[samples - 1],
    }
  }
}
