import { check, hash } from './backup.mjs'
import { fingerprint } from './records.mjs'

const receiptKey = 'FLY_IMPORT_V1'
const occupied = `EXISTS (SELECT 1 FROM room_leases WHERE expires > unixepoch() * 1000)
  OR EXISTS (SELECT 1 FROM accounts WHERE json_extract(data, '$.ranked.activeMatchCode') IS NOT NULL)`
const keys = {
  accounts: ['id'], handles: ['key'], sessions: ['key'], friend_requests: ['sender', 'recipient'],
  friends: ['a', 'b'], gifts: ['account_id'], settlements: ['account_id', 'match_id'], matches: ['id'],
  runtime_state: ['key'],
}
// Check columns even for empty collections before any R2 writes.
const values = {
  accounts: ['data', 'revision'], handles: ['account_id', 'name'], sessions: ['expires', 'data'],
  gifts: ['data', 'revision'], matches: ['ended_at', 'data'], runtime_state: ['value'],
}
const fieldsFor = table => [...keys[table], ...(values[table] ?? [])]
const permanent = table => table === 'matches' || table === 'settlements'
const tuple = (table, row) => keys[table].map(k => row[k])
const keyOf = (table, row) => JSON.stringify(tuple(table, row))
const sql = (sql, params = []) => ({ sql, params: params.map(String) })
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function current(snapshot, cutoff) {
  if (!snapshot) return
  const { report, objects } = snapshot
  const sessions = snapshot.rows.sessions.filter(row => row.expires > cutoff)
  const rows = { ...snapshot.rows, sessions }
  return {
    ...snapshot, rows,
    report: { ...report, sessions: sessions.length, expiredSessions: report.expiredSessions + report.sessions - sessions.length,
      recordsSha256: fingerprint(rows, objects) },
  }
}

function plan(next, previous) {
  if (previous) {
    check(next.report.createdAt >= previous.report.createdAt, 'Older source refused')
    check(!previous.sessionStore || next.sessionStore, 'Missing signed session store')
  }
  const changes = []
  const delta = { objects: { added: 0, retained: 0 } }
  for (const [key, bytes] of next.objects) {
    const prior = previous?.objects.get(key)
    if (prior) {
      check(bytes.equals(prior), 'Immutable archive changed')
      delta.objects.retained++
    } else delta.objects.added++
  }
  for (const [table, entries] of Object.entries(next.rows)) {
    const stats = delta[table] = { added: 0, changed: 0, removed: 0 }
    const old = new Map(previous?.rows[table].map(row => [keyOf(table, row), row]))
    for (const row of entries) {
      const key = keyOf(table, row)
      const before = old.get(key)
      old.delete(key)
      if (!before) stats.added++
      else if (!equal(before, row)) {
        check(!permanent(table) && table !== 'sessions', 'Immutable record changed')
        if (table === 'accounts') check(row.revision > before.revision, 'Account revision conflict')
        stats.changed++
      }
      changes.push({ table, before, after: row })
    }
    // The host prunes reports and result digests. Keep older archives and
    // settlement fences. History reads enforce the newest-200 window.
    if (!permanent(table)) for (const before of old.values()) {
      changes.push({ table, before })
      stats.removed++
    }
  }
  // A friendship and both possible directions of a request share one pair.
  // Fence the absent representations too, including during accept/cancel.
  const seen = new Set(changes.map(({ table, before, after }) => table + keyOf(table, after ?? before)))
  const absent = (table, key) => {
    const id = table + JSON.stringify(key)
    if (!seen.has(id)) changes.push({ table, key })
    seen.add(id)
  }
  for (const { table, before, after } of changes.slice()) {
    if (table !== 'friends' && table !== 'friend_requests') continue
    const [a, b] = tuple(table, after ?? before).sort()
    absent('friends', [a, b])
    absent('friend_requests', [a, b])
    absent('friend_requests', [b, a])
  }
  return { changes, delta }
}

async function inspect(db, changes) {
  const byTable = Map.groupBy(changes, c => c.table)
  for (const [table, items] of byTable) {
    const fields = keys[table]
    const select = fields.map((_, i) => `json_extract(value,'$[${i}]')`).join(',')
    const query = `SELECT ${fieldsFor(table)} FROM ${table} WHERE (${fields}) IN (SELECT ${select} FROM json_each(?))`
    const size = table === 'gifts' ? 16 : table === 'matches' ? 32 : 256
    for (let i = 0; i < items.length; i += size) {
      const group = items.slice(i, i + size)
      const ids = group.map(c => c.key ?? tuple(table, c.after ?? c.before))
      const [results] = await db.batch([sql(query, [JSON.stringify(ids)])])
      const indexed = new Map(results.map(row => [keyOf(table, row), row]))
      check(indexed.size === results.length, 'Duplicate staging keys')
      for (const [j, change] of group.entries()) change.actual = indexed.get(JSON.stringify(ids[j]))
    }
  }
}

function verify(changes, side) {
  for (const c of changes) {
    const expected = c[side]
    if (!expected) check(!c.actual, 'Unexpected staging row')
    else {
      check(c.actual && Object.keys(expected).every(key => c.actual[key] === expected[key]), 'Staging row conflict')
      if (c.table === 'gifts') check(Number.isSafeInteger(c.actual.revision) && c.actual.revision > 0, 'Invalid gift revision')
    }
  }
}

function receipt(next, cutoff, changes) {
  const versions = changes.filter(c => c.table === 'gifts' && c.after)
    .map(c => [c.after.account_id, c.after.revision]).sort()
  return JSON.stringify({ source: next.report.sha256, cutoff, gifts: hash(JSON.stringify(versions)) })
}

const where = fields => fields.map(k => k + ' = ?').join(' AND ')

// A CHECK violation aborts the D1 batch. No rows are inserted into the guard
// on success. Zero-row UPDATE/DELETE alone would not be a precondition.
function guard({ table, actual, key, after, before }) {
  const columns = actual ? Object.keys(before) : keys[table]
  const params = actual ? Object.values(before) : key ?? tuple(table, after ?? before)
  return sql(`INSERT INTO mutation_guard(ok) SELECT 0 WHERE ${actual ? 'NOT ' : ''}EXISTS ` +
    `(SELECT 1 FROM ${table} WHERE ${where(columns)})`, params)
}

function transaction(changes) {
  const guards = [sql('INSERT INTO mutation_guard(ok) SELECT 0 WHERE ' + occupied)]
  const deletes = [], writes = []
  for (const c of changes) {
    const { table, before, after } = c
    if (!permanent(table) || !before) guards.push(guard(c))
    if (equal(before, after)) continue
    if (!after || (before && table === 'handles')) {
      deletes.unshift(sql(`DELETE FROM ${table} WHERE ${where(keys[table])}`, tuple(table, before)))
    }
    if (!after) continue
    if (before && table !== 'handles') {
      const fields = Object.keys(after).filter(k => !keys[table].includes(k))
      writes.push(sql(`UPDATE ${table} SET ${fields.map(k => k + ' = ?')} WHERE ${where(keys[table])}`,
        [...fields.map(k => after[k]), ...tuple(table, before)]))
    } else {
      const fields = Object.keys(after)
      writes.push(sql(`INSERT INTO ${table}(${fields}) VALUES (${fields.map(() => '?')})`, Object.values(after)))
    }
  }
  return [...guards, ...deletes, ...writes]
}

async function archive(bucket, objects) {
  let uploaded = 0
  for (const [key, bytes] of objects) {
    let stored = await bucket.get(key)
    if (!stored) {
      if (await bucket.create(key, bytes)) uploaded++
      stored = await bucket.get(key)
    }
    check(stored?.equals(bytes), 'R2 object verification failed')
  }
  return uploaded
}

// Dry runs never instantiate an adapter. The receipt binds one specific
// verified backup to the mail revisions D1 assigned, without storing PII.
export async function migrate(snapshot, prior, { connect, now = Date.now() } = {}) {
  if (!connect) {
    const next = current(snapshot, now)
    return { ...next.report, delta: plan(next, prior).delta, dryRun: true }
  }
  check(!snapshot.report.activeRanked, 'Active ranked matches must drain first')
  const { db, bucket } = await connect()
  const [schema, rows, status] = await db.batch([
    sql("SELECT sql FROM sqlite_master WHERE type='table' AND name='mutation_guard'"),
    sql('SELECT value FROM runtime_state WHERE key = ?', [receiptKey]),
    sql('SELECT (' + occupied + ') AS occupied'),
    ...Object.keys(keys).map(table => sql(`SELECT ${fieldsFor(table)} FROM ${table} LIMIT 0`)),
  ])
  check(status[0]?.occupied === 0, 'Staging matches and room leases must drain first')
  check(schema.length === 1 && /check\s*\(\s*ok\s*=\s*1\s*\)/i.test(schema[0].sql), 'Missing D1 guard constraint')
  const saved = rows[0]?.value
  const marker = saved && JSON.parse(saved)
  const replay = marker?.source === snapshot.report.sha256
  const previous = replay ? snapshot : prior
  check(marker ? previous && marker.source === previous.report.sha256 && Number.isSafeInteger(marker.cutoff)
    : !previous, 'Supply the last imported backup with --previous')
  const cutoff = replay ? marker.cutoff : now
  const next = current(snapshot, cutoff)
  const last = current(previous, marker?.cutoff)
  const { changes, delta } = plan(next, last)
  await inspect(db, changes)
  for (const c of changes) {
    if (c.table === 'sessions' && c.before && !c.actual && c.before.expires <= now && (!c.after || replay)) {
      c.key = tuple(c.table, c.before)
      c.before = c.after = undefined // expired and already swept
    }
    if (c.table !== 'gifts') continue
    if (c.before) c.before = { ...c.before, revision: c.actual?.revision }
    if (c.after) {
      const revision = (c.before?.revision ?? 0) + Number(c.before?.data !== c.after.data)
      check(Number.isSafeInteger(revision), 'Gift revision overflow')
      c.after = { ...c.after, revision }
    }
  }
  verify(changes, 'before')
  if (marker) {
    const baseline = changes.map(c => ({ table: c.table, after: c.before }))
    check(receipt(last, marker.cutoff, baseline) === saved, 'Staging mail revision conflict')
  }
  const value = receipt(next, cutoff, changes)
  const before = marker ? { key: receiptKey, value: saved } : undefined
  changes.push({ table: 'runtime_state', before, actual: before, after: { key: receiptKey, value } })
  const uploaded = await archive(bucket, next.objects)
  if (!replay) await db.batch(transaction(changes))
  await inspect(db, changes)
  verify(changes, 'after')
  const { report } = replay ? current(snapshot, now) : next
  return { ...report, delta, uploaded, replay, verified: true }
}
