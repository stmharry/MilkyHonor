import { DurableObject } from 'cloudflare:workers'
import {
  fishBudgetLimits,
  fishBudgetRefusal,
  fishBurstMs,
  fishDayMs,
  type FishBudgetEnv,
  type FishTotals,
} from '../server/fish-budget.ts'

export class BudgetDO extends DurableObject<FishBudgetEnv> {
  private readonly limits: FishTotals

  constructor(ctx: DurableObjectState, env: FishBudgetEnv) {
    super(ctx, env)
    this.limits = fishBudgetLimits(this.env)
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS charges (
        at INTEGER PRIMARY KEY, slots INTEGER NOT NULL, bytes INTEGER NOT NULL
      )`)
    })
  }

  // RPC carries only the final UTF-8 length and clause count. The object
  // owns the clock, so callers cannot advance either rolling window.
  charge(bytes: number, slots: number) {
    if (!Number.isSafeInteger(bytes) || bytes < 1) throw RangeError('Invalid Fish byte count')
    if (!Number.isSafeInteger(slots) || slots < 1) throw RangeError('Invalid Fish call count')
    const { storage } = this.ctx
    return storage.transactionSync(() => {
      const { sql } = storage
      const at = Date.now()
      sql.exec('DELETE FROM charges WHERE at <= ?', at - fishDayMs)
      const used = sql
        .exec<FishTotals>(
          `SELECT COALESCE(SUM(slots) FILTER (WHERE at > ?), 0) AS burstCalls,
                  COALESCE(SUM(slots), 0) AS dailyCalls,
                  COALESCE(SUM(bytes), 0) AS dailyBytes
           FROM charges`,
          at - fishBurstMs,
        )
        .one()
      const reason = fishBudgetRefusal(this.limits, used, bytes, slots)
      if (reason) return reason

      // Dispatches in the same millisecond expire together.
      sql.exec(
        `INSERT INTO charges (at, slots, bytes) VALUES (?, ?, ?)
         ON CONFLICT(at) DO UPDATE SET slots = slots + excluded.slots, bytes = bytes + excluded.bytes`,
        at,
        slots,
        bytes,
      )
      return null
    })
  }
}
