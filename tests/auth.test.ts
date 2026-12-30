import { FIRST_WIN_COINS, isCareer, dailyMissions } from '../src/career.ts'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { request, type IncomingHttpHeaders } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { WebSocket } from 'ws'
import { hostPolicy } from '../server/access.ts'
import { Auth } from '../server/auth.ts'
import { MatchHistory } from '../server/history.ts'
import { createHost } from '../server/http.ts'
import { projectSite, type AccountUser } from '../src/account-types.ts'
import { MAX_BYTES, prices, Profile } from '../src/meta/profile.ts'
import { decodeReply, encodeCommand, type Command, type Reply as Packet } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import type { SocialAction, SocialError, SocialReply } from '../src/social.ts'

const hostname = 'game.example.test'
const origin = 'https://' + hostname
const pages = new URL(projectSite).origin
const callback = origin + '/auth/google/callback'
const client = 'test-game'
const subject = 'provider-private-identifier'
const email = 'never-in-game@example.test'
const picture = 'https://lh3.googleusercontent.com/a/mock'
const accountId = (sub: string) =>
  createHash('sha256')
    .update('google:' + sub)
    .digest('hex')
    .slice(0, 24)
const user: AccountUser = { id: accountId(subject), name: 'Mica Moon', picture }
const otherSubject = 'another-private-identifier'
const other: AccountUser = { id: accountId(otherSubject), name: 'Iris Hill', picture: picture + '2' }
const namePath = '/api/account/name'
const checkName = (value: string) => namePath + '?value=' + encodeURIComponent(value)
function identity(account: AccountUser, handle: string | null = null) {
  return { user: { ...account, name: handle ?? account.name }, handle, needsHandle: handle === null }
}
const digest = (s: string) => createHash('sha256').update(s).digest('base64url')
const keys = generateKeyPair('RS256')
const proof = 'v'.repeat(43)
const challenge = digest(proof)
const fixtureSave = () => {
  const save = new Profile({ getItem: () => null, setItem() {} })
  return { ...save.save, coins: 500, owned: ['classic', 'gold', 'crown', 'shades', 'chain'] }
}

interface Reply {
  status: number
  headers: IncomingHttpHeaders
  text: string
  json: () => any
  cookies: string[]
}
type Headers = Record<string, string>

function checkProfile(
  reply: Reply,
  handle: string | null,
  receipt: { welcomeCoins?: 300; rewardCoins?: 100 | 50 } = {},
) {
  const data = reply.json()
  const { profile, revision, updatedAt, ranked, online, welcomeGranted, lastRanked, career, ...envelope } = data
  if (revision) {
    assert.deepEqual(online, { matches: 0, wins: 0 })
    assert.ok(isCareer(career))
    assert.deepEqual(career.mastery, {})
  } else assert.equal(career, undefined)
  assert.deepEqual(envelope, { ...identity(user, handle), ...receipt })
  if (handle) assert(!reply.text.includes(user.name))
  return data
}

async function fixture(t: TestContext, envOverrides: NodeJS.ProcessEnv = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'mh-signin-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const env = {
    GOOGLE_CLIENT_ID: client,
    GOOGLE_CLIENT_SECRET: 'mock-provider-secret',
    AUTH_SESSION_SECRET: 'mock-signing-secret',
    AUTH_DATA_DIR: dir,
    MILKY_HOSTS: hostname + ',other.example.test',
    MILKY_PUBLIC: '1',
    ...envOverrides,
  }
  const policy = hostPolicy(env)
  const { privateKey, publicKey } = await keys
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256' }
  const history = new MatchHistory(null)
  const provider = { calls: 0, keys: 0, nonce: '', challenge: '', claims: {} as Record<string, unknown> }
  let now = Date.now()
  // This fetch function is the only transport seen by both the token exchange
  // and jose's trusted JWKS resolver. No live provider or user credentials.
  const mock: typeof fetch = async (url, options) => {
    assert.equal(options?.redirect, 'error')
    if (String(url) === 'https://www.googleapis.com/oauth2/v3/certs') {
      provider.keys++
      return Response.json({ keys: [jwk] })
    }
    assert.equal(String(url), 'https://oauth2.googleapis.com/token')
    provider.calls++
    assert.equal(options?.method, 'POST')
    const data = options.body as URLSearchParams
    assert.equal(data.get('client_id'), client)
    assert.equal(data.get('client_secret'), env.GOOGLE_CLIENT_SECRET)
    assert.equal(data.get('grant_type'), 'authorization_code')
    assert.equal(data.get('redirect_uri'), callback)
    const verifier = data.get('code_verifier')!
    assert.match(verifier, /^[\w-]{43}$/)
    assert.equal(digest(verifier), provider.challenge)
    const code = data.get('code')
    if (code === 'reject') return new Response(null, { status: 400 })
    const seconds = Math.floor(now / 1000)
    const account = code === 'second' ? other : user
    const jwt = await new SignJWT({
      sub: account === other ? otherSubject : subject,
      email: account === other ? 'other@example.test' : email,
      picture: account.picture,
      name: account.name,
      aud: client,
      nonce: provider.nonce,
      iat: seconds,
      exp: seconds + 3600,
      iss: 'https://accounts.google.com',
      ...provider.claims,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .sign(privateKey)
    return Response.json({
      id_token: code === 'bad-signature' ? jwt + 'a' : jwt,
      access_token: 'unused-access',
    })
  }
  const auth = new Auth(policy, env, mock, () => now)
  // Deliberately serve the same directory so private storage exclusion is exercised.
  const host = createHost(
    dir,
    (options) => {
      const game = new Game(options)
      const step = game.step.bind(game)
      game.step = () => {
        step()
        game.down(
          game.world.units.find((u) => u.kind === 'crystal' && u.team === 1)!,
          game.world.roster[0],
        )
      }
      return game
    },
    new Set(),
    undefined,
    history,
    policy,
    auth,
  )
  t.after(() => host.close())
  host.server.listen(0, '127.0.0.1')
  await once(host.server, 'listening')
  const addr = host.server.address()
  assert(addr && typeof addr === 'object')
  const port = addr.port
  function call(path: string, method = 'GET', headers: Headers = {}, body?: unknown) {
    return new Promise<Reply>((resolve, reject) => {
      const r = request(
        {
          host: '127.0.0.1',
          port,
          path,
          method,
          headers: {
            host: hostname,
            ...(body !== undefined && { 'content-type': 'application/json' }),
            ...headers,
          },
        },
        (res) => {
          const parts: Buffer[] = []
          res.on('data', (chunk) => parts.push(chunk))
          res.on('error', reject)
          res.on('end', () => {
            const text = Buffer.concat(parts).toString()
            resolve({
              status: res.statusCode!,
              headers: res.headers,
              text,
              json: () => JSON.parse(text),
              cookies: res.headers['set-cookie'] ?? [],
            })
          })
        },
      )
      r.on('error', reject)
      r.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body))
    })
  }
  async function begin(extra: Record<string, string> = {}) {
    const start = await call('/auth/google?' + new URLSearchParams(extra))
    assert.equal(start.status, 302)
    assert.equal(start.headers['cache-control'], 'no-store')
    const url = new URL(start.headers.location!)
    assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth')
    const params = url.searchParams
    assert.equal(params.get('scope'), 'openid profile email')
    assert.equal(params.get('client_id'), client)
    assert.equal(params.get('redirect_uri'), callback)
    assert.equal(params.get('response_type'), 'code')
    assert.equal(params.get('code_challenge_method'), 'S256')
    assert.equal(params.has('code_verifier'), false)
    provider.challenge = params.get('code_challenge')!
    provider.nonce = params.get('nonce')!
    const state = params.get('state')!
    assert.equal(new Set([state, provider.challenge, provider.nonce]).size, 3)
    for (const key of [state, provider.challenge, provider.nonce]) assert.match(key, /^[\w-]{43}$/)
    assert.match(
      start.cookies[0],
      /^__Host-mh_login=[\w-]{43}; Path=\/; Max-Age=600; HttpOnly; Secure; SameSite=Lax$/,
    )
    return {
      state,
      cookie: start.cookies[0].split(';')[0],
      path: '/auth/google/callback?state=' + state + '&code=',
    }
  }
  async function login(extra: Record<string, string> = {}, code = 'issued') {
    const { cookie, path } = await begin(extra)
    const reply = await call(path + code, 'GET', { cookie })
    assert.equal(reply.status, 302)
    assert.equal(reply.cookies.length, 2)
    assert.match(reply.cookies[0], /Max-Age=0/)
    assert.match(
      reply.cookies[1],
      /^__Host-mh_session=[\w.-]+; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax$/,
    )
    const url = new URL(reply.headers.location!)
    assert.equal(url.search, '')
    assert.equal(url.origin + url.pathname, extra.return || origin + '/')
    return { cookie: reply.cookies[1].split(';')[0], code: url.hash.slice(6) }
  }
  return {
    call,
    login,
    begin,
    provider,
    history,
    dir,
    port,
    clock: () => now,
    advance: (n: number) => {
      now += n
    },
  }
}

test('every missing credential disables login while leaving the public bilingual policy available', async (t) => {
  for (const key of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'AUTH_SESSION_SECRET']) {
    const { call, provider } = await fixture(t, { [key]: '' })
    const status = await call('/auth/status', 'GET', { origin: pages })
    assert.deepEqual(status.json(), { enabled: false, user: null })
    assert.equal(status.headers['access-control-allow-origin'], pages)
    assert.equal((await call('/auth/google')).status, 404)
    assert.equal((await call('/api/profile')).status, 404)
    assert.equal((await call(checkName('Mint'))).status, 404)
    assert.equal((await call(namePath, 'POST', { origin }, { name: 'Mint' })).status, 404)
    assert.equal(provider.calls, 0)
    const privacy = await call('/privacy')
    assert.equal(privacy.status, 200)
    assert.match(privacy.text, /隱私權政策/)
    assert.match(privacy.text, /Privacy Policy/)
    assert.doesNotMatch(privacy.text, /<script/i)
    assert.equal((await call('/privacy', 'HEAD')).text, '')
  }
})

test('Google login binds S256 and a secure browser cookie, and only returns an opaque public profile', async (t) => {
  const { call, login, provider } = await fixture(t)
  assert.deepEqual((await call('/auth/status')).json(), { enabled: true, user: null })
  const { cookie, code } = await login()
  assert.equal(code, 'done')
  const status = await call('/auth/status', 'GET', { cookie })
  assert.deepEqual(status.json(), { enabled: true, ...identity(user) })
  assert.equal(provider.calls, 1)
  assert.equal(provider.keys, 1)
  assert.doesNotMatch(status.text, /provider-private|@|mock-.*secret|unused-access|session|token/)
  assert.equal(status.headers['cache-control'], 'no-store')
  assert.deepEqual((await call('/auth/status', 'GET', { cookie, origin: pages })).json(), {
    enabled: true,
    user: null,
  })
  assert.equal((await call('/api/profile', 'GET', { cookie, authorization: 'Bearer invalid' })).status, 401)
})

test('login only returns to exact game entry URLs and throttles repeated starts', async (t) => {
  const { call } = await fixture(t)
  for (const value of [
    'https://other.test/',
    origin + '.x.test/',
    projectSite + '../',
    projectSite + 'bad',
    projectSite + '?redirect=a',
    'https://www.stmharry.io/',
    '//bad.test',
    origin + '/#token',
  ]) {
    assert.equal((await call('/auth/google?return=' + encodeURIComponent(value))).status, 400)
  }
  assert.equal((await call('/auth/google?return=a&return=b')).status, 400)
  assert.equal((await call('/auth/google?standalone=1')).status, 302)
  assert.equal((await call('/auth/google')).status, 429)
})

test('a missing, mismatched, used or expired state and binder do not exchange a Google code', async (t) => {
  const { call, begin, provider, advance } = await fixture(t)
  const a = await begin()
  assert.equal((await call(a.path + 'first')).status, 400)
  assert.equal((await call(a.path + 'again', 'GET', { cookie: a.cookie })).status, 400)
  const b = await begin()
  assert.equal((await call(b.path + 'mismatch', 'GET', { cookie: a.cookie })).status, 400)
  assert.equal((await call('/auth/google/callback?code=hello', 'GET', { cookie: a.cookie })).status, 400)
  const c = await begin()
  advance(600_000)
  assert.equal((await call(c.path + 'late', 'GET', { cookie: c.cookie })).status, 400)
  assert.equal(provider.calls, 0)
})

test('wrong Google signature, issuer, audience, authorized party, expiry, subject or nonce never issue a session', async (t) => {
  const { call, begin, provider } = await fixture(t)
  for (const [code, claims] of [
    ['reject', {}],
    ['bad-signature', {}],
    ['ok', { iss: 'invalid' }],
    ['ok', { aud: 'other' }],
    ['ok', { aud: [client] }],
    ['ok', { azp: 'other' }],
    ['ok', { exp: 0 }],
    ['ok', { sub: '' }],
    ['ok', { nonce: 'other' }],
  ] as const) {
    const { cookie, path } = await begin()
    provider.claims = claims
    const reply = await call(path + code, 'GET', { cookie })
    assert.equal(reply.headers.location, origin + '/#auth=failed')
    assert.equal(reply.cookies.length, 1)
    assert.equal((await call(path + code, 'GET', { cookie })).status, 400)
  }
  assert.equal(provider.keys, 1)
})

test('Pages and standalone grants exchange exactly once with the right origin and independent tab proof', async (t) => {
  const { call, login, advance } = await fixture(t)
  const grant = (code: string, from: string, verifier = proof) =>
    call('/auth/exchange', 'POST', { origin: from }, { code, verifier })
  const start = { return: projectSite, challenge }
  for (const [source, input] of [
    [pages, start],
    [origin, { standalone: '1', challenge }],
  ] as const) {
    const { code } = await login(input)
    assert.match(code, /^[\w-]{43}$/)
    const [a, b] = await Promise.all([grant(code, source), grant(code, source)])
    assert.deepEqual([a.status, b.status].sort(), [200, 403])
    const accepted = a.status === 200 ? a : b
    assert.match(accepted.cookies[0], /Max-Age=2592000; HttpOnly; Secure; SameSite=Lax/)
    const { token } = accepted.json()
    assert.deepEqual(accepted.json(), { token, ...identity(user) })
    assert.equal(accepted.headers['access-control-allow-origin'], source)
    assert.equal(accepted.headers['cache-control'], 'no-store')
    const headers = { authorization: 'Bearer ' + token, origin: source }
    assert.deepEqual((await call('/auth/status', 'GET', headers)).json(), {
      enabled: true,
      ...identity(user),
    })
    assert.equal((await call('/auth/logout', 'POST', headers)).status, 200)
    assert.equal((await call('/api/profile', 'GET', headers)).status, 401)
  }
  assert.equal((await grant((await login(start)).code, origin)).status, 403)
  assert.equal((await grant((await login({ return: projectSite })).code, pages)).status, 403)
  assert.equal((await grant((await login(start)).code, pages, 'z'.repeat(43))).status, 403)
  const delayed = await login(start)
  advance(60_000)
  assert.equal((await grant(delayed.code, pages)).status, 403)
})

test('only allowed origins get CORS and cross-site requests cannot read or mutate another session', async (t) => {
  const { call, login } = await fixture(t)
  const { cookie } = await login()
  for (const bad of ['null', 'https://www.stmharry.io:8080', 'http://' + hostname, origin + '.test']) {
    for (const [path, method] of [
      ['/auth/status', 'GET'],
      ['/api/profile', 'GET'],
      ['/api/profile', 'PUT'],
      [checkName('Mint'), 'GET'],
      [namePath, 'POST'],
      ['/auth/logout', 'POST'],
      ['/auth/exchange', 'POST'],
      ['/auth/room', 'POST'],
    ]) {
      const denied = await call(path, method, { origin: bad, cookie })
      assert.equal(denied.status, 403)
      assert.equal(denied.headers['access-control-allow-origin'], undefined)
    }
  }
  const preflight = await call('/api/profile', 'OPTIONS', {
    origin: pages,
    'access-control-request-method': 'PUT',
  })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers['access-control-allow-origin'], pages)
  assert.match(preflight.headers['access-control-allow-headers']!, /Authorization/)
  assert.match(preflight.headers['access-control-allow-headers']!, /X-Milky-Account/)
  assert.equal((await call('/auth/logout', 'POST', { cookie })).status, 403)
  assert.equal((await call('/auth/room', 'POST', { cookie })).status, 403)
  assert.equal((await call('/auth/exchange', 'POST')).status, 403)
  assert.equal((await call('/api/profile', 'PUT', { cookie })).status, 403)
  assert.equal((await call('/api/profile', 'PUT', { origin })).status, 401)
  assert.equal((await call('/api/profile', 'GET', { origin: pages, cookie })).status, 401)
  assert.equal(
    (await call('/api/profile', 'GET', { origin: pages, cookie, 'x-milky-account': user.id })).status,
    200,
  )
  assert.equal((await call('/api/profile', 'GET', { cookie, 'x-milky-account': 'bad' })).status, 401)
  assert.equal(
    (await call('/auth/logout', 'POST', { cookie, origin, 'x-milky-account': 'stale' })).status,
    401,
  )
  for (const path of ['/auth/logout', '/auth/room'])
    assert.equal((await call(path, 'POST', { cookie, origin }, 'unexpected')).status, 413)
  assert.equal((await call('/auth/status', 'GET', { cookie })).json().user.id, user.id)
  const logout = await call('/auth/logout', 'POST', { cookie, origin })
  assert.match(logout.cookies[0], /Max-Age=0; HttpOnly; Secure; SameSite=Lax/)
  assert.equal((await call('/api/profile', 'GET', { cookie })).status, 401)
})

test('handle requests enforce origin, account binding, query shape and JSON limits', async (t) => {
  const { call, login } = await fixture(t)
  const { cookie } = await login()
  const headers = { cookie, origin }
  const data = { name: 'Mint' }
  const query = checkName(data.name)
  const post = (headers: Headers) => call(namePath, 'POST', headers, data)
  const deniedHeaders: Headers[] = [
    { origin },
    { cookie, origin: pages },
    { ...headers, 'x-milky-account': other.id },
    { ...headers, authorization: 'Bearer invalid' },
  ]
  for (const denied of deniedHeaders) {
    assert.equal((await call(query, 'GET', denied)).status, 401)
    assert.equal((await post(denied)).status, 401)
  }
  assert.equal((await post({ cookie })).status, 403)
  assert.equal((await call(namePath, 'PUT', headers, data)).status, 405)
  for (const path of [namePath, namePath + '?name=Mint', query + '&value=Tea', query + '&extra=1'])
    assert.equal((await call(path, 'GET', headers)).status, 400, path)
  assert.equal((await call(query, 'POST', headers, data)).status, 400)
  assert.equal((await call('/api/profile?value=Mint', 'GET', headers)).status, 400)
  assert.equal((await post({ ...headers, 'content-type': 'text/plain' })).status, 415)
  assert.equal((await call(namePath, 'POST', headers, { name: 'a'.repeat(1025) })).status, 413)
  const preflight = await call(namePath, 'OPTIONS', {
    origin: pages,
    'access-control-request-method': 'POST',
  })
  assert.equal(preflight.status, 204)
  assert.match(preflight.headers['access-control-allow-headers']!, /X-Milky-Account/)
  const bound = { cookie, origin: pages, 'x-milky-account': user.id }
  const available = await call(query, 'GET', bound)
  assert.equal(available.headers['access-control-allow-origin'], pages)
  assert.equal(available.headers['cache-control'], 'no-store')
  assert.deepEqual(available.json(), { valid: true, available: true })
  assert.deepEqual((await post(bound)).json(), { handle: 'Mint' })
})

test('handle checks and claims agree on visible length, whitespace and unsafe characters', async (t) => {
  const { call, login } = await fixture(t)
  const headers = { cookie: (await login()).cookie, origin }
  const post = (body: unknown) => call(namePath, 'POST', headers, body)
  for (const body of [{}, { name: 7 }, { name: 'Mint', id: other.id }])
    assert.equal((await post(body)).status, 400)
  const longest = '🐸'.repeat(14)
  for (const name of ['   ', longest + 'a', 'a@b', 'a\u0000b', 'a\u202eb']) {
    const check = await call(checkName(name), 'GET', headers)
    assert.equal(check.status, 200)
    assert.deepEqual(check.json(), { valid: false, available: false, reason: 'invalid' })
    const claim = await post({ name })
    assert.equal(claim.status, 400)
    assert.deepEqual(claim.json(), { ok: false, error: 'invalid' })
  }
  for (const handle of ['A', longest]) {
    const name = '  ' + handle + '  '
    assert.deepEqual((await call(checkName(name), 'GET', headers)).json(), { valid: true, available: true })
    const claim = await post({ name })
    assert.equal(claim.status, 200)
    assert.deepEqual(claim.json(), { handle })
  }
})

test('two accounts racing for one handle get one owner, who can change case and release it', async (t) => {
  const { call, login } = await fixture(t)
  const players = [
    { cookie: (await login()).cookie, origin },
    { cookie: (await login({}, 'second')).cookie, origin },
  ]
  const claim = (headers: Headers, name: string) => call(namePath, 'POST', headers, { name })
  const check = async (headers: Headers, name: string) => (await call(checkName(name), 'GET', headers)).json()
  const status = async (headers: Headers) => (await call('/auth/status', 'GET', headers)).json()
  assert.deepEqual(await status(players[1]), { enabled: true, ...identity(other) })
  const replies = await Promise.all([claim(players[0], 'Mint'), claim(players[1], 'mint')])
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409])
  const winner = replies[0].status === 200 ? 0 : 1
  const owner = players[winner]
  const rival = players[1 - winner]
  assert.deepEqual(replies[winner].json(), { handle: winner === 0 ? 'Mint' : 'mint' })
  assert.deepEqual(replies[1 - winner].json(), { ok: false, error: 'taken' })
  const available = { valid: true, available: true }
  assert.deepEqual(await check(owner, 'MINT'), available)
  assert.deepEqual(await check(rival, ' ＭＩＮＴ '), { valid: true, available: false, reason: 'taken' })
  const collision = await claim(rival, 'ＭＩＮＴ')
  assert.equal(collision.status, 409)
  assert.deepEqual(collision.json(), { ok: false, error: 'taken' })
  assert.deepEqual(await status(rival), { enabled: true, ...identity(winner === 0 ? other : user) })
  assert.deepEqual((await claim(owner, 'MINT')).json(), { handle: 'MINT' })
  assert.deepEqual(await status(owner), { enabled: true, ...identity(winner === 0 ? user : other, 'MINT') })
  assert.deepEqual((await claim(owner, 'Basil')).json(), { handle: 'Basil' })
  assert.deepEqual(await check(rival, 'Mint'), available)
  assert.deepEqual((await claim(rival, 'Mint')).json(), { handle: 'Mint' })
})

test('existing cookies and pending exchanges resolve the latest handle without exposing provider names', async (t) => {
  const { call, login } = await fixture(t)
  const { cookie } = await login()
  const { code } = await login({ return: projectSite, challenge })
  const claim = await call(namePath, 'POST', { cookie, origin }, { name: 'Mint' })
  assert.deepEqual(claim.json(), { handle: 'Mint' })
  const exchange = await call('/auth/exchange', 'POST', { origin: pages }, { code, verifier: proof })
  const { token } = exchange.json()
  assert.deepEqual(exchange.json(), { token, ...identity(user, 'Mint') })
  const bearer = { authorization: 'Bearer ' + token, origin: pages }
  const rename = await call(namePath, 'POST', bearer, { name: 'Basil' })
  assert.deepEqual(rename.json(), { handle: 'Basil' })
  const sessions: Headers[] = [{ cookie, origin }, bearer, { cookie: (await login()).cookie, origin }]
  for (const headers of sessions) {
    const status = await call('/auth/status', 'GET', headers)
    assert.deepEqual(status.json(), { enabled: true, ...identity(user, 'Basil') })
    checkProfile(await call('/api/profile', 'GET', headers), 'Basil')
  }
  const stale = { cookie, origin: pages, 'x-milky-account': other.id }
  assert.deepEqual((await call('/auth/status', 'GET', stale)).json(), { enabled: true, user: null })
})

test('handle availability and changes throttle bursts and recover', async (t) => {
  let now = performance.now()
  t.mock.method(performance, 'now', () => now)
  const { call, login } = await fixture(t)
  const headers = { origin, cookie: (await login()).cookie }
  for (const send of [
    () => call(checkName('Mint'), 'GET', headers),
    () => call(namePath, 'POST', headers, { name: 'Mint' }),
  ]) {
    assert.equal((await send()).status, 200)
    let status = 200
    for (let n = 0; n < 60 && status === 200; n++) status = (await send()).status
    assert.equal(status, 429)
    now += 120_000
    assert.equal((await send()).status, 200)
  }
})

test('authenticated Profile writes are capped, schema checked, atomic, revisioned and rate limited', async (t) => {
  const { dir, call, login } = await fixture(t)
  const { cookie } = await login()
  const headers = { cookie, origin }
  const read = async () => checkProfile(await call('/api/profile', 'GET', headers), null)
  const write = (data: unknown) => call('/api/profile', 'PUT', headers, data)
  assert.deepEqual(await read(), { ...identity(user), profile: null, revision: 0, updatedAt: 0 })
  const guest = new Profile({ getItem: () => null, setItem() {} })
  const base = fixtureSave()
  assert(guest.restore(JSON.stringify(base)))
  assert(guest.equip('frog', { skin: 'gold', head: 'crown', face: 'shades', back: 'chain' }))
  const profile = guest.save
  const data = { profile, baseRevision: 0 }
  for (const invalid of [
    {},
    { ...data, email },
    { ...data, baseRevision: '0' },
    { ...data, profile: { ...profile, junk: true } },
    { ...data, profile: { ...profile, owned: ['classic'] } },
    { ...data, profile: { ...profile, heroes: { frog: { ...profile.heroes.frog, head: 'shades' } } } },
    { ...data, profile: { ...profile, history: [{}] } },
    Buffer.from([0x80]),
  ]) {
    assert.equal((await write(invalid)).status, 400)
  }
  assert.equal((await write('奶'.repeat(Math.ceil(MAX_BYTES / 3)))).status, 413)
  assert.equal(
    (await call('/api/profile', 'PUT', { ...headers, 'content-type': 'text/plain' }, data)).status,
    415,
  )
  assert.equal((await read()).revision, 0)
  const [a, b] = await Promise.all([write(data), write({ ...data, profile: { ...profile, coins: 555 } })])
  assert.deepEqual([a.status, b.status].sort(), [200, 409])
  const latest = await read()
  for (const reply of [a, b])
    assert.deepEqual(reply.json(), reply.status === 200 ? { ...latest, welcomeCoins: 300 } : latest)
  assert.equal(latest.revision, 1)
  assert(latest.updatedAt > 0)
  assert.equal(latest.profile.heroes.frog.back, undefined)
  assert.deepEqual(latest.profile.owned, ['classic'])
  assert.equal(latest.profile.coins, 480)
  assert.equal(latest.welcomeGranted, true)
  assert.equal(latest.ranked.stars, 0)
  const file = join(dir, user.id + '.json')
  if (process.platform !== 'win32') {
    assert.equal((await stat(dir)).mode & 0o777, 0o700)
    assert.equal((await stat(file)).mode & 0o777, 0o600)
  }
  assert.doesNotMatch(await readFile(file, 'utf8'), /@|Mica|provider-private|token|secret/)
  for (const asset of ['/' + user.id + '.json', '/sessions/sessions.bin'])
    assert.equal((await call(asset)).status, 404)
  const valid = await write({ profile, baseRevision: 1 })
  assert.equal(checkProfile(valid, null).revision, 2)
  let limited = false
  for (let n = 0; n < 25; n++) {
    if ((await write(data)).status === 429) {
      limited = true
      break
    }
  }
  assert(limited)
  assert.equal((await read()).revision, 2)
})

test('real room sockets attribute cookie and single-use ticket players without exposing provider identity', async (t) => {
  const { call, login, history, port, advance } = await fixture(t)
  const host = await login()
  const pagesLogin = await login({ return: projectSite, challenge })
  const exchange = await call(
    '/auth/exchange',
    'POST',
    { origin: pages },
    { code: pagesLogin.code, verifier: proof },
  )
  const token = exchange.json().token
  const headers = { origin: pages, authorization: 'Bearer ' + token }
  const issue = async () => (await call('/auth/room', 'POST', headers)).json().ticket
  const claim = (name: string) => call(namePath, 'POST', headers, { name })
  assert.equal((await claim('Blue Fern')).status, 200)
  const ticket = await issue()
  assert.match(ticket, /^[\w-]{43}$/)
  const dial = (cookie?: string, key?: string) =>
    new WebSocket('ws://127.0.0.1:' + port + '/ws', key ? ['milky', 'mh.' + key] : [], {
      origin: key ? pages : origin,
      headers: { host: hostname, ...(cookie && { cookie }) },
    })
  const packets: string[] = []
  for (const [cookie, key] of [
    [host.cookie, undefined],
    [undefined, ticket],
    [undefined, undefined],
  ]) {
    let latestName: string | undefined
    let lastType: Packet['type']
    const ws = dial(cookie, key)
    ws.on('message', (bytes: Buffer, isBinary) => {
      packets.push(bytes.toString())
      const reply = decodeReply(isBinary ? bytes : bytes.toString())
      lastType = reply.type
      if (isBinary) packets.push(JSON.stringify(reply))
      if (reply.type === 'room') latestName = reply.room.members[0].name
    })
    await once(ws, 'open')
    if (key) assert.equal(ws.protocol, 'milky')
    const next = (type: string) =>
      new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('no ' + type)), 3000)
        const onMessage = () => {
          if (lastType !== type) return
          clearTimeout(timer)
          ws.off('message', onMessage)
          resolve()
        }
        ws.on('message', onMessage)
      })
    const ready = next('room')
    ws.send(
      encodeCommand({
        type: 'create',
        mode: 'duel',
        pick: {
          name: key ? 'New name' : 'Same',
          hero: 'frog',
          team: 0,
          lane: 'mid',
          spell: 'flash',
        },
      }),
    )
    await ready
    assert.equal(latestName, cookie ? 'Blue Fern' : key ? 'Green Fern' : 'Same')
    if (cookie) {
      const changed = next('room')
      assert.equal((await claim('Green Fern')).status, 200)
      await changed
      assert.equal(latestName, 'Green Fern')
      const picked = next('room')
      ws.send(
        encodeCommand({
          type: 'pick',
          pick: { name: 'stale', hero: 'frog', team: 0, lane: 'mid', spell: 'flash' },
        }),
      )
      await picked
      assert.equal(latestName, 'Green Fern')
    }
    const game = next('frame')
    ws.send(encodeCommand({ type: 'start' }))
    await game
    const count = history.matches.length
    for (let n = 0; n < 100 && history.matches.length === count; n++)
      await new Promise((r) => setTimeout(r, 10))
    ws.close()
    assert.equal(history.matches.length, count + 1)
  }
  assert.deepEqual(
    history.matches.map((g) => g.players.find((p) => p.human)?.accountId),
    [undefined, user.id, user.id],
  )
  assert.deepEqual(
    history.matches.map((g) => g.players.find((p) => p.human)?.name),
    ['Same', 'Green Fern', 'Green Fern'],
  )
  const previous = await call('/history?id=' + history.matches[1].id)
  assert(previous.text.includes('Green Fern'))
  assert.equal((await claim('Frost Fern')).status, 200)
  const board = await call('/leaderboard')
  assert(board.text.includes('Frost Fern'))
  assert(!board.text.includes('Green Fern'))
  assert.equal(
    board.json().players.find((p: AccountUser & { accountId: string }) => p.accountId === user.id)?.games,
    2,
  )
  const report = await call('/history?id=' + history.matches[1].id)
  assert.equal(report.json().players.find((p: { human: boolean }) => p.human).accountId, user.id)
  assert(report.text.includes('Frost Fern'))
  assert(!report.text.includes('Green Fern'))
  assert(!packets.join('').includes('New name'))
  assert(!packets.join('').includes('stale'))
  for (const text of [packets.join(''), board.text, report.text]) {
    for (const secret of [token, ticket, subject, email, picture, 'Mica Moon', 'unused-access'])
      assert(!text.includes(secret))
  }
  assert(!packets.join('').includes(user.id))
  const denied = async (value: string) => {
    const socket = dial(undefined, value)
    await assert.rejects(once(socket, 'open'), /403/)
  }
  await denied(ticket)
  const expired = await issue()
  advance(20_000)
  await denied(expired)
  const revoked = await issue()
  await call('/auth/logout', 'POST', headers)
  await denied(revoked)
})

test('cloud wallet accepts one legacy inventory, prices looks and limits offline credits over HTTP', async (t) => {
  const { call, login, advance } = await fixture(t)
  const { cookie } = await login()
  const headers = { origin, cookie }
  const post = (path: string, data: object) => call(path, 'POST', headers, data)
  const handle = 'Willow'
  const legacy = { profile: { ...fixtureSave(), coins: 900000 }, baseRevision: 0 }
  const migrate = '/api/profile/migrate'
  const unlock = '/api/wardrobe/unlock'
  const reward = '/api/rewards/claim'
  for (const route of [migrate, unlock, reward])
    assert.equal((await call(route, 'POST', { origin }, legacy)).status, 401)
  assert.equal((await post(migrate, { ...legacy, ranked: { stars: 75 } })).status, 400)
  const first = await post(migrate, legacy)
  assert.equal(first.status, 200)
  const created = checkProfile(first, null, { welcomeCoins: 300 })
  assert.equal(created.profile.coins, 480)
  assert.equal(created.welcomeGranted, true)
  assert.deepEqual(created.profile.owned, legacy.profile.owned)
  // The first profile exchange imports progress before naming opens.
  assert.deepEqual((await post(namePath, { name: handle })).json(), { handle })
  const repeated = await post(migrate, legacy)
  assert.equal(repeated.status, 409)
  checkProfile(repeated, handle)

  const request = { hero: 'frog', look: { skin: 'mint' }, baseRevision: 2 }
  assert.equal((await post(unlock, { ...request, cost: 0 })).status, 400)
  const replies = await Promise.all([post(unlock, request), post(unlock, request)])
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409])
  const balance = 480 - prices.mint
  for (const reply of replies) {
    const snapshot = checkProfile(reply, handle)
    assert.equal(snapshot.profile.coins, balance)
    assert.equal(snapshot.profile.heroes.frog.skin, 'mint')
  }
  const profile = { ...legacy.profile, owned: ['classic', 'sky'], coins: 1000000 }
  const saved = await call('/api/profile', 'PUT', headers, { profile, baseRevision: 3 })
  assert.equal(saved.status, 200)
  const updated = checkProfile(saved, handle)
  assert.equal(updated.profile.coins, balance)
  assert.deepEqual(updated.profile.owned, [...legacy.profile.owned, 'mint'])
  const claim = { id: randomUUID(), at: Date.now(), seconds: 150, hero: 'frog', mode: 'duel', won: true }
  assert.equal((await post(reward, { ...claim, amount: 9999 })).status, 400)
  assert.equal((await post(reward, { ...claim, seconds: 0 })).status, 400)
  const wins = await Promise.all([post(reward, claim), post(reward, claim)])
  assert.equal(wins.filter((reply) => Object.hasOwn(reply.json(), 'rewardCoins')).length, 1)
  for (const reply of wins) {
    assert.equal(reply.status, 200)
    const snapshot = checkProfile(reply, handle, reply.json().rewardCoins ? { rewardCoins: 100 } : {})
    assert.equal(snapshot.profile.coins, balance + 100)
    assert.equal(snapshot.revision, 5)
  }
  const loss = { ...claim, id: randomUUID(), won: false }
  assert.equal((await post(reward, loss)).status, 429)
  advance(46_000)
  const credited = await post(reward, loss)
  assert.equal(checkProfile(credited, handle, { rewardCoins: 50 }).profile.coins, balance + 150)
  const latest = checkProfile(await call('/api/profile', 'GET', headers), handle)
  assert.deepEqual(checkProfile(await post(reward, loss), handle), latest)
  assert.deepEqual((await call('/api/ranked/leaderboard')).json(), { season: 1, top: [] })
})

async function connect(t: TestContext, port: number, cookie: string) {
  const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws', {
    origin,
    headers: { host: hostname, cookie },
  })
  t.after(() => ws.terminate())
  const received: Packet[] = []
  ws.on('message', (bytes: Buffer, isBinary) => received.push(decodeReply(isBinary ? bytes : bytes.toString())))
  await once(ws, 'open')
  async function next<T extends Packet['type']>(
    type: T,
    accept?: (packet: Extract<Packet, { type: T }>) => boolean,
  ): Promise<Extract<Packet, { type: T }>> {
    for (let i = 0; i < 300; i++) {
      while (received.length) {
        const msg = received.shift()!
        if (msg.type === type) {
          const packet = msg as Extract<Packet, { type: T }>
          if (!accept || accept(packet)) return packet
        }
        if (msg.type === 'error') assert.fail(msg.code)
        if (msg.type === 'queue:error') assert.fail(msg.reason)
      }
      await new Promise((r) => setTimeout(r, 10))
    }
    assert.fail('Expected ' + type)
  }
  const room = async (accept: (r: Extract<Packet, { type: 'room' }>['room']) => boolean) =>
    (await next('room', (packet) => accept(packet.room))).room
  return { next, room, send: (message: Command) => ws.send(encodeCommand(message)), ws }
}

test('authenticated ranked socket recovers the draft and settles once on the private season ladder', async (t) => {
  // Advance only the queue grace period. The host still serves real sockets
  // and timers, verifies a mock Google grant and persists to isolated storage.
  let skew = 0
  const clock = performance.now.bind(performance)
  t.mock.method(performance, 'now', () => clock() + skew)
  const { call, login, port, history, clock: now, advance } = await fixture(t)
  // Start on a UTC day with a one-game mission. Keep this independent of CI's date.
  while (!dailyMissions(Math.floor(now() / 86_400_000)).some((g) => g.id === 'play')) advance(86_400_000)
  const { cookie } = await login()
  const read = async (path: string) => (await call(path, 'GET', { cookie, origin })).json()
  const profile = '/api/profile'
  const board = '/api/ranked/leaderboard'
  const status = '/api/ranked/status'
  const original = { ...fixtureSave(), stars: 14 }
  assert.equal(
    (await call(profile, 'PUT', { cookie, origin }, { profile: original, baseRevision: 0 })).status,
    200,
  )
  const pick = { team: 0, lane: 'clash', name: 'Thyme', spell: 'flash', hero: 'frog' } as const
  const rename = (name: string) => call(namePath, 'POST', { cookie, origin }, { name })
  assert.equal((await rename('Winter')).status, 200)
  const first = await connect(t, port, cookie)
  first.send({
    type: 'queue:join',
    mode: 'ranked',
    primary: 'clash',
    secondary: 'mid',
    allowBots: true,
    pick,
  })
  assert.equal((await first.next('queue:status')).count, 1)
  assert.equal((await read(status)).queues.ranked, 1)
  skew += 15_050
  // A stale reply is ignored and wakes the monotonic room timer.
  first.send({ type: 'queue:ready', accept: false, matchId: randomUUID() })
  const { matchId, total } = await first.next('queue:found')
  assert.equal(total, 1)
  first.send({ type: 'queue:ready', matchId, accept: true })
  const { room, key } = await first.next('room')
  assert.equal(room.matchId, matchId)
  assert.equal(room.queue, 'ranked')
  assert.equal(room.members[0].name, 'Winter')
  assert.equal((await rename('Summer')).status, 200)
  assert.equal((await first.next('room')).room.members[0].name, 'Summer')
  assert.equal(room.draft?.stage, 'ban')
  first.ws.close()
  await once(first.ws, 'close')
  assert.equal((await read(status)).activeMatchCode, room.code)
  assert.deepEqual((await call(status)).json(), { queues: { aram: 0, ranked: 0 } })
  const second = await connect(t, port, cookie)
  second.send({ type: 'queue:resume' })
  const resumed = await second.next('room')
  assert.equal(resumed.room.matchId, matchId)
  assert.equal(resumed.key, key)
  assert.equal(resumed.room.members[0].name, 'Summer')
  second.send({ type: 'draft', turn: 0, hero: 'dog' })
  assert.equal((await second.next('room')).room.draft?.turn, 2)
  second.send({ type: 'draft', turn: 2, hero: 'frog', pick })
  const kickoff = (await second.next('room')).room
  assert.equal(kickoff.phase, 'match')
  assert.equal(kickoff.resultKey, matchId)
  assert.equal(kickoff.members[0].mastery, 1)
  assert.doesNotMatch(JSON.stringify(kickoff), /lastMastery|career|firstWin|claimed/)
  second.send({ type: 'loaded', round: 1 })
  await second.next('frame')
  let snapshot = await read(profile)
  for (let i = 0; i < 60 && !snapshot.lastRanked; i++) {
    await new Promise((r) => setTimeout(r, 30))
    snapshot = await read(profile)
  }
  assert.equal(snapshot.lastRanked?.id, matchId)
  assert.equal(snapshot.profile.stars, 14)
  assert.equal(snapshot.profile.coins, 580 + FIRST_WIN_COINS)
  assert.equal(snapshot.career.daily.firstWin, true)
  assert.equal(snapshot.lastMastery.id, matchId)
  assert.equal(snapshot.lastMastery.hero, 'frog')
  assert.equal(snapshot.lastMastery.firstWin, FIRST_WIN_COINS)
  assert.ok([60, 80].includes(snapshot.career.mastery.frog))
  assert.equal(snapshot.career.mastery.frog, snapshot.lastMastery.after)
  assert.equal(snapshot.ranked.stars, 1)
  assert.equal(snapshot.ranked.wins, 1)
  const day = snapshot.career.daily.day
  const play = dailyMissions(day).find((m) => m.id === 'play')!
  const daily = '/api/rewards/daily'
  const request = { day, id: play.id }
  const claim = (body: unknown) => call(daily, 'POST', { origin, cookie }, body)
  assert.equal((await call(daily, 'POST', { origin }, request)).status, 401)
  assert.equal((await call(daily, 'POST', { origin: 'https://untrusted.test', cookie }, request)).status, 403)
  for (const bad of [{ ...request, coins: 5000 }, { ...request, now: 0 }, { day, id: 'bogus' }, { day: 1.5, id: 'play' }])
    assert.equal((await claim(bad)).status, 400)
  assert.equal((await claim({ ...request, day: day - 1 })).json().revision, snapshot.revision)
  const replies = await Promise.all([claim(request), claim(request)])
  assert.equal(replies.filter((r) => r.json().rewardCoins === play.coins).length, 1)
  const saved = await read(profile)
  assert.equal(saved.revision, snapshot.revision + 1)
  assert.equal(saved.profile.coins, snapshot.profile.coins + play.coins)
  assert.deepEqual(saved.career.daily.claimed, [play.id])
  assert.deepEqual(saved.ranked, snapshot.ranked)
  assert.deepEqual((await claim(request)).json(), saved)
  advance(86_400_000)
  const tomorrow = (await claim(request)).json()
  assert.equal(tomorrow.profile.coins, saved.profile.coins)
  assert.deepEqual(tomorrow.career.daily, { day: day + 1, firstWin: false, progress: {}, claimed: [] })
  assert.deepEqual(tomorrow.career.mastery, saved.career.mastery)
  assert.equal(snapshot.ranked.activeMatchCode, undefined)
  assert.equal((await read(status)).activeMatchCode, undefined)
  assert.deepEqual(history.matches, [])
  const ladder = await read(board)
  assert.equal(ladder.me.position, 1)
  assert.equal(ladder.me.name, 'Summer')
  assert.deepEqual(ladder.top, [ladder.me])
  const visible = await call(board)
  assert.equal(visible.json().me, undefined)
  assert.deepEqual(visible.json().top, ladder.top)
  for (const value of [email, subject, picture, user.id, user.name, cookie, matchId, 'activeMatchCode'])
    assert(!visible.text.includes(value))
})

const socialPath = '/api/account/social'
const pick = { team: 0, lane: 'clash', name: 'local', spell: 'flash', hero: 'frog' } as const

async function socialFixture(t: TestContext, named = true) {
  const host = await fixture(t)
  const { call, login, port } = host
  const a = { cookie: (await login()).cookie, origin, 'x-milky-account': user.id }
  const b = { cookie: (await login({}, 'second')).cookie, origin, 'x-milky-account': other.id }
  async function namePlayers() {
    for (const [headers, name] of [[a, 'Ivy'], [b, 'Snow']] as const)
      assert.equal((await call(namePath, 'POST', headers, { name })).status, 200)
  }
  if (named) await namePlayers()
  async function social(headers: Headers, action?: SocialAction) {
    const reply = await call(socialPath, action ? 'POST' : 'GET', headers, action)
    assert.equal(reply.status, 200, reply.text)
    assert.equal(reply.headers['cache-control'], 'no-store')
    const secrets = [
      user.id, other.id, subject, otherSubject, email, 'other@example.test', picture,
      user.name, other.name, a.cookie, b.cookie,
    ]
    for (const secret of secrets) assert(!reply.text.includes(secret))
    assert.doesNotMatch(reply.text, /accountId|rewardCoins|firstLight|silverMist|seasonGlory|pondSovereign/)
    const data: SocialReply = reply.json()
    assert.ok(data.ok, reply.text)
    return data
  }
  async function fails(headers: Headers, action: unknown, error: SocialError, status = 200) {
    const reply = await call(socialPath, 'POST', headers, action)
    assert.equal(reply.status, status, reply.text)
    assert.deepEqual(reply.json(), { ok: false, error })
  }
  async function befriend() {
    await social(a, { kind: 'request', name: 'Snow' })
    await social(b, { kind: 'accept', name: 'Ivy' })
  }
  const state = async (headers: Headers) => (await social(headers)).state
  const player = (cookie: string) => connect(t, port, cookie)
  return { ...host, a, b, namePlayers, social, state, fails, befriend, player }
}

test('private creation and joining require a claimed account handle even on an older client', async (t) => {
  const { a, b, call, player } = await socialFixture(t, false)
  const host = await player(a.cookie)
  const ally = await player(b.cookie)
  const create = { type: 'create', mode: 'duel', pick } as const
  host.send(create)
  assert.equal((await host.next('error')).code, 'invalid')
  assert.equal((await call(namePath, 'POST', a, { name: 'Ivy' })).status, 200)
  host.send(create)
  const room = await host.room(() => true)
  assert.equal(room.members[0].name, 'Ivy')
  const join = { type: 'join', code: room.code, pick: { ...pick, hero: 'fish' } } as const
  ally.send(join)
  assert.equal((await ally.next('error')).code, 'invalid')
  assert.equal((await call(namePath, 'POST', b, { name: 'Snow' })).status, 200)
  ally.send(join)
  const joined = await ally.room((r) => r.members.length === 2)
  assert.deepEqual(joined.members.map((m) => m.name).sort(), ['Ivy', 'Snow'])
})

test('settled teammates request once by seat, then accept, rename and remove a mutual friend', async (t) => {
  const { call, a, b, player, social, state } = await socialFixture(t)
  const path = '/api/account/friends'
  const post = (data: object) => call(path, 'POST', a, data)
  assert.equal((await call(path, 'GET', { cookie: a.cookie })).status, 401)
  assert.equal((await call(path, 'GET', { ...a, 'x-milky-account': other.id })).status, 401)
  assert.equal((await post({ add: other.id })).status, 400)
  assert.equal((await post({ match: randomUUID(), seat: '1' })).status, 400)
  assert.deepEqual((await post({ match: randomUUID(), seat: 1 })).json(), { ok: false })

  const host = await player(a.cookie)
  const ally = await player(b.cookie)
  host.send({ type: 'create', mode: 'classic', pick })
  const lobby = await host.room(() => true)
  assert.equal(lobby.resultKey, undefined)
  ally.send({ type: 'join', code: lobby.code, pick: { ...pick, hero: 'fish', lane: 'mid' } })
  await ally.room((r) => r.members.length === 2)
  ally.send({ type: 'ready', ready: true })
  await host.room((r) => r.members[1]?.ready)
  host.send({ type: 'start' })
  const { resultKey: match } = await host.room((r) => r.phase === 'match')
  assert.ok(match)
  const end = await ally.room((r) => r.phase === 'finished')
  assert.equal(end.resultKey, match)
  assert.equal(JSON.stringify(end).includes(user.id), false)
  const list = await post({ match })
  assert.equal(list.status, 200)
  const [{ seat, name }] = list.json().players
  assert.equal(name, 'Snow')
  assert.deepEqual(list.json(), { players: [{ seat, name }] })
  assert.deepEqual((await post({ match, seat: 9999 })).json(), { ok: false })
  for (let i = 0; i < 2; i++) assert.deepEqual((await post({ match, seat })).json(), { ok: true })
  assert.deepEqual((await post({ match })).json(), { players: [] })
  assert.deepEqual((await state(a)).outgoing, ['Snow'])
  assert.deepEqual((await state(b)).incoming, ['Ivy'])
  for (const headers of [a, b]) assert.deepEqual((await call(path, 'GET', headers)).json(), { names: [] })
  await social(b, { kind: 'accept', name: 'Ivy' })
  assert.deepEqual((await call(path, 'GET', b)).json(), { names: ['Ivy'] })
  assert.deepEqual((await call(path, 'GET', a)).json(), { names: ['Snow'] })
  // The first-match reward exists privately but is never offered to a gift sender.
  assert.ok((await call('/api/profile', 'GET', b)).json().profile.owned.includes('firstLight'))
  assert.ok(Array.isArray((await social(a, { kind: 'owned', name: 'Snow' })).owned))
  assert.equal((await call(namePath, 'POST', b, { name: 'Snowdrop' })).status, 200)
  assert.deepEqual((await call(path, 'GET', a)).json(), { names: ['Snowdrop'] })
  assert.equal((await state(a)).friends[0].name, 'Snowdrop')
  assert.deepEqual((await post({ remove: 'Snowdrop' })).json(), { ok: true })
  for (const headers of [a, b]) {
    assert.deepEqual((await call(path, 'GET', headers)).json(), { names: [] })
    assert.deepEqual((await state(headers)).friends, [])
  }
})

test('social requires the current account, origin and handle and keeps pending requests private', async (t) => {
  const { call, a, b, namePlayers, social, state, fails } = await socialFixture(t, false)
  const request = { kind: 'request', name: 'Snow' } as const
  const denied: Headers[] = [{ origin }, { origin, cookie: a.cookie }, { ...a, 'x-milky-account': other.id }]
  for (const headers of denied) {
    assert.equal((await call(socialPath, 'GET', headers)).status, 401)
    assert.equal((await call(socialPath, 'POST', headers, request)).status, 401)
  }
  const credentials = { cookie: a.cookie, 'x-milky-account': user.id }
  assert.equal((await call(socialPath, 'POST', credentials, request)).status, 403)
  assert.equal((await call(socialPath, 'POST', { ...a, origin: 'https://untrusted.test' }, request)).status, 403)
  await fails(a, request, 'handle_required')
  await namePlayers()
  for (const bad of [{ ...request, id: other.id }, { kind: 'accept', name: 1 }, { kind: 'claimAll', ids: [] }])
    await fails(a, bad, 'invalid', 400)
  await fails(a, { ...request, name: 'Ivy' }, 'self')
  await fails(a, { ...request, name: other.name }, 'not_found')
  await social(a, request)
  await fails(a, request, 'already_pending')
  assert.deepEqual((await state(b)).friends, [])
  for (const kind of ['owned', 'coins']) {
    await fails(a, { kind, name: 'Snow' }, 'not_friends')
    await fails(a, { kind, name: 'Unclaimed' }, 'not_friends')
  }
  await fails(a, { kind: 'gift', name: 'Snow', item: 'mint' }, 'not_friends')
  await social(b, { kind: 'decline', name: 'Ivy' })
  assert.deepEqual((await state(a)).outgoing, [])
  await social(a, request)
  await social(a, { kind: 'cancel', name: 'Snow' })
  assert.deepEqual((await state(b)).incoming, [])
  await social(a, request)
  const crossed = (await social(b, { kind: 'request', name: 'Ivy' })).state
  assert.deepEqual(crossed.friends.map((friend) => friend.name), ['Ivy'])
  assert.deepEqual(crossed.incoming, [])
  assert.deepEqual((await state(a)).outgoing, [])
  await fails(a, request, 'already_friends')
  await social(b, { kind: 'remove', name: 'Ivy' })
  assert.deepEqual((await state(a)).friends, [])
})

test('each sender gets ten requests and recovers one every five seconds independently of other actions', async (t) => {
  let now = Math.ceil(performance.now())
  t.mock.method(performance, 'now', () => now)
  const { a, b, social, fails } = await socialFixture(t)
  const missing = { kind: 'request', name: 'Missing' }
  for (let i = 0; i < 10; i++) await fails(a, missing, 'not_found')
  await fails(a, missing, 'rate_limited', 429)
  await social(b, { kind: 'request', name: 'Ivy' })
  await social(a, { kind: 'decline', name: 'Snow' })
  now += 4000
  await fails(a, missing, 'rate_limited', 429)
  now += 1000
  await social(a, { kind: 'request', name: 'Snow' })
  await fails(a, missing, 'rate_limited', 429)
  await social(a, { kind: 'cancel', name: 'Snow' })
})

test('friend presence follows the 25-second home lease and authenticated lobby invites', async (t) => {
  const { a, b, social, state, fails, befriend, player, clock, advance } = await socialFixture(t)
  await befriend()
  advance(26_000)
  await state(b)
  advance(24_999)
  assert.deepEqual((await state(a)).friends, [{ name: 'Snow', status: 'online', stars: 0, dailySent: false }])
  advance(2)
  assert.equal((await state(a)).friends[0].status, 'offline')
  const host = await player(a.cookie)
  host.send({ type: 'create', mode: 'classic', pick })
  const { code } = (await host.next('room')).room
  const destination = { kind: 'room', code, mode: 'classic' } as const
  assert.deepEqual((await state(a)).destination, destination)
  const action = { kind: 'invite', name: 'Snow', target: 'room', code } as const
  await fails(a, action, 'offline')
  const ally = await player(b.cookie)
  const viewer = await state(b)
  assert.equal(viewer.friends[0].status, 'lobby')
  assert.equal(viewer.destination, null)
  await fails(b, { ...action, name: 'Ivy' }, 'no_room')
  await fails(a, { ...action, code: code === '1234' ? '4321' : '1234' }, 'no_room')
  async function invite() {
    await social(a, action)
    const { invites } = await state(b)
    assert.equal(invites.length, 1)
    const { id, expires } = invites[0]
    assert.ok(id && expires > clock())
    assert.deepEqual(invites[0], { ...destination, name: 'Ivy', id, expires })
    return invites[0]
  }
  const first = await invite()
  await fails(a, { kind: 'join', id: first.id }, 'expired')
  await social(b, { kind: 'dismiss', id: first.id })
  assert.deepEqual((await state(b)).invites, [])
  await fails(b, { kind: 'join', id: first.id }, 'expired')
  const stale = await invite()
  advance(stale.expires - clock() + 1)
  await fails(b, { kind: 'join', id: stale.id }, 'expired')
  assert.deepEqual((await state(b)).invites, [])
  const fresh = await invite()
  const joined = await social(b, { kind: 'join', id: fresh.id })
  assert.deepEqual(joined.invite, fresh)
  assert.deepEqual(joined.state.invites, [])
  ally.send({ type: 'join', code: joined.invite.code, pick: { ...pick, hero: 'fish', lane: 'mid' } })
  const { room } = await ally.next('room')
  assert.deepEqual(room.members.map((member) => member.name), ['Ivy', 'Snow'])
  assert.equal((await state(a)).friends[0].status, 'lobby')
})

test('a party invitation stops working when its owner starts looking for a match', async (t) => {
  const { a, b, social, state, fails, befriend, player } = await socialFixture(t)
  const host = await player(a.cookie)
  host.send({ type: 'queue:party', mode: 'ranked', primary: 'clash', secondary: 'mid', pick, allowBots: false })
  const { code } = await host.next('queue:party')
  const action = { kind: 'invite', target: 'party', code, name: 'Snow' } as const
  assert.deepEqual((await state(b)).friends, [])
  await fails(a, action, 'not_friends')
  await befriend()
  assert.deepEqual((await state(a)).destination, { kind: 'party', mode: 'ranked', code })
  await social(a, action)
  const [invite] = (await state(b)).invites
  assert.equal(invite.code, code)
  assert.equal(invite.kind, 'party')
  host.send({ type: 'queue:start' })
  await host.next('queue:status')
  assert.equal((await state(a)).destination, null)
  await fails(b, { kind: 'join', id: invite.id }, 'expired')
  const viewer = await state(b)
  assert.equal(viewer.friends[0].status, 'queue')
  assert.deepEqual(viewer.invites, [])
})

test('friends can gift a priced cosmetic and claim free coins exactly once against real wallets', async (t) => {
  const { call, a, b, social, state, fails, befriend, advance } = await socialFixture(t)
  await befriend()
  const wallet = async (headers: Headers) => (await call('/api/profile', 'GET', headers)).json().profile
  const sender = await wallet(a)
  const recipient = await wallet(b)
  const gift = { kind: 'gift', name: 'Snow', item: 'mint', note: 'For the next round.' } as const
  await fails(a, { ...gift, item: 'firstLight' }, 'invalid', 400)
  await fails(a, { ...gift, price: 0 }, 'invalid', 400)
  const { sent, giftsLeft } = (await social(a, gift)).state
  assert.equal(giftsLeft, 4)
  assert.equal(sent.length, 1)
  const [{ id, at }] = sent
  assert.ok(id && Number.isSafeInteger(at))
  assert.deepEqual(sent[0], { id, at, kind: 'cosmetic', name: 'Snow', item: 'mint', note: gift.note, opened: false })
  assert.deepEqual((await state(b)).received, [{ ...sent[0], name: 'Ivy' }])
  for (let i = 0; i < 2; i++) await social(b, { kind: 'open', id })
  assert.deepEqual((await wallet(b)).owned, [...recipient.owned, 'mint'])
  assert.ok((await social(a, { kind: 'owned', name: 'Snow' })).owned?.includes('mint'))
  assert.deepEqual((await social(a, { kind: 'owners', item: 'mint' })).owners, ['Snow'])
  await fails(a, gift, 'owned')
  advance(1)
  const coins = { kind: 'coins', name: 'Snow' } as const
  const sentCoins = (await social(a, coins)).state
  assert.equal(sentCoins.friends[0].dailySent, true)
  await fails(a, coins, 'already_sent')
  assert.equal((await wallet(a)).coins, sender.coins - prices.mint)
  assert.equal((await wallet(b)).coins, recipient.coins)
  const [credit, opened] = (await state(b)).received
  assert.equal(opened.opened, true)
  assert.equal(credit.kind, 'coins')
  assert.equal(credit.name, 'Ivy')
  for (let i = 0; i < 2; i++) {
    const claimed = await social(b, { kind: 'claim', id: credit.id })
    assert.equal(claimed.state.claimsLeft, 4)
    assert.equal(claimed.state.received[0].opened, true)
  }
  assert.equal((await wallet(b)).coins, recipient.coins + 20)
})
