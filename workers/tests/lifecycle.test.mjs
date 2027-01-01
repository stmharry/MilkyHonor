import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { encodeCommand } from '../../src/net/protocol.ts'
import { Queue } from '../../server/queue.ts'
import { D1Accounts } from '../accounts.ts'
import { pick } from './support.mjs'
import { Directory } from '../directory.ts'
import { putState, readState } from '../state.ts'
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
const { LobbyDO, QueueDO } = await import('../lobby.ts')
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
  lobby.queue.linked = (p) => p.id === 'queue'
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
  assert.equal(ctx.writes.filter((k) => k === 'queue' || k === 'routing').length, 0)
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
  lobby.presence.importState({ version: 1, leases: [], pending })
  await poll()
  assert.deepEqual(readState(ctx.storage, 'presence'), { version: 1, leases: [], pending })
  const before = ctx.writes.length
  await poll()
  assert.equal(ctx.writes.length, before)
  lobby.presence.importState({ version: 1, leases: [], pending: [] })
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
  const peers = new Map([...lobby.peers.values()].map((p) => [p.id, p]))
  const code = lobby.launch({ players: [...peers.keys()].map((peer) => ({ peer })), parties: [], mode: 'aram' }, 'global', peers)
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

const party = { type: 'queue:party', mode: 'aram', primary: 'mid', secondary: 'fill', allowBots: true, pick }
function queued(id, region, props) {
  const ws = socket(id, { locationHint: region, origin: 'https://example.test', ...props })
  ws.replies = []
  ws.send = (data) => ws.replies.push(JSON.parse(data))
  return ws
}

function matchmaker(sockets, mode) {
  const ctx = context(sockets)
  const steps = []
  const shards = new Map()
  const network = {
    drop: 0,
    getByName(...args) {
      const [name] = args
      if (!shards.has(name)) shards.set(name, context())
      const doCtx = shards.get(name)
      return {
        async step(request) {
          steps.push({ args, request: structuredClone(request) })
          const result = new QueueDO(doCtx, {}).step(structuredClone(request))
          if (network.drop > 0) {
            network.drop--
            throw Error('dropped response')
          }
          return result
        },
      }
    },
  }
  ctx.exports = { QueueDO: network }
  const open = () => new LobbyDO(ctx, { QUEUE_MODE: mode })
  return { ctx, open, network, steps }
}

test('regional parties pin a second region, exclude duplicate guests and survive hibernation without polling', async (t) => {
  t.mock.method(Date, 'now', () => 10_000)
  const leader = queued('leader', 'weur', { fishAllowed: true, owned: ['secret'] })
  const member = queued('joiner', 'apac')
  const other = queued('other', 'wnam')
  const { ctx, open, network, steps } = matchmaker([leader, member, other], 'regional')
  let lobby = open()
  const send = (ws, packet) => lobby.webSocketMessage(ws, encodeCommand(packet))
  network.drop = 1
  const guestKey = 'a'.repeat(32)
  await send(leader, { ...party, guestKey })
  assert.deepEqual(steps[0], steps[1])
  assert.deepEqual(steps[0].args, ['weur', { locationHint: 'weur' }])
  assert.equal(leader.replies.length, 1)
  const code = leader.replies[0].code
  const invite = lobby.queue.invitation(lobby.peers.get(leader))
  assert.equal(invite.destination.code, code)
  await send(other, { ...party, guestKey })
  assert.equal(other.replies.at(-1).reason, 'busy')
  await send(other, party)
  assert.deepEqual(steps.at(-1).args, ['wnam', { locationHint: 'wnam' }])
  assert.deepEqual(steps.at(-1).request.blockedCodes, [code])
  await send(member, { ...party, code })
  assert.equal(steps.at(-1).args[0], 'weur')
  assert.equal(member.replies.at(-1).members.length, 2)
  assert.ok(!/(fishAllowed|locationHint|2001:db8|example\.test|secret|sessionKey|owned)/.test(JSON.stringify(steps.map(s => s.request))))
  const count = steps.length
  lobby = open()
  await ctx.flush()
  assert.deepEqual(lobby.queue.invitation(lobby.peers.get(leader)), invite)
  await lobby.alarm()
  assert.deepEqual((await lobby.queue.status()).queues, { ranked: 0, aram: 0 })
  assert.equal(steps.length, count)
  await send(leader, { type: 'queue:start' })
  assert.equal((await lobby.queue.status()).queues.aram, 2)
  await send(member, { type: 'queue:cancel' })
  assert.equal(steps.at(-1).args[0], 'weur')
  assert.equal((await lobby.queue.status()).queues.aram, 1)
})

test('the legacy QueueState migrates once and a lost adoption reply replays after restart', async (t) => {
  t.mock.method(Date, 'now', () => 10_000)
  t.mock.method(console, 'error', () => {})
  const leader = queued('leader', 'me')
  const legacyPeer = { send() {}, close() {}, buffered: () => 0 }
  const queue = new Queue({ launch: () => false, epoch: Date.now })
  queue.handle(legacyPeer, party, Date.now())
  const invite = queue.invitation(legacyPeer)
  const { ctx, open, network, steps } = matchmaker([leader])
  putState(ctx.storage, 'queue', queue.exportState(() => 'leader'))
  network.drop = 2
  open()
  await ctx.flush()
  const saved = readState(ctx.storage, 'routing')
  assert.equal(saved.pending.request.action.type, 'adopt')
  const restored = open()
  await ctx.flush()
  assert.equal(steps.length, 3)
  for (const { args, request } of steps) {
    assert.deepEqual(args, ['global'])
    assert.equal(request.id, steps[0].request.id)
  }
  assert.equal(readState(ctx.storage, 'routing').pending, undefined)
  assert.equal(readState(ctx.storage, 'queue'), undefined)
  assert.deepEqual(restored.queue.invitation(restored.peers.get(leader)), invite)
  open()
  await ctx.flush()
  assert.equal(steps.length, 3)
})

test('cancelling ranked admission while a profile is loading cannot enqueue a ghost seat', async (t) => {
  const profile = Promise.withResolvers()
  t.mock.method(D1Accounts.prototype, 'read', () => profile.promise)
  const leader = queued('owner', 'oc', { accountId: 'd'.repeat(24), expires: Date.now() + 60_000 })
  const { open, steps } = matchmaker([leader])
  const lobby = open()
  const pending = lobby.webSocketMessage(leader, encodeCommand({ ...party, mode: 'ranked' }))
  await lobby.webSocketMessage(leader, encodeCommand({ type: 'queue:cancel' }))
  profile.resolve({})
  await pending
  assert.deepEqual(leader.replies, [{ type: 'queue:cancelled' }])
  assert.equal(steps.length, 0)
  assert.ok(!lobby.queue.linked(lobby.peers.get(leader)))
})

test('a keyless guest retains the first refusal across unrelated shard operations', async (t) => {
  let now = 10000
  t.mock.method(Date, 'now', () => now)
  const guest = queued('guest', 'enam')
  const other = queued('other', 'enam')
  const { open, steps } = matchmaker([guest, other])
  const lobby = open()
  const send = (ws, packet) => lobby.webSocketMessage(ws, encodeCommand(packet))
  async function decline() {
    await send(guest, { ...party, type: 'queue:join' })
    now += 15000
    await lobby.alarm()
    const found = guest.replies.at(-1)
    assert.equal(found.type, 'queue:found')
    await send(guest, { type: 'queue:ready', matchId: found.matchId, accept: false })
    return guest.replies.at(-1).reason
  }
  assert.equal(await decline(), 'declined')
  await send(other, party)
  assert.equal(other.replies.at(-1).type, 'queue:party')
  assert.equal(await decline(), 'cooldown')
  assert.ok(steps.every(step => step.args.length === 1 && step.args[0] === 'global'))
})

test('a guest changing regions cannot reset two ready-check refusals', async (t) => {
  let now = 10000
  t.mock.method(Date, 'now', () => now)
  const a = queued('a', 'wnam')
  const b = queued('b', 'apac')
  const { open, steps } = matchmaker([a, b], 'regional')
  const lobby = open()
  const join = { ...party, type: 'queue:join', guestKey: 'e'.repeat(32) }
  const send = (ws, packet) => lobby.webSocketMessage(ws, encodeCommand(packet))
  for (const peer of [a, b]) {
    await send(peer, join)
    now += 15000
    await lobby.alarm()
    const found = peer.replies.at(-1)
    assert.equal(found.type, 'queue:found')
    await send(peer, { type: 'queue:ready', matchId: found.matchId, accept: false })
    assert.equal(peer.replies.at(-1).reason, peer === a ? 'declined' : 'cooldown')
  }
  assert.equal(steps.at(-1).args[0], 'apac')
  await send(a, join)
  assert.deepEqual(a.replies.at(-1), { type: 'queue:error', reason: 'cooldown', retryMs: 20000 })
  now += 20000
  await send(a, join)
  assert.equal(a.replies.at(-1).type, 'queue:status')
})
