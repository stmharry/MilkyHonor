import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { VERSION } from '../../src/net/protocol.ts'
import { localProtocol, rollForward, updateMode, version, withDeploymentLock } from '../../scripts/cf-project.mjs'
import { migrations } from './migrations.mjs'

test('the migration and each upload require the same unexpired D1 lock, even on an empty database', async (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec('CREATE TABLE IF NOT EXISTS runtime_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)')
  const sql = async (query) => db.prepare(query).all()
  const current = () => db.prepare("SELECT value FROM runtime_state WHERE key='WORKER_DEPLOY'").get()?.value
  const competing = () => withDeploymentLock(sql, assert.fail, assert.fail)
  await withDeploymentLock(
    sql,
    async () => {
      assert.ok(current())
      await assert.rejects(competing(), /holds the lock/)
      for (const migration of migrations) db.exec(migration)
    },
    async ({ renew, lock }) => {
      await renew()
      assert.equal((await sql('SELECT key FROM runtime_state WHERE ' + lock)).length, 1)
      assert.equal((await sql("SELECT value FROM runtime_state WHERE key='ACTIVE_ROOM_SLOT'"))[0].value, 'a')
    },
  )
  assert.equal(current(), undefined)
  await assert.rejects(
    withDeploymentLock(
      sql,
      async () => {
        throw Error('migration failed')
      },
      assert.fail,
    ),
    /migration failed/,
  )
  assert.equal(current(), undefined)
  await withDeploymentLock(
    sql,
    () => {},
    async ({ renew, lock }) => {
      db.exec("UPDATE runtime_state SET value=substr(value,1,37)||'0' WHERE key='WORKER_DEPLOY'")
      await assert.rejects(renew(), /Lost/)
      assert.equal((await sql('SELECT key FROM runtime_state WHERE ' + lock)).length, 0)
      db.exec("UPDATE runtime_state SET value='successor' WHERE key='WORKER_DEPLOY'")
    },
  )
  assert.equal(current(), 'successor')
})

function fixture(target = '--all', stale) {
  const config = { target, active: 'b', revision: 'new', protocol: localProtocol(), fingerprint: 'new-assets' }
  const old = { version: '0', revision: 'old', protocol: VERSION }
  const next = { version, revision: config.revision, protocol: VERSION }
  const h = {
    edge: { ...old },
    lobby: { ...old, budgetRevision: old.revision, active: 'b', allocations: { a: 0, b: 7 } },
    rooms: { a: { ...old }, b: { ...old } },
    buildFingerprint: 'old-assets',
  }
  const steps = []
  const ops = {
    leases(slot) {
      assert.equal(slot, 'a')
      return 0
    },
    probe(ready, timeout) {
      if (ready) {
        assert.ok(timeout > 0)
        if (steps.at(-1) === 'lobby') assert.ok(timeout > 300_000)
        if (!ready(h)) throw Error('health did not converge')
        steps.push('verified')
      }
      return h
    },
    upload(unit) {
      steps.push(unit)
      if (unit === stale) return
      Object.assign(unit === 'rooms-a' ? h.rooms.a : h[unit], next)
      if (unit === 'lobby' && stale !== 'budget') h.lobby.budgetRevision = config.revision
      if (unit === 'lobby' && stale !== 'queue') h.lobby.queueRevision = config.revision
      if (unit === 'edge') h.buildFingerprint = config.fingerprint
    },
    flip(active, spare) {
      assert.deepEqual([active, spare], ['b', 'a'])
      steps.push('flip')
      h.lobby.active = spare
    },
  }
  return { h, steps, ops, run: () => rollForward(config, ops) }
}

test('verify immediate standby and deferred coordinator before publishing assets and switching new rooms', async () => {
  assert.equal(localProtocol(), VERSION)
  assert.throws(() => localProtocol('export const VERSION = dynamic'), /Unknown/)
  assert.deepEqual(updateMode('rooms-a'), ['--durable-objects-code-update-mode', 'immediate'])
  assert.deepEqual(updateMode('lobby'), [
    '--durable-objects-code-update-mode',
    'deferred',
    '--durable-objects-code-update-max-delay',
    '300',
  ])
  assert.deepEqual(updateMode('edge'), [])
  const { h, steps, run } = fixture()
  h.rooms.b.protocol--
  h.lobby.protocol--
  h.edge.protocol--
  await run()
  assert.deepEqual(steps, [
    'rooms-a',
    'verified',
    'lobby',
    'verified',
    'edge',
    'verified',
    'verified',
    'flip',
    'verified',
  ])
  assert.equal(h.rooms.b.revision, 'old')
  assert.equal(h.lobby.allocations.b, 7)
})

test('either standby occupancy signal stops the entire rollout before any upload', async () => {
  for (const source of ['database', 'directory']) {
    const { h, steps, run, ops } = fixture()
    if (source === 'database') ops.leases = () => 1
    else h.lobby.allocations.a = 1
    await assert.rejects(run(), /not drained/)
    assert.deepEqual(steps, [])
  }
})

test('failed verification never proceeds to the next service or flips the allocation fence', async () => {
  for (const unit of ['rooms-a', 'lobby', 'budget', 'queue', 'edge']) {
    const { h, steps, run } = fixture('--all', unit)
    await assert.rejects(run(), /health/)
    assert.equal(steps.at(-1), unit === 'budget' || unit === 'queue' ? 'lobby' : unit)
    assert.equal(h.lobby.active, 'b')
  }
})

test('an edge-only update must match the active protocol, regardless of the standby revision', async () => {
  const { h, run, steps } = fixture('--edge')
  h.rooms.b.protocol--
  await assert.rejects(run(), /Protocol mismatch/)
  assert.deepEqual(steps, [])
  h.rooms.b.protocol++
  h.rooms.a.protocol--
  await run()
  assert.deepEqual(steps, ['edge', 'verified'])
  const rooms = fixture('--rooms')
  rooms.h.lobby.queueRevision = rooms.h.lobby.revision
  await rooms.run()
  assert.deepEqual(rooms.steps, ['rooms-a', 'verified', 'verified', 'flip', 'verified'])
})

test('queue drift after edge publication blocks the final allocation switch', async () => {
  const { h, ops, steps, run } = fixture()
  const upload = ops.upload
  ops.upload = (unit) => {
    upload(unit)
    if (unit === 'edge') h.lobby.queueRevision = 'old'
  }
  await assert.rejects(run(), /health/)
  assert.ok(!steps.includes('flip'))
})

test('rooms-only cutover requires both dependencies of the existing lobby', async () => {
  for (const queueRevision of [undefined, 'new']) {
    const { h, steps, run } = fixture('--rooms')
    h.lobby.queueRevision = queueRevision
    await assert.rejects(run(), /health/)
    assert.ok(!steps.includes('flip'))
  }
})
