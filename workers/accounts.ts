import { isAccountId } from '../src/broadcast/history.ts'
import { handleKey } from '../src/handle.ts'
import { MAX_BYTES } from '../src/meta/profile.ts'
import type { Ladder } from '../src/progression.ts'
import {
  applyAccountUpdate, freshAccount, parseAccount, renameAccount, type AccountMutation, type AccountRecord,
} from '../server/account-rules.ts'
import { AccountOperations } from '../server/account-store.ts'
import { publicLadderRow, type LadderEntry } from '../server/season.ts'
import type { D1Connection } from './db.ts'

export interface AccountRow {
  id: string | null
  data: string | null
  revision: number | null
  name: string | null
  key: string | null
}

interface Current extends AccountRow {
  owner: string | null
  settled: number
}

const maxAttempts = 8
const encoder = new TextEncoder()
const byteLength = (data: string) => encoder.encode(data).length
class HandleTaken extends Error {}

function decodeRow(row: AccountRow): AccountRecord {
  let record: AccountRecord
  if (row.id === null) {
    if (row.data !== null || row.revision !== null) throw Error('Invalid account row')
    record = freshAccount()
  } else {
    if (!isAccountId(row.id) || typeof row.data !== 'string' || byteLength(row.data) > MAX_BYTES)
      throw Error('Invalid account row')
    try {
      record = parseAccount(JSON.parse(row.data))
    } catch {
      // JSON parse errors can include private text.
      throw Error('Invalid account snapshot')
    }
    if (record.revision !== row.revision) throw Error('Account revision mismatch')
  }
  if ((record.handle ?? null) !== row.name || (record.handle ? handleKey(record.handle) : null) !== row.key)
    throw Error('Account handle mismatch')
  return record
}

function guardFailed(error: unknown) {
  return error instanceof Error && /CHECK constraint failed:\s*(?:ok\s*=\s*1|mutation_guard)/i.test(error.message)
}

// One read snapshot includes the private data and the indexes a mutation
// relies on. An absent account must still check for an existing handle owner.
const current = `SELECT a.id, a.data, a.revision, h.key, h.name,
    (SELECT account_id FROM handles WHERE key = ?2) AS owner,
    EXISTS(SELECT 1 FROM settlements WHERE account_id = ?1 AND match_id = ?3) AS settled
  FROM (SELECT ?1 AS id) AS target
  LEFT JOIN accounts a ON a.id = target.id
  LEFT JOIN handles h ON h.account_id = target.id`

// A conditional UPDATE that writes zero rows would still commit the rest of
// a D1 batch. CHECK aborts the transaction before any wallet or index write.
const guard = `INSERT INTO mutation_guard(ok) SELECT
    (SELECT revision FROM accounts WHERE id = ?1) IS ?2
    AND (SELECT key FROM handles WHERE account_id = ?1) IS ?3
    AND (SELECT name FROM handles WHERE account_id = ?1) IS ?4
    AND NOT EXISTS(SELECT 1 FROM handles WHERE key = ?5 AND account_id <> ?1)
    AND EXISTS(SELECT 1 FROM settlements WHERE account_id = ?1 AND match_id = ?6) = ?7`

const ladderFields = 'account_id AS id, name, avatar, stars, wins, losses, mvps'
const leaders = `SELECT ${ladderFields} FROM ladder
  ORDER BY stars DESC, wins DESC, mmr DESC, account_id ASC LIMIT 50`

// Count disjoint ranges of the ordering index, including the ascending ID
// tie break. Only the caller's row crosses the binding, even below the top 50.
const standing = `SELECT ${ladderFields},
    (SELECT count(*) FROM ladder WHERE stars > me.stars)
    + (SELECT count(*) FROM ladder WHERE stars = me.stars AND wins > me.wins)
    + (SELECT count(*) FROM ladder WHERE stars = me.stars AND wins = me.wins AND mmr > me.mmr)
    + (SELECT count(*) FROM ladder WHERE stars = me.stars AND wins = me.wins AND mmr = me.mmr
        AND account_id < me.account_id) AS ahead
  FROM ladder me WHERE account_id = ?`

export class D1Accounts extends AccountOperations {
  constructor(
    private readonly db: D1Connection,
    private readonly now: () => number = Date.now,
  ) {
    super('by-code')
  }

  protected async handleOwner(key: string) {
    return this.db.prepare('SELECT account_id FROM handles WHERE key = ?').bind(key).first<string>('account_id')
  }

  protected async reserveHandle(id: string, handle: string, key: string) {
    try {
      await this.update(id, renameAccount(handle), key)
      return true
    } catch (error) {
      if (error instanceof HandleTaken) return false
      throw error
    }
  }

  // A socket already read the account and handle together. Reuse that row
  // for the first attempt, including the guarded repair of old rewards.
  readJoined(id: string, row: AccountRow) {
    if (row.id !== null && row.id !== id) throw Error('Account ID mismatch')
    return this.update(id, undefined, null, { ...row, owner: null, settled: 0 })
  }

  protected async update(id: string, mutation?: AccountMutation, wanted: string | null = null, initial?: Current) {
    if (!isAccountId(id)) throw Error('Invalid account ID')
    const db = this.db
    const match = mutation?.matchKey ?? null
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const row = attempt === 0 && initial ? initial : await db.prepare(current).bind(id, wanted, match).first<Current>()
      if (!row) throw Error('Missing account lookup')
      if (row.owner && row.owner !== id) throw new HandleTaken()
      const record = decodeRow(row)
      const { changed, reply, settlement } = applyAccountUpdate(record, this.now(), mutation, !!row.settled)
      if (!changed) return reply

      const data = JSON.stringify(record)
      if (byteLength(data) > MAX_BYTES) throw Error('Account snapshot too large')
      // Migration 0002 maintains the ladder on account and handle writes
      // inside this guarded batch, including writes from a draining room slot.
      const writes = [
        db.prepare(guard).bind(id, row.revision, row.key, row.name, wanted, match, row.settled),
        row.id === null
          ? db.prepare('INSERT INTO accounts(id, data, revision) VALUES (?, ?, ?)').bind(id, data, record.revision)
          : db.prepare('UPDATE accounts SET data = ?, revision = ? WHERE id = ?').bind(data, record.revision, id),
      ]
      if (wanted && record.handle !== row.name) {
        writes.push(db.prepare(`INSERT INTO handles(key, account_id, name) VALUES (?, ?, ?)
          ON CONFLICT(account_id) DO UPDATE SET key = excluded.key, name = excluded.name`)
          .bind(wanted, id, record.handle))
      }
      if (settlement) {
        writes.push(db.prepare('INSERT INTO settlements(account_id, match_id) VALUES (?, ?)')
          .bind(id, settlement))
      }
      try {
        await db.batch(writes)
        return reply
      } catch (error) {
        // Reapply the original request, including its original baseRevision.
        // Only a failed precondition is safe to retry here.
        if (!guardFailed(error)) throw error
        // A historical grant can require a write even on an explicit
        // conflict. Never turn that refusal into a save on the next read.
        if (reply.conflict) mutation = { apply: () => 'conflict' }
      }
    }
    throw Error('Account contention')
  }

  async leaderboard(self?: string): Promise<Ladder> {
    // Keep the page and personal position on one snapshot across settlements.
    const reads = [this.db.prepare(leaders)]
    if (self !== undefined) reads.push(this.db.prepare(standing).bind(self))
    const [page, personal] = await this.db.batch<LadderEntry & { ahead?: number }>(reads)
    const board: Ladder = { season: 1, top: page.results.map(publicLadderRow) }
    const me = personal?.results[0]
    if (me?.ahead !== undefined) board.me = publicLadderRow(me, me.ahead)
    return board
  }
}
