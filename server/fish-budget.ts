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
  private readonly dailyChars: number
  private readonly attempts: { at: number; chars: number }[] = []
  private head = 0
  private usedChars = 0

  constructor(
    env: NodeJS.ProcessEnv,
    private readonly now = () => performance.now(),
  ) {
    this.burstCalls = limit(env.FISH_BURST_CALLS, 300)
    this.dailyCalls = limit(env.FISH_DAILY_CALLS, 3_000)
    this.dailyChars = limit(env.FISH_DAILY_CHARS, 250_000)
  }

  // Check and reserve synchronously. Only dispatched attempts consume budget.
  charge(text: string) {
    const at = this.now()
    const attempts = this.attempts
    while (this.head < attempts.length && attempts[this.head].at <= at - day) {
      this.usedChars -= attempts[this.head++].chars
    }
    const calls = attempts.length - this.head
    // Compact in place when at least half the queue has expired.
    if (this.head && this.head >= calls) {
      attempts.copyWithin(0, this.head)
      attempts.length = calls
      this.head = 0
    }

    if (
      this.burstCalls === 0 ||
      (calls >= this.burstCalls && attempts[attempts.length - this.burstCalls].at > at - tenMinutes)
    ) {
      throw new FishBudgetExceeded('budget-burst')
    }
    if (calls >= this.dailyCalls) throw new FishBudgetExceeded('budget-daily-calls')
    if (this.dailyChars === 0) throw new FishBudgetExceeded('budget-daily-chars')
    const remaining = this.dailyChars - this.usedChars
    let chars = 0
    for (const _ of text) {
      if (++chars > remaining) throw new FishBudgetExceeded('budget-daily-chars')
    }
    attempts.push({ at, chars })
    this.usedChars += chars
  }
}
