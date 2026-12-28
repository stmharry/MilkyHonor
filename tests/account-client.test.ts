import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test, type TestContext } from 'node:test'
import { accountHost, projectSite, safePicture } from '../src/account-types.ts'
import { takeAuthReturn } from '../src/auth-return.ts'
import { AccountAPI, accountOrigin } from '../src/meta/account-api.ts'
import { bindRoomAccount, externalRoom, roomTicket } from '../src/net/room-auth.ts'
import { Profile } from '../src/meta/profile.ts'

const user = { id: 'a'.repeat(24), name: 'Test Player', picture: '' }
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
  assert.equal(api.roomAccess(user.id), undefined)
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
