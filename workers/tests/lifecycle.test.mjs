import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { encodeCommand } from '../../src/net/protocol.ts'
import { Directory } from '../directory.ts'
import { readState } from '../state.ts'
import { heartbeat, noContent, privateRequest } from '../transport.ts'

// Keep the real object methods and serialized attachments. The clock and
// external I/O can be advanced without five minutes of open network sockets.
globalThis.__REVISION__ = globalThis.__RELEASE__ = 'fixture'
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id !== 'cloudflare:workers') return next(id, context)
    const source = 'export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env } }'
    return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true }
  },
})
const { LobbyDO } = await import('../lobby.ts')
const { RoomDO, default: room } = await import('../room.ts')
hooks.deregister()

function socket(id, extra = {}, attached = {}) {
  let state = { client: { id, ip: '2001:db8::1', ...extra }, lastActivity: 10, ...attached }
  return {
    readyState: 1,
    deserializeAttachment: () => structuredClone(state),
    serializeAttachment(value) {
      state = structuredClone(value)
    },
    send() {},
    close(code) {
      this.closed = code
      this.readyState = 3
    },
  }
}

function context(sockets = []) {
  const waits = []
  const kv = new Map()
  const writes = []
  const alarms = []
  kv.list = ({ prefix }) => [...kv].filter(([k]) => k.startsWith(prefix))
  kv.put = (key, value) => {
    writes.push(key)
    kv.set(key, structuredClone(value))
  }
  return {
    id: { name: '1234.' + crypto.randomUUID() },
    writes,
    alarms,
    storage: {
      kv,
      setAlarm: async (at) => {
        alarms.push(at)
      },
      transactionSync: (f) => f(),
      async deleteAll() {
        writes.push('deleteAll')
        kv.clear()
      },
    },
    getWebSockets: () => sockets,
    waitUntil: (task) => waits.push(task),
    async flush() {
      while (waits.length) await Promise.all(waits.splice(0))
    },
  }
}

test('idle guest cleanup ignores pings but keeps active queues, watches, transfers and signed-in presence on D1 outage', async (t) => {
  let now = 300_009
  t.mock.method(Date, 'now', () => now)
  const faults = []
  t.mock.method(console, 'error', (event) => faults.push(event))
  const guest = socket('guest')
  const legacy = socket('legacy', {}, { lastActivity: undefined })
  const watching = socket('tv', {}, { watch: { type: 'spectate', delay: 0 } })
  const waiting = socket('queue')
  const moving = socket('transfer')
  const member = socket('member', { accountId: 'valid', sessionKey: 'key', expires: now + 500_000 })
  const ctx = context([guest, legacy, watching, waiting, moving, member])
  const lobby = new LobbyDO(ctx, {
    DB: {
      prepare() {
        throw Error('offline')
      },
    },
  })
  lobby.online.queue.linked = (p) => p.id === 'queue'
  lobby.transferring.add(lobby.peers.get(moving))
  await lobby.webSocketMessage(guest, encodeCommand({ type: 'ping', nonce: 1 }))
  await lobby.alarm()
  assert.equal(guest.readyState, 1)
  now++
  await lobby.alarm()
  await ctx.flush()
  assert.equal(guest.closed, 4001)
  for (const peer of [legacy, watching, waiting, moving, member]) assert.equal(peer.readyState, 1)
  assert.equal(ctx.alarms.at(-1), now + heartbeat)
  assert.deepEqual(faults, [{ event: 'lobby.sessions' }, { event: 'lobby.sessions' }])
  assert.equal(ctx.writes.filter((k) => k === 'queue').length, 1)
})

test('room alarms redact D1 failures and retry session revocation on the next heartbeat', async (t) => {
  let now = 10_000
  t.mock.method(Date, 'now', () => now)
  const faults = []
  t.mock.method(console, 'error', (...args) => faults.push(args))
  const member = socket('member', { accountId: 'valid', sessionKey: 'private-key', expires: now + 5 * heartbeat })
  const ctx = context([member])
  let offline = true
  const instance = new RoomDO(ctx, {
    SLOT: 'a',
    DB: {
      prepare: () => ({
        bind: () => ({
          async all() {
            if (offline) throw Error('D1 failure for private-key')
            return { results: [] }
          },
        }),
      }),
    },
  })
  instance.rooms.linked = () => true
  await instance.alarm()
  assert.equal(member.readyState, 1)
  assert.equal(ctx.alarms.at(-1), now + heartbeat)
  offline = false
  now += heartbeat
  await instance.alarm()
  assert.equal(member.deserializeAttachment().client.expires, 0)
  assert.equal(member.readyState, 3)
  assert.equal(ctx.alarms.at(-1), now + heartbeat)
  assert.deepEqual(faults, [[{ event: 'room.sessions' }]])
})

test('social polls persist only changed invitations, never the heartbeat leases', async () => {
  const ctx = context()
  const lobby = new LobbyDO(ctx, {})
  lobby.social.social = async (id, action, presence) => {
    presence.pulse(id)
    return { ok: true }
  }
  const poll = () => lobby.fetch(privateRequest('/social', { id: 'alice' }))
  await poll()
  await poll()
  assert.deepEqual(ctx.writes, [])
  const pending = [['inv', { from: 'alice', to: 'bob', key: '1234', expires: Date.now() + 10_000 }]]
  lobby.online.presence.importState({ version: 1, leases: [], pending })
  await poll()
  assert.deepEqual(readState(ctx.storage, 'presence'), { version: 1, leases: [], pending })
  const before = ctx.writes.length
  await poll()
  assert.equal(ctx.writes.length, before)
  lobby.online.presence.importState({ version: 1, leases: [], pending: [] })
  await poll()
  assert.equal(readState(ctx.storage, 'presence'), undefined)
  assert.equal(ctx.storage.kv.size, 0)
})

test('mixed rooms charge each network during allocation, after restore and until release', async () => {
  const ctx = context()
  const db = { prepare: () => ({ bind: () => ({ first: async () => ({ slot: 'a' }), run: async () => {} }) }) }
  const shared = '2001:db8::/64'
  const other = '192.0.2.10'
  ctx.storage.kv.put('room:1000', { code: '1000', owner: '2001:db8::1', slot: 'a' })
  const directory = new Directory(ctx, { DB: db })
  const mixed = new Set([other, shared])
  const first = directory.reserve(mixed)
  const second = directory.reserve(mixed)
  assert.ok(first && second)
  assert.equal(directory.reserve(mixed), undefined, 'the second network is full')
  assert.ok(directory.reserve(other), 'rejection did not charge the first network')
  const route = await directory.allocate(first)
  await directory.allocate(second)

  const restored = new Directory(ctx, { DB: db })
  assert.equal(restored.reserve('2001:db8::9'), undefined)
  assert.ok(restored.reserve(other))
  assert.equal(restored.reserve(other), undefined)
  await restored.notice({ ...route, serial: 1 })
  assert.ok(restored.reserve(mixed), 'retirement releases both networks')
  assert.equal(restored.reserve(mixed), undefined)
})

test('queue launch keeps owner networks private and uses the majority region for the first lookup', async () => {
  const sockets = ['enam', 'apac', 'apac'].map((locationHint, n) =>
    socket(String(n), { locationHint, ip: n ? '2001:db8::' + n : '192.0.2.1' }),
  )
  const ctx = context(sockets)
  const lookups = []
  const RoomDO = {
    getByName(name, options) {
      lookups.push([name, options])
      return { fetch: () => Response.json({ replies: {}, notice: {} }) }
    },
  }
  const env = {
    DB: { prepare: () => ({ bind: () => ({ first: async () => ({ slot: 'a' }) }) }) },
    ROOMS_A: { fetch: (req) => room.fetch(req, {}, { exports: { RoomDO } }) },
  }
  const lobby = new LobbyDO(ctx, env)
  lobby.directory.notice = async () => {}
  const code = lobby.launch({ players: [...lobby.peers.values()].map((peer) => ({ peer })), tickets: [], mode: 'aram' })
  await ctx.flush()
  const route = lobby.directory.lookup(code)
  assert.deepEqual(ctx.storage.kv.get('room:' + code).owners, ['192.0.2.1', '2001:db8::/64'])
  assert.ok(!('owners' in route))
  const name = code + '.' + route.generation
  assert.deepEqual(lookups, [[name, { locationHint: 'apac' }]])
  await env.ROOMS_A.fetch(privateRequest('/launch', {}, { ...route, locationHint: 'invalid' }))
  assert.deepEqual(lookups.at(-1), [name, undefined])
})

test('a match with no connections re-arms its heartbeat and a retired generation waits for all deliveries and grants', async (t) => {
  let now = 10_000
  t.mock.method(Date, 'now', () => now)
  const ctx = context()
  const notices = []
  const instance = new RoomDO(ctx, {
    SLOT: 'a',
    LOBBY: {
      async fetch(req) {
        notices.push(await req.json())
        return noContent()
      },
    },
  })
  t.after(() => clearTimeout(instance.timer))
  let summary = { hibernatable: false }
  instance.rooms.update = () => Infinity
  instance.rooms.summary = () => summary
  instance.refresh(true)
  await ctx.flush()
  assert.equal(ctx.alarms.at(-1), now + heartbeat)
  now += heartbeat
  await instance.alarm()
  assert.equal(ctx.alarms.at(-1), now + heartbeat)
  assert.equal(notices.length, 1)
  summary = undefined
  await instance.alarm()
  await ctx.flush()
  assert.equal(notices.length, 2)
  assert.ok(!notices.at(-1).summary)
  assert.equal(ctx.storage.kv.has('notice'), false)
  assert.equal(ctx.storage.kv.has('created'), false)
  assert.ok(ctx.storage.kv.has('identity'))
  instance.settlement = { pending: true, next: () => now + 30_000, drain() {} }
  await instance.alarm()
  assert.equal(ctx.alarms.at(-1), now + 30_000)
  instance.settlement.pending = false
  instance.ended.set('final', { until: now + heartbeat })
  await instance.alarm()
  assert.ok(!ctx.writes.includes('deleteAll'))
  now += heartbeat
  await instance.alarm()
  assert.equal(ctx.writes.at(-1), 'deleteAll')
  assert.equal(ctx.storage.kv.size, 0)
  assert.equal(notices.length, 2)
  ctx.id.name = undefined
  await new RoomDO(ctx, { SLOT: 'a' }).alarm()
  assert.equal(ctx.storage.kv.size, 0)
  assert.equal(ctx.writes.filter((key) => key === 'deleteAll').length, 1)
})
