import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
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
const { BudgetDO } = await import('../budget.ts')
hooks.deregister()

function fixture(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const clock = { now: 0 }
  t.mock.method(Date, 'now', () => clock.now)
  const storage = {
    sql: {
      exec(query, ...values) {
        const rows = db.prepare(query).all(...values)
        return { one: () => rows[0] }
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
