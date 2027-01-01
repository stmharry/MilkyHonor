import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

globalThis.__REVISION__ = globalThis.__RELEASE__ = 'fixture'
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id !== 'cloudflare:workers') return next(id, context)
    const source = 'export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env } }'
    return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true }
  },
})
const { QueueDO } = await import('../queue.ts')
hooks.deregister()

const epoch = 1_800_000_000_000
const peers = [
  { id: 'a', accountId: 'alice' },
  { id: 'b', accountId: 'bob' },
]
const join = {
  type: 'queue:join',
  mode: 'aram',
  pick: { name: 'Frog', team: 0, hero: 'frog', lane: 'mid', spell: 'flash' },
  primary: 'mid',
  secondary: 'fill',
  allowBots: true,
}
const party = { ...join, type: 'queue:party' }
const command = (command, peer = 'a') => ({ type: 'command', peer, command })

function reply(result, type, peer = 'a') {
  const message = result.replies
    .filter((r) => r.peer === peer)
    .map((r) => JSON.parse(r.message))
    .find((item) => item.type === type)
  assert.ok(message, type)
  return message
}

function fixture(t) {
  let now = epoch
  t.mock.method(Date, 'now', () => now)
  const data = new Map()
  const kv = {
    get: (key) => structuredClone(data.get(key)),
    put: (key, value) => data.set(key, structuredClone(value)),
    delete: (key) => data.delete(key),
    list: ({ prefix = '' } = {}) => structuredClone([...data].filter(([key]) => key.startsWith(prefix))),
  }
  const ctx = { storage: { kv, transactionSync: (run) => run() } }
  // Force each request through persisted state, including retries.
  const open = () => new QueueDO(ctx, {})
  let serial = 0
  function step(action = { type: 'tick' }, options = {}) {
    return open().step({ id: String(++serial), action, peers, ...options })
  }
  return {
    open,
    step,
    at: (ms) => {
      now = epoch + ms
    },
  }
}

test('queue revision and idle shard', (t) => {
  const { open, step } = fixture(t)
  assert.equal(open().revision(), 'fixture')
  const { view, replies, matches, penalties } = step(undefined, { peers: [] })
  assert.deepEqual(view.counts, { ranked: 0, aram: 0 })
  assert.equal(view.next, null)
  assert.deepEqual([...view.links, ...replies, ...matches, ...penalties], [])
})

test('party creation retries preserve the invite and membership across replacement', (t) => {
  const { step } = fixture(t)
  const create = () => step(command(party), { id: 'create' })
  const first = create()
  assert.deepEqual(create(), first)
  const { code } = reply(first, 'queue:party')
  assert.match(code, /^\d{4}$/)
  const [leader] = first.view.links
  assert.deepEqual(leader.invite.destination, { kind: 'party', mode: 'aram', code })
  assert.ok(leader.invite.key)
  assert.ok(leader.party)
  const joined = step(command({ ...party, code }, 'b'))
  assert.equal(reply(joined, 'queue:party', 'b').members.length, 2)
  const { links } = step().view
  assert.deepEqual(links.map((link) => link.peer).sort(), ['a', 'b'])
  for (const link of links) assert.equal(link.party, leader.party)
  assert.deepEqual(links.find((link) => link.peer === 'a').invite, leader.invite)
  const left = step({ type: 'disconnect', peer: 'a' })
  assert.equal(reply(left, 'queue:party', 'b').leader, true)
  assert.deepEqual(
    left.view.links.map((link) => link.peer),
    ['b'],
  )
})

test('missing and revoked peers release their stored reservations', (t) => {
  const { step } = fixture(t)
  step(command(join))
  assert.equal(step(command(join, 'b')).view.counts.aram, 2)
  const restored = step(undefined, { peers: [{ id: 'b' }] })
  assert.deepEqual(restored.view.links, [])
  assert.equal(restored.view.counts.aram, 0)
  assert.equal(step(command(join)).view.counts.aram, 1)
  assert.equal(step(command(join, 'b')).view.counts.aram, 2)
})

test('restored search retains its deadline and hands off once', (t) => {
  const { step, at } = fixture(t)
  step(command(join))
  at(14_999)
  assert.equal(step().view.next, epoch + 15_000)
  at(15_000)
  const found = step()
  const { matchId, deadline } = reply(found, 'queue:found')
  assert.equal(deadline, epoch + 27_000)
  assert.equal(found.view.next, deadline)
  at(26_999)
  const accept = () => step(command({ type: 'queue:ready', matchId, accept: true }), { id: 'accept' })
  const result = accept()
  assert.equal(result.matches.length, 1)
  assert.equal(result.matches[0].matchId, matchId)
  assert.deepEqual(
    result.matches[0].players.map((player) => player.peer),
    ['a'],
  )
  assert.deepEqual(result.view.links, [])
  assert.deepEqual(accept(), result)
  at(27_000)
  assert.deepEqual(step().matches, [])
})

test('two missed checks persist a cooldown and emit one account penalty', (t) => {
  const { step, at } = fixture(t)
  for (const start of [0, 27_000]) {
    at(start)
    step(command(join))
    at(start + 15_000)
    reply(step(), 'queue:found')
    at(start + 27_000)
    const expired = step()
    assert.deepEqual(expired.matches, [])
    assert.deepEqual(expired.penalties, start ? [{ accountId: 'alice', until: epoch + 74_000 }] : [])
  }
  const blocked = step(command(join))
  assert.deepEqual(blocked.penalties, [])
  assert.deepEqual(reply(blocked, 'queue:error'), { type: 'queue:error', reason: 'cooldown', retryMs: 20_000 })
  at(74_000)
  assert.equal(step(command(join)).view.counts.aram, 1)
})
