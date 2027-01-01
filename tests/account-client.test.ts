import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test, type TestContext } from 'node:test'
import { accountHost, projectSite, safePicture } from '../src/account-types.ts'
import { takeAuthReturn } from '../src/auth-return.ts'
import { AccountAPI, accountOrigin } from '../src/meta/account-api.ts'
import { bindRoomAccount, externalRoom, roomTicket } from '../src/net/room-auth.ts'
import { Profile } from '../src/meta/profile.ts'

const user = { id: 'a'.repeat(24), name: 'Test Player', picture: '' }
const claimed = { ...user, name: 'SkyFox' }
const named = { handle: claimed.name, needsHandle: false }
const unnamed = { handle: null, needsHandle: true }
const claim = { id: 'm'.repeat(16), at: 1, seconds: 90, mode: 'duel', hero: 'frog', won: true } as const
const code = 'x'.repeat(43)
const ticket = 'w'.repeat(43)
const token = 'a'.repeat(43) + '.' + 'b'.repeat(43)
const publicWS = accountHost.replace('https:', 'wss:') + '/ws'

function browser(t: TestContext) {
  const cached = new Map<string, string>()
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      setItem(k: string, v: string) {
        cached.set(k, v)
      },
      getItem(k: string) {
        return cached.get(k) ?? null
      },
      removeItem(k: string) {
        cached.delete(k)
      },
    },
  })
  t.after(() => {
    bindRoomAccount()
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  })
  return cached
}

test('auth fragments are consumed before routing, and other navigation is unchanged', () => {
  const page = new URL(projectSite + '?v=2.7.0')
  const changes = [] as string[]
  const nav = {
    state: { last: 1 },
    replaceState(state: unknown, _: string, url: string) {
      assert.equal(state, nav.state)
      changes.push(url)
    },
  } as History
  for (const unrelated of ['#room=1234', '#watch', '#unrelated']) {
    page.hash = unrelated
    assert.equal(takeAuthReturn(page, nav), undefined)
  }
  assert.equal(changes.length, 0)
  for (const value of ['done', code, 'failed', code + '?leak', '', code + '.']) {
    page.hash = '#auth=' + value
    assert.equal(takeAuthReturn(page, nav), ['done', code].includes(value) ? value : 'failed')
    assert.equal(changes.pop(), '/MilkyHonor/?v=2.7.0')
  }
})

test('a Pages login is bound to the originating tab, pinned HTTPS service and one exact room address', async (t) => {
  const cached = browser(t)
  const page = new URL(projectSite + '?server=wss://elsewhere.test/ws&room=0000')
  for (const unsafe of [
    'https://www.stmharry.io/',
    'https://www.stmharry.io/MilkyHonor-2/',
    'https://stmharry.github.io/MilkyHonor/',
    'file:///play.html',
  ])
    assert.equal(accountOrigin(new URL(unsafe)), undefined)
  assert.equal(accountOrigin(new URL('http://localhost:7865/index.html')), 'http://localhost:7865')
  const api = new AccountAPI(page)
  const go = new URL(await api.authorize(false))
  assert.equal(go.origin + go.pathname, accountHost + '/auth/google')
  assert.equal(go.searchParams.get('return'), projectSite)
  assert.equal(go.searchParams.has('standalone'), false)
  const verifier = [...cached.values()][0]
  assert.match(verifier, /^[\w-]{43}$/)
  assert(!go.href.includes(verifier))
  assert.equal(go.searchParams.get('challenge'), createHash('sha256').update(verifier).digest('base64url'))
  const profile = new Profile({
    getItem() {
      return null
    },
    setItem() {},
  }).save
  let tickets = 0
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(new URL(url).origin, accountHost)
    assert(!url.includes(token) && !url.includes(code) && !url.includes(verifier))
    assert.equal(init.credentials, 'include')
    assert.equal(init.redirect, 'error')
    assert.equal(init.cache, 'no-store')
    const headers = new Headers(init.headers)
    if (url.endsWith('/auth/exchange')) {
      assert.equal(headers.has('Authorization'), false)
      assert.deepEqual(JSON.parse(String(init.body)), { code, verifier })
      return Response.json({ user, token })
    }
    assert.equal(headers.get('Authorization'), 'Bearer ' + token)
    assert.equal(headers.get('X-Milky-Account'), user.id)
    if (url.includes('/api/account/name?')) {
      assert.equal(init.method, 'GET')
      assert.equal(url, accountHost + '/api/account/name?value=A%2BB%20%26%23%3F%3D%C3%A9')
      assert.equal(init.body, undefined)
      return Response.json({ valid: false, available: false, reason: 'invalid' })
    }
    if (url.endsWith('/api/account/name')) {
      assert.equal(init.method, 'POST')
      assert.equal(headers.get('Content-Type'), 'application/json')
      assert.deepEqual(JSON.parse(String(init.body)), { name: ' SkyFox ' })
      return Response.json({ handle: claimed.name })
    }
    if (url.endsWith('/auth/status')) return Response.json({ enabled: true, user })
    if (url.endsWith('/auth/room')) {
      tickets++
      return Response.json({ ticket })
    }
    if (url.endsWith('/api/profile')) {
      assert.deepEqual(JSON.parse(String(init.body)), { profile, baseRevision: 3 })
      return Response.json({ user, profile, revision: 4, updatedAt: 42 }, { status: 409 })
    }
    assert.equal(url, accountHost + '/auth/logout')
    return Response.json({ ok: true })
  })
  const after = new AccountAPI(page)
  assert.deepEqual(await after.exchange(code), user)
  assert.deepEqual([...cached.values()], [token])
  await assert.rejects(after.exchange(code), { status: 403 })
  const reloaded = new AccountAPI(page)
  assert.deepEqual(await reloaded.status(user.id), { enabled: true, user })
  assert.deepEqual(await reloaded.checkHandle(user.id, 'A+B &#?=é'), {
    valid: false,
    available: false,
    reason: 'invalid',
  })
  assert.deepEqual(await reloaded.claimHandle(user.id, ' SkyFox '), { handle: claimed.name })
  const latest = await reloaded.transport(user.id).write(profile, 3)
  assert.deepEqual(latest, { profile, revision: 4, updatedAt: 42, conflict: true })
  bindRoomAccount(reloaded.origin)
  assert.equal(externalRoom(publicWS), false)
  assert.equal(externalRoom('wss://elsewhere.test/ws'), true)
  assert.equal(roomTicket(publicWS), undefined)
  bindRoomAccount(reloaded.origin, reloaded.roomAccess(user.id))
  assert.equal(externalRoom(publicWS), false)
  assert.equal(externalRoom('wss://elsewhere.test/ws'), true)
  for (const other of [
    'ws://localhost:7865/ws',
    publicWS + '?ticket=other',
    publicWS + '/more',
    'wss://elsewhere.test/ws',
  ])
    assert.equal(roomTicket(other), undefined)
  assert.equal(tickets, 0)
  assert.deepEqual(await roomTicket(publicWS), ['milky', 'mh.' + ticket])
  assert.equal(tickets, 1)
  const pending = roomTicket(publicWS)!
  bindRoomAccount()
  await assert.rejects(pending)
  await reloaded.logout(user.id)
  assert.equal(cached.size, 0)
})

test('browser credential mode and standalone handoff stay separate, invalid profiles never reach the save', async (t) => {
  const cached = browser(t)
  const page = new URL(accountHost + '/play.html?server=elsewhere.test')
  const api = new AccountAPI(page)
  const regular = new URL(await api.authorize(false))
  assert.equal(regular.searchParams.get('return'), accountHost + '/')
  assert.equal(regular.searchParams.has('challenge'), false)
  assert.equal(cached.size, 0)
  assert.equal(typeof api.roomAccess(user.id), 'function')
  assert.equal(new AccountAPI(new URL('https://game.test')).roomAccess(user.id), undefined)
  const standalone = new URL(await api.authorize(true))
  assert.equal(standalone.searchParams.get('standalone'), '1')
  assert.match(standalone.searchParams.get('challenge')!, /^[\w-]{43}$/)
  const initial = { user, profile: null, revision: 0, updatedAt: 0 }
  let reply: object = initial
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json(reply))
  cached.clear()
  await assert.rejects(api.exchange(code), { status: 403 })
  assert.equal(mock.mock.callCount(), 0)
  const cloud = api.transport(user.id)
  assert.deepEqual(await cloud.read(), { profile: null, revision: 0, updatedAt: 0, conflict: false })
  for (const bad of [
    { user: { ...user, id: 'b'.repeat(24) } },
    { user: { ...user, email: 'unused' } },
    { revision: -1 },
    { updatedAt: NaN },
    { profile: {} },
    { revision: 1, profile: { invalid: true } },
  ]) {
    reply = { ...initial, ...bad }
    await assert.rejects(cloud.read())
  }
  for (const address of [
    'data:text/html,oops',
    'https://evil.test',
    'https://lh3.googleusercontent.com.evil.test/a',
    'https://lh3.googleusercontent.com@evil.test/a',
    'https://lh3.googleusercontent.com/a#code',
  ])
    assert.equal(safePicture(address), '')
})

test('handle metadata stays outside the user and save across status, sync and ledger updates', async (t) => {
  browser(t)
  const api = new AccountAPI(new URL(accountHost))
  const cloud = api.transport(user.id)
  const profile = new Profile().save
  const empty = { profile: null, revision: 0, updatedAt: 0, ...unnamed }
  const current = { profile, revision: 1, updatedAt: 20, welcomeGranted: true, ...named }
  let reply: object = { enabled: true, user, ...unnamed }
  let status = 200
  t.mock.method(globalThis, 'fetch', async () => Response.json(reply, { status }))
  assert.deepEqual(await api.status(), reply)
  reply = { user, ...empty }
  assert.deepEqual(await cloud.read(), { ...empty, conflict: false })
  reply = { enabled: true, user: claimed, ...named }
  assert.deepEqual(await api.status(), reply)
  reply = { user: claimed, ...current, welcomeCoins: 300 }
  assert.deepEqual(await cloud.write(profile, 0), { ...current, welcomeCoins: 300, conflict: false })
  reply = { user: claimed, ...current }
  assert.deepEqual(await cloud.read(), { ...current, conflict: false })
  status = 409
  assert.deepEqual(await cloud.write(profile, 0), { ...current, conflict: true })
  assert.deepEqual(await api.unlock(user.id, 'frog', { skin: 'mint' }, 0), { ...current, conflict: true })
  status = 200
  assert.deepEqual(await api.unlock(user.id, 'frog', { skin: 'mint' }, 1), { ...current, conflict: false })
  for (const rewardCoins of [50, 100]) {
    reply = { user: claimed, ...current, rewardCoins }
    assert.deepEqual(await api.claim(user.id, { ...claim, won: rewardCoins === 100 }), {
      ...current,
      rewardCoins,
    })
  }
  reply = { user: claimed, ...current }
  assert.deepEqual(await api.claim(user.id, claim), current)
})

test('exchange validates the claimed name before storing credentials and returns only the user', async (t) => {
  const cached = browser(t)
  const api = new AccountAPI(new URL(projectSite))
  let reply = { user, token, ...named }
  t.mock.method(globalThis, 'fetch', async () => Response.json(reply))
  await api.authorize(false)
  await assert.rejects(api.exchange(code), { status: 422 })
  assert.equal(cached.size, 0)
  reply = { user: claimed, token, ...named }
  await api.authorize(false)
  assert.deepEqual(await api.exchange(code), claimed)
  assert.deepEqual([...cached.values()], [token])
})

test('malformed handle metadata and misplaced grant receipts fail validation', async (t) => {
  browser(t)
  const api = new AccountAPI(new URL(accountHost))
  const cloud = api.transport(user.id)
  const profile = new Profile().save
  const current = { user: claimed, profile, revision: 1, updatedAt: 20, ...named }
  let reply: object
  t.mock.method(globalThis, 'fetch', async () => Response.json(reply))
  for (const bad of [
    { handle: 3 },
    { handle: '' },
    { handle: ' SkyFox ', user: { ...user, name: ' SkyFox ' } },
    { handle: 'x'.repeat(50), user: { ...user, name: 'x'.repeat(50) } },
    { user },
    { needsHandle: 1 },
    { needsHandle: true },
    { handle: null },
  ]) {
    reply = { ...current, enabled: true, ...bad }
    await assert.rejects(api.status(), { status: 422 })
    await assert.rejects(cloud.read(), { status: 422 })
  }
  reply = { ...current, enabled: true, user: { ...claimed, ...named } }
  await assert.rejects(api.status(), { status: 422 })
  await assert.rejects(cloud.read(), { status: 401 })
  reply = { ...current, profile: { ...profile, ...named } }
  await assert.rejects(cloud.read(), { status: 422 })
  for (const bad of [
    { rewardCoins: '100' },
    { rewardCoins: 0 },
    { rewardCoins: 300 },
    { welcomeCoins: 100 },
  ]) {
    reply = { ...current, ...bad }
    await assert.rejects(api.claim(user.id, claim), { status: 422 })
  }
  reply = { ...current, welcomeCoins: 300 }
  await assert.rejects(cloud.read(), { status: 422 })
  await assert.rejects(cloud.write(profile, 1), { status: 422 })
  reply = { ...current, rewardCoins: 100 }
  await assert.rejects(api.unlock(user.id, 'frog', { skin: 'mint' }, 1), { status: 422 })
})

test('name checks and claims require exact responses and matching HTTP failures', async (t) => {
  browser(t)
  const api = new AccountAPI(new URL(accountHost))
  const check = () => api.checkHandle(user.id, claimed.name)
  const submit = () => api.claimHandle(user.id, claimed.name)
  let reply: unknown
  let status = 200
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json(reply, { status }))
  const available = { available: true, valid: true }
  for (reply of [available, { available: false, valid: true, reason: 'taken' }])
    assert.deepEqual(await check(), reply)
  for (reply of [
    { valid: true },
    { available: 1, valid: true },
    { available: true, valid: false },
    { ...available, reason: 'taken' },
    { available: false, valid: false, reason: 'taken' },
    { available: false, valid: true, reason: 'unknown' },
    { ...available, user },
  ])
    await assert.rejects(check(), { status: 422 })
  for (reply of [
    null,
    {},
    { handle: 1 },
    { handle: '' },
    { handle: ' SkyFox ' },
    { handle: 'Other' },
    named,
    { error: 'taken' },
  ])
    await assert.rejects(submit(), { status: 422 })
  for (const [code, error] of [
    [400, 'invalid'],
    [409, 'taken'],
  ] as const) {
    status = code
    reply = { ok: false, error }
    assert.deepEqual(await submit(), { error })
    await assert.rejects(check(), { status })
    for (reply of [
      { error },
      { ok: true, error },
      { ok: false, error, user },
      { ok: false, error: code === 400 ? 'taken' : 'invalid' },
    ])
      await assert.rejects(submit(), { status })
  }
  reply = { ok: false, error: 'taken' }
  for (status of [401, 403, 429, 503]) {
    await assert.rejects(check(), { status })
    await assert.rejects(submit(), { status })
  }
  const blocked = new AccountAPI(new URL('https://www.stmharry.io/'))
  const calls = mock.mock.callCount()
  await assert.rejects(blocked.checkHandle(user.id, claimed.name), { status: 404 })
  await assert.rejects(blocked.claimHandle(user.id, claimed.name), { status: 404 })
  assert.equal(mock.mock.callCount(), calls)
})

test('private friend requests bind to the current account and accept only game handles and valid seats', async (t) => {
  browser(t)
  const api = new AccountAPI(new URL(projectSite))
  const match = 'r'.repeat(32)
  let data: object = { players: [{ seat: 4, name: 'Snow' }] }
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, accountHost + '/api/account/friends')
    assert.equal(new Headers(options.headers).get('X-Milky-Account'), user.id)
    assert.equal(options.cache, 'no-store')
    assert.equal(options.credentials, 'include')
    return Response.json(data)
  })
  assert.deepEqual(await api.teammates(user.id, match), [{ seat: 4, name: 'Snow' }])
  for (const players of [[{ seat: 0, name: 'F' }], [{ seat: 1, name: '<img>' }], Array(2).fill({ seat: 8, name: 'Fox' })]) {
    data = { players }
    await assert.rejects(api.teammates(user.id, match))
  }
  data = { ok: true }
  assert.ok(await api.changeFriend(user.id, { match, seat: 4 }))
  data = { names: ['Cloud', 'Snow'] }
  assert.deepEqual(await api.friends(user.id), ['Cloud', 'Snow'])
  data = { names: ['Cloud', 'Cloud'] }
  await assert.rejects(api.friends(user.id))
})
