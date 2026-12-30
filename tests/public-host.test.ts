import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { test, type TestContext } from 'node:test'
import { WebSocket } from 'ws'
import { allowedHost, allowedOrigin, clientIp, hostPolicy, SpeechTokens } from '../server/access.ts'
import { createHost } from '../server/http.ts'
import { SpeechCache } from '../server/tts.ts'
import { encodeCommand, decodeReply } from '../src/net/protocol.ts'

const pages = 'https://www.stmharry.io'
const primary = 'arena.example.org'
const ip = '192.0.2.101'
const other = '2001:db8::3'
const proxy = (address: string) => ({ 'fly-client-ip': address })
const voice = readFileSync('public/voices/frog/select.mp3')

async function fixture(t: TestContext, mode: 'fly' | 'public' | 'lan' = 'fly', max = '') {
  let calls = 0
  const speech = new SpeechCache(async () => {
    calls++
    return voice
  })
  const policy = hostPolicy({
    MILKY_HOSTS: primary + ',127.0.0.1',
    MILKY_MAX_ROOMS: max,
    FLY_APP_NAME: mode === 'fly' ? 'arena' : '',
    MILKY_PUBLIC: mode === 'public' ? '1' : '0',
  })
  const game = createHost(
    '.',
    () => assert.fail('Unexpected match'),
    new Set(['cup']),
    speech,
    undefined,
    policy,
  )
  t.after(() => game.close())
  game.server.listen(0, '127.0.0.1')
  await once(game.server, 'listening')
  const addr = game.server.address()
  assert(addr && typeof addr !== 'string')
  const base = 'http://127.0.0.1:' + addr.port
  const connect = async (address = ip, origin = pages) => {
    const ws = new WebSocket(base.replace('http:', 'ws:') + '/ws', { origin, headers: proxy(address) })
    const [data, isBinary] = await once(ws, 'message', { signal: AbortSignal.timeout(3000) })
    const hello = decodeReply(isBinary ? data : data.toString())
    assert.equal(hello.type, 'hello')
    assert.match(hello.ttsToken ?? '', /^[A-Za-z0-9_-]{32}$/)
    return { ws, token: hello.ttsToken as string }
  }
  const post = (token?: string, origin?: string, address = ip) =>
    fetch(base + '/tts', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...proxy(address),
        ...(origin ? { origin } : {}),
        ...(token ? { 'x-tts-token': token } : {}),
      },
      body: JSON.stringify({ text: 'Opening', lang: 'en' }),
    })
  return { base, connect, post, calls: () => calls }
}

async function watch(ws: WebSocket, delay: 0 | 10 = 0) {
  const reply = once(ws, 'message', { signal: AbortSignal.timeout(3000) })
  ws.send(encodeCommand({ type: 'spectate', delay }))
  const [packet, isBinary] = await reply
  const response = decodeReply(isBinary ? packet : packet.toString())
  assert.equal(response.type, 'watch')
  assert.equal(response.delay, delay)
}

test('public mode trusts only explicit host names and has separate LAN room defaults', () => {
  const policy = hostPolicy({ FLY_APP_NAME: 'demo', MILKY_HOSTS: ' Arena.Example.Org , arena2.example.org' })
  assert.equal(policy.maxRooms, 12)
  assert.equal(policy.primary, primary)
  assert(allowedOrigin('https://' + primary, primary + ':443', policy))
  assert(allowedHost('arena2.example.org:8443', policy))
  for (const host of [
    '1.2.3.4',
    '[::1]',
    'router',
    'device.local',
    'box.ts.net',
    'box.lan',
    'arena.example.org.invalid',
  ]) {
    assert(!allowedHost(host, policy))
    assert(!allowedOrigin(pages, host, policy))
  }
  assert(!allowedHost('box.local', hostPolicy({ MILKY_PUBLIC: '1', MILKY_HOSTS: 'https://bad.invalid' })))
  assert.equal(hostPolicy({}).maxRooms, 64)
  assert.equal(hostPolicy({ MILKY_MAX_ROOMS: '7' }).maxRooms, 7)
  assert.equal(hostPolicy({ MILKY_PUBLIC: '1', MILKY_MAX_ROOMS: 'NaN' }).maxRooms, 12)
  assert(allowedHost('box.ts.net', hostPolicy({})))
})

test('the Fly header is accepted only at a trusted edge and must contain one valid IP', () => {
  const req = (value: string | string[]) => ({
    headers: { 'fly-client-ip': value, 'x-forwarded-for': other },
    socket: { remoteAddress: '127.0.0.1' },
  })
  assert.equal(clientIp(req('  ' + ip + ' '), true), ip)
  assert.equal(clientIp(req('2001:0db8:0:0:0:0:0:3'), true), other)
  assert.equal(clientIp(req('::ffff:' + ip), true), ip)
  assert.equal(clientIp(req(ip), false), '127.0.0.1')
  for (const value of ['', ip + ', ' + other, 'bad', [ip, other], 'fe80::1%eth0'])
    assert.equal(clientIp(req(value), true), '127.0.0.1')
})

test('a closed TV has exactly one minute to finish, even before the next heartbeat', () => {
  const tokens = new SpeechTokens()
  const first = tokens.issue(ip, pages, () => true)
  const live = tokens.issue(other, pages, () => true)
  tokens.close(first, 5)
  tokens.close(first, 6)
  assert(tokens.allows(first, ip, pages, 60_004))
  assert(!tokens.allows(first, other, pages, 60_004))
  assert(!tokens.allows(first, ip, 'https://' + primary, 60_004))
  assert(!tokens.allows(first, ip, pages, 60_005))
  tokens.prune(60_005)
  assert(!tokens.allows(first, ip, pages, 60_006))
  assert(tokens.allows(live, other, pages, 60_006))
})

test('public TV needs both the origin and the WebSocket greeting before any synthesis', async (t) => {
  const { base, post, connect, calls } = await fixture(t, 'public')
  const { ws, token } = await connect()
  assert.notEqual((await connect()).token, token)
  assert.equal((await post(token, pages)).status, 403)
  await watch(ws)
  const preflight = await fetch(base + '/tts', { method: 'OPTIONS', headers: { origin: pages } })
  assert.equal(preflight.status, 204)
  assert.match(preflight.headers.get('access-control-allow-headers')!, /X-TTS-Token/i)
  assert.equal((await post()).status, 403)
  assert.equal((await post(token)).status, 403)
  assert.equal((await post(undefined, pages)).status, 403)
  assert.equal((await post('x'.repeat(32), pages)).status, 403)
  assert.equal((await post(token, 'null')).status, 403)
  assert.equal((await post(token, 'https://unrelated.invalid')).status, 403)
  assert.equal(calls(), 0)
  const response = await post(token, pages)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('access-control-allow-origin'), pages)
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), voice)
  assert.equal(calls(), 1)
  ws.close()
  await once(ws, 'close')
  assert.equal((await post(token, pages)).status, 200)
  assert.equal((await post(token, base)).status, 403)
})

test('speech stays on the same Fly address and browser origin, and leave ends the grant', async (t) => {
  const { base, connect, post, calls } = await fixture(t)
  const { ws, token } = await connect(ip, base)
  await watch(ws, 10)
  assert.equal((await post(token, pages)).status, 403)
  assert.equal((await post(token, base, other)).status, 403)
  assert.equal(calls(), 0)
  assert.equal((await post(token, base, '::ffff:' + ip)).status, 200)
  assert.equal(calls(), 1)
  ws.send(encodeCommand({ type: 'leave' }))
  const ack = once(ws, 'pong', { signal: AbortSignal.timeout(3000) })
  ws.ping()
  await ack
  assert.equal((await post(token, base)).status, 403)
  ws.close()
  await once(ws, 'close')
  assert.equal((await post(token, base)).status, 403)
  const replacement = await connect(other, base)
  await watch(replacement.ws)
  assert.equal((await post(replacement.token, base, other)).status, 200)
})

test('only production Pages can read a public directory across origins, without credentials', async (t) => {
  for (const mode of ['fly', 'public', 'lan'] as const) {
    const { base } = await fixture(t, mode)
    const directory = await fetch(base + '/lan', { headers: { origin: pages } })
    assert.equal(directory.status, 200)
    assert.equal(directory.headers.get('access-control-allow-origin'), mode === 'lan' ? null : pages)
    assert.equal(directory.headers.get('access-control-allow-credentials'), null)
    assert.equal(directory.headers.get('cache-control'), 'no-store')
    if (mode !== 'lan') assert.equal(directory.headers.get('vary'), 'Origin')
    const health = await fetch(base + '/health', { headers: { origin: pages } })
    assert.equal(health.headers.get('access-control-allow-origin'), null)
    for (const origin of ['https://stmharry.github.io', 'http://www.stmharry.io', pages + '.invalid', 'null']) {
      const denied = await fetch(base + '/lan', { headers: { origin } })
      assert.equal(denied.headers.get('access-control-allow-origin'), null)
    }
  }
})

test('public directory and HTML expose only public addresses and expected browser policies', async (t) => {
  const { base } = await fixture(t)
  const headers = { 'x-forwarded-proto': 'https' }
  const directory = await fetch(base + '/lan?refresh=1', { headers })
  assert.equal(directory.status, 200)
  const data = await directory.json()
  assert.deepEqual(data, {
    public: true,
    primary,
    hostname: primary,
    port: 443,
    urls: ['https://' + primary + '/'],
    rooms: [],
  })
  const html = await fetch(base + '/', { headers })
  assert.equal(html.status, 200)
  const csp = (await html.text()).match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1]
  assert(csp)
  assert.equal(html.headers.get('content-security-policy'), csp)
  const cached = await fetch(base + '/', {
    headers: { ...headers, 'if-none-match': html.headers.get('etag')! },
  })
  assert.equal(cached.status, 304)
  assert.equal(cached.headers.get('content-security-policy'), csp)
  const denied = await fetch(base + '/tts', { method: 'POST', headers })
  for (const response of [directory, html, cached, denied]) {
    assert.equal(response.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains')
    assert.equal(
      response.headers.get('permissions-policy'),
      'camera=(), microphone=(), geolocation=(), payment=()',
    )
  }
  assert.equal((await fetch(base + '/health')).headers.get('strict-transport-security'), null)
})

test('Fly visitors have separate speech and directory limits, independent of open connections', async (t) => {
  const { base, post, connect } = await fixture(t)
  const { ws, token } = await connect()
  const second = await connect(other)
  await Promise.all([watch(ws), watch(second.ws)])
  const speech = await Promise.all(Array.from({ length: 13 }, () => post(token, pages)))
  assert.equal(speech.filter((r) => r.status === 200).length, 12)
  assert.equal(speech.filter((r) => r.status === 429).length, 1)
  assert.equal((await post(second.token, pages, other)).status, 200)
  const routes = ['/lan?refresh=1', '/history', '/leaderboard']
  const feeds = await Promise.all(
    Array.from({ length: 36 }, (_, i) => fetch(base + routes[i % routes.length], { headers: proxy(ip) })),
  )
  assert(feeds.filter((r) => r.status === 200).length >= 30)
  assert(feeds.some((r) => r.status === 429))
  assert.equal((await fetch(base + '/history', { headers: proxy(other) })).status, 200)
  assert.equal((await fetch(base + '/health', { headers: proxy(ip) })).status, 200)
})

test('Fly visitors can fill 16 sockets, create only three rooms, then reclaim a closed socket', async (t) => {
  const { connect, post, base } = await fixture(t, 'fly', '4')
  const seats = await Promise.all(Array.from({ length: 16 }, () => connect()))
  await assert.rejects(connect(), /429/)
  const next = await connect(other)
  const create = async (ws: WebSocket) => {
    const message = once(ws, 'message', { signal: AbortSignal.timeout(3000) })
    ws.send(
      encodeCommand({
        type: 'create',
        mode: 'duel',
        pick: { name: 'Host', team: 0, hero: 'frog', lane: 'mid', spell: 'flash' },
      }),
    )
    const [data, isBinary] = await message
    const reply = decodeReply(isBinary ? data : data.toString())
    return reply.type === 'error' ? reply.code : reply.type
  }
  for (const seat of seats.slice(0, 3)) assert.equal(await create(seat.ws), 'room')
  assert.equal((await post(seats[0].token, pages)).status, 403)
  assert.equal(await create(seats[3].ws), 'rate')
  assert.equal(await create(next.ws), 'room')
  assert.equal(await create(seats[3].ws), 'full')
  const directory = await (await fetch(base + '/lan')).json()
  assert.equal(directory.rooms.length, 4)
  assert(!JSON.stringify(directory).includes(ip))
  seats[4].ws.close()
  await once(seats[4].ws, 'close')
  await connect()
})
