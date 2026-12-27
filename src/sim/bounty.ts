/** The first two kills already add gold, before a shutdown is announced. */
export function streakBonus(streak = 0): number {
  return Number.isSafeInteger(streak) && streak > 0 ? Math.min(streak, 5) * 40 : 0
}

/** Public bonus on the victim, before the claimant's income modifiers. */
export function shutdownBounty(streak = 0): number {
  return streak >= 3 ? streakBonus(streak) : 0
}
