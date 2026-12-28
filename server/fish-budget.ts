const tenMinutes = 10 * 60_000
const day = 24 * 60 * 60_000
const burst = 60

function limit(value: string | undefined, fallback: number) {
  const raw = value?.trim()
  if (!raw || !/^\d+$/.test(raw)) return fallback
  const n = Number(raw)
  return Number.isSafeInteger(n) ? n : fallback
}

export class FishBudgetExceeded extends Error {}

export class FishBudget {
  private readonly dailyCalls: number
  private readonly dailyChars: number
  private readonly attempts: { at: number; chars: number }[] = []
  private usedChars = 0

  constructor(
    env: NodeJS.ProcessEnv,
    private readonly now = () => performance.now(),
  ) {
    this.dailyCalls = limit(env.FISH_DAILY_CALLS, 600)
    this.dailyChars = limit(env.FISH_DAILY_CHARS, 50_000)
  }

  // Check and reserve synchronously. Only dispatched attempts are retained,
  // at most 144 ten-minute windows of 60, even with larger daily overrides.
  charge(text: string) {
    const at = this.now()
    const attempts = this.attempts
    while (attempts.length && attempts[0].at <= at - day) {
      this.usedChars -= attempts.shift()!.chars
    }
    const oldestOfLastBurst = attempts.at(-burst)
    const chars = [...text].length
    if (
      (oldestOfLastBurst && oldestOfLastBurst.at > at - tenMinutes) ||
      attempts.length >= this.dailyCalls ||
      chars > this.dailyChars - this.usedChars
    ) {
      throw new FishBudgetExceeded()
    }
    attempts.push({ at, chars })
    this.usedChars += chars
  }
}
