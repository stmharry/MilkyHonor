import { isAccountId } from '../src/broadcast/history.ts'
import type { MissionId } from '../src/career.ts'
import { handleKey, parseHandle, type HandleAvailability, type HandleClaim } from '../src/handle.ts'
import type { Save } from '../src/meta/profile.ts'
import type { Claim, Ladder, Outcome } from '../src/progression.ts'
import type { HeroId, Look } from '../src/sim/types.ts'
import {
  activeMatch, claimDailyReward, claimReward, cooldown, settleMatch, unlockOutfit, writeProfile,
  type AccountMutation, type AccountReply, type AccountSnapshot,
} from './account-rules.ts'

// Only the asynchronous public surface crosses the storage boundary. No
// filesystem locks, live indexes, social state or Worker bindings are exposed.
export type AccountStore = Pick<AccountOperations, keyof AccountOperations>
export type { AccountSnapshot } from './account-rules.ts'

export abstract class AccountOperations {
  protected constructor(private readonly settlementCleanup: 'current' | 'by-code') {}

  protected abstract update(id: string, mutation?: AccountMutation): Promise<AccountReply>
  protected abstract handleOwner(key: string): Promise<string | null | undefined>
  protected abstract reserveHandle(id: string, handle: string, key: string): Promise<boolean>
  abstract leaderboard(self?: string): Promise<Ladder>

  async checkHandle(id: string, value: unknown): Promise<HandleAvailability> {
    if (!isAccountId(id)) throw Error('Invalid account ID')
    const handle = parseHandle(value)
    if (!handle) return { valid: false, available: false, reason: 'invalid' }
    const owner = await this.handleOwner(handleKey(handle))
    return owner && owner !== id
      ? { valid: true, available: false, reason: 'taken' }
      : { valid: true, available: true }
  }

  async claimHandle(id: string, value: unknown): Promise<HandleClaim> {
    if (!isAccountId(id)) throw Error('Invalid account ID')
    const handle = parseHandle(value)
    if (!handle) return { error: 'invalid' }
    return await this.reserveHandle(id, handle, handleKey(handle)) ? { handle } : { error: 'taken' }
  }

  async read(id: string): Promise<AccountSnapshot> {
    return this.update(id)
  }

  async write(
    id: string, profile: Save, baseRevision: number, legacy = false,
  ): Promise<AccountSnapshot & { conflict?: boolean }> {
    return this.update(id, writeProfile(profile, baseRevision, legacy))
  }

  async unlock(
    id: string, hero: HeroId, look: Look, baseRevision: number,
  ): Promise<AccountSnapshot & { conflict?: boolean; insufficient?: boolean }> {
    return this.update(id, unlockOutfit(hero, look, baseRevision))
  }

  async claim(
    id: string, claim: Claim,
  ): Promise<AccountSnapshot & { limited?: boolean; rewardCoins?: number }> {
    return this.update(id, claimReward(claim))
  }

  async claimDaily(
    id: string, day: number, mission: MissionId,
  ): Promise<AccountSnapshot & { rewardCoins?: number }> {
    return this.update(id, claimDailyReward(day, mission))
  }

  async settle(id: string, outcome: Outcome, code?: string): Promise<AccountSnapshot> {
    const expected = this.settlementCleanup === 'by-code' ? code ?? null : code
    return this.update(id, settleMatch(outcome, expected))
  }

  async setActive(id: string, code?: string): Promise<AccountSnapshot> {
    return this.update(id, activeMatch(code))
  }

  async clearActive(id: string, code: string): Promise<AccountSnapshot> {
    return this.update(id, activeMatch(code, true))
  }

  async penalize(id: string, until: number): Promise<AccountSnapshot> {
    return this.update(id, cooldown(until))
  }
}
