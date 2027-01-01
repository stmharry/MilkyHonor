import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { accountHost, projectSite, stagingHost } from '../src/account-types.ts'
import { AccountAPI } from '../src/meta/account-api.ts'
import { decodeCommand, VERSION } from '../src/net/protocol.ts'
import { bindRoomAccount } from '../src/net/room-auth.ts'
import { Watch } from '../src/net/watch.ts'

const socket = accountHost.replace('https:', 'wss:') + '/ws'
const code = '0123'
const ticket = 'A_-'.repeat(14) + '1'

function fixture(t: TestContext, site = projectSite) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const sockets: Socket[] = []
  class Socket {
    onopen?: () => void
    onclose?: () => void
    sent: string[] = []
    constructor(readonly url: string, readonly protocols?: string[]) { sockets.push(this) }
    send(data: string) { this.sent.push(data) }
    close() { this.onclose?.() }
  }
  for (const [key, value] of Object.entries({
    WebSocket: Socket, window: { setTimeout, clearTimeout }, location: new URL(site),
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  t.after(() => bindRoomAccount())
  function watch(pin?: string, url = socket) {
    return new Watch(url, pin, 10, { status() {}, error: assert.fail, watch() {}, play() {} })
  }
  return { sockets, watch, tick: (ms: number) => t.mock.timers.tick(ms) }
}

test('Pages guests and custom TV destinations connect synchronously without account access', (t) => {
  const { watch, sockets } = fixture(t)
  const guest = watch(code)
  assert.equal(sockets[0].url, socket + '?room=' + code)
  assert.equal(sockets[0].protocols, undefined)
  guest.dispose()
  const issue = t.mock.fn(async () => ticket)
  bindRoomAccount(accountHost, issue)
  for (const url of [
    'wss://custom.invalid/ws', stagingHost.replace('https:', 'wss:') + '/ws',
    socket.replace('/ws', '.invalid/ws'), socket.replace('/ws', ':8443/ws'),
    socket + '/more', socket + '?room=' + code,
  ]) {
    const custom = watch(undefined, url)
    assert.equal(sockets.at(-1)!.url, url)
    assert.equal(sockets.at(-1)!.protocols, undefined)
    custom.dispose()
  }
  assert.equal(issue.mock.callCount(), 0)
})

for (const origin of ['http://lan.invalid', accountHost]) {
  test(`same-origin TV on ${origin} skips tickets even with a bound account`, (t) => {
    const { watch, sockets } = fixture(t, origin)
    const issue = t.mock.fn(async () => ticket)
    bindRoomAccount(origin, issue)
    const url = origin.replace(/^http/, 'ws') + '/ws'
    const tv = watch(undefined, url)
    assert.equal(sockets[0].url, url)
    assert.equal(sockets[0].protocols, undefined)
    assert.equal(issue.mock.callCount(), 0)
    tv.dispose()
  })
}

for (const pin of [undefined, code]) {
  test(`signed-in Pages TV gets a fresh ticket for each ${pin ? 'pinned' : 'auto-follow'} upgrade`, async (t) => {
    const { watch, sockets, tick } = fixture(t)
    const tickets = [ticket, 'b'.repeat(43)]
    let issued = 0
    bindRoomAccount(accountHost, async () => tickets[issued++])
    const tv = watch(pin)
    for (const [index, value] of tickets.entries()) {
      assert.equal(issued, index + 1)
      assert.equal(sockets.length, index)
      await setImmediate()
      const ws = sockets[index]
      assert.equal(ws.url, pin ? socket + '?room=' + pin : socket)
      assert.deepEqual(ws.protocols, ['milky', 'mh.' + value])
      ws.onopen!()
      assert.deepEqual(ws.sent.map(decodeCommand), [
        { v: VERSION, type: 'spectate', delay: 10, ...(pin && { code: pin }) },
      ])
      ws.close()
      if (!index) tick(500)
    }
    tv.dispose()
    tick(30_000)
    assert.equal(issued, 2)
  })
}

test('a ticket failure or changed account opens only a guest socket and logs no credentials', async (t) => {
  const { watch, sockets } = fixture(t)
  const logs = (['log', 'warn', 'error'] as const).map(key => t.mock.method(console, key, () => {}))
  for (const issue of [
    async () => { throw Error(ticket) },
    async () => 'invalid',
    async () => { bindRoomAccount(); return ticket },
  ]) {
    bindRoomAccount(accountHost, issue)
    const tv = watch(code)
    await setImmediate()
    const ws = sockets.at(-1)!
    assert.equal(ws.url, socket + '?room=' + code)
    assert.equal(ws.protocols, undefined)
    ws.onopen!()
    assert.deepEqual(ws.sent.map(decodeCommand), [{ v: VERSION, type: 'spectate', code, delay: 10 }])
    tv.dispose()
  }
  assert.equal(sockets.length, 3)
  for (const log of logs) assert.equal(log.mock.callCount(), 0)
})

test('disposing during the first ticket or from retry status prevents later upgrades', async (t) => {
  const { watch, sockets, tick } = fixture(t)
  const issue = t.mock.fn(async () => ticket)
  bindRoomAccount(accountHost, issue)
  watch(code).dispose()
  await setImmediate()
  assert.equal(sockets.length, 0)
  const tv = new Watch(socket, undefined, 0, {
    status(state) { if (state === 'retrying') tv.dispose() },
    error: assert.fail, watch() {}, play() {},
  })
  await setImmediate()
  sockets[0].close()
  tick(500)
  assert.equal(issue.mock.callCount(), 2)
  assert.equal(sockets.length, 1)
})

test('replacing a watch during a pending reconnect discards both late tickets and guest fallbacks', async (t) => {
  const { watch, sockets, tick } = fixture(t)
  for (const fail of [false, true]) {
    let settle!: () => void
    const pending = new Promise<string>((resolve, reject) => {
      settle = () => fail ? reject(Error(ticket)) : resolve(ticket)
    })
    const old = watch(code)
    const count = sockets.length
    const issue = t.mock.fn(() => pending)
    bindRoomAccount(accountHost, issue)
    sockets.at(-1)!.close()
    tick(500)
    assert.equal(issue.mock.callCount(), 1)
    assert.equal(sockets.length, count)
    old.dispose()
    const replacement = watch(undefined, 'wss://custom.invalid/ws')
    settle()
    await setImmediate()
    assert.equal(sockets.length, count + 1)
    assert.equal(sockets.at(-1)!.url, 'wss://custom.invalid/ws')
    assert.equal(sockets.at(-1)!.protocols, undefined)
    replacement.dispose()
    bindRoomAccount()
  }
})

test('direct Pages TV can exchange a tab proof without booting a player profile', async (t) => {
  const { watch, sockets } = fixture(t)
  const page = new URL(projectSite + '?spectate=1')
  assert.equal(new AccountAPI(page).roomAccess(), undefined)
  const proof = 't'.repeat(43) + '.' + 'm'.repeat(43)
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: () => proof } })
  t.after(() => {
    if (storage) Object.defineProperty(globalThis, 'sessionStorage', storage)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  })
  const request = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, accountHost + '/auth/room')
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer ' + proof)
    return Response.json({ ticket })
  })
  const api = new AccountAPI(page)
  bindRoomAccount(api.origin, api.roomAccess())
  const tv = watch(code)
  await setImmediate()
  assert.equal(request.mock.callCount(), 1)
  assert.deepEqual(sockets[0].protocols, ['milky', 'mh.' + ticket])
  assert.equal(sockets[0].url, socket + '?room=' + code)
  tv.dispose()
})
