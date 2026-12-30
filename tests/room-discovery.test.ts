import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { accountHost, projectSite } from '../src/account-types.ts'
import { discoverLan, observeRooms } from '../src/ui/lobby/discovery.ts'

const room = { code: '1234', mode: 'classic', phase: 'lobby', players: 1 }
const primary = new URL(accountHost).hostname
const directory = { public: true, primary, hostname: primary, port: 443, rooms: [room] }

function browser(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const window = Object.assign(new EventTarget(), { setTimeout, clearTimeout })
  const document = Object.assign(new EventTarget(), { hidden: false })
  const navigator = { onLine: true }
  const location = new URL(projectSite + '?server=other.invalid&server=bad')
  for (const [key, value] of Object.entries({ window, document, navigator, location })) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (saved) Object.defineProperty(globalThis, key, saved)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  return { window, document, navigator, location }
}

test('discovery uses only the page’s room origin and never sends credentials or follows redirects', async (t) => {
  const { location } = browser(t)
  const requests: Request[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push(new Request(url, init))
    return Response.json(directory)
  })
  for (const [page, origin] of [
    [projectSite, accountHost],
    ['https://stmharry.github.io/MilkyHonor/', accountHost],
    ['http://localhost:7865/', 'http://localhost:7865'],
    ['https://game.example/play.html', 'https://game.example'],
  ]) {
    location.href = page + '?server=wss://other.invalid/ws'
    assert.deepEqual(await discoverLan(new AbortController()), { rooms: [room] })
    const [request] = requests.splice(0)
    assert.equal(request.url, origin + '/lan')
    assert.equal(request.method, 'GET')
    assert.equal(request.mode, origin === location.origin ? 'same-origin' : 'cors')
    assert.equal(request.credentials, 'omit')
    assert.equal(request.referrerPolicy, 'no-referrer')
    assert.equal(request.redirect, 'error')
    assert.equal(request.cache, 'no-store')
  }
})

test('Pages Home suspends discovery while hidden, offline and after teardown', async (t) => {
  const { document, navigator, window } = browser(t)
  const counts: number[] = []
  const signals: AbortSignal[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    signals.push(init.signal!)
    return Response.json(directory)
  })
  document.hidden = true
  const stop = observeRooms((count) => counts.push(count), () => {})
  assert.equal(signals.length, 0)
  document.hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  await setImmediate()
  assert.deepEqual(counts, [0, 1])
  t.mock.timers.tick(6000)
  navigator.onLine = false
  window.dispatchEvent(new Event('offline'))
  assert(signals[1].aborted)
  await setImmediate()
  assert.deepEqual(counts, [0, 1, 0])
  t.mock.timers.tick(12000)
  assert.equal(signals.length, 2)
  navigator.onLine = true
  window.dispatchEvent(new Event('online'))
  stop()
  assert(signals[2].aborted)
  window.dispatchEvent(new Event('online'))
  await setImmediate()
  t.mock.timers.tick(12000)
  assert.equal(signals.length, 3)
  assert.deepEqual(counts, [0, 1, 0])
})

test('Home retries a timeout only once even after a successful poll', async (t) => {
  browser(t)
  const counts: number[] = []
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    if (++calls === 1) return Response.json(directory)
    return new Promise<Response>((_, reject) => {
      init.signal!.addEventListener('abort', () => reject(Error('timeout')))
    })
  })
  const stop = observeRooms((count) => counts.push(count), () => {})
  await setImmediate()
  t.mock.timers.tick(6000)
  for (let attempt = 2; attempt <= 3; attempt++) {
    assert.equal(calls, attempt)
    t.mock.timers.tick(4000)
    await setImmediate()
    t.mock.timers.tick(1200)
  }
  t.mock.timers.tick(60000)
  assert.equal(calls, 3)
  assert.deepEqual(counts, [1, 0, 0])
  stop()
})
