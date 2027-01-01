import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Miniflare } from 'miniflare'
import { freshAccount } from '../../server/account-rules.ts'
import { ladder } from '../../server/season.ts'
import { HERO_IDS } from '../../src/sim/types.ts'
import { handleKey } from '../../src/handle.ts'
import { D1Accounts } from '../accounts.ts'
import { migrateD1, migrations } from './migrations.mjs'

const id = (n) => n.toString(16).padStart(24, '0')

async function database(t) {
  const runtime = new Miniflare({
    host: '127.0.0.1',
    cf: false,
    telemetry: { enabled: false },
    enableDevRegistry: false,
    workers: [
      {
        config: {
          name: 'ladder',
          compatibilityDate: '2026-12-01',
          manifest: { mainModule: 'test.mjs', modules: { 'test.mjs': { type: 'esm', contents: 'export default {}' } } },
          env: { DB: { type: 'd1', id: 'ladder-test' } },
        },
      },
    ],
  })
  t.after(() => runtime.dispose())
  const db = await runtime.getD1Database('DB')
  await migrateD1(db, migrations.slice(0, 1))
  return db
}

async function upgrade(db) {
  await migrateD1(db, migrations.slice(1))
  return new D1Accounts(db)
}

function player(n) {
  const record = freshAccount()
  record.revision = 1
  record.player = { name: n === 1 ? 'a@example.test' : `Pilot${n}`, avatar: n % 2 ? 'rabbit' : 'frog' }
  record.lastRanked = { id: 'match-0123456789abcdef', delta: 1, protected: false, afk: false, bonus: 0 }
  Object.assign(record.ranked, {
    stars: 10 - Math.floor(n / 24),
    peakStars: 10,
    wins: 12 + (n % 2),
    mmr: 1000 + (n % 3),
    losses: n,
    mvps: n % 4,
  })
  return record
}

function insert(db, n, record) {
  return db
    .prepare('INSERT INTO accounts(id, data, revision) VALUES (?, ?, ?)')
    .bind(id(n), JSON.stringify(record), record.revision)
}

test('0002 backfills LAN standings, including ties across the cutoff and private placement', async (t) => {
  const db = await database(t)
  const entries = []
  const statements = []
  for (let n = 1; n <= 80; n++) {
    const record = player(n)
    if (n === 2) {
      record.handle = 'Green'
      statements.push(
        db
          .prepare('INSERT INTO handles(key, account_id, name) VALUES (?, ?, ?)')
          .bind(handleKey(record.handle), id(n), record.handle),
      )
    }
    entries.push({
      id: id(n),
      ranked: record.ranked,
      name: record.handle ?? record.player.name,
      avatar: record.player.avatar,
    })
    statements.push(insert(db, n, record))
  }
  // LAN reads IDs in ascending order before its stable sort. Seed D1 in reverse.
  await db.batch(statements.reverse())
  const invalid = player(81)
  invalid.ranked.mmr = 5001
  await insert(db, 81, invalid).run()
  const corrupt = player(82)
  corrupt.player.avatar = 'unknown'
  await insert(db, 82, corrupt).run()
  const accounts = await upgrade(db)
  for (const self of [undefined, id(1), id(2), id(80), id(81)]) {
    assert.deepEqual(await accounts.leaderboard(self), ladder(entries, self))
  }
  assert.equal(await db.prepare('SELECT count(*) AS n FROM ladder').first('n'), 80)
  assert.deepEqual(await accounts.claimHandle(id(2), 'Blue'), { handle: 'Blue' })
  entries[1].name = 'Blue'
  assert.deepEqual(await accounts.leaderboard(id(2)), ladder(entries, id(2)))

  const plan = await db
    .prepare(
      `EXPLAIN QUERY PLAN SELECT * FROM ladder
    ORDER BY stars DESC, wins DESC, mmr DESC, account_id ASC LIMIT 50`,
    )
    .all()
  const details = plan.results.map((row) => row.detail).join(' ')
  assert.match(details, /USING (?:COVERING )?INDEX/i)
  assert.doesNotMatch(details, /TEMP B-TREE/i)
})

test('empty and unranked boards stay empty, and a late guard failure rolls back projected changes', async (t) => {
  const db = await database(t)
  const accounts = await upgrade(db)
  assert.deepEqual(await accounts.leaderboard(), ladder([]))
  await accounts.claimHandle(id(1), 'Green')
  const zero = player(2)
  zero.ranked = freshAccount().ranked
  await insert(db, 2, zero).run()
  assert.deepEqual(await accounts.leaderboard(id(2)), ladder([]))

  const record = player(3)
  await insert(db, 3, record).run()
  const expected = ladder([{ id: id(3), ranked: record.ranked, ...record.player }], id(3))
  assert.deepEqual(await accounts.leaderboard(id(3)), expected)
  const update = db.prepare("UPDATE accounts SET data = json_set(data, '$.ranked.stars', 0) WHERE id = ?").bind(id(3))
  await assert.rejects(
    db.batch([update, db.prepare('INSERT INTO mutation_guard(ok) VALUES (0)')]),
    /CHECK constraint failed/i,
  )
  assert.deepEqual(await accounts.leaderboard(id(3)), expected)
  await update.run()
  assert.equal((await accounts.leaderboard(id(3))).me.stars, 0)
  await db.prepare('DELETE FROM accounts WHERE id = ?').bind(id(3)).run()
  assert.deepEqual(await accounts.leaderboard(id(3)), ladder([]))
})

test('the projection accepts every playable avatar and discards malformed ranks on update', async (t) => {
  const db = await database(t)
  const accounts = await upgrade(db)
  const records = HERO_IDS.map((avatar, index) => {
    const record = player(index + 1)
    record.player.avatar = avatar
    record.ranked.activeMatchCode = ['0012', 'AB09', 'ABCDE', '012XY9'][index % 4]
    return insert(db, index + 1, record)
  })
  await db.batch(records)
  assert.deepEqual(new Set((await accounts.leaderboard()).top.map((row) => row.avatar)), new Set(HERO_IDS))
  for (const ranked of [
    { extra: 1 }, { mmr: true }, { wins: -1 }, { season: 2 }, { protection: 101 },
    { activeMatchCode: '0x00' }, { activeMatchCode: '0123456' }, { activeMatchCode: '1234\0' },
  ]) {
    const record = player(1)
    Object.assign(record.ranked, ranked)
    await db.prepare('UPDATE accounts SET data = ? WHERE id = ?').bind(JSON.stringify(record), id(1)).run()
    assert.equal((await accounts.leaderboard(id(1))).me, undefined)
  }
})
