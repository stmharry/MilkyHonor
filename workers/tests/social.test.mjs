import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { parseAccount } from '../../server/account-rules.ts'
import { LivePresence } from '../../server/presence.ts'
import { prices, Profile } from '../../src/meta/profile.ts'
import { validSocialReply } from '../../src/meta/social-validation.ts'
import { D1Social } from '../social.ts'

const [a, b, c] = ['a', 'b', 'c'].map(x => x.repeat(24))
const midnight = Date.UTC(2026, 0, 1)
const gift = { kind: 'gift', name: 'Mint', item: 'mint' }

function fixture(t) {
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  sql.exec(readFileSync(new URL('../migrations/0001_edge.sql', import.meta.url), 'utf8'))
  for (const [id, handle] of [[a, 'Cloud'], [b, 'Mint'], [c, 'Blue']]) {
    const profile = new Profile({ getItem: () => null, setItem() {} }).save
    profile.coins = 5000
    const record = parseAccount({ profile, revision: 1, updatedAt: midnight - 1 })
    record.handle = handle
    sql.prepare('INSERT INTO accounts VALUES (?, ?, 1)').run(id, JSON.stringify(record))
    sql.prepare('INSERT INTO handles VALUES (?, ?, ?)').run(handle.toLowerCase(), id, handle)
  }

  // Yield between batches so two instances can plan against the same snapshot.
  const db = {
    prepare(text) {
      const stmt = sql.prepare(text)
      let args = []
      return {
        bind(...values) { args = values; return this },
        all: () => ({ results: stmt.all(...args) }),
      }
    },
    batch(statements) {
      sql.exec('BEGIN')
      try {
        const results = statements.map(stmt => stmt.all())
        sql.exec('COMMIT')
        return results
      } catch (error) {
        sql.exec('ROLLBACK')
        throw error
      }
    },
  }
  const account = id => {
    const { data, revision } = sql.prepare('SELECT * FROM accounts WHERE id=?').get(id)
    const record = parseAccount(JSON.parse(data))
    assert.equal(record.revision, revision)
    return record
  }
  const store = (at = midnight - 1) => new D1Social(db, () => at)
  return { sql, account, store }
}

test('D1 crossed requests, private presence and single-use party invites', async t => {
  const { store } = fixture(t)
  const s = store()
  assert.equal(await s.setFriend(a, b, true), true)
  assert.deepEqual(await s.friends(a), [b])
  assert.deepEqual(await s.friends(b), [])
  for (const name of ['Mint', 'Unknown'])
    assert.deepEqual(await s.social(a, { ...gift, name }), { ok: false, error: 'not_friends' })
  await s.social(a, { kind: 'cancel', name: 'Mint' })
  const both = await Promise.all([s.setFriend(a, b, true), store().setFriend(b, a, true)])
  assert.deepEqual(both, [true, true])
  const seat = { destination: { kind: 'party', mode: 'aram', code: '1234' }, key: Symbol() }
  const live = new LivePresence({ invitation() {}, presence() {} }, { invitation: () => seat, presence: () => 'queue' })
  live.connect({ accountId: a })
  await s.social(b, undefined, live)
  const invite = { kind: 'invite', name: 'mINt', target: 'party', code: '1234' }
  assert.ok((await s.social(a, invite, live)).ok)
  const view = await s.social(b, undefined, live)
  assert.ok(validSocialReply(view))
  assert.equal(view.state.friends[0].status, 'queue')
  const join = { kind: 'join', id: view.state.invites[0].id }
  assert.equal((await s.social(b, join, live)).invite.code, '1234')
  assert.equal((await s.social(b, join, live)).error, 'expired')
  await s.social(a, invite, live)
  await s.social(b, { kind: 'remove', name: 'Cloud' }, live)
  assert.deepEqual((await s.social(b, undefined, live)).state.invites, [])
})

test('D1 wallet and mail races grant one cosmetic and pay one claim across UTC rollover', async t => {
  const { store, account, sql } = fixture(t)
  sql.prepare('INSERT INTO friends VALUES (?, ?), (?, ?)').run(a, b, b, c)
  const results = await Promise.all([store().social(a, gift), store().social(c, gift)])
  assert.equal(results.filter(r => r.ok).length, 1)
  assert.equal(results.find(r => !r.ok).error, 'owned')
  assert.equal(account(a).profile.coins + account(c).profile.coins, 10000 - prices.mint)
  assert.equal(account(b).revision, 2)
  const send = { kind: 'coins', name: 'Mint' }
  const sent = await Promise.all([store().social(a, send), store().social(a, send)])
  assert.equal(sent.filter(r => r.ok).length, 1)
  assert.equal(sent.find(r => !r.ok).error, 'already_sent')
  assert.equal(account(b).revision, 2)
  const [coin, cosmetic] = (await store().social(b)).state.received
  const claim = { kind: 'claim', id: coin.id }
  const replay = await Promise.all([store().social(b, claim), store().social(b, claim)])
  assert.deepEqual(replay.map(r => r.claimed).sort(), [0, 1])
  assert.equal(account(b).profile.coins, 5020)
  assert.equal(account(b).revision, 3)
  assert.ok((await store().social(b, { kind: 'open', id: cosmetic.id })).ok)
  assert.ok((await store(midnight).social(a, send)).ok)
  assert.equal((await store(midnight).social(b)).state.claimsLeft, 5)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM mutation_guard').get().n, 0)
})

test('D1 guards the last request slot and refuses a gift after concurrent removal', async t => {
  const { store, sql, account } = fixture(t)
  const seed = sql.prepare('INSERT INTO friend_requests VALUES (?, ?)')
  for (let i = 0; i < 99; i++) seed.run(a, i.toString(16).padStart(24, '0'))
  const added = await Promise.all([store().setFriend(a, b, true), store().setFriend(a, c, true)])
  assert.equal(added.filter(Boolean).length, 1)
  assert.equal((await store().friends(a)).length, 100)
  sql.exec('DELETE FROM friend_requests')
  sql.prepare('INSERT INTO friends VALUES (?, ?)').run(a, b)
  const pending = store().social(a, gift)
  sql.exec('DELETE FROM friends')
  assert.deepEqual(await pending, { ok: false, error: 'not_friends' })
  assert.equal(account(a).revision, 1)
  assert.equal(account(b).revision, 1)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM gifts').get().n, 0)
})

test('D1 never redirects a pending gift when the recipient handle changes hands', async t => {
  const { store, sql, account } = fixture(t)
  sql.prepare('INSERT INTO friends VALUES (?, ?), (?, ?)').run(a, b, a, c)
  const pending = store().social(a, gift)
  sql.exec("DELETE FROM handles WHERE name IN ('Mint', 'Blue')")
  for (const [id, handle] of [[b, 'Fern'], [c, 'Mint']]) {
    const record = account(id)
    record.handle = handle
    record.revision++
    sql.prepare('UPDATE accounts SET data=?, revision=? WHERE id=?').run(JSON.stringify(record), record.revision, id)
    sql.prepare('INSERT INTO handles VALUES (?, ?, ?)').run(handle.toLowerCase(), id, handle)
  }
  assert.deepEqual(await pending, { ok: false, error: 'not_friends' })
  assert.equal(account(a).revision, 1)
  assert.equal(account(c).profile.owned.includes(gift.item), false)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM gifts').get().n, 0)
})

test('D1 rolls back both wallets when the last mailbox write fails', async t => {
  const { store, sql, account } = fixture(t)
  sql.prepare('INSERT INTO friends VALUES (?, ?)').run(a, b)
  sql.exec(`CREATE TRIGGER refuse_delivery BEFORE INSERT ON gifts
    WHEN (SELECT count(*) FROM gifts) = 1 BEGIN SELECT RAISE(ABORT, 'mail unavailable'); END;`)
  await assert.rejects(store().social(a, gift), /mail unavailable/)
  assert.equal(account(a).revision, 1)
  assert.equal(account(b).revision, 1)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM gifts').get().n, 0)
})
