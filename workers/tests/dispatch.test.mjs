import assert from 'node:assert/strict'
import { createHmac, randomBytes } from 'node:crypto'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { decode, encode } from '@msgpack/msgpack'
import { BufferedSpeech, workerSpeech } from '../speech.ts'
import { serveSpeech } from '../tts.ts'

const ip = '2001:db8::123'
const network = '2001:db8::/64'
const origin = 'https://example.test'
const token = '1234' + 'a'.repeat(28)
const line = { lang: 'en', text: 'One' }
const edgeOnly = (error) => error instanceof BufferedSpeech && error.code === 'edge'

function fixture() {
  const grants = []
  const limits = []
  const calls = []
  const jobs = []
  const writes = []
  const ctx = { waitUntil: (job) => jobs.push(job) }
  const replies = { '/budget': null, '/budget/available': true, '/budget/permit': false }
  const env = {
    AUTH_SESSION_SECRET: randomBytes(32).toString('hex'),
    FISH_AUDIO_ALLOWED_EMAILS: 'allowed@example.test',
    FISH_AUDIO_API_KEY: randomBytes(32).toString('hex'),
    BUCKET: { get: () => null, head: () => null, put: (key) => writes.push(key) },
    SPEECH: {
      limit({ key }) {
        limits.push(key)
        return { success: true }
      },
    },
    ROOMS_A: {
      async fetch(req) {
        const { policy, ...grant } = await req.json()
        if (policy) assert.match(policy, /^[\w-]{43}$/)
        grants.push(grant)
        return new Response(null, { status: 204, headers: { 'X-Fish-Allowed': '1' } })
      },
    },
    LOBBY: {
      async fetch(input, init) {
        const req = new Request(input, init)
        const path = new URL(req.url).pathname
        if (path === '/route') return Response.json({ code: '1234', slot: 'a', generation: '1' })
        calls.push([path, await req.json()])
        if (path === '/budget/outcome') return new Response(null, { status: 204 })
        return Response.json(replies[path])
      },
    },
  }
  const serve = (path, init) => serveSpeech(new Request(origin + path, init), env, ctx, ip, network)
  const live = () =>
    serve('/tts/live', {
      headers: { origin, Upgrade: 'websocket', 'Sec-WebSocket-Protocol': 'mh-tts-v1, tts.' + token },
    })
  const http = (signal) =>
    serve('/tts', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json', 'X-TTS-Token': token },
      body: JSON.stringify(line),
      signal,
    })
  return { env, ctx, replies, grants, limits, calls, jobs, writes, live, http }
}

test('auth uses the exact IP, limits share a network, only its keyed digest reaches the budget', async (t) => {
  const { env, grants, limits, calls, jobs, writes, live, http } = fixture()
  const client = createHmac('sha256', env.AUTH_SESSION_SECRET)
    .update('milky-honor:speech-client:v1\0' + network)
    .digest('hex')
  const viewer = new AbortController()
  const startedAt = Date.now()
  let now = startedAt
  t.mock.method(Date, 'now', () => now)
  const send = t.mock.method(globalThis, 'fetch', async () => {
    viewer.abort()
    now += 100
    const audio = new Uint8Array(288)
    for (const offset of [0, 144]) audio.set([255, 243, 100, 196], offset)
    return new Response(audio)
  })
  assert.equal((await http(viewer.signal)).status, 200)
  await Promise.all(jobs)
  assert.equal(send.mock.callCount(), 1)
  assert.equal(writes.length, 1)
  assert.ok(jobs.length >= 2) // Both the synthesis and the outcome survive disconnect.
  assert.equal((await live()).status, 429)
  assert.deepEqual(limits, [network, network])
  assert.deepEqual(grants, Array(3).fill({ ip, origin, token }))
  const { id } = calls[2][1]
  assert.match(id, /^[0-9a-f-]{36}$/)
  assert.deepEqual(calls, [
    ['/budget', { bytes: Buffer.byteLength('[warm][conversational] One'), slots: 1, client }],
    ['/budget/outcome', { kind: 'success', startedAt }],
    ['/budget/permit', { op: 'acquire', client, id }],
  ])
})

test('each failed HTTP or live attempt reports once, cooldown skips dispatch, cancellation stays neutral', async (t) => {
  const { calls, ctx, env, http, replies } = fixture()
  const client = 'b'.repeat(64)
  const live = (signal = new AbortController().signal) => workerSpeech(env, ctx, client).live(line, signal, {})
  const cancel = new AbortController()
  let status = 401
  const attempts = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (new URL(url).hostname !== 'api.fish.audio') return new Response(null, { status: 503 })
    attempts.push(new URL(url).pathname)
    if (status === 499) cancel.abort()
    return new Response(null, { status })
  })
  for (status of [401, 402, 403, 503]) {
    assert.equal((await http()).status, 503)
    await assert.rejects(live(), edgeOnly)
  }
  replies['/budget'] = 'cooldown'
  replies['/budget/available'] = false
  assert.equal((await http()).status, 503)
  await assert.rejects(live(), edgeOnly)
  assert.deepEqual(attempts, Array(4).fill(['/v1/tts', '/v1/tts/live']).flat())
  replies['/budget/available'] = true
  status = 499
  await assert.rejects(live(cancel.signal), { name: 'AbortError' })
  await setImmediate()
  assert.equal(attempts.length, 9)
  assert.deepEqual(
    calls.filter(([path]) => path === '/budget/outcome').map(([, body]) => body.kind),
    ['blocked', 'blocked', 'blocked', 'blocked', 'blocked', 'blocked', 'transient', 'transient'],
  )
})

test('live approval still needs a charge, and only a finished stream reports success', async (t) => {
  const { env, ctx, calls, replies, jobs } = fixture()
  const sent = []
  t.mock.method(globalThis, 'fetch', async () => {
    const ws = Object.assign(new EventTarget(), {
      readyState: 1,
      accept() {},
      close() {},
      send(data) {
        const { event } = decode(data)
        sent.push(event)
        if (event !== 'stop') return
        for (const frame of [
          { event: 'audio', audio: new Uint8Array(960) },
          { event: 'finish', reason: 'stop' },
        ])
          ws.dispatchEvent(new MessageEvent('message', { data: Uint8Array.from(encode(frame)).buffer }))
      },
    })
    return { status: 101, webSocket: ws }
  })
  const live = () =>
    workerSpeech(env, ctx, 'b'.repeat(64)).live(line, new AbortController().signal, { start() {}, packet() {} })
  replies['/budget'] = 'cooldown'
  await assert.rejects(live(), edgeOnly)
  replies['/budget'] = null
  await live()
  await Promise.all(jobs)
  assert.deepEqual(sent, ['start', 'start', 'text', 'stop'])
  assert.deepEqual(
    calls.map(([path]) => path),
    ['/budget/available', '/budget', '/budget/available', '/budget', '/budget/outcome'],
  )
  assert.equal(calls.at(-1)[1].kind, 'success')
})

test('a lost live permit closes the socket before expiry and releases exactly once', async (t) => {
  const { env, replies, calls, live } = fixture()
  delete env.AUTH_SESSION_SECRET
  delete env.FISH_AUDIO_API_KEY
  replies['/budget/permit'] = true
  const ws = Object.assign(new EventTarget(), { accept() {}, close: t.mock.fn() })
  const Original = Response
  t.after(() => {
    globalThis.Response = Original
    delete globalThis.WebSocketPair
  })
  globalThis.WebSocketPair = class {
    0 = {}
    1 = ws
  }
  globalThis.Response = class extends Original {
    constructor(body, init) {
      if (init?.status !== 101) return super(body, init)
      super()
      Object.defineProperty(this, 'status', { value: 101 })
    }
  }
  t.mock.timers.enable({ apis: ['setTimeout'] })
  assert.equal((await live()).status, 101)
  replies['/budget/permit'] = false
  t.mock.timers.tick(60_000)
  await setImmediate()
  assert.equal(ws.close.mock.callCount(), 1)
  ws.dispatchEvent(new Event('close'))
  t.mock.timers.tick(180_000)
  await setImmediate()
  const { client, id } = calls[0][1]
  assert.match(client, /^[0-9a-f]{64}$/)
  assert.deepEqual(
    calls,
    ['acquire', 'renew', 'release'].map((op) => ['/budget/permit', { client, id, op }]),
  )
})

test('only an explicit, current room grant enables Fish, including after reading an HTTP body', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }))
  for (const header of [undefined, '0', 'yes', '1']) {
    const { env, http, jobs, calls, writes } = fixture()
    if (header === '1') delete env.FISH_AUDIO_ALLOWED_EMAILS
    let checks = 0
    env.ROOMS_A.fetch = async () => {
      const headers = new Headers()
      if (++checks === 1 || header) headers.set('X-Fish-Allowed', checks === 1 ? '1' : header)
      return new Response(null, { status: 204, headers })
    }
    assert.equal((await http()).status, 503)
    assert.equal(checks, 2)
    assert.deepEqual([jobs, calls, writes], [[], [], []])
  }
  assert.ok(globalThis.fetch.mock.calls.every(({ arguments: [url] }) => !String(url).includes('fish.audio')))
})
