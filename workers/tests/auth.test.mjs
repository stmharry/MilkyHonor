import assert from 'node:assert/strict'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { Miniflare, Response } from 'miniflare'
import { freshAccount } from '../../server/account-rules.ts'
import { accountHost, projectSite, stagingHost } from '../../src/account-types.ts'
import { fishPolicy, refreshFish } from '../fish-access.ts'
import { WorkerAuth } from '../auth.ts'

const pages = new URL(projectSite).origin
const site = projectSite
const random = () => randomBytes(32).toString('base64url')
const digest = (value, encoding = 'hex') => createHash('sha256').update(value).digest(encoding)
const account = { id: digest('google:fixture').slice(0, 24), name: 'Example', picture: '' }
const month = 30 * 86400_000

// Only this in-memory test entry point exposes socket and API projections.
async function fixture(t, origin) {
  const { outputFiles } = await build({
    stdin: { resolveDir: fileURLToPath(new URL('../', import.meta.url)), contents: `
      import { WorkerAuth } from './auth.ts'
      export default {
        async fetch(request, env) {
          const url = new URL(request.url)
          const missing = request.headers.get('x-test-missing')
          const auth = new WorkerAuth(missing ? { ...env, [missing]: '' } : env, url.origin)
          if (url.pathname === '/ws') return Response.json(await auth.socket(request))
          if (url.pathname === '/api') return Response.json(await auth.user(request) ?? null)
          return auth.serve(request)
        }
      }` },
    bundle: true, write: false, platform: 'browser', format: 'esm', external: ['node:*'],
  })
  const client = 'test-only'
  const signing = random()
  const secret = random()
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const jwk = { ...await exportJWK(publicKey), kid: 'test', alg: 'RS256' }
  let nonce, pkce
  let calls = 0
  async function provider(request) {
    if (request.url === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({ keys: [jwk] })
    calls++
    const data = new URLSearchParams(await request.text())
    if (
      request.method !== 'POST' || request.url !== 'https://oauth2.googleapis.com/token' ||
      data.get('client_id') !== client || data.get('client_secret') !== secret ||
      data.get('redirect_uri') !== origin + '/auth/google/callback' ||
      data.get('grant_type') !== 'authorization_code' || digest(data.get('code_verifier'), 'base64url') !== pkce
    ) return new Response(null, { status: 400 })
    if (data.get('code') === 'redirect')
      return new Response(null, { status: 307, headers: { Location: 'https://invalid.test/' } })
    const token = await new SignJWT({
      sub: 'fixture', name: account.name, email: ' Private@Example.test ',
      email_verified: { verified: true, false: false, string: 'true' }[data.get('code')],
      nonce: data.get('code') === 'wrong-nonce' ? random() : nonce,
    }).setProtectedHeader({ alg: 'RS256', kid: 'test' }).setIssuer('https://accounts.google.com')
      .setAudience(client).setIssuedAt().setExpirationTime('5m').sign(privateKey)
    return Response.json({ id_token: token })
  }
  const mf = new Miniflare({
    cf: false, enableDevRegistry: false, logRequests: false, telemetry: { enabled: false },
    workers: [{
      config: {
        name: 'auth', compatibilityDate: '2026-12-01',
        manifest: { mainModule: 'auth.mjs', modules: { 'auth.mjs': { type: 'esm', contents: outputFiles[0].text } } },
        env: {
          DB: { type: 'd1', id: 'auth' },
          AUTH_SESSION_SECRET: { type: 'text', value: signing },
          GOOGLE_CLIENT_ID: { type: 'text', value: client },
          GOOGLE_CLIENT_SECRET: { type: 'text', value: secret },
        },
      },
      dev: { outboundService: { type: 'fetcher', handler: provider } },
    }],
  })
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  const migration = await readFile(new URL('../migrations/0001_edge.sql', import.meta.url), 'utf8')
  await db.exec(migration.replace(/^--.*$/gm, '').replace(/\n/g, ' '))
  const call = (path, headers, method = 'GET', body) =>
    mf.dispatchFetch(new URL(path, origin), { headers, method, body, redirect: 'manual' })
  async function begin(params = {}) {
    const response = await call('/auth/google?' + new URLSearchParams(params))
    assert.equal(response.status, 302)
    const url = new URL(response.headers.get('location'))
    assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth')
    assert.equal(url.searchParams.get('redirect_uri'), origin + '/auth/google/callback')
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
    assert.equal(url.searchParams.has('code_verifier'), false)
    nonce = url.searchParams.get('nonce')
    pkce = url.searchParams.get('code_challenge')
    const state = url.searchParams.get('state')
    const set = response.headers.get('set-cookie')
    assert(/^__Host-mh_login=[\w-]{43}; Path=\/; Max-Age=600; HttpOnly; Secure; SameSite=Lax$/.test(set))
    const cookie = set.split(';')[0]
    const row = await db.prepare('SELECT * FROM grants WHERE key = ?').bind(digest(state)).first()
    assert(row && ![nonce, state, cookie.split('=')[1]].some((value) => row.data.includes(value)))
    assert(row.expires > Date.now() + 590_000 && row.expires <= Date.now() + 600_000)
    return { cookie, path: '/auth/google/callback?state=' + state + '&code=' }
  }
  async function login(params, code = 'ok') {
    const { cookie, path } = await begin(params)
    const response = await call(path + code, { cookie })
    assert.equal(response.status, 302)
    const result = new URL(response.headers.get('location'))
    assert.equal(result.origin + result.pathname, params?.return ?? origin + '/')
    assert.equal(result.search, '')
    const [clear, set] = response.headers.getSetCookie()
    assert(clear.includes('Max-Age=0'))
    assert(/^__Host-mh_session=[\w.-]{87}; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax$/.test(set))
    return { code: result.hash.slice(6), cookie: set.split(';')[0], token: set.split(';')[0].split('=')[1] }
  }
  return { call, db, begin, login, signing, calls: () => calls }
}

for (const origin of [accountHost, stagingHost]) test('Worker identity and grants on ' + origin, async (t) => {
  const { call, db, begin, login, signing, calls } = await fixture(t, origin)
  await t.test('disabled credentials, exact targets, method and origin checks', async () => {
    for (const missing of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'AUTH_SESSION_SECRET']) {
      const headers = { 'x-test-missing': missing }
      const status = await call('/auth/status', headers)
      assert.deepEqual(await status.json(), { enabled: false, user: null })
      assert.equal(status.headers.get('cache-control'), 'no-store')
      assert.equal((await call('/auth/google', headers)).status, 404)
      assert.equal(await (await call('/ws', { ...headers, origin, 'sec-websocket-protocol': 'milky' })).json(), false)
    }
    assert.equal((await (await call('http://localhost:8787/auth/status')).json()).enabled, true)
    assert.equal((await (await call(origin + '.invalid/auth/status')).json()).enabled, false)
    const sibling = origin === accountHost ? stagingHost : accountHost
    assert.equal((await call('/auth/status', { origin: sibling })).status, 403)
    for (const target of [sibling + '/', origin + '.invalid/', site + '../', site + '?next', origin + '/#unsafe', '//evil.test'])
      assert.equal((await call('/auth/google?return=' + encodeURIComponent(target))).status, 400)
    for (const query of ['standalone=1&standalone=1', 'challenge=short', 'other=1', 'return=' + 'x'.repeat(8200)])
      assert.equal((await call('/auth/google?' + query)).status, 400)
    assert.equal((await call('/auth/status?extra')).status, 400)
    assert.equal((await call('/auth/status', { origin: 'null' })).status, 403)
    assert.equal((await call('/auth/unknown')).status, 404)
    assert.equal((await call('/auth/room')).status, 405)
    assert.equal((await call('/auth/room', {}, 'POST')).status, 403)
    assert.equal((await call('/auth/logout', { origin }, 'POST', 'body')).status, 413)
    const preflight = { origin: pages, 'access-control-request-method': 'POST' }
    assert.equal((await call('/auth/room', preflight, 'OPTIONS')).status, 204)
    assert.equal((await call('/auth/status', preflight, 'OPTIONS')).status, 403)
  })
  await t.test('one-shot state, binder, expiry and signed nonce', async () => {
    const first = await begin()
    assert.equal((await call(first.path + 'ok', { cookie: first.cookie + '; ' + first.cookie })).status, 400)
    assert.equal((await call(first.path + 'ok', { cookie: first.cookie })).status, 400)
    const second = await begin()
    await db.prepare('UPDATE grants SET expires = ?').bind(Date.now()).run()
    assert.equal((await call(second.path + 'ok', { cookie: second.cookie })).status, 400)
    assert.equal(calls(), 0)
    const third = await begin()
    const attempts = await Promise.all([1, 2].map(() => call(third.path + 'wrong-nonce', { cookie: third.cookie })))
    assert.deepEqual(attempts.map((r) => r.status).sort(), [302, 400])
    assert.equal(attempts.find((r) => r.status === 302).headers.get('location'), origin + '/#auth=failed')
    assert.equal(calls(), 1)
    const fourth = await begin()
    const refused = await call(fourth.path + 'redirect', { cookie: fourth.cookie })
    assert.equal(refused.headers.get('location'), origin + '/#auth=failed')
    assert.equal(calls(), 2)
    assert.equal(await db.prepare('SELECT count(*) AS n FROM sessions').first('n'), 0)
  })

  await t.test('Node token compatibility, public identity, cookie binding and expiration', async () => {
    const { token, cookie, code } = await login()
    assert.equal(code, 'done')
    const mac = (nonce) => createHmac('sha256', signing).update('session-v1:token:' + nonce).digest('base64url')
    const [nonce, signature] = token.split('.')
    assert(mac(nonce) === signature)
    const row = await db.prepare('SELECT * FROM sessions WHERE key = ?').bind(digest(token)).first()
    assert(row && row.data === JSON.stringify(account))
    assert(row.expires > Date.now() + month - 10_000 && row.expires <= Date.now() + month)
    const status = (headers) => call('/auth/status', headers).then((r) => r.json())
    assert.deepEqual(await status({ cookie }), { enabled: true, user: account, handle: null, needsHandle: true })
    const api = (headers) => call('/api', headers).then((r) => r.json())
    const expected = { 'x-milky-account': account.id }
    assert.deepEqual(await api({ cookie, origin: pages, ...expected }), account)
    assert.deepEqual(await api({ cookie }), account)
    for (const headers of [
      { cookie: cookie + '; ' + cookie }, { cookie, authorization: 'Bearer invalid' },
      { cookie, origin: pages }, { cookie, 'x-milky-account': 'x' }, { cookie, origin: 'https://invalid.test' },
      { cookie, authorization: 'Basic abc' },
    ]) assert.equal(await api(headers), null)
    assert.equal((await status({ cookie, origin: pages })).user, null)
    assert.equal((await call('/auth/logout', { cookie, origin, 'x-milky-account': 'x' }, 'POST')).status, 401)
    assert.equal((await call('/auth/room', { cookie, origin: pages }, 'POST')).status, 401)
    const other = random()
    const imported = other + '.' + mac(other)
    const key = digest(imported)
    const bearer = { authorization: 'Bearer ' + imported }
    await db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').bind(key, row.expires, row.data).run()
    assert.deepEqual(await api(bearer), account)
    await db.prepare('UPDATE sessions SET data = ? WHERE key = ?').bind(JSON.stringify({ ...account, extra: 1 }), key).run()
    assert.equal(await api(bearer), null)
    await db.prepare('UPDATE sessions SET expires = ?, data = ? WHERE key = ?').bind(Date.now(), row.data, key).run()
    assert.equal(await api(bearer), null)
    const invalid = other + '.' + signature
    await db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').bind(digest(invalid), row.expires, row.data).run()
    assert.equal(await api({ cookie, authorization: 'Bearer ' + invalid }), null)
    await call('/auth/logout', { cookie, origin, authorization: 'Bearer ' + invalid }, 'POST')
    assert(await db.prepare('SELECT 1 FROM sessions WHERE key = ?').bind(digest(invalid)).first())
    assert.deepEqual(await api({ cookie }), account)
  })

  await t.test('proof handoffs enforce JSON limits, origin, expiry, revocation and single consumption', async () => {
    const verifier = random()
    const challenge = digest(verifier, 'base64url')
    const params = { return: site + 'play.html', challenge }
    const exchange = (body, from = pages, headers = {}) => call('/auth/exchange',
      { origin: from, 'content-type': 'application/json', ...headers }, 'POST',
      typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body))
    const { token, code } = await login(params)
    const row = await db.prepare('SELECT * FROM grants WHERE key = ?').bind(digest(code)).first()
    assert(row && !row.data.includes(token) && !row.data.includes(code))
    assert(row.expires > Date.now() + 50_000 && row.expires <= Date.now() + 60_000)
    for (const body of ['[]', '{', { code, verifier, extra: 1 }, new Uint8Array([0xff])])
      assert.equal((await exchange(body)).status, 400)
    assert.equal((await exchange('x'.repeat(1025))).status, 413)
    assert.equal((await exchange({}, pages, { 'content-type': 'text/plain' })).status, 415)
    assert.equal((await exchange({}, pages, { 'content-encoding': 'gzip' })).status, 415)
    const attempts = await Promise.all([1, 2].map(() => exchange({ code, verifier })))
    assert.deepEqual(attempts.map((a) => a.status).sort(), [200, 403])
    const success = attempts.find((a) => a.ok)
    assert(success.headers.get('set-cookie').startsWith('__Host-mh_session=' + token + ';'))
    const result = await success.json()
    assert(result.token === token)
    assert.deepEqual(result.user, account)
    for (const [input, from, proof] of [
      [params, origin, verifier], [params, pages, random()], [params, pages, undefined],
      [{ return: site }, pages, verifier],
    ]) {
      const { code } = await login(input)
      assert.equal((await exchange({ code, verifier: proof }, from)).status, 403)
      assert.equal((await exchange({ code, verifier })).status, 403)
    }
    const expired = await login(params)
    await db.prepare('UPDATE grants SET expires = ? WHERE key = ?').bind(Date.now(), digest(expired.code)).run()
    assert.equal((await exchange({ code: expired.code, verifier })).status, 403)
    const pending = await login(params)
    assert.equal((await call('/auth/logout', { origin, cookie: pending.cookie }, 'POST')).status, 200)
    assert.equal((await exchange({ code: pending.code, verifier })).status, 401)
    const standalone = await login({ standalone: '1', challenge })
    assert.equal((await exchange({ code: standalone.code, verifier }, origin)).status, 200)
  })

  await t.test('socket admits only a same-origin cookie or one live ticket and the current handle', async () => {
    const { cookie, token } = await login()
    const key = digest(token)
    const expires = await db.prepare('SELECT expires FROM sessions WHERE key = ?').bind(key).first('expires')
    const socket = (headers) => call('/ws', headers).then((r) => r.json())
    const identity = { accountId: account.id, sessionKey: key, expires }
    assert.deepEqual(await socket({ cookie, origin }), { ...identity, tiers: {} })
    for (const headers of [{}, { cookie }, { cookie, origin: pages }, { cookie: cookie + '; ' + cookie, origin }])
      assert.deepEqual(await socket(headers), {})
    const bearer = { authorization: 'Bearer ' + token, origin: pages }
    const issue = async () => (await (await call('/auth/room', bearer, 'POST')).json()).ticket
    const protocol = (ticket) => ({ origin: pages, 'sec-websocket-protocol': 'milky, mh.' + ticket })
    const ticket = await issue()
    const row = await db.prepare('SELECT * FROM grants WHERE key = ?').bind(digest(ticket)).first()
    assert(row && !row.data.includes(token))
    assert(row.expires > Date.now() + 10_000 && row.expires <= Date.now() + 20_000)
    const record = { ...freshAccount(), revision: 1, handle: 'Mint' }
    record.profile.owned.push('mint', 'starGate')
    record.career.mastery = { frog: 99, soy: 100, rooster: 350, veil: 900 }
    await db.prepare('INSERT INTO accounts VALUES (?, ?, ?)').bind(account.id, JSON.stringify(record), 1).run()
    await db.prepare('INSERT INTO handles VALUES (?, ?, ?)').bind('mint', account.id, 'Mint').run()
    const status = await (await call('/auth/status', { cookie })).json()
    assert.deepEqual(status, { enabled: true, user: { ...account, name: 'Mint' }, handle: 'Mint', needsHandle: false })
    const player = { ...identity, handle: 'Mint', owned: ['starGate'], tiers: { frog: 1, soy: 2, rooster: 3, veil: 4 } }
    assert.deepEqual(await socket({ cookie, origin }), player)
    for (const value of ['milky', 'other', 'mh.' + ticket, 'milky, mh.' + ticket + ', other'])
      assert.equal(await socket({ cookie, origin, 'sec-websocket-protocol': value }), false)
    const results = await Promise.all([1, 2].map(() => socket(protocol(ticket))))
    assert.equal(results.filter((a) => a === false).length, 1)
    assert.deepEqual(results.find(Boolean), { ...player, protocol: 'milky' })
    const wrong = await issue()
    assert.equal(await socket({ ...protocol(wrong), origin, cookie }), false)
    assert.equal(await socket(protocol(wrong)), false)
    const tampered = await issue()
    await db.prepare('UPDATE grants SET expires = expires - 1000 WHERE key = ?').bind(digest(tampered)).run()
    assert.equal(await socket(protocol(tampered)), false)
    const expired = await issue()
    await db.prepare('UPDATE grants SET expires = ? WHERE key = ?').bind(Date.now(), digest(expired)).run()
    assert.equal(await socket(protocol(expired)), false)
    const revoked = await issue()
    const second = await login()
    const logout = await call('/auth/logout', { ...bearer, cookie: second.cookie }, 'POST')
    assert.equal(logout.status, 200)
    assert.equal(logout.headers.has('set-cookie'), false)
    assert.equal(await socket(protocol(revoked)), false)
    assert.deepEqual(await socket({ cookie, origin }), {})
    const clear = await call('/auth/logout', { cookie: second.cookie, origin }, 'POST')
    assert(clear.headers.get('set-cookie').includes('Max-Age=0'))
    assert.equal((await call('/auth/room', bearer, 'POST')).status, 401)
  })
})

test('socket joins one live session to its account and repairs historical rewards under revision guard', async t => {
  const origin = accountHost
  const { db, login, call, signing } = await fixture(t, origin)
  const { token, cookie } = await login()
  const key = digest(token)
  const { expires, data } = await db.prepare('SELECT * FROM sessions WHERE key = ?').bind(key).first()
  let reads = 0
  let race
  const auth = new WorkerAuth({
    GOOGLE_CLIENT_ID: 'fixture', GOOGLE_CLIENT_SECRET: 'fixture', AUTH_SESSION_SECRET: signing,
    DB: {
      prepare(sql) {
        if (/^\s*SELECT\b/i.test(sql)) reads++
        return db.prepare(sql)
      },
      async batch(statements) {
        if (race) await race()
        return db.batch(statements)
      },
    },
  }, origin)
  const request = (headers) => new Request(origin + '/ws', { headers: { origin, ...headers } })
  const req = request({ cookie })
  const record = { ...freshAccount(), revision: 1, handle: 'Mint' }
  record.ranked.peakStars = 5
  await db.prepare('INSERT INTO handles VALUES (?, ?, ?)').bind('mint', account.id, record.handle).run()
  await assert.rejects(auth.socket(req), /handle mismatch/)
  await db.prepare('INSERT INTO accounts VALUES (?, ?, ?)').bind(account.id, JSON.stringify(record), 1).run()
  const player = { accountId: account.id, sessionKey: key, expires, handle: 'Mint', owned: ['silverMist'], tiers: {} }
  reads = 0
  assert.deepEqual(await auth.socket(req), player)
  assert.equal(reads, 1)
  const saved = await db.prepare('SELECT * FROM accounts WHERE id = ?').bind(account.id).first()
  assert.equal(saved.revision, 2)
  assert.deepEqual(JSON.parse(saved.data).profile.owned, ['classic', 'silverMist'])
  const { ticket } = await (await call('/auth/room', { cookie, origin }, 'POST')).json()
  reads = 0
  assert.deepEqual(await auth.socket(request({ 'sec-websocket-protocol': 'milky, mh.' + ticket })),
    { ...player, protocol: 'milky' })
  assert.equal(reads, 1) // Consuming the one-use ticket is a separate DELETE.

  // A rename wins the race before a second repair. Retry from the winning revision.
  await db.exec("UPDATE accounts SET data = json_set(data, '$.ranked.peakStars', 10)")
  race = async () => {
    race = undefined
    await db.exec(`UPDATE accounts SET revision = 3, data = json_set(data, '$.revision', 3, '$.handle', 'Pond');
      UPDATE handles SET name = 'Pond', key = 'pond'`)
  }
  assert.deepEqual(await auth.socket(req), { ...player, handle: 'Pond', owned: ['silverMist', 'seasonGlory'] })
  assert.equal(await db.prepare('SELECT revision FROM accounts').first('revision'), 4)

  await db.exec("UPDATE handles SET key = 'wrong'")
  await assert.rejects(auth.socket(req), /handle mismatch/)
  await db.exec("UPDATE handles SET key = 'pond', name = 'Mint'")
  await assert.rejects(auth.socket(req), /handle mismatch/)
  await db.exec("UPDATE handles SET name = 'Pond'; UPDATE accounts SET revision = 5")
  await assert.rejects(auth.socket(req), /revision mismatch/)
  await db.exec("UPDATE accounts SET data = '{}'")
  await assert.rejects(auth.socket(req), /Invalid account snapshot/)

  reads = 0
  assert.deepEqual(await auth.socket(request({ cookie: cookie.slice(0, -43) + random() })), {})
  assert.equal(reads, 0)
  for (const [identity, until] of [
    [data, Date.now()], [data, Date.now() + 2 * month], [JSON.stringify({ ...account, extra: true }), expires],
    ['{"id":"' + account.id + '","id":"' + 'f'.repeat(24) + '","name":"Guest","picture":""}', expires],
  ]) {
    await db.prepare('UPDATE sessions SET data = ?, expires = ? WHERE key = ?').bind(identity, until, key).run()
    assert.deepEqual(await auth.socket(req), {})
  }
  await db.prepare('UPDATE sessions SET data = ? WHERE key = ?').bind(data, key).run()
  assert.deepEqual(await auth.user(req), account)
  await db.prepare('DELETE FROM sessions WHERE key = ?').bind(key).run()
  assert.equal(await auth.user(req), undefined)
})

test('verified email stays private and a rotated policy reuses only a live session', async (t) => {
  const origin = accountHost
  const { call, db, login, signing } = await fixture(t, origin)
  const env = {
    GOOGLE_CLIENT_ID: 'fixture', GOOGLE_CLIENT_SECRET: 'fixture',
    AUTH_SESSION_SECRET: signing, DB: db, FISH_AUDIO_ALLOWED_EMAILS: 'other@example.test, PRIVATE@example.test ',
  }
  const auth = new WorkerAuth(env, origin)
  const socket = (cookie) => auth.socket(new Request(origin + '/ws', { headers: { cookie, origin } }))
  const emailDigest = createHmac('sha256', signing).update('milky-honor:email:v1\0private@example.test').digest('hex')
  for (const code of ['ok', 'false', 'string', 'verified']) {
    const { cookie, token } = await login({}, code)
    const key = digest(token)
    const { data } = await db.prepare('SELECT data FROM sessions WHERE key = ?').bind(key).first()
    const verified = code === 'verified'
    assert.deepEqual(JSON.parse(data), { ...account, ...(verified && { emailDigest }) })
    const client = await socket(cookie)
    assert.equal(client.fishAllowed, verified)
    assert.equal(Object.hasOwn(client, 'emailDigest'), false)
    const status = await (await call('/auth/status', { cookie })).json()
    assert.deepEqual(status, { enabled: true, user: account, handle: null, needsHandle: true })
    assert.deepEqual(await (await call('/api', { cookie })).json(), account)
    const ticket = await (await call('/auth/room', { cookie, origin }, 'POST')).json()
    assert.deepEqual(Object.keys(ticket), ['ticket'])
    for (const table of ['sessions', 'accounts', 'grants', 'handles']) {
      const rows = (await db.prepare('SELECT * FROM ' + table).all()).results
      assert.doesNotMatch(JSON.stringify(rows), /private@example/i)
      if (table !== 'sessions') assert.ok(!JSON.stringify(rows).includes(emailDigest))
    }
    if (!verified) continue
    env.FISH_AUDIO_ALLOWED_EMAILS = 'other@example.test'
    const denied = await socket(cookie)
    assert.equal(denied.fishAllowed, false)
    assert.notEqual(client.fishPolicy, denied.fishPolicy)
    assert.deepEqual(await refreshFish(db, fishPolicy(env), key), [{ key, id: account.id, allowed: false }])
    env.FISH_AUDIO_ALLOWED_ACCOUNTS = 'malformed, ' + account.id.toUpperCase() + ', '
    assert.equal((await socket(cookie)).fishAllowed, true)
    assert.deepEqual(await refreshFish(db, fishPolicy(env), key), [{ key, id: account.id, allowed: true }])
    await call('/auth/logout', { cookie, origin }, 'POST')
    assert.deepEqual(await refreshFish(db, fishPolicy(env), key), [])
    assert.deepEqual(await socket(cookie), {})
  }
})
