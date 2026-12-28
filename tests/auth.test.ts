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
import { decodeReply, VERSION, type Command, type Reply as Packet } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'

const hostname = 'game.example.test'
const origin = 'https://' + hostname
const pages = new URL(projectSite).origin
const callback = origin + '/auth/google/callback'
const client = 'test-game'
const subject = 'provider-private-identifier'
const email = 'never-in-game@example.test'
const picture = 'https://lh3.googleusercontent.com/a/mock'
const user: AccountUser = {
  id: createHash('sha256')
    .update('google:' + subject)
    .digest('hex')
    .slice(0, 24),
  name: 'Mica Moon',
  picture,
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
    const jwt = await new SignJWT({
      sub: subject,
      email,
      picture,
      name: user.name,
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
  async function login(extra: Record<string, string> = {}) {
    const { cookie, path } = await begin(extra)
    const reply = await call(path + 'issued', 'GET', { cookie })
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
  assert.deepEqual(status.json(), { enabled: true, user })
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
    assert.deepEqual(accepted.json().user, user)
    assert.equal(accepted.headers['access-control-allow-origin'], source)
    assert.equal(accepted.headers['cache-control'], 'no-store')
    const headers = { authorization: 'Bearer ' + accepted.json().token, origin: source }
    assert.deepEqual((await call('/auth/status', 'GET', headers)).json().user, user)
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

test('authenticated Profile writes are capped, schema checked, atomic, revisioned and rate limited', async (t) => {
  const { dir, call, login } = await fixture(t)
  const { cookie } = await login()
  const headers = { cookie, origin }
  const read = async () => (await call('/api/profile', 'GET', headers)).json()
  const write = (data: unknown) => call('/api/profile', 'PUT', headers, data)
  assert.deepEqual(await read(), { user, profile: null, revision: 0, updatedAt: 0 })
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
  assert.deepEqual(a.json(), b.json())
  const latest = await read()
  assert.deepEqual(a.json(), latest)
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
  assert.equal(valid.json().revision, 2)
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
    const ws = dial(cookie, key)
    ws.on('message', (bytes) => packets.push(bytes.toString()))
    await once(ws, 'open')
    if (key) assert.equal(ws.protocol, 'milky')
    const next = (type: string) =>
      new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('no ' + type)), 3000)
        const onMessage = (data: Buffer) => {
          if (JSON.parse(data.toString()).type !== type) return
          clearTimeout(timer)
          ws.off('message', onMessage)
          resolve()
        }
        ws.on('message', onMessage)
      })
    const ready = next('room')
    ws.send(
      JSON.stringify({
        v: VERSION,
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
    const game = next('frame')
    ws.send(JSON.stringify({ v: VERSION, type: 'start' }))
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
  const board = await call('/leaderboard')
  assert.equal(
    board.json().players.find((p: AccountUser & { accountId: string }) => p.accountId === user.id)?.games,
    2,
  )
  const report = await call('/history?id=' + history.matches[1].id)
  assert.equal(report.json().players.find((p: { human: boolean }) => p.human).accountId, user.id)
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
  const legacy = { profile: { ...fixtureSave(), coins: 900000 }, baseRevision: 0 }
  const migrate = '/api/profile/migrate'
  const unlock = '/api/wardrobe/unlock'
  const reward = '/api/rewards/claim'
  for (const route of [migrate, unlock, reward])
    assert.equal((await call(route, 'POST', { origin }, legacy)).status, 401)
  assert.equal((await post(migrate, { ...legacy, ranked: { stars: 75 } })).status, 400)
  const first = await post(migrate, legacy)
  assert.equal(first.status, 200)
  const created = first.json()
  assert.equal(created.profile.coins, 480)
  assert.equal(created.welcomeGranted, true)
  assert.deepEqual(created.profile.owned, legacy.profile.owned)
  assert.equal((await post(migrate, legacy)).status, 409)

  const request = { hero: 'frog', look: { skin: 'mint' }, baseRevision: 1 }
  assert.equal((await post(unlock, { ...request, cost: 0 })).status, 400)
  const replies = await Promise.all([post(unlock, request), post(unlock, request)])
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409])
  const balance = 480 - prices.mint
  for (const reply of replies) {
    assert.equal(reply.json().profile.coins, balance)
    assert.equal(reply.json().profile.heroes.frog.skin, 'mint')
  }
  const profile = { ...legacy.profile, owned: ['classic', 'sky'], coins: 1000000 }
  const saved = await call('/api/profile', 'PUT', headers, { profile, baseRevision: 2 })
  assert.equal(saved.status, 200)
  assert.equal(saved.json().profile.coins, balance)
  assert.deepEqual(saved.json().profile.owned, [...legacy.profile.owned, 'mint'])
  const claim = { id: randomUUID(), at: Date.now(), seconds: 150, hero: 'frog', mode: 'duel', won: true }
  assert.equal((await post(reward, { ...claim, amount: 9999 })).status, 400)
  assert.equal((await post(reward, { ...claim, seconds: 0 })).status, 400)
  for (const reply of await Promise.all([post(reward, claim), post(reward, claim)])) {
    assert.equal(reply.status, 200)
    assert.equal(reply.json().profile.coins, balance + 100)
    assert.equal(reply.json().revision, 4)
  }
  const loss = { ...claim, id: randomUUID(), won: false }
  assert.equal((await post(reward, loss)).status, 429)
  advance(46_000)
  assert.equal((await post(reward, loss)).json().profile.coins, balance + 150)
  assert.deepEqual((await call('/api/ranked/leaderboard')).json(), { season: 1, top: [] })
})

test('authenticated ranked socket recovers the draft and settles once on the private season ladder', async (t) => {
  // Advance only the queue grace period. The host still serves real sockets
  // and timers, verifies a mock Google grant and persists to isolated storage.
  let skew = 0
  const clock = performance.now.bind(performance)
  t.mock.method(performance, 'now', () => clock() + skew)
  const { call, login, port, history } = await fixture(t)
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
  async function connect() {
    const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws', {
      origin,
      headers: { host: hostname, cookie },
    })
    t.after(() => ws.terminate())
    const received: Packet[] = []
    ws.on('message', (bytes) => received.push(decodeReply(bytes.toString())))
    await once(ws, 'open')
    async function next<T extends Packet['type']>(type: T): Promise<Extract<Packet, { type: T }>> {
      for (let i = 0; i < 300; i++) {
        while (received.length) {
          const msg = received.shift()!
          if (msg.type === type) return msg as Extract<Packet, { type: T }>
          if (msg.type === 'error') assert.fail(msg.code)
          if (msg.type === 'queue:error') assert.fail(msg.reason)
        }
        await new Promise((r) => setTimeout(r, 10))
      }
      assert.fail('Expected ' + type)
    }
    return { next, send: (message: Command) => ws.send(JSON.stringify({ v: VERSION, ...message })), ws }
  }
  const pick = { team: 0, lane: 'clash', name: 'Thyme', spell: 'flash', hero: 'frog' } as const
  const first = await connect()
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
  assert.equal(room.draft?.stage, 'ban')
  first.ws.close()
  await once(first.ws, 'close')
  assert.equal((await read(status)).activeMatchCode, room.code)
  assert.deepEqual((await call(status)).json(), { queues: { aram: 0, ranked: 0 } })
  const second = await connect()
  second.send({ type: 'queue:resume' })
  const resumed = await second.next('room')
  assert.equal(resumed.room.matchId, matchId)
  assert.equal(resumed.key, key)
  second.send({ type: 'draft', turn: 0, hero: 'dog' })
  assert.equal((await second.next('room')).room.draft?.turn, 2)
  second.send({ type: 'draft', turn: 2, hero: 'frog', pick })
  assert.equal((await second.next('room')).room.phase, 'match')
  second.send({ type: 'loaded', round: 1 })
  await second.next('frame')
  let snapshot = await read(profile)
  for (let i = 0; i < 60 && !snapshot.lastRanked; i++) {
    await new Promise((r) => setTimeout(r, 30))
    snapshot = await read(profile)
  }
  assert.equal(snapshot.lastRanked?.id, matchId)
  assert.equal(snapshot.profile.stars, 14)
  assert.equal(snapshot.profile.coins, 580)
  assert.equal(snapshot.ranked.stars, 1)
  assert.equal(snapshot.ranked.wins, 1)
  assert.equal(snapshot.ranked.activeMatchCode, undefined)
  assert.equal((await read(status)).activeMatchCode, undefined)
  assert.deepEqual(history.matches, [])
  const ladder = await read(board)
  assert.equal(ladder.me.position, 1)
  assert.equal(ladder.me.name, pick.name)
  assert.deepEqual(ladder.top, [ladder.me])
  const visible = await call(board)
  assert.equal(visible.json().me, undefined)
  assert.deepEqual(visible.json().top, ladder.top)
  for (const value of [email, subject, picture, user.id, user.name, cookie, matchId, 'activeMatchCode'])
    assert(!visible.text.includes(value))
})
