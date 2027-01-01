import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { Game } from '../../src/sim/game.ts'
import { D1History } from '../history.ts'
import { Settlement } from '../settlement.ts'
import { putState, readState } from '../state.ts'
import { heartbeat } from '../transport.ts'

const a = 'a'.repeat(24)
const b = 'b'.repeat(24)
const id = 'match-0123456789abcdef'
const later = 'match-fedcba9876543210'
const letter = 'dead-letters/' + id + '.json'
const delays = [10_000, 20_000, 40_000, 80_000, 160_000, 300_000, 300_000]

function fixture(t) {
  const now = { ms: 1_800_000_000_000 }
  t.mock.method(Date, 'now', () => now.ms)
  const entries = new Map()
  const kv = {
    get: (key) => structuredClone(entries.get(key)),
    put: (key, value) => entries.set(key, structuredClone(value)),
    delete: (key) => entries.delete(key),
  }
  const storage = { kv, transactionSync: (fn) => fn() }
  const work = []
  const ctx = { storage, waitUntil: (task) => work.push(task) }
  const logs = []
  t.mock.method(console, 'error', (event) => logs.push({ event, jobs: kv.get('jobs') }))

  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  sql.exec(readFileSync(new URL('../migrations/0001_edge.sql', import.meta.url), 'utf8'))
  const reads = []
  const DB = {
    prepare(query) {
      const stmt = sql.prepare(query)
      let args = []
      return {
        bind(...values) { args = values; return this },
        first() {
          reads.push(args[0])
          return stmt.get(...args)
        },
        all: () => ({ results: stmt.all(...args) }),
        run: () => stmt.run(...args),
      }
    },
    batch(statements) {
      sql.exec('BEGIN')
      try {
        statements.forEach((stmt) => stmt.run())
        sql.exec('COMMIT')
      } catch (error) {
        sql.exec('ROLLBACK')
        throw error
      }
    },
  }
  const objects = new Map()
  const writes = []
  const notices = []
  const env = {
    DB,
    BUCKET: {
      put(key, body, options) {
        writes.push(key)
        if (options.onlyIf && objects.has(key)) return null
        objects.set(key, body)
        return {}
      },
      get: (key) => new Response(objects.get(key)),
    },
    LOBBY: {
      async fetch(request) {
        notices.push([new URL(request.url).pathname, await request.json()])
        return new Response(null, { status: 204 })
      },
    },
  }
  const open = () => new Settlement(ctx, env)
  const flush = () => Promise.all(work.splice(0))
  return { open, now, storage, sql, reads, env, writes, objects, notices, logs, flush }
}

function capture(queue, matchId = id, owners = [a, b]) {
  const pick = { name: 'Guest', hero: 'frog', team: 0, lane: 'mid', spell: 'flash' }
  const game = new Game({ mode: 'duel', players: [pick, { ...pick, hero: 'bean', team: 1 }] })
  game.world.winner = 0
  const accounts = new Map(owners.map((owner, i) => [game.players[i], owner]))
  queue.capture(game.world, { gold: [], events: [] }, new Set(game.players), accounts, {
    id: matchId, code: '1234', afk: new Set(), ratings: new Map(),
  })
}

test('a corrupt account cannot block other results, /complete or history across restarts', async (t) => {
  const { open, now, storage, sql, reads, env, writes, objects, notices, logs, flush } = fixture(t)
  sql.prepare('INSERT INTO accounts VALUES (?, ?, 1)').run(a, '{"private":"broken"}')
  const first = open()
  capture(first)
  assert.equal(first.next(), now.ms + heartbeat)
  const job = readState(storage, 'result:' + id)
  const archive = 'matches/' + job.archive.match.id + '.json'
  await flush()
  assert.deepEqual(reads, [a, b])
  assert.deepEqual(notices, [['/complete', job.notice]])
  const history = new D1History(env.DB, env.BUCKET)
  const response = await history.serve(new Request('https://example.org/history'))
  assert.deepEqual((await response.json()).matches.map((match) => match.id), [job.archive.match.id])
  assert.deepEqual(sql.prepare('SELECT account_id FROM settlements').all().map((row) => row.account_id), [b])

  for (const delay of delays) {
    const queue = open()
    assert.equal(queue.pending, true)
    assert.equal(queue.next(), now.ms + delay)
    now.ms += delay - 1
    const attempts = reads.length
    queue.drain()
    await flush()
    assert.equal(reads.length, attempts)
    assert.deepEqual(writes, [archive])
    now.ms++
    queue.drain()
    await flush()
  }
  assert.equal(reads.filter((owner) => owner === a).length, 8)
  assert.equal(reads.filter((owner) => owner === b).length, 1)
  assert.equal(notices.length, 1)
  assert.deepEqual(writes, [archive, letter])
  assert.deepEqual(JSON.parse(objects.get(letter)), { id, code: job.code, results: [job.results[0]] })
  assert.deepEqual(logs.at(-1), { event: { event: 'settlement.dead_letter' }, jobs: [id] })
  assert.ok(logs.every(({ event }) => Object.keys(event).join() === 'event'))
  assert.equal(readState(storage, 'result:' + id), undefined)
  assert.equal(open().pending, false)
  assert.equal(open().next(), Infinity)
})

test('a slow notice allows a new capture and an independent archive retry before its own deadline', async (t) => {
  const { open, now, storage, env, reads, notices, writes, flush } = fixture(t)
  const gate = Promise.withResolvers()
  const fetch = env.LOBBY.fetch
  env.LOBBY.fetch = async (request) => {
    const response = await fetch(request)
    return notices.length === 1 ? gate.promise : response
  }
  const put = env.BUCKET.put
  let broken = true
  env.BUCKET.put = (...args) => {
    const result = put(...args)
    if (broken) throw Error('lost archive acknowledgement')
    return result
  }
  const queue = open()
  capture(queue, id, [a])
  const archive = 'matches/' + readState(storage, 'result:' + id).archive.match.id + '.json'
  await setImmediate()
  broken = false
  now.ms += 5_000
  capture(queue, later, [b])
  const secondArchive = 'matches/' + readState(storage, 'result:' + later).archive.match.id + '.json'
  queue.drain()
  await setImmediate()
  assert.deepEqual(storage.kv.get('jobs'), [id])
  assert.deepEqual(notices.map(([, notice]) => notice.id), [id, later])
  assert.deepEqual(reads, [a, b])
  gate.resolve(new Response(null, { status: 503 }))
  await flush()
  const restart = open()
  assert.equal(restart.next(), now.ms + 5_000)
  now.ms += 5_000
  restart.drain()
  await flush()
  assert.deepEqual(writes, [archive, secondArchive, archive])
  assert.equal(notices.length, 2)
  assert.equal(restart.next(), now.ms + 5_000)
  now.ms += 5_000
  restart.drain()
  await flush()
  assert.deepEqual(notices.map(([, notice]) => notice.id), [id, later, id])
  assert.deepEqual(reads, [a, b])
  assert.equal(writes.length, 3)
  assert.equal(restart.pending, false)
})

test('a legacy job retries a lost D1 acknowledgement with its original match ID', async (t) => {
  const { open, now, storage, sql, reads, env, notices, flush } = fixture(t)
  const outcome = {
    id, name: 'Guest', hero: 'frog', won: true, medal: '', ranked: true, afk: false,
    underdog: false, opponentMmr: 1000,
  }
  const notice = { id, seats: [{ seat: 1, account: a, team: 0 }] }
  putState(storage, 'result:' + id, { code: '1234', notice, results: [[a, outcome]] })
  storage.kv.put('jobs', [id])
  const batch = env.DB.batch
  env.DB.batch = (statements) => {
    batch(statements)
    throw Error('lost account acknowledgement')
  }
  const legacy = open()
  assert.equal(legacy.next(), now.ms)
  legacy.drain()
  await flush()
  env.DB.batch = batch
  now.ms += heartbeat
  const retry = open()
  retry.drain()
  await flush()
  assert.deepEqual(reads, [a, a])
  assert.deepEqual(notices, [['/complete', notice]])
  const account = JSON.parse(sql.prepare('SELECT data FROM accounts').get().data)
  assert.equal(account.lastMastery.id, id)
  assert.equal(account.ranked.wins, 1)
  assert.equal(retry.pending, false)
})

test('exhausted notice and archive wait for durable R2 delivery, even past eight R2 failures', async (t) => {
  const { open, now, storage, env, reads, logs, flush } = fixture(t)
  const gate = Promise.withResolvers()
  let notices = 0
  let archives = 0
  const attempts = []
  env.LOBBY.fetch = () => {
    notices++
    return new Response(null, { status: 503 })
  }
  env.BUCKET.put = (key, body) => {
    if (key.startsWith('matches/')) {
      archives++
      throw Error('broken archive')
    }
    attempts.push([key, body])
    if (attempts.length === 1) return null
    if (attempts.length < 10) throw Error('R2 unavailable')
    return gate.promise
  }
  capture(open())
  const job = readState(storage, 'result:' + id)
  await flush()
  for (const delay of delays) {
    now.ms += delay
    open().drain()
    await flush()
  }
  assert.equal(attempts.length, 1)
  for (const delay of [...delays, 300_000]) {
    const retry = open()
    assert.equal(retry.next(), now.ms + delay)
    now.ms += delay
    retry.drain()
    await flush()
  }
  const final = open()
  assert.equal(final.next(), now.ms + 300_000)
  now.ms += 300_000
  final.drain()
  final.drain()
  assert.equal(final.pending, true)
  assert.equal(final.next(), now.ms + heartbeat)
  assert.equal(attempts.length, 10)
  assert.ok(attempts.every(([key, body]) => key === letter && body === attempts[0][1]))
  assert.deepEqual(JSON.parse(attempts[0][1]), { ...job, id, results: [] })
  assert.deepEqual(reads, [a, b])
  assert.equal(notices, 8)
  assert.equal(archives, 8)
  assert.deepEqual(readState(storage, 'result:' + id), job)
  assert.ok(logs.every(({ event }) => event.event === 'settlement.retry'))
  gate.resolve({})
  await flush()
  assert.deepEqual(logs.at(-1), { event: { event: 'settlement.dead_letter' }, jobs: [id] })
  assert.equal(final.pending, false)
  assert.equal(final.next(), Infinity)
  assert.equal(open().pending, false)
  assert.equal(readState(storage, 'result:' + id), undefined)
})
