import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import type { AccountState } from '../src/account-types.ts'
import { SocialStore } from '../src/meta/social.ts'
import type { SocialState } from '../src/social.ts'

const signed: AccountState = {
  enabled: true, phase: 'synced', handle: 'Ally', updatedAt: 0,
  user: { id: 'a'.repeat(24), name: 'Ally', picture: '' },
}

function fixture(t: TestContext, pending?: (call: number) => Promise<void> | undefined) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 })
  t.mock.method(performance, 'now', () => Date.now())
  t.mock.method(Math, 'random', () => 0.5)
  const window = Object.assign(new EventTarget(), { setTimeout, clearTimeout })
  const document = Object.assign(new EventTarget(), { hidden: false, body: { dataset: { page: 'home' } } })
  const navigator = { onLine: true }
  for (const [key, value] of Object.entries({ window, document, navigator })) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (saved) Object.defineProperty(globalThis, key, saved)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  let identify!: (state: AccountState) => void
  const session = {
    canPollRanked: true,
    subscribe(fn: typeof identify) {
      identify = fn
      fn(signed)
      return () => {}
    },
  }
  const state: SocialState = {
    revision: 1, friends: [], incoming: [], outgoing: [], received: [], sent: [],
    invites: [], destination: null, claimsLeft: 5, giftsLeft: 5,
  }
  let calls = 0
  const store = new SocialStore(async () => {
    calls++
    await pending?.(calls)
    return { ok: true, state: structuredClone(state) }
  })
  store.startPolling(session)
  store.startPolling(session)
  const quiet = async (ms: number) => {
    const previous = calls
    t.mock.timers.tick(ms)
    await setImmediate()
    assert.equal(calls, previous)
  }
  const next = async (ms: number) => {
    const previous = calls
    await quiet(ms - 1)
    t.mock.timers.tick(1)
    await setImmediate()
    assert.equal(calls, previous + 1)
  }
  const event = (name: string) => window.dispatchEvent(new Event(name))
  return { state, store, session, identify, next, quiet, document, navigator, event }
}

test('stable social polls spread out, while peer changes and live invites keep a fast cadence', async (t) => {
  const { state, store, next } = fixture(t)
  const notifications: number[] = []
  store.subscribe((data) => notifications.push(data?.invites.length ?? 0))
  for (const ms of [250, 4000, 6500, 8500, 10500, 10500]) await next(ms)
  state.friends.push({ name: 'Birch', status: 'online', stars: 0, dailySent: false })
  await next(10500)
  state.invites.push({
    id: 'one', name: 'Birch', kind: 'room', mode: 'duel', code: '1234', expires: Date.now() + 11000,
  })
  for (const ms of [4000, 4000, 4000, 6500]) await next(ms)
  assert.deepEqual(notifications, [0, 0, 0, 1])
  assert.equal(store.current?.friends[0].status, 'online')
})

test('one idle request timing out still leaves time to renew the 25 s presence lease', async (t) => {
  const { next, quiet } = fixture(t, (call) => {
    if (call === 5) return new Promise((_, reject) => setTimeout(() => reject(Error('timeout')), 10_000))
  })
  for (const ms of [250, 4000, 6500, 8500]) await next(ms)
  const lastSuccess = Date.now()
  await next(10500)
  await quiet(10000)
  await next(1500)
  assert(Date.now() - lastSuccess < 25_000)
})

test('manual reads, actions and a burst of foreground events reset one timer', async (t) => {
  const { store, event, next, quiet } = fixture(t)
  for (const ms of [250, 4000, 6500]) await next(ms)
  await store.act({ kind: 'owned', name: 'Birch' })
  await next(4000)
  await store.refresh()
  await next(4000)
  await quiet(5000)
  event('focus')
  event('pageshow')
  event('online')
  await next(250)
  event('focus')
  await next(4000)
  await next(4000)
})

test('slow polls cannot restart a suspended session or overlap on return', async (t) => {
  let finish!: () => void
  const pending = new Promise<void>((resolve) => { finish = resolve })
  const { next, quiet, event, document, navigator, session, identify } = fixture(t, () => pending)
  await next(250)
  event('focus')
  await quiet(5000)
  document.hidden = true
  document.dispatchEvent(new Event('visibilitychange'))
  finish()
  await setImmediate()
  await quiet(30000)
  document.hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  await next(250)
  event('pagehide')
  await quiet(30000)
  event('pageshow')
  await next(250)
  navigator.onLine = false
  event('offline')
  await quiet(30000)
  navigator.onLine = true
  event('online')
  document.body.dataset.page = 'battle'
  await quiet(250)
  document.body.dataset.page = 'home'
  await next(4000)
  session.canPollRanked = false
  identify(signed)
  await quiet(30000)
  session.canPollRanked = true
  identify(signed)
  await next(250)
  identify({ ...signed, user: null, phase: 'guest' })
  event('focus')
  await quiet(30000)
})
