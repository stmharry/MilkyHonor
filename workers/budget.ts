import { capacity, type CapacityEnv } from './capacity.ts'
import { DurableObject } from 'cloudflare:workers'
import { release } from './release.ts'
import {
  fishBudgetLimits,
  fishBudgetRefusal,
  fishBurstMs,
  fishDayMs,
  type FishBudgetEnv,
  type FishTotals,
} from '../server/fish-budget.ts'

const backoffMs = [0, 10_000, 20_000, 40_000, 60_000]
const leaseMs = 150_000
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function checkClient(client: string) {
  if (typeof client !== 'string' || !/^[0-9a-f]{64}$/.test(client)) throw RangeError('Invalid client digest')
}

function fishStatus(sql: SqlStorage) {
  return sql
    .exec<{ failures: number; failedAt: number; retryAt: number }>(
      'SELECT failures, failedAt, retryAt FROM fish_status WHERE id = 1',
    )
    .one()
}

export class BudgetDO extends DurableObject<FishBudgetEnv & CapacityEnv> {
  private readonly maxLiveSpeech: number
  private readonly limits: FishTotals

  constructor(ctx: DurableObjectState, env: FishBudgetEnv & CapacityEnv) {
    super(ctx, env)
    this.maxLiveSpeech = capacity(env).liveSpeech
    this.limits = fishBudgetLimits(this.env)
    ctx.blockConcurrencyWhile(async () => {
      const { sql } = ctx.storage
      sql.exec(`CREATE TABLE IF NOT EXISTS charges (
        at INTEGER PRIMARY KEY, slots INTEGER NOT NULL, bytes INTEGER NOT NULL
      )`)
      sql.exec(`CREATE TABLE IF NOT EXISTS network_charges (
        client TEXT NOT NULL, at INTEGER NOT NULL, slots INTEGER NOT NULL, bytes INTEGER NOT NULL,
        PRIMARY KEY (client, at)
      ) WITHOUT ROWID`)
      sql.exec('CREATE INDEX IF NOT EXISTS network_expiry ON network_charges(at)')
      sql.exec(`CREATE TABLE IF NOT EXISTS fish_status (
        id INTEGER PRIMARY KEY, failures INTEGER NOT NULL, failedAt INTEGER NOT NULL, retryAt INTEGER NOT NULL
      )`)
      sql.exec('INSERT OR IGNORE INTO fish_status (id, failures, failedAt, retryAt) VALUES (1, 0, 0, 0)')
      sql.exec(`CREATE TABLE IF NOT EXISTS live_leases (
        id TEXT PRIMARY KEY, client TEXT, expires INTEGER NOT NULL
      )`)
      sql.exec('CREATE INDEX IF NOT EXISTS lease_expiry ON live_leases(expires)')
      sql.exec('CREATE INDEX IF NOT EXISTS active_leases ON live_leases(client) WHERE client IS NOT NULL')
    })
  }

  // Older edges omit the network HMAC. Both generations spend the same
  // global budget, and only this object's clock advances the windows.
  charge(bytes: number, slots: number, client?: string): ReturnType<typeof fishBudgetRefusal> | 'cooldown' {
    if (!Number.isSafeInteger(bytes) || bytes < 1) throw RangeError('Invalid Fish byte count')
    if (!Number.isSafeInteger(slots) || slots < 1) throw RangeError('Invalid Fish call count')
    if (client !== undefined) checkClient(client)
    const { storage } = this.ctx
    return storage.transactionSync(() => {
      const { sql } = storage
      const at = Date.now()
      sql.exec('DELETE FROM charges WHERE at <= ?', at - fishDayMs)
      sql.exec('DELETE FROM network_charges WHERE at <= ?', at - fishDayMs)
      if (at < fishStatus(sql).retryAt) return 'cooldown'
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

      if (client !== undefined) {
        const network = sql
          .exec<{ slots: number; bytes: number }>(
            `SELECT COALESCE(SUM(slots), 0) AS slots, COALESCE(SUM(bytes), 0) AS bytes
             FROM network_charges WHERE client = ?`,
            client,
          )
          .one()
        if (slots > Math.floor(this.limits.dailyCalls / 4) - network.slots) return 'budget-daily-calls'
        if (bytes > Math.floor(this.limits.dailyBytes / 4) - network.bytes) return 'budget-daily-chars'
        sql.exec(
          `INSERT INTO network_charges (client, at, slots, bytes) VALUES (?, ?, ?, ?)
           ON CONFLICT(client, at) DO UPDATE SET slots = slots + excluded.slots, bytes = bytes + excluded.bytes`,
          client,
          at,
          slots,
          bytes,
        )
      }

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

  revision(): string {
    return release.revision
  }

  available(): boolean {
    return Date.now() >= fishStatus(this.ctx.storage.sql).retryAt
  }

  outcome(kind: 'blocked' | 'transient' | 'success', startedAt: number): void {
    if (kind !== 'blocked' && kind !== 'transient' && kind !== 'success') throw RangeError('Invalid Fish outcome')
    if (!Number.isSafeInteger(startedAt) || startedAt < 0) throw RangeError('Invalid Fish start time')
    const { storage } = this.ctx
    storage.transactionSync(() => {
      const { sql } = storage
      const now = Date.now()
      const last = fishStatus(sql)
      if (kind === 'success') {
        // A late response from an overlapping call cannot end a newer
        // cooldown or reset its backoff, even if it arrives after expiry.
        const start = Math.min(startedAt, now)
        if (last.failures && start > last.failedAt && start >= last.retryAt) {
          sql.exec('UPDATE fish_status SET failures = 0, retryAt = 0 WHERE id = 1')
        }
        return
      }
      const failures = Math.min(last.failures + 1, backoffMs.length)
      const delay = kind === 'blocked' ? 300_000 : backoffMs[failures - 1]
      sql.exec(
        'UPDATE fish_status SET failures = ?, failedAt = ?, retryAt = ? WHERE id = 1',
        failures,
        now,
        Math.max(last.retryAt, now + delay),
      )
    })
  }

  permit(client: string, id: string, op: 'acquire' | 'renew' | 'release'): boolean {
    checkClient(client)
    if (typeof id !== 'string' || !uuidV4.test(id)) throw RangeError('Invalid lease ID')
    if (op !== 'acquire' && op !== 'renew' && op !== 'release') throw RangeError('Invalid lease operation')
    const { storage } = this.ctx
    return storage.transactionSync(() => {
      const { sql } = storage
      const now = Date.now()
      sql.exec('DELETE FROM live_leases WHERE expires <= ?', now)
      if (op === 'release') {
        // Forget the network immediately but reserve the UUID until expiry
        // so neither a late renewal nor a replayed acquire can reopen it.
        return sql.exec('UPDATE live_leases SET client = NULL WHERE id = ? AND client = ?', id, client).rowsWritten > 0
      }
      const expires = now + leaseMs
      if (op === 'renew') {
        const updated = sql.exec('UPDATE live_leases SET expires = ? WHERE id = ? AND client = ?', expires, id, client)
        return updated.rowsWritten > 0
      }
      const { total, owned } = sql
        .exec<{ total: number; owned: number }>(
          `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE client = ?) AS owned
           FROM live_leases WHERE client IS NOT NULL`,
          client,
        )
        .one()
      if (owned >= 4 || total >= this.maxLiveSpeech) return false
      const inserted = sql.exec(
        'INSERT INTO live_leases (id, client, expires) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING',
        id,
        client,
        expires,
      )
      return inserted.rowsWritten > 0
    })
  }
}
