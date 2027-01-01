import assert from 'node:assert/strict'
import test from 'node:test'
import { saveMatch } from '../../server/history-match.ts'
import { Game } from '../../src/sim/game.ts'
import { D1Accounts } from '../accounts.ts'
import { serveApi } from '../api.ts'
import { D1History } from '../history.ts'
import { publicJson } from '../public-cache.ts'

const origin = 'https://example.org'
const pages = 'https://www.stmharry.io'
const board = '/api/ranked/leaderboard'
const id = 'a'.repeat(24)
const guest = { enabled: true, user: async () => undefined }
const req = (path, headers, method = 'GET') => new Request(origin + path, { method, headers })

function cacheFixture(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'caches')
  const entries = new Map(), keys = [], writes = []
  const cache = {
    async match(key) {
      keys.push(key)
      return entries.get(key.url)?.clone()
    },
    async put(key, response) {
      keys.push(key)
      entries.set(key.url, response)
    },
  }
  const ctx = { waitUntil: promise => writes.push(promise) }
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: { default: cache } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'caches', previous)
    else delete globalThis.caches
  })
  return { cache, entries, keys, writes, ctx }
}

test('public history shares sanitized GET bytes with HEAD, isolating hosts, paths and CORS', async t => {
  t.mock.method(Date, 'now', () => 1800000000000)
  const { ctx, entries, keys, writes } = cacheFixture(t)
  const pick = { name: 'Old', hero: 'frog', team: 0, lane: 'mid', spell: 'flash' }
  const game = new Game({ mode: 'duel', players: [pick, { ...pick, name: 'Guest', team: 1, hero: 'bean' }] })
  game.world.winner = 0
  const match = saveMatch(game.world, { events: [], gold: [] }, new Set(game.players), Date.now(),
    new Map([[game.players[0], id]]))
  const row = { id: match.id, ended_at: match.endedAt, data: JSON.stringify(match) }
  let reads = 0
  const history = new D1History({
    prepare(sql) {
      const handles = sql.includes('FROM handles')
      if (!handles) reads++
      return {
        bind() { return this },
        all: () => ({ results: handles ? [{ account_id: id, name: 'Café' }] : [row] }),
      }
    },
  })
  const detail = '/history?id=' + match.id
  for (const path of ['/history', detail, '/leaderboard']) {
    const head = await history.serve(req(path, { origin, cookie: 'secret', authorization: 'secret' }, 'HEAD'), ctx)
    assert.equal(head.body, null)
    assert.equal(head.headers.get('access-control-allow-origin'), origin)
    const response = await history.serve(req(path, { origin: pages }), ctx)
    const body = await response.text()
    assert.match(body, /Café/)
    assert.equal(head.headers.get('content-length'), String(Buffer.byteLength(body)))
    assert.equal(response.headers.get('access-control-allow-origin'), pages)
    assert.equal(response.headers.get('vary'), 'Origin')
    assert.equal(response.headers.get('allow'), 'GET, HEAD, OPTIONS')
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    const anonymous = await history.serve(req(path, {}, 'HEAD'), ctx)
    assert.equal(anonymous.headers.has('access-control-allow-origin'), false)
    assert.equal(anonymous.headers.get('content-length'), head.headers.get('content-length'))
    assert.equal(anonymous.body, null)
  }
  assert.equal(reads, 3)
  await history.serve(new Request('https://other.example.org/history'), ctx)
  assert.equal(reads, 4)
  assert.equal(entries.size, 4)
  assert.equal(writes.length, 4)
  await Promise.all(writes)
  for (const key of keys) {
    assert.equal(key.method, 'GET')
    assert.deepEqual([...key.headers], [])
    assert.doesNotMatch(key.url, /secret|\?/)
  }
  for (const entry of entries.values()) {
    assert.equal(entry.headers.get('cache-control'), 'public, max-age=12')
    assert.deepEqual([...entry.headers.keys()], ['cache-control', 'content-type'])
    assert.doesNotMatch(await entry.clone().text(), /accountId|aaaaaaaaaaaaaaaaaaaaaaaa|timeline|Old/)
  }
  const before = keys.length
  for (const path of ['/history?', detail + '&id=' + match.id, detail + '#x', '/leaderboard?top=1'])
    assert.equal((await history.serve(req(path), ctx)).status, 400)
  assert.equal((await history.serve(req('/history', {}, 'POST'), ctx)).status, 405)
  assert.equal((await history.serve(req('/history', {}, 'OPTIONS'), ctx)).status, 204)
  assert.equal(keys.length, before)
  assert.equal((await history.serve(req('/history?id=' + '0'.repeat(32)), ctx)).status, 404)
  assert.equal(entries.size, 4)
})

test('ranked only caches anonymous top rows after authentication and admission', async t => {
  const { ctx, entries, keys } = cacheFixture(t)
  const calls = []
  const auth = { enabled: true, async user(request) {
    calls.push('auth')
    if (request.headers.get('cookie') === 'valid' || request.headers.get('authorization') === 'Bearer valid')
      return { id }
  } }
  let revision = 0
  t.mock.method(D1Accounts.prototype, 'leaderboard', async self => {
    calls.push('read')
    const top = [{ position: 1, name: 'First', stars: ++revision }]
    return { season: 1, top, me: { position: self ? 51 : 52, name: 'Private' } }
  })
  const call = (headers, allowed = true) => serveApi(req(board, headers), {}, auth, ctx, async account => {
    calls.push(account)
    return allowed
  })
  const first = await call({ origin: pages })
  assert.equal(first.headers.get('cache-control'), 'no-store')
  const data = await first.json()
  assert.deepEqual(data, { season: 1, top: [{ position: 1, name: 'First', stars: 1 }] })
  assert.deepEqual(calls.splice(0), ['auth', undefined, 'read'])
  for (const headers of [{ cookie: 'valid' }, { authorization: 'Bearer valid', 'x-milky-account': id }]) {
    const result = await (await call(headers)).json()
    assert.equal(result.me.position, 51)
    assert.ok(result.top[0].stars > 1)
    assert.deepEqual(calls.splice(0), ['auth', id, 'read'])
  }
  const hit = await call()
  assert.equal(hit.headers.get('cache-control'), 'no-store')
  assert.equal(hit.headers.get('vary'), 'Origin, Cookie, Authorization')
  assert.deepEqual(await hit.json(), data)
  assert.deepEqual(calls.splice(0), ['auth', undefined])
  assert.equal(keys.length, 3)
  assert.equal(entries.size, 1)
  assert.deepEqual(await [...entries.values()][0].clone().json(), data)
  assert.equal((await call({}, false)).status, 429)
  assert.deepEqual(calls.splice(0), ['auth', undefined])
  for (const headers of [{ authorization: 'Bearer bad' }, { 'x-milky-account': id },
    { cookie: 'valid', 'x-milky-account': 'b'.repeat(24) }]) assert.equal((await call(headers)).status, 401)
  for (const suffix of ['?', '?id=1', '#x']) assert.equal((await serveApi(req(board + suffix), {}, auth, ctx)).status, 400)
  assert.equal((await call({ origin: 'https://untrusted.example' })).status, 403)
  assert.equal((await serveApi(req(board, {}, 'HEAD'), {}, auth, ctx)).status, 405)
  assert.equal(keys.length, 3)
})

test('admission covers disabled login and ranked status, with a separate session check on writes', async t => {
  const { ctx, keys } = cacheFixture(t)
  const calls = []
  const deny = async account => { calls.push(account); return false }
  const disabled = { enabled: false, user: assert.fail }
  const signed = { enabled: true, user() { calls.push('auth'); return { id } } }
  for (const path of ['/api/ranked/status', board, '/api/profile']) {
    assert.equal((await serveApi(req(path), {}, disabled, ctx, deny)).status, 429)
    assert.deepEqual(calls.splice(0), [undefined])
    assert.equal((await serveApi(req(path), {}, signed, ctx, deny)).status, 429)
    assert.deepEqual(calls.splice(0), ['auth', id])
  }
  const write = new Request(origin + '/api/account/name', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{"name":"Mint"}',
  })
  const session = { enabled: true, user() { calls.push('auth'); if (calls.length === 1) return { id } } }
  const response = await serveApi(write, {}, session, ctx, async account => { calls.push(account); return true })
  assert.equal(response.status, 401)
  assert.deepEqual(calls, ['auth', id, 'auth'])
  assert.deepEqual(keys, [])
})

test('failed cache I/O falls back to fresh data and private or unsuccessful responses never populate it', async t => {
  const { cache, ctx, writes, entries } = cacheFixture(t)
  const json = { 'Content-Type': 'application/json; charset=utf-8' }
  const load = (status = 200, headers = json) => publicJson(ctx, origin, board,
    async () => Response.json({ fresh: true }, { status, headers }))
  for (const status of [206, 400, 404, 429, 503]) assert.equal((await load(status)).status, status)
  await load(200, { ...json, 'Set-Cookie': 'private' })
  assert.equal(entries.size, 0)
  const fail = () => { throw Error('unavailable') }
  cache.match = fail
  cache.put = fail
  assert.deepEqual(await (await load()).json(), { fresh: true })
  cache.match = async () => new Response(new ReadableStream({ start(c) { c.error(Error('interrupted')) } }), { headers: json })
  cache.put = async () => fail()
  assert.deepEqual(await (await load()).json(), { fresh: true })
  await Promise.all(writes)
  cache.match = async () => Response.json({ stale: true }, { status: 503, headers: json })
  ctx.waitUntil = fail
  assert.deepEqual(await (await load()).json(), { fresh: true })
  t.mock.method(D1Accounts.prototype, 'leaderboard', fail)
  assert.equal((await serveApi(req(board), {}, guest, ctx)).status, 503)
  assert.equal(entries.size, 0)
})

test('discovery shares a 2 s POP entry per host and release while the client always rechecks', async t => {
  const { ctx, entries, keys, writes, cache } = cacheFixture(t)
  const { accountHost, stagingHost } = await import('../../src/account-types.ts')
  globalThis.__REVISION__ = 'release-under-test'
  globalThis.__RELEASE__ = '2.25.0'
  const { default: edge } = await import('../edge.ts')
  let reads = 0, requests = 0, healthy = true
  const env = {
    TRAFFIC: { limit: () => ({ success: ++requests < 9 }) },
    ASSETS: { fetch: async () => Response.json(healthy ? { version: '2.25.0', fingerprint: 'a'.repeat(20) } : {}) },
    LOBBY: { fetch: async request => {
      assert.equal(new URL(request.url).pathname, '/directory')
      return Response.json([{ code: '0123', players: ++reads }])
    } },
  }
  const lan = (domain = accountHost, method = 'GET', origin = pages) => edge.fetch(new Request(domain + '/lan?ignored', {
    method, headers: { Origin: origin, Cookie: 'secret' },
  }), env, ctx)
  const head = await lan(accountHost, 'HEAD', accountHost)
  assert.equal(head.body, null)
  assert.equal(head.headers.get('Access-Control-Allow-Credentials'), 'true')
  await Promise.all(writes)
  const reply = await lan()
  assert.equal(reply.headers.get('Access-Control-Allow-Origin'), pages)
  assert.equal(reply.headers.has('Access-Control-Allow-Credentials'), false)
  assert.equal(reply.headers.get('Cache-Control'), 'no-store')
  assert.equal((await reply.json()).rooms[0].players, 1)
  assert.equal((await (await lan(stagingHost)).json()).rooms[0].players, 2)
  assert.equal(entries.size, 2)
  for (const key of keys) {
    assert.match(key.url, /\/lan\/release-under-test$/)
    assert.deepEqual([...key.headers], [])
    const entry = entries.get(key.url)
    assert.equal(entry.headers.get('Cache-Control'), 'public, max-age=2')
    assert.equal(entry.headers.has('Access-Control-Allow-Origin'), false)
  }
  entries.clear()
  healthy = false
  assert.equal((await lan()).status, 503)
  assert.equal(entries.size, 0)
  healthy = true
  assert.equal((await (await lan()).json()).rooms[0].players, 4)
  cache.match = () => { throw Error('unavailable') }
  assert.equal((await lan()).status, 200)
  assert.equal(reads, 5)
  assert.equal((await lan(accountHost, 'POST')).status, 405)
  assert.equal((await lan(accountHost, 'GET', stagingHost)).status, 403)
  cache.match = async key => entries.get(key.url).clone()
  assert.equal((await lan()).status, 200)
  assert.equal((await lan()).status, 429)
  assert.equal(reads, 5)
})
