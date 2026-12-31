export const fishBurstMs = 10 * 60_000
export const fishDayMs = 24 * 60 * 60_000

export type FishBudgetEnv = {
  FISH_BURST_CALLS?: string
  FISH_DAILY_CALLS?: string
  FISH_DAILY_CHARS?: string
}

export type FishTotals = { burstCalls: number; dailyCalls: number; dailyBytes: number }

function limit(value: string | undefined, fallback: number) {
  if (typeof value !== 'string') return fallback
  const raw = value.trim()
  if (!/^\d+$/.test(raw)) return fallback
  const n = Number(raw)
  return Number.isSafeInteger(n) ? n : fallback
}

export function fishBudgetLimits(env: FishBudgetEnv): FishTotals {
  return {
    burstCalls: limit(env.FISH_BURST_CALLS, 300),
    dailyCalls: limit(env.FISH_DAILY_CALLS, 3_000),
    dailyBytes: limit(env.FISH_DAILY_CHARS, 250_000),
  }
}

export class FishBudgetExceeded extends Error {
  constructor(readonly reason: 'budget-burst' | 'budget-daily-calls' | 'budget-daily-chars') {
    super()
  }
}

// Check the entire reservation in the same order on both hosts. Subtract
// before comparing so even the largest safe override stays exact.
export function fishBudgetRefusal(
  limits: FishTotals,
  used: FishTotals,
  bytes: number,
  slots: number,
): FishBudgetExceeded['reason'] | null {
  if (slots > limits.burstCalls - used.burstCalls) return 'budget-burst'
  if (slots > limits.dailyCalls - used.dailyCalls) return 'budget-daily-calls'
  if (!limits.dailyBytes || bytes > limits.dailyBytes - used.dailyBytes) return 'budget-daily-chars'
  return null
}

export class FishBudget {
  private readonly limits: FishTotals
  private readonly attempts: { at: number; bytes: number }[] = []
  private head = 0
  private burstHead = 0
  private usedBytes = 0

  constructor(
    env: NodeJS.ProcessEnv,
    private readonly now = () => performance.now(),
  ) {
    this.limits = fishBudgetLimits(env)
  }

  // An inline request spends one slot per clause, but sends a single string.
  // Check the whole reservation before recording any part of it.
  charge(text: string, slots = 1) {
    if (!Number.isSafeInteger(slots) || slots < 1) throw RangeError('Invalid Fish call count')
    const at = this.now()
    const attempts = this.attempts
    while (this.head < attempts.length && attempts[this.head].at <= at - fishDayMs) {
      this.usedBytes -= attempts[this.head++].bytes
    }
    while (this.burstHead < attempts.length && attempts[this.burstHead].at <= at - fishBurstMs) {
      this.burstHead++
    }
    const calls = attempts.length - this.head
    // Compact in place when at least half the queue has expired.
    if (this.head && this.head >= calls) {
      attempts.copyWithin(0, this.head)
      attempts.length = calls
      this.burstHead -= this.head
      this.head = 0
    }

    const bytes = Buffer.byteLength(text, 'utf8')
    const reason = fishBudgetRefusal(
      this.limits,
      { burstCalls: attempts.length - this.burstHead, dailyCalls: calls, dailyBytes: this.usedBytes },
      bytes,
      slots,
    )
    if (reason) throw new FishBudgetExceeded(reason)
    // All slots expire together, including the bytes for any separators.
    attempts.push({ at, bytes })
    for (let i = 1; i < slots; i++) attempts.push({ at, bytes: 0 })
    this.usedBytes += bytes
  }
}
