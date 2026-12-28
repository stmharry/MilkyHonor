export class Bucket {
  private last = 0
  private tokens: number
  private capacity: number
  private rate: number
  constructor(capacity: number, rate: number) {
    this.tokens = this.capacity = capacity
    this.rate = rate
  }
  take(now: number) {
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) * this.rate) / 1000)
    this.last = now
    if (this.tokens < 1) return false
    this.tokens--
    return true
  }
}

export class RequestLimits {
  private readonly entries = new Map<string, { seen: number; bucket: Bucket }>()
  constructor(
    private burst: number,
    private rate: number,
  ) {}
  check(ip: string) {
    const now = performance.now()
    let entry = this.entries.get(ip)
    if (!entry) {
      if (this.entries.size >= 2048) return 503
      entry = { seen: now, bucket: new Bucket(this.burst, this.rate) }
      this.entries.set(ip, entry)
    }
    entry.seen = now
    if (!entry.bucket.take(now)) return 429
  }
  prune(now: number) {
    for (const [ip, entry] of this.entries) if (now - entry.seen > 120_000) this.entries.delete(ip)
  }
}
