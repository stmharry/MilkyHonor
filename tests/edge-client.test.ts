import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test, type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { accountHost, projectSite, stagingHost } from '../src/account-types.ts'
import { speechEndpoint } from '../src/broadcast/speech.ts'
import { AccountAPI } from '../src/meta/account-api.ts'
import type { Room, RoomEvents } from '../src/net/api.ts'
import { Client } from '../src/net/client.ts'
import { decodeCommand, encodeReply, type Command, type Reply } from '../src/net/protocol.ts'
import { bindRoomAccount, externalRoom, roomTicket } from '../src/net/room-auth.ts'
import { Watch } from '../src/net/watch.ts'
import { Game } from '../src/sim/game.ts'
import type { PickConfig, Session } from '../src/sim/types.ts'
import { endpoint, routedSocket } from '../src/ui/lobby/address.ts'
import { roomOrigin, roomSocket } from '../src/ui/lobby/origin.ts'

const code = '0123', token = 'ab_-'.repeat(8)
const pick: PickConfig = { name: 'A', hero: 'frog', team: 0, lane: 'mid', spell: 'flash' }
const room: Room = {
  code, host: 'me', round: 1, phase: 'lobby', mode: 'classic', banned: [],
  members: [{ ...pick, key: 'me', ready: false, connected: true }],
}
const matched: Room = { ...room, queue: 'ranked', matchId: 'matched-00000001' }
const join = {
  type: 'queue:join', mode: 'ranked', primary: 'mid', secondary: 'fill', allowBots: true, pick,
} as const
const resume = { type: 'resume', code, token }

function fixture(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 })
  t.mock.method(performance, 'now', () => Date.now())
  const sockets: Socket[] = []
  class Socket {
    static OPEN = 1
    readyState = 0
    bufferedAmount = 0
    sent: Command[] = []
    onopen?: () => void
    onmessage?: (event: { data: string | Uint8Array }) => void
    onclose?: (event: { code: number }) => void
    constructor(readonly url: string, readonly protocols?: string[]) { sockets.push(this) }
    open() {
      this.readyState = Socket.OPEN
      this.onopen?.()
    }
    send(data: string | Uint8Array) {
      const { v, ...command } = decodeCommand(data)
      assert.equal(v, 19)
      this.sent.push(command)
    }
    receive(reply: Reply) { this.onmessage?.({ data: encodeReply(reply) }) }
    close(code = 1006) {
      this.readyState = 3
      this.onclose?.({ code })
    }
  }
  for (const [key, value] of Object.entries({
    WebSocket: Socket, window: { setTimeout, clearTimeout }, sessionStorage: { getItem: () => null }, localStorage: undefined,
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  t.after(() => bindRoomAccount())
  const rooms: Room[] = [], sessions: Session[] = [], statuses: string[] = []
  const events: RoomEvents = {
    waitForScene: true,
    status: (s) => statuses.push(s),
    error: assert.fail,
    room: (r) => rooms.push(r),
    play: (session) => sessions.push(session),
  }
  return { sockets, events, rooms, sessions, statuses, tick: (ms: number) => t.mock.timers.tick(ms) }
}

function testOnBothHosts(
  title: string,
  run: (t: TestContext, origin: string, socket: string) => void | Promise<void>,
) {
  for (const origin of [accountHost, stagingHost]) {
    const host = new URL(origin).host
    test(`${host} ${title}`, t => run(t, origin, `wss://${host}/ws`))
  }
}

test('Pages routes rooms through the official account socket', () => {
  for (const base of [projectSite, 'https://stmharry.github.io/MilkyHonor/']) {
    const page = new URL(base + '?server=elsewhere.test&room=0123#auth=secret')
    assert.equal(roomOrigin(page), accountHost)
    assert.equal(routedSocket(roomSocket(page), 'queue'), 'wss://honor-of-naiwa.stmharry.io/ws?queue=1')
  }
})

testOnBothHosts('adds routing hints only to the exact room socket', async (t, origin, socket) => {
  const { sockets, events, rooms } = fixture(t)
  const page = new URL(origin + '/?room=0123&server=elsewhere.test')
  const api = new AccountAPI(page)
  assert.equal(api.origin, origin)
  assert.equal(new URL(await api.authorize(false)).searchParams.get('return'), origin + '/')
  assert.equal(roomOrigin(page), origin)
  assert.equal(roomSocket(page), socket)
  assert.equal(endpoint(page, null), socket)
  assert.equal(speechEndpoint(socket), origin + '/tts')
  assert.equal(routedSocket(socket), socket)
  assert.throws(() => endpoint(page, socket + '?room=0123'))
  for (const room of ['0AB1', '01234', 'A1B2C3'])
    assert.equal(routedSocket(socket, { room }), socket + '?room=' + room)
  for (const room of ['', '123', '0123456', '0123\n', '0123&token=other', '0123#secret', '12e3'])
    assert.throws(() => routedSocket(socket, { room }), /Invalid room/)
  const client = new Client(events)
  t.after(() => client.dispose())
  for (const url of [socket + '?queue=1', socket + '#secret']) {
    assert.equal(routedSocket(url, 'create'), url)
    assert.throws(() => client.connect(url))
  }
  bindRoomAccount(origin, async () => assert.fail('ticket requested for another host'))
  for (const url of [
    'ws://localhost:7865/ws', 'ws://192.168.1.1/ws', 'wss://game.test/ws',
    `wss://${page.host}.example/ws`, origin.replace('https:', 'ws:') + '/ws',
    socket + '/extra', socket.replace('/ws', ':8443/ws'),
  ]) {
    assert.equal(routedSocket(url, 'create'), url)
    assert.equal(routedSocket(url, { room: code }), url)
    client.connect(url, 'queue')
    const ws = sockets.at(-1)!
    assert.equal(ws.url, url)
    assert.equal(ws.protocols, undefined)
    ws.open()
    client.queue(join)
    ws.receive({ type: 'room', key: 'me', room: matched, token })
    assert.equal(sockets.at(-1), ws)
    assert.equal(ws.readyState, 1)
    assert.deepEqual(rooms.pop(), matched)
  }
})

function bindTestAccount(t: TestContext, origin: string) {
  const api = new AccountAPI(new URL(origin))
  const id = 'a'.repeat(24)
  let issued = 0
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, origin + '/auth/room')
    assert.equal(init.method, 'POST')
    assert.equal(init.credentials, 'include')
    const headers = new Headers(init.headers)
    assert.equal(headers.get('X-Milky-Account'), id)
    assert.equal(headers.has('Authorization'), false)
    return Response.json({ ticket: String(++issued).repeat(43) })
  })
  bindRoomAccount(origin, api.roomAccess(id))
  return () => issued
}

testOnBothHosts('binds create, join and reconnect tickets to the base socket', async (t, origin, socket) => {
  const { sockets, events, rooms, statuses, tick } = fixture(t)
  bindTestAccount(t, origin)
  const otherHost = origin === accountHost ? stagingHost : accountHost
  assert.equal(externalRoom(socket), false)
  assert.equal(roomTicket(socket + '?create=1'), undefined)
  assert.equal(roomTicket(roomSocket(new URL(otherHost))), undefined)
  const client = new Client(events)
  t.after(() => client.dispose())
  client.connect(socket, 'create')
  await setImmediate()
  const create = sockets[0]
  assert.equal(create.url, socket + '?create=1')
  create.open()
  client.create('classic', pick)
  assert.deepEqual(create.sent, [{ type: 'create', mode: 'classic', pick, difficulty: 'normal' }])
  create.receive({ type: 'room', key: 'me', room, token })
  create.close()
  tick(500)
  await setImmediate()
  const retry = sockets[1]
  assert.equal(retry.url, socket + '?room=0123')
  retry.open()
  assert.deepEqual(retry.sent, [resume])
  retry.receive({ type: 'room', key: 'me', room, token })
  assert.deepEqual(rooms, [room, room])
  assert.deepEqual(statuses, ['connecting', 'open', 'retrying', 'open'])
  client.connect(socket, { room: code })
  await setImmediate()
  const manual = sockets[2]
  assert.equal(manual.url, socket + '?room=0123')
  manual.open()
  client.join(code, pick)
  assert.deepEqual(manual.sent, [{ type: 'join', code, pick }])
  assert.deepEqual(sockets.map(ws => ws.protocols), [1, 2, 3].map(n => ['milky', 'mh.' + String(n).repeat(43)]))
})

for (const command of [join, { ...join, type: 'queue:party', code: '9876' }, { type: 'queue:resume' }] as const) {
  testOnBothHosts(`${command.type} transfers once and retries the room directly`, async (t, origin, socket) => {
    const { sockets, events, rooms, sessions, statuses, tick } = fixture(t)
    const issued = bindTestAccount(t, origin)
    let adopted = 0
    const client = new Client({
      status(state) { if (state === 'open') client.queue(command) },
      error: assert.fail,
      play: () => assert.fail('queue received a frame'),
      room(r, key) {
        adopted++
        client.adopt(events, r, key)
      },
    })
    t.after(() => client.dispose())
    client.connect(socket, 'queue')
    await setImmediate()
    const queue = sockets[0]
    assert.equal(queue.url, socket + '?queue=1')
    queue.open()
    const offer = { type: 'room', room: matched, key: 'me' } as const
    queue.receive(offer)
    assert.equal(issued(), 1)
    const late = queue.onmessage!
    queue.receive({ ...offer, token })
    assert.equal(queue.readyState, 3)
    assert.deepEqual(queue.sent, [command])
    late({ data: encodeReply({ ...offer, token }) })
    await setImmediate()
    assert.equal(adopted, 0)
    assert.equal(sockets.length, 2)
    let direct = sockets[1]
    direct.open()
    assert.deepEqual(direct.sent, [resume])
    if (command.type === 'queue:resume') {
      direct.close()
      tick(500)
      await setImmediate()
      direct = sockets[2]
      direct.open()
      assert.deepEqual(direct.sent, [resume])
    }
    const fresh: Room = { ...matched, phase: 'match', resultKey: matched.matchId }
    const rotated = 'r'.repeat(32)
    direct.receive({ ...offer, room: fresh, token: rotated, warmup: true })
    await setImmediate()
    assert.deepEqual(direct.sent, [resume])
    assert.equal(adopted, 1)
    assert.deepEqual(rooms, [fresh])
    assert.equal(sockets.at(-1), direct)
    const game = new Game({ mode: 'classic', players: [pick], seed: 1 })
    const frame = { type: 'frame', frame: game.view(0), id: game.players[0], ack: 0 } as const
    direct.receive(frame)
    const session = sessions[0]
    assert.equal(session.externalRoom, false)
    assert.equal(session.resultKey, fresh.resultKey)
    const loaded = session.loaded!()
    assert.deepEqual(direct.sent.at(-1), { type: 'loaded', round: 1 })
    const next = { ...frame, frame: { ...frame.frame, tick: 1, time: 0.05 } }
    direct.receive(next)
    await loaded
    direct.close()
    tick(500)
    await setImmediate()
    const retry = sockets.at(-1)!
    retry.open()
    assert.deepEqual(retry.sent, [{ ...resume, token: rotated }])
    retry.receive({ ...offer, room: fresh })
    retry.receive(next)
    tick(8000)
    assert.equal(session.reconnecting, false)
    assert.equal(sessions.length, 1)
    assert.equal(adopted, 1)
    assert.deepEqual(statuses, ['open', 'retrying', 'open'])
    assert.equal(issued(), command.type === 'queue:resume' ? 4 : 3)
    for (const [i, ws] of sockets.entries()) {
      assert.equal(ws.url, socket + (i ? '?room=0123' : '?queue=1'))
      assert.deepEqual(ws.protocols, ['milky', 'mh.' + String(i + 1).repeat(43)])
    }
  })
}

testOnBothHosts('guest ARAM retries a stalled upgrade and adopts the live draft', (t, origin, socket) => {
  const { sockets, events, rooms, tick } = fixture(t)
  const require = createRequire(import.meta.url)
  require.extensions['.css'] = () => {}
  const { Matchmaking }: typeof import('../src/ui/matchmaking.ts') = require('../src/ui/matchmaking.ts')
  delete require.extensions['.css']
  Object.assign(globalThis, {
    location: new URL(origin),
    document: { body: { toggleAttribute() {}, removeAttribute() {} } },
  })
  const queue = new Matchmaking({
    lane: () => 'mid', pick: () => ({ ...pick }), practice: assert.fail,
    chime() {}, check() {}, refresh() {}, toast: assert.fail,
    enter(_, returning) {
      assert.equal(returning.url, socket)
      const { room, key } = returning.matched!
      returning.client.adopt!(events, room, key)
      t.after(() => returning.client.dispose())
    },
  })
  t.after(() => {
    queue.stop()
    Reflect.deleteProperty(globalThis, 'document')
    Reflect.deleteProperty(globalThis, 'location')
  })
  queue.open('aram')
  const lobby = sockets[0]
  lobby.open()
  assert.equal(lobby.sent[0].type, 'queue:join')
  const draft: Room = { ...matched, mode: 'aram', queue: 'aram', draftRemainingMs: 20_000 }
  lobby.receive({ type: 'room', key: 'me', room: draft, token })
  tick(8000)
  assert.equal(sockets[1].readyState, 3)
  tick(500)
  const direct = sockets[2]
  direct.open()
  assert.equal(rooms.length, 0)
  const current = { ...draft, draftRemainingMs: 11_500 }
  direct.receive({ type: 'room', key: 'me', room: current, token })
  assert.deepEqual(rooms, [current])
  assert.deepEqual(direct.sent, [resume])
  assert.deepEqual(sockets.map(ws => ws.url), [socket + '?queue=1', socket + '?room=0123', socket + '?room=0123'])
  assert.ok(sockets.every(ws => !ws.protocols))
})

testOnBothHosts('rejects a malformed seat or cancelled ticket during handoff', async (t, origin, socket) => {
  const { sockets, events, rooms, tick } = fixture(t)
  const client = new Client(events)
  t.after(() => client.dispose())
  client.connect(socket, 'queue')
  sockets[0].open()
  client.queue(join)
  sockets[0].receive({ type: 'room', room: matched, key: 'me', token: 'invalid' })
  assert.equal(sockets[0].readyState, 3)
  client.connect(socket, 'queue')
  sockets[1].open()
  client.queue(join)
  bindRoomAccount(origin, async () => 't'.repeat(43))
  sockets[1].receive({ type: 'room', room: matched, key: 'me', token })
  client.leave()
  await setImmediate()
  tick(30_000)
  assert.equal(rooms.length, 0)
  assert.equal(sockets.length, 2)
})

testOnBothHosts('TV routes pins and retries directly and omits hints for auto-follow', (t, origin, socket) => {
  const { sockets, tick } = fixture(t)
  bindRoomAccount(origin, async () => assert.fail('TV requested a player ticket'))
  const seen: string[] = []
  const watch = (pin?: string) => new Watch(socket, pin, 10, {
    status() {}, error: assert.fail, watch(r) { if (r) seen.push(r.code) }, play() {},
  })
  const first = watch(code)
  sockets[0].open()
  const stale = sockets[0].onmessage!
  first.dispose()
  const second = watch('4567')
  sockets[1].open()
  stale({ data: encodeReply({ type: 'watch', room, delay: 10, auto: false }) })
  sockets[1].receive({ type: 'watch', room: { ...room, code: '4567' }, delay: 10, auto: false })
  sockets[1].close()
  tick(500)
  sockets[2].open()
  second.dispose()
  const auto = watch()
  sockets[3].open()
  auto.dispose()
  assert.deepEqual(seen, ['4567'])
  assert.deepEqual(sockets.map(ws => ws.url), [socket + '?room=0123', socket + '?room=4567', socket + '?room=4567', socket])
  for (const [i, pin] of [code, '4567', '4567', undefined].entries()) {
    assert.equal(sockets[i].protocols, undefined)
    assert.deepEqual(sockets[i].sent, [{ type: 'spectate', delay: 10, ...(pin && { code: pin }) }])
  }
})
