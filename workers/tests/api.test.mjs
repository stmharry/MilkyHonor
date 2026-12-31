import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { Miniflare, Response as WorkerResponse } from 'miniflare'
import { MAX_BYTES, Profile } from '../../src/meta/profile.ts'
import { serveApi } from '../api.ts'
import { D1Sessions } from '../sessions.ts'

const origin = 'http://localhost:8787'
const pages = 'https://www.stmharry.io'
const id = 'a'.repeat(24)
const user = { id, name: 'Guest', picture: '' }
const account = { 'x-milky-account': id }
const json = { 'content-type': 'application/json' }
const profile = '/api/profile'
const migrate = '/api/profile/migrate'
const name = '/api/account/name'
const social = '/api/account/social'
const friends = '/api/account/friends'
const status = '/api/ranked/status'
const board = '/api/ranked/leaderboard'
const unlock = '/api/wardrobe/unlock'
const claim = '/api/rewards/claim'
const daily = '/api/rewards/daily'

async function check(promise, code, expected) {
  const response = await promise
  assert.equal(response.status, code)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.get('vary'), 'Origin, Cookie, Authorization')
  assert.match(response.headers.get('content-type'), /^application\/json(?:; charset=utf-8)?$/)
  assert.equal(response.headers.has('set-cookie'), false)
  const data = await response.json()
  if (expected) assert.deepEqual(data, expected)
  return data
}

test('strict paths, methods, query strings and disabled login', async () => {
  const auth = { enabled: false, user: assert.fail }
  const calls = []
  const env = { LOBBY: { fetch(url, init) {
    calls.push([url, init.method, JSON.parse(init.body)])
    return Response.json({ online: true })
  } } }
  const call = (path, method, headers) => serveApi(new Request(origin + path, { method, headers }), env, auth)
  for (const path of ['/api', '/api/Profile', '/api//profile', '/api/pro%66ile', profile + '/', '/api/ranked'])
    await check(call(path), 404)
  for (const path of [status + '?', board + '?x=1', profile + '?value=Mint'])
    await check(call(path), 400)
  for (const [path, allowed] of [[profile, 'GET, PUT'], [friends, 'GET, POST'], [status, 'GET'], [daily, 'POST']]) {
    const response = await call(path, 'DELETE')
    assert.equal(response.headers.get('allow'), allowed)
    await check(response, 405)
  }
  await check(call(profile, 'GET', { 'content-length': '1' }), 413)
  await check(call(status, 'GET', { 'transfer-encoding': 'chunked' }), 413)
  await check(call(profile), 401, { ok: false })
  await check(call(status), 200, { online: true })
  await check(call(board), 200, { season: 1, top: [] })
  assert.deepEqual(calls, [['https://internal/ranked', 'POST', {}]])
  env.LOBBY.fetch = () => new Response('private diagnostic', { status: 502 })
  await check(call(status), 502, { ok: false })
  env.LOBBY.fetch = async () => { throw Error('service failed') }
  await check(call(status), 503, { ok: false })
})

test('body limits count bytes, reject broken streams and re-check the session before writes', async t => {
  const auth = { enabled: true, user: async () => user }
  const call = (path, body, headers, session = auth) => serveApi(new Request(origin + path, {
    method: path === profile ? 'PUT' : 'POST', headers: { origin, ...account, ...json, ...headers },
    body, duplex: 'half',
  }), {}, session)
  for (const [path, limit] of [[profile, MAX_BYTES], [migrate, MAX_BYTES], [friends, 512], [social, 1024],
    [name, 1024], [claim, 1024], [daily, 1024], [unlock, 1024]]) {
    await check(call(path, ' '.repeat(limit)), 400)
    await check(call(path, ' '.repeat(limit - 1) + 'é'), 413)
    await check(call(path, '{}', { 'content-length': String(limit + 1) }), 413)
  }
  await check(call(name, '{}', { 'content-type': 'text/plain' }), 415)
  await check(call(profile, '{}', { 'content-type': 'application/json;charset=latin1' }), 415)
  await check(call(claim, '{}', { 'content-encoding': 'gzip' }), 415)
  for (const raw of [undefined, 'null', '[]', '"name"', '{', Uint8Array.of(0x80)])
    await check(call(name, raw), 400, { ok: false, error: 'invalid' })
  await check(call(profile, new ReadableStream({ start(c) { c.error(Error('interrupted')) } })), 400)
  let reads = 0
  await check(call(name, '{"name":"Mint"}', {}, { enabled: true, user: () => ++reads === 1 ? user : undefined }), 401)
  assert.equal(reads, 2)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let stream
  const pending = call(name, new ReadableStream({ start(c) { stream = c } }))
  await new Promise(resolve => setImmediate(resolve))
  t.mock.timers.tick(4900)
  stream.enqueue(Uint8Array.of(123))
  await new Promise(resolve => setImmediate(resolve))
  t.mock.timers.tick(100)
  await check(pending, 408)
})

// Exercise the Worker parser, D1 account adapter and real session lookup together.
// Only the private lobby is substituted. No outbound network is available.
test('account API in local workerd', async t => {
  const { outputFiles } = await build({
    stdin: { resolveDir: fileURLToPath(new URL('..', import.meta.url)), contents: `
      import { serveApi } from './api.ts'
      import { WorkerAuth } from './auth.ts'
      export default { fetch(request, env) {
        return serveApi(request, env, new WorkerAuth(env, new URL(request.url).origin))
      } }` },
    bundle: true, write: false, platform: 'browser', format: 'esm', external: ['node:*'],
  })
  const calls = []
  let body = { ok: true }, code = 200
  const signing = crypto.randomUUID()
  const runtime = new Miniflare({
    host: '127.0.0.1', cf: false, enableDevRegistry: false, logRequests: false, telemetry: { enabled: false },
    workers: [{
      config: {
        name: 'api', compatibilityDate: '2026-12-01',
        manifest: { mainModule: 'api.mjs', modules: { 'api.mjs': { type: 'esm', contents: outputFiles[0].text } } },
        env: {
          DB: { type: 'd1', id: 'api-test' },
          AUTH_SESSION_SECRET: { type: 'text', value: signing },
          GOOGLE_CLIENT_ID: { type: 'text', value: 'fixture' },
          GOOGLE_CLIENT_SECRET: { type: 'text', value: 'fixture' },
          LOBBY: { type: 'fetcher', async handler(request) {
            const privateHeaders = ['cookie', 'authorization', 'x-milky-account', 'x-internal-id']
            calls.push([request.url, request.method, await request.json(), privateHeaders.filter(k => request.headers.has(k))])
            return WorkerResponse.json(body, { status: code, headers: { 'set-cookie': 'private' } })
          } },
        },
      },
      dev: { outboundService: { type: 'fetcher', handler: () => new WorkerResponse(null, { status: 403 }) } },
    }],
  })
  t.after(() => runtime.dispose())
  const db = await runtime.getD1Database('DB')
  const migration = await readFile(new URL('../migrations/0001_edge.sql', import.meta.url), 'utf8')
  await db.exec(migration.replace(/^--.*$/gm, '').replace(/\n/g, ' '))
  const sessions = new D1Sessions(db, signing)
  const token = await sessions.issue(user)
  const cookie = '__Host-mh_session=' + token
  const bearer = { authorization: 'Bearer ' + token, origin: pages }
  const same = { cookie, origin }
  const bound = { ...same, ...account, 'x-internal-id': 'untrusted' }
  const get = (path, headers = same) => runtime.dispatchFetch(origin + path, { headers })
  const post = (path, data, headers = same) => runtime.dispatchFetch(origin + path, {
    method: path === profile ? 'PUT' : 'POST', headers: { ...json, ...headers }, body: JSON.stringify(data),
  })

  await t.test('same-origin cookies, Pages bearer, stale credentials and anonymous rank', async () => {
    await check(get(profile, {}), 401)
    await check(post(name, {}, { cookie }), 403)
    await check(post(name, {}, { ...bearer, origin: 'https://untrusted.test' }), 403)
    await check(post(name, {}, { ...bound, origin: pages }), 401)
    await check(get(profile, { cookie, origin: pages }), 401)
    await check(get(profile, { ...bound, origin: pages }), 200)
    await check(get(profile, { cookie, authorization: 'Bearer invalid' }), 401)
    await check(get(profile, { ...same, 'x-milky-account': 'b'.repeat(24) }), 401)
    for (const path of [status, board]) {
      await check(get(path, account), 401)
      await check(get(path, { authorization: 'Bearer invalid' }), 401)
    }
    await check(get(board, {}), 200, { season: 1, top: [] })
    body = { available: true }
    await check(get(status, {}), 200, body)
    await check(get(status, bearer), 200, body)
    assert.deepEqual(calls.splice(0), [
      ['https://internal/ranked', 'POST', {}, []], ['https://internal/ranked', 'POST', { id }, []],
    ])
  })

  await t.test('profile revisions, migration, handle changes and wallet replies', async () => {
    await check(get(profile), 200, { profile: null, revision: 0, updatedAt: 0, user, handle: null, needsHandle: true })
    const save = new Profile().save
    const first = { profile: save, baseRevision: 0 }
    await check(post(migrate, { ...first, baseRevision: 1 }), 400)
    await check(post(profile, { ...first, profile: { ...save, coins: -1 } }), 400)
    await check(post(profile, { ...first, other: 1 }), 400)
    const { welcomeCoins, ...created } = await check(post(migrate, first), 200)
    assert.equal(welcomeCoins, 300)
    assert.equal(created.profile.coins, 480)
    await check(post(migrate, first), 409, created)
    await check(post(profile, first), 409, created)
    assert.equal((await check(post(profile, { ...first, baseRevision: 1 }), 200)).revision, 2)
    for (const query of ['', '?name=A', '?value=A&value=B', '?value=A&x=1', '?value=' + 'a'.repeat(1024)])
      await check(get(name + query), 400)
    await check(runtime.dispatchFetch(origin + name, {
      method: 'POST', headers: { ...same, ...json }, body: Uint8Array.of(0x80),
    }), 400, { ok: false, error: 'invalid' })
    await check(post(name + '?value=A', { name: 'A' }), 400)
    await check(get(name + '?value=Mint'), 200, { available: true, valid: true })
    await check(post(name, { name: 'A', id }), 400, { ok: false, error: 'invalid' })
    await check(post(name, { name: ' Mint ' }, { ...bearer, 'content-type': 'Application/JSON; charset=UTF-8' }),
      200, { handle: 'Mint' })
    const second = await sessions.issue({ ...user, id: 'b'.repeat(24) })
    await check(post(name, { name: 'mint' }, { origin, authorization: 'Bearer ' + second }),
      409, { ok: false, error: 'taken' })
    assert.deepEqual(calls.splice(0), [['https://internal/rename', 'POST', { id, handle: 'Mint' }, []]])
    const current = await check(get(profile), 200)
    assert.deepEqual(current.user, { ...user, name: 'Mint' })
    assert.equal(current.handle, 'Mint')
    assert.equal(current.needsHandle, false)
    const purchase = { hero: 'frog', look: { skin: 'mint' }, baseRevision: current.revision }
    await check(post(unlock, { ...purchase, cost: 0 }), 400)
    await check(post(unlock, { ...purchase, look: { skin: 'firstLight' } }), 422)
    const bought = await check(post(unlock, purchase), 200)
    assert.equal(bought.profile.coins, 280)
    await check(post(unlock, purchase), 409, bought)
    const reward = { id: crypto.randomUUID(), at: Date.now(), seconds: 15, hero: 'frog', mode: 'duel', won: true }
    await check(post(claim, { ...reward, amount: 100 }), 400)
    await check(post(claim, { ...reward, seconds: 14 }), 400)
    const { rewardCoins, ...credited } = await check(post(claim, reward), 200)
    assert.equal(rewardCoins, 100)
    await check(post(claim, reward), 200, credited)
    await check(post(claim, { ...reward, id: crypto.randomUUID() }), 429, { ok: false })
    await check(post(daily, { day: 0, id: 'play' }), 200, credited)
    for (const data of [{ day: 0, id: 'bad' }, { day: 1e8 + 1, id: 'win' }, { day: 1, id: 'play', coins: 2 }])
      await check(post(daily, data), 400)
  })

  await t.test('validated actions and account IDs alone reach the lobby', async () => {
    const match = crypto.randomUUID()
    for (const path of [social, friends]) {
      await check(get(path), 401)
      await check(post(path, {}), 401)
    }
    await check(post(social, { kind: 'request', name: 'Mint', id }, bound), 400, { ok: false, error: 'invalid' })
    for (const data of [{ other: id, add: true }, { remove: ' Mint' }, { match: 'bad' }, { match, seat: 0 },
      { match, seat: '1' }, { match, seat: 1, id }]) await check(post(friends, data, bound), 400)
    assert.deepEqual(calls, [])
    body = { ok: false, error: 'not_friends' }
    await check(get(social, bound), 200, body)
    const gift = { kind: 'gift', name: 'Mint', item: 'mint', note: 'Hello' }
    await check(post(social, { ...gift, note: ' <Hello> ' }, bound), 200, body)
    code = 429
    body = { ok: false, error: 'rate_limited' }
    const request = { kind: 'request', name: 'Mint' }
    await check(post(social, request, { ...bearer, ...account }), 429, body)
    assert.deepEqual(calls.splice(0), [
      ['https://internal/social', 'POST', { id }, []],
      ['https://internal/social', 'POST', { id, action: gift }, []],
      ['https://internal/social', 'POST', { id, action: request }, []],
    ])
    code = 200
    body = { names: [] }
    await check(get(friends, bound), 200, body)
    assert.deepEqual(calls.shift(), ['https://internal/friends', 'POST', { id }, []])
    for (const action of [{ match }, { match, seat: 2 }, { remove: 'Mint' }]) {
      body = 'seat' in action || 'remove' in action ? { ok: true } : { players: [] }
      await check(post(friends, action, bound), 200, body)
      assert.deepEqual(calls.shift(), ['https://internal/friends', 'POST', { id, action }, []])
    }
  })
})
