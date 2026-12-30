const tenMinutes = 10 * 60_000
const day = 24 * 60 * 60_000

function limit(value: string | undefined, fallback: number) {
  const raw = value?.trim()
  if (!raw || !/^\d+$/.test(raw)) return fallback
  const n = Number(raw)
  return Number.isSafeInteger(n) ? n : fallback
}

export class FishBudgetExceeded extends Error {
  constructor(readonly reason: 'budget-burst' | 'budget-daily-calls' | 'budget-daily-chars') {
    super()
  }
}

export class FishBudget {
  private readonly burstCalls: number
  private readonly dailyCalls: number
  private readonly dailyBytes: number
  private readonly attempts: { at: number; bytes: number }[] = []
  private head = 0
  private usedBytes = 0

  constructor(
    env: NodeJS.ProcessEnv,
    private readonly now = () => performance.now(),
  ) {
    this.burstCalls = limit(env.FISH_BURST_CALLS, 300)
    this.dailyCalls = limit(env.FISH_DAILY_CALLS, 3_000)
    this.dailyBytes = limit(env.FISH_DAILY_CHARS, 250_000)
  }

  // An inline request spends one slot per clause, but sends a single string.
  // Check the whole reservation before recording any part of it.
  charge(text: string, slots = 1) {
    if (!Number.isSafeInteger(slots) || slots < 1) throw RangeError('Invalid Fish call count')
    const at = this.now()
    const attempts = this.attempts
    while (this.head < attempts.length && attempts[this.head].at <= at - day) {
      this.usedBytes -= attempts[this.head++].bytes
    }
    const calls = attempts.length - this.head
    // Compact in place when at least half the queue has expired.
    if (this.head && this.head >= calls) {
      attempts.copyWithin(0, this.head)
      attempts.length = calls
      this.head = 0
    }

    const allowedPrior = this.burstCalls - slots
    if (
      allowedPrior < 0 ||
      (calls > allowedPrior && attempts[attempts.length - allowedPrior - 1].at > at - tenMinutes)
    ) {
      throw new FishBudgetExceeded('budget-burst')
    }
    if (slots > this.dailyCalls - calls) throw new FishBudgetExceeded('budget-daily-calls')
    if (this.dailyBytes === 0) throw new FishBudgetExceeded('budget-daily-chars')
    const remaining = this.dailyBytes - this.usedBytes
    const bytes = Buffer.byteLength(text, 'utf8')
    if (bytes > remaining) throw new FishBudgetExceeded('budget-daily-chars')
    // All slots expire together, including the bytes for any separators.
    attempts.push({ at, bytes })
    for (let i = 1; i < slots; i++) attempts.push({ at, bytes: 0 })
    this.usedBytes += bytes
  }
}
