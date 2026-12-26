import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import { test, type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import type { SavedMatch } from '../src/broadcast/history.ts'
import { PartyApi } from '../src/broadcast/party-api.ts'

const id = '0123456789abcdef'.repeat(2)
const board = { since: 0, until: 86400000, games: 0, players: [], feats: [] }
const list = { matches: [] }
const stats = {
  human: true, kills: 0, deaths: 0, assists: 0, damage: 0, taken: 0, healed: 0,
  earned: 400, towers: 0, items: Array(6).fill(null),
}
const match: SavedMatch = {
  id, endedAt: 1700000000000, mode: 'duel', seconds: 60, winner: 0, kills: { blue: 0, red: 0 },
  players: [
    { ...stats, name: '青蛙', hero: 'frog', team: 0, medal: 'MVP' },
    { ...stats, name: 'Red', hero: 'cat', team: 1, medal: 'SVP' },
  ],
  gold: [{ time: 60, blue: 400, red: 400, lead: 0 }],
  milestones: [],
  moments: [],
}
const headers = { 'Content-Type': 'application/json; charset=utf-8' }
const unavailable = { message: 'Party data unavailable' }

function mockFetch(t: TestContext, ...responses: (Response | Promise<Response> | Error)[]) {
  const requests: Request[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    requests.push(new Request(url, options))
    const response = responses.shift()
    if (response instanceof Error) throw response
    assert.ok(response)
    return response
  })
  return requests
}

function page(t: TestContext, href: string) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'location')
  Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL(href) })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'location', previous)
    else Reflect.deleteProperty(globalThis, 'location')
  })
}

test('party requests use only the connected socket origin and omit credentials, redirects and caching', async (t) => {
  page(t, 'http://screen.invalid/?room=1234')
  const bytes = new TextEncoder().encode(JSON.stringify(match))
  const split = bytes.indexOf(0xe9) + 1 // Inside 青.
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.subarray(0, split))
      controller.enqueue(bytes.subarray(split))
      controller.close()
    },
  })
  const requests = mockFetch(t, Response.json(board), Response.json(list), new Response(body, { headers }))
  const api = new PartyApi('wss://game.invalid:9222/custom/socket')
  const { signal } = new AbortController()
  assert.deepEqual(await api.board(signal), board)
  assert.deepEqual(await api.list(signal), list)
  assert.deepEqual(await api.match(id, signal), match)
  assert.deepEqual(requests.map((r) => r.url), [
    'https://game.invalid:9222/leaderboard',
    'https://game.invalid:9222/history',
    'https://game.invalid:9222/history?id=' + id,
  ])
  for (const request of requests) {
    assert.equal(request.method, 'GET')
    assert.equal(request.headers.get('Accept'), 'application/json')
    assert.equal(request.credentials, 'omit')
    assert.equal(request.cache, 'no-store')
    assert.equal(request.redirect, 'error')
    assert.equal(request.referrerPolicy, 'no-referrer')
  }
  assert.equal(getEventListeners(signal, 'abort').length, 0)
})

test('blank and custom addresses follow spectator security and hosting rules', async (t) => {
  const requests = mockFetch(t, ...Array.from({ length: 4 }, () => Response.json(list)))
  const { signal } = new AbortController()
  page(t, 'http://screen.invalid:9000/game')
  await new PartyApi(' ').list(signal)
  await new PartyApi('ws://game.invalid:8888/ws').list(signal)
  await new PartyApi('[::1]:8900').list(signal)
  for (const address of [
    'wss://user:pass@game.invalid', 'https://game.invalid', '//game.invalid', '/ws',
    'game.invalid/ws?token=x', 'ws://game.invalid/#room', 'foo\\bar', 'ws://game.invalid:0',
  ]) assert.throws(() => new PartyApi(address), /address/)
  Object.defineProperty(globalThis, 'location', { value: new URL('https://screen.invalid/') })
  assert.throws(() => new PartyApi('ws://game.invalid'), /secure/)
  await new PartyApi('game.invalid:9001').list(signal)
  Object.defineProperty(globalThis, 'location', { value: new URL('http://screen.github.io/game/') })
  assert.throws(() => new PartyApi(''), /address/)
  assert.throws(() => new PartyApi('ws://game.invalid'), /secure/)
  assert.deepEqual(requests.map((r) => r.url), [
    'http://screen.invalid:9000/history', 'http://game.invalid:8888/history',
    'http://[::1]:8900/history', 'https://game.invalid:9001/history',
  ])
})

test('only canonical match IDs reach fetch and only the requested report can be returned', async (t) => {
  const requests = mockFetch(t, Response.json({ ...match, id: '0'.repeat(32) }))
  const api = new PartyApi('game.invalid')
  const { signal } = new AbortController()
  for (const bad of ['', id.toUpperCase(), id.slice(1), id + '0', id + '&x=1', id + '\n']) {
    await assert.rejects(api.match(bad, signal), /Invalid match ID/)
  }
  assert.equal(requests.length, 0)
  await assert.rejects(api.match(id, signal), /Unexpected match ID/)
  assert.equal(requests.length, 1)
})

test('host errors, invalid JSON, wrong media types and invalid payloads fail without exposing host data', async (t) => {
  const redirected = Object.defineProperty(Response.json(list), 'redirected', { value: true })
  const failures = [
    new Error('private network detail'),
    Response.json(list, { status: 503, statusText: 'private' }),
    redirected,
    new Response(JSON.stringify(list)),
    new Response('private', { headers }),
    Response.json({ matches: [{ id }] }),
  ]
  mockFetch(t,
    ...failures,
    Response.json({ ...board, players: [{ name: 'private' }] }),
    Response.json({ ...match, token: 'private' }),
  )
  const api = new PartyApi('game.invalid')
  const { signal } = new AbortController()
  for (let i = 0; i < failures.length; i++) await assert.rejects(api.list(signal), unavailable)
  await assert.rejects(api.board(signal), unavailable)
  await assert.rejects(api.match(id, signal), unavailable)
  assert.equal(getEventListeners(signal, 'abort').length, 0)
})

test('2 MiB is inclusive and enforced even on chunked bodies with absent or misleading lengths', async (t) => {
  const limit = 2 * 1024 * 1024
  const exact = new TextEncoder().encode(JSON.stringify(list).padEnd(limit))
  const cancel = t.mock.fn()
  const oversized = (length?: number) => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(exact)
      controller.enqueue(Uint8Array.of(32))
    },
    cancel,
  }), { headers: length ? { ...headers, 'Content-Length': String(length) } : headers })
  const declared = new Response(new ReadableStream({ cancel }), {
    headers: { ...headers, 'Content-Length': String(limit + 1) },
  })
  const responses = [declared, oversized(), oversized(1)]
  mockFetch(t, new Response(exact, { headers }), ...responses)
  const api = new PartyApi('game.invalid')
  const { signal } = new AbortController()
  assert.deepEqual(await api.list(signal), list)
  for (const response of responses) {
    await assert.rejects(api.list(signal), unavailable)
    assert.equal(response.body?.locked, false)
  }
  assert.equal(cancel.mock.callCount(), 3)
})

test('caller abort stops a stalled reader and leaves later requests independent', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const cancel = t.mock.fn()
  const body = new ReadableStream({ cancel })
  const requests = mockFetch(t, new Response(body, { headers }), Response.json(list))
  const api = new PartyApi('game.invalid')
  const caller = new AbortController()
  const pending = api.list(caller.signal)
  await setImmediate()
  assert.ok(body.locked)
  caller.abort('private')
  await assert.rejects(pending, { name: 'AbortError', message: 'Cancelled' })
  assert.ok(requests[0].signal.aborted)
  assert.equal(cancel.mock.callCount(), 1)
  assert.equal(body.locked, false)
  assert.equal(getEventListeners(caller.signal, 'abort').length, 0)
  await assert.rejects(api.list(caller.signal), { name: 'AbortError' })
  assert.equal(requests.length, 1)
  const next = new AbortController()
  assert.deepEqual(await api.list(next.signal), list)
  next.abort()
  t.mock.timers.tick(60000)
  assert.equal(requests[1].signal.aborted, false)
})

test('deadline covers fetch and body reads without aborting the caller', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const cancel = t.mock.fn()
  const body = new ReadableStream({ cancel })
  const requests = mockFetch(t, new Promise<Response>(() => {}), new Response(body, { headers }))
  const api = new PartyApi('game.invalid')
  const { signal } = new AbortController()
  for (let i = 0; i < 2; i++) {
    const pending = api.list(signal)
    await setImmediate()
    t.mock.timers.tick(8000)
    await assert.rejects(pending, unavailable)
    assert.ok(requests[i].signal.aborted)
    assert.equal(signal.aborted, false)
    assert.equal(getEventListeners(signal, 'abort').length, 0)
  }
  assert.equal(cancel.mock.callCount(), 1)
  assert.equal(body.locked, false)
})
