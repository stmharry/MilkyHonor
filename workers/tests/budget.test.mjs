import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { packTake, validTake } from '../../server/live-take.ts'
import { validFishMp3 } from '../../server/fish-mp3.ts'
import { R2ClipStore } from '../clips.ts'

// Give the real object a deterministic clock and a SQLite database that
// survives reconstruction. No network, provider or account is involved.
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id !== 'cloudflare:workers') return next(id, context)
    const source = 'export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env } }'
    return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true }
  },
})
globalThis.__REVISION__ = globalThis.__RELEASE__ = 'fixture'
const { BudgetDO } = await import('../budget.ts')
hooks.deregister()

const a = 'a'.repeat(64)
const b = 'b'.repeat(64)

function fixture(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const clock = { now: 0 }
  t.mock.method(Date, 'now', () => clock.now)
  const storage = {
    sql: {
      exec(query, ...values) {
        const rows = db.prepare(query).all(...values)
        return {
          one() {
            assert.equal(rows.length, 1)
            return rows[0]
          },
          get rowsWritten() {
            return db.prepare('SELECT changes() AS n').get().n
          },
        }
      },
    },
    transactionSync(run) {
      db.exec('BEGIN')
      try {
        const result = run()
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
  }
  const ctx = { storage, blockConcurrencyWhile: (run) => run() }
  return { clock, open: (env = {}) => new BudgetDO(ctx, env), db }
}

test('SQLite keeps whole reservations across restarts and drops only expired slots and bytes', (t) => {
  const { clock, open, db } = fixture(t)
  const limits = { FISH_BURST_CALLS: '3', FISH_DAILY_CALLS: '5', FISH_DAILY_CHARS: '20' }
  const first = open(limits)
  assert.equal(first.charge(4, 1), null)
  assert.equal(first.charge(6, 1), null)
  clock.now++
  assert.equal(first.charge(8, 2), 'budget-burst')
  assert.equal(first.charge(5, 1), null)
  const next = open(limits)
  clock.now = 599_999
  assert.equal(next.charge(4, 1), 'budget-burst')
  clock.now++
  assert.equal(next.charge(6, 2), 'budget-daily-chars')
  assert.equal(next.charge(5, 2), null)
  clock.now = 86_399_999
  assert.equal(next.charge(1, 1), 'budget-daily-calls')
  clock.now++
  assert.equal(next.charge(11, 2), 'budget-daily-chars')
  assert.equal(next.charge(10, 2), null)
  clock.now++
  assert.equal(next.charge(5, 1), null)
  assert.deepEqual(db.prepare('SELECT * FROM charges ORDER BY at').all().map(Object.values), [
    [600_000, 2, 5],
    [86_400_000, 2, 10],
    [86_400_001, 1, 5],
  ])
})

test('a mixed rollout honors the old ledger and shares global burst and daily caps', (t) => {
  const { clock, open, db } = fixture(t)
  db.exec(`CREATE TABLE charges (at INTEGER PRIMARY KEY, slots INTEGER NOT NULL, bytes INTEGER NOT NULL);
           INSERT INTO charges VALUES (0, 2, 10)`)
  const limits = { FISH_BURST_CALLS: '4', FISH_DAILY_CALLS: '8', FISH_DAILY_CHARS: '40' }
  const first = open(limits)
  assert.equal(first.charge(10, 2, a), null)
  assert.equal(first.charge(1, 1), 'budget-burst')
  assert.equal(first.charge(1, 1, b), 'budget-burst')
  clock.now = 600_000
  const next = open(limits)
  assert.equal(next.charge(11, 2), null)
  assert.equal(next.charge(10, 2, b), 'budget-daily-chars')
  assert.equal(next.charge(9, 2, b), null)
  clock.now += 600_000
  assert.equal(next.charge(1, 1), 'budget-daily-calls')
  assert.equal(next.charge(1, 1, b), 'budget-daily-calls')
})

test('each network gets a quarter of rolling calls and bytes, including same-ms and restart boundaries', (t) => {
  const { clock, open, db } = fixture(t)
  const limits = { FISH_DAILY_CALLS: '15', FISH_DAILY_CHARS: '43' }
  const first = open(limits)
  assert.equal(first.charge(3, 1, a), null)
  assert.equal(first.charge(4, 1, a), null)
  assert.equal(first.charge(4, 3, b), null)
  clock.now++
  const next = open(limits)
  assert.equal(next.charge(1, 2, a), 'budget-daily-calls')
  assert.equal(next.charge(4, 1, a), 'budget-daily-chars')
  assert.equal(next.charge(1, 1, b), 'budget-daily-calls')
  assert.equal(next.charge(3, 1, a), null)
  assert.deepEqual(db.prepare('SELECT * FROM charges ORDER BY at').all().map(Object.values), [
    [0, 5, 11],
    [1, 1, 3],
  ])
  clock.now = 86_399_999
  assert.equal(next.charge(1, 1, a), 'budget-daily-calls')
  clock.now++
  assert.equal(next.charge(8, 2, a), 'budget-daily-chars')
  assert.equal(next.charge(7, 2, a), null)
  assert.equal(next.charge(10, 3, b), null)
  clock.now++
  assert.equal(next.charge(3, 1, a), null)
  clock.now += 86_400_000
  assert.equal(next.charge(1, 1), null)
  assert.deepEqual(db.prepare('SELECT * FROM network_charges').all(), [])
})

test('a storage fault cannot partially spend either budget', (t) => {
  const { open, db } = fixture(t)
  const budget = open({ FISH_DAILY_CALLS: '4' })
  db.exec(`CREATE TRIGGER fail BEFORE INSERT ON charges BEGIN SELECT RAISE(ABORT, 'storage fault'); END`)
  assert.throws(() => budget.charge(10, 1, a), /storage fault/)
  db.exec('DROP TRIGGER fail')
  assert.equal(budget.charge(10, 1, a), null)
  assert.equal(budget.charge(30, 3), null)
})

test('blocked Fish calls pause all dispatches for five minutes from the object clock without spending', (t) => {
  const { clock, open, db } = fixture(t)
  const budget = open()
  clock.now = 1_000
  budget.outcome('blocked', 100)
  const next = open()
  assert.equal(next.available(), false)
  assert.equal(next.charge(9, 1), 'cooldown')
  clock.now++
  next.outcome('success', 999)
  next.outcome('transient', 999)
  clock.now = 300_999
  assert.equal(next.available(), false)
  assert.equal(next.charge(9, 1, a), 'cooldown')
  assert.deepEqual(db.prepare('SELECT * FROM charges').all(), [])
  assert.deepEqual(db.prepare('SELECT * FROM network_charges').all(), [])
  clock.now++
  assert.equal(next.available(), true)
  assert.equal(next.charge(9, 1, b), null)
})

test('transient backoff survives restart and overlapping successes, then a fresh success resets it', (t) => {
  const { clock, open } = fixture(t)
  clock.now = 100
  const first = open()
  first.outcome('transient', 0)
  assert.equal(first.available(), true)
  first.outcome('success', 99)
  for (const delay of [10_000, 20_000, 40_000, 60_000, 60_000]) {
    const budget = open()
    const start = clock.now
    clock.now += 100
    budget.outcome('transient', start)
    budget.outcome('success', start)
    clock.now += delay - 1
    assert.equal(budget.available(), false)
    assert.equal(budget.charge(1, 1, a), 'cooldown')
    clock.now++
    assert.equal(budget.available(), true)
    budget.outcome('success', start)
  }
  const next = open()
  next.outcome('success', clock.now)
  next.outcome('transient', clock.now)
  assert.equal(next.available(), true)
})

test('live permits cap each network at four and the whole account at 32 through restart', (t) => {
  const { open } = fixture(t)
  const budget = open()
  const id = randomUUID()
  assert.equal(budget.permit(a, id, 'acquire'), true)
  assert.equal(budget.permit(a, id, 'acquire'), false)
  assert.equal(budget.permit(b, id, 'acquire'), false)
  assert.equal(budget.permit(b, id, 'renew'), false)
  assert.equal(budget.permit(b, id, 'release'), false)
  for (let i = 1; i < 4; i++) assert.equal(budget.permit(a, randomUUID(), 'acquire'), true)
  assert.equal(open().permit(a, randomUUID(), 'acquire'), false)
  for (const digit of '0123456') {
    for (let i = 0; i < 4; i++) assert.equal(budget.permit(digit.repeat(64), randomUUID(), 'acquire'), true)
  }
  const next = open()
  assert.equal(next.permit(b, randomUUID(), 'acquire'), false)
  assert.equal(next.permit(a, id, 'renew'), true)
  assert.equal(next.permit(a, id, 'release'), true)
  assert.equal(next.permit(b, randomUUID(), 'acquire'), true)
  assert.equal(next.permit(a, randomUUID(), 'acquire'), false)
})

test('renewal slides expiry by 150s and late messages never renew expired or released permits', (t) => {
  const { clock, open, db } = fixture(t)
  const budget = open()
  const live = randomUUID()
  const released = randomUUID()
  assert.equal(budget.permit(a, live, 'acquire'), true)
  assert.equal(budget.permit(b, released, 'acquire'), true)
  assert.equal(budget.permit(b, released, 'release'), true)
  const next = open()
  assert.equal(next.permit(b, released, 'renew'), false)
  assert.equal(next.permit(b, released, 'acquire'), false)
  assert.equal(next.permit(b, released, 'release'), false)
  clock.now = 149_999
  assert.equal(next.permit(a, live, 'renew'), true)
  clock.now = 150_000
  assert.equal(next.permit(a, live, 'renew'), true)
  clock.now = 300_000
  assert.equal(open().permit(a, live, 'renew'), false)
  assert.deepEqual(db.prepare('SELECT * FROM live_leases').all(), [])
})

test('malformed digests, UUIDs, operations and outcomes are rejected before changing state', (t) => {
  const { open, db } = fixture(t)
  const budget = open()
  const id = randomUUID()
  for (const client of [null, '', '192.0.2.1', a.slice(1), a + 'a', a.toUpperCase(), 'g'.repeat(64), [a]]) {
    assert.throws(() => budget.charge(1, 1, client), RangeError)
    assert.throws(() => budget.permit(client, id, 'acquire'), RangeError)
  }
  assert.throws(() => budget.permit(undefined, id, 'acquire'), RangeError)
  for (const value of [null, '', [id], id.slice(1), id.slice(0, 14) + '1' + id.slice(15), a]) {
    assert.throws(() => budget.permit(a, value, 'acquire'), RangeError)
  }
  assert.throws(() => budget.permit(a, id, 'create'), RangeError)
  assert.throws(() => budget.outcome('failure', 0), RangeError)
  for (const start of [null, -1, 0.1, '0', NaN, Infinity, 2 ** 53]) {
    assert.throws(() => budget.outcome('blocked', start), RangeError)
  }
  assert.equal(budget.available(), true)
  assert.deepEqual(db.prepare('SELECT * FROM charges').all(), [])
  assert.deepEqual(db.prepare('SELECT * FROM live_leases').all(), [])
})

test('invalid RPC arguments reserve nothing and malformed settings keep the LAN defaults', (t) => {
  const { open, clock } = fixture(t)
  const budget = open({ FISH_BURST_CALLS: '-1', FISH_DAILY_CALLS: '1e9', FISH_DAILY_CHARS: '1.5' })
  for (const value of [0, -1, 1.5, NaN, Infinity, 2 ** 53, '1', null, undefined]) {
    assert.throws(() => budget.charge(value, 1), RangeError)
    assert.throws(() => budget.charge(1, value), RangeError)
  }
  assert.equal(budget.charge(250_001, 1), 'budget-daily-chars')
  for (let i = 0; i < 10; i++) {
    assert.equal(budget.charge(25_000, 300), null)
    assert.equal(budget.charge(1, 1), 'budget-burst')
    clock.now += 600_000
  }
  assert.equal(budget.charge(1, 1), 'budget-daily-calls')
  clock.now += 86_400_000
  assert.equal(open({ FISH_DAILY_CHARS: ' 0 ' }).charge(1, 1), 'budget-daily-chars')
})

test('R2 stores only the LAN digest path and clip bytes and validates every read', async () => {
  const objects = new Map()
  const store = new R2ClipStore({
    put(key, bytes, options) {
      objects.set(key, { bytes, options })
    },
    head(key) {
      return objects.has(key) ? { size: objects.get(key).bytes.length } : null
    },
    get(key) {
      const bytes = objects.get(key)?.bytes
      return bytes ? { size: bytes.length, body: new Response(bytes).body } : null
    },
  })
  const key = 'en|cohost|voice|dry|🏁 / Exact'
  const opusKey = 'opus:v1:' + key
  const mp3 = Buffer.alloc(288)
  for (const start of [0, 144]) mp3.set([0xff, 0xf3, 0x64], start)
  const packet = Buffer.alloc(90)
  packet[0] = 0xf8
  const opus = packTake(opusKey, 312, [packet])
  for (const [id, bytes, suffix] of [
    [key, mp3, '.mp3'],
    [opusKey, opus, '.opus'],
  ]) {
    assert.equal(await store.has(id), false)
    await store.write(id, bytes)
    store.touch(id)
    const path = 'tts/' + createHash('sha256').update(id).digest('hex') + suffix
    assert.deepEqual(objects.get(path), { bytes, options: undefined })
    assert.equal(await store.has(id), true)
  }
  assert.equal(objects.size, 2)
  assert.deepEqual(await store.read(key, validFishMp3), mp3)
  assert.deepEqual(await store.snapshot(opusKey, (bytes) => validTake(opusKey, bytes)), opus)
  assert.equal(await store.snapshot(opusKey, (bytes) => validTake(key, bytes)), undefined)
  assert.equal(await store.read(key, () => false), undefined)
  assert.equal(await store.read(key + ' ', validFishMp3), undefined)
})

test('R2 failures, oversized, truncated and overlong bodies are misses', async () => {
  let writes = 0
  let validations = 0
  const fail = () => {
    throw Error('unavailable')
  }
  const store = new R2ClipStore({
    put() {
      writes++
      fail()
    },
    get: fail,
    head: fail,
  })
  const valid = () => {
    validations++
    return true
  }
  assert.equal(await store.has('x'), false)
  assert.equal(await store.read('x', valid), undefined)
  await store.write('x', Buffer.alloc(512 * 1024 + 1))
  await store.write('x', Buffer.alloc(0))
  await store.write('x', Buffer.alloc(3))
  assert.equal(writes, 1)
  for (const size of [0, 2, 4, 512 * 1024 + 1]) {
    const reader = new R2ClipStore({ get: () => ({ size, body: new Response('abc').body }) })
    assert.equal(await reader.read('x', valid), undefined)
  }
  assert.equal(validations, 0)
})
