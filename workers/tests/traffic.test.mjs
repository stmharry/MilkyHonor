import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { accountHost } from '../../src/account-types.ts'
import { D1Sessions } from '../sessions.ts'

globalThis.__REVISION__ = globalThis.__RELEASE__ = 'fixture'
const { default: edge } = await import('../edge.ts')

function limiter(limit) {
  const counts = new Map()
  return {
    counts,
    async limit({ key }) {
      counts.set(key, (counts.get(key) ?? 0) + 1)
      return { success: counts.get(key) <= limit }
    },
  }
}

test('twelve verified accounts can share a network without social polls consuming discovery or speech capacity', async (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec('CREATE TABLE sessions (key TEXT PRIMARY KEY, expires INTEGER NOT NULL, data TEXT NOT NULL)')
  const DB = {
    prepare(sql) {
      const stmt = db.prepare(sql)
      return { bind: (...values) => ({ run: () => stmt.run(...values), first: async () => stmt.get(...values) }) }
    },
    batch: async (statements) => statements.map((stmt) => stmt.run()),
  }
  const secret = () => randomBytes(32).toString('base64url')
  const env = {
    DB,
    AUTH_SESSION_SECRET: secret(),
    GOOGLE_CLIENT_ID: secret(),
    GOOGLE_CLIENT_SECRET: secret(),
    API_TRAFFIC: limiter(960),
    TRAFFIC: limiter(240),
    LOBBY: { fetch: async (url, { body }) => Response.json({ ok: true, account: JSON.parse(body).id }) },
  }
  const sessions = new D1Sessions(DB, env.AUTH_SESSION_SECRET)
  const clients = []
  for (let i = 0; i < 12; i++) {
    const id = i.toString(16).padStart(24, '0')
    const token = await sessions.issue({ id, name: 'Test', picture: '' })
    clients.push({
      authorization: 'Bearer ' + token,
      'X-Milky-Account': id,
      'CF-Connecting-IP': '2001:db8:55:7::' + (i + 1),
    })
  }
  const api = (headers) => edge.fetch(new Request(accountHost + '/api/account/social', { headers }), env, {})
  // More than 240 API requests, even before the idle polling backoff kicks in.
  for (const headers of clients) {
    for (let n = 0; n < 21; n++) {
      const result = await api(headers)
      assert.equal(result.status, 200)
      assert.equal((await result.json()).account, headers['X-Milky-Account'])
    }
    assert.equal(env.TRAFFIC.counts.get('account:' + headers['X-Milky-Account']), 21)
  }
  const key = '2001:db8:55:7::/64'
  assert.deepEqual([...env.API_TRAFFIC.counts], [[key, 252]])
  assert.equal(env.TRAFFIC.counts.has(key), false)
  // Changing the claim does not let an over-limit player charge a neighbor.
  env.TRAFFIC.counts.set('account:' + clients[0]['X-Milky-Account'], 240)
  assert.equal((await api(clients[0])).status, 429)
  assert.equal((await api({ ...clients[0], 'X-Milky-Account': clients[1]['X-Milky-Account'] })).status, 401)
  assert.equal(env.TRAFFIC.counts.get('account:' + clients[1]['X-Milky-Account']), 21)
  assert.equal((await api(clients[1])).status, 200)
  env.API_TRAFFIC.counts.set(key, 960)
  assert.equal((await api(clients[1])).status, 429)
  assert.equal((await api({ ...clients[1], 'CF-Connecting-IP': '2001:db8:55:8::1' })).status, 200)
})
