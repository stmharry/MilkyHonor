import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { capacity } from '../capacity.ts'

test('capacity accepts only canonical positive decimal text within each bound', () => {
  const defaults = { rooms: 64, lobbySockets: 256, liveSpeech: 32 }
  assert.deepEqual(capacity({}), defaults)
  for (const value of ['', '0', '-1', '+1', '01', ' 2', '2\n', '1.0', '1e2', '0x10', '99999', 1, null, true]) {
    assert.deepEqual(capacity({ MAX_ROOMS: value, MAX_LOBBY_SOCKETS: value, MAX_LIVE_SPEECH: value }), defaults)
  }
  assert.deepEqual(capacity({ MAX_ROOMS: '4097', MAX_LOBBY_SOCKETS: '8193', MAX_LIVE_SPEECH: '1025' }), defaults)
  assert.deepEqual(capacity({ MAX_ROOMS: '4096', MAX_LOBBY_SOCKETS: '8192', MAX_LIVE_SPEECH: '1024' }), {
    rooms: 4096,
    lobbySockets: 8192,
    liveSpeech: 1024,
  })
})

test('a custom global speech limit allows renewal and reuse across networks', async (t) => {
  const hooks = registerHooks({
    resolve(id, context, next) {
      if (id !== 'cloudflare:workers') return next(id, context)
      const source = 'export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env } }'
      return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true }
    },
  })
  t.after(() => hooks.deregister())
  globalThis.__REVISION__ = globalThis.__RELEASE__ = 'fixture'
  const { BudgetDO } = await import('../budget.ts')
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const sql = {
    exec(query, ...args) {
      const rows = db.prepare(query).all(...args)
      return { one: () => rows[0], rowsWritten: db.prepare('SELECT changes() AS n').get().n }
    },
  }
  let ready
  const ctx = { storage: { sql, transactionSync: (run) => run() }, blockConcurrencyWhile: (run) => (ready = run()) }
  const budget = new BudgetDO(ctx, { MAX_LIVE_SPEECH: '1' })
  await ready
  const a = 'a'.repeat(64)
  const b = 'b'.repeat(64)
  const id = crypto.randomUUID()
  assert.equal(budget.permit(a, id, 'acquire'), true)
  assert.equal(budget.permit(b, crypto.randomUUID(), 'acquire'), false)
  assert.equal(budget.permit(a, id, 'renew'), true)
  assert.equal(budget.permit(a, id, 'release'), true)
  assert.equal(budget.permit(b, crypto.randomUUID(), 'acquire'), true)
})

test('room and lobby limits independently refuse a second network', async (t) => {
  const { runtime } = await import('./runtime.mjs')
  const { mf, origin } = await runtime({ lobbySecrets: { MAX_ROOMS: '1', MAX_LOBBY_SOCKETS: '1' } })
  const sockets = []
  t.after(async () => {
    for (const ws of sockets) ws.close(1000)
    await mf.dispose()
  })
  for (const path of ['/ws?create=1', '/ws']) {
    for (const network of [1, 2]) {
      const response = await mf.dispatchFetch(origin + path, {
        headers: { Origin: origin, Upgrade: 'websocket', 'CF-Connecting-IP': '192.0.2.' + network },
      })
      if (response.webSocket) {
        response.webSocket.accept()
        sockets.push(response.webSocket)
      } else await response.text()
      assert.equal(response.status, network === 1 ? 101 : 429, path)
    }
  }
})
