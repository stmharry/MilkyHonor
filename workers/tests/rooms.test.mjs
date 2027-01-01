import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runRooms } from './room-scenario.mjs'
import { runtime } from './runtime.mjs'

test('assembled Workers run three modes with fog, reconnection, delayed TV and a live allocation switch', async (t) => {
  const { mf, db, origin } = await runtime()
  t.after(() => mf.dispose())
  const lease = (code) => db.prepare('SELECT slot FROM room_leases WHERE code=?').bind(code).first('slot')
  const health = () => fetch(origin + '/health').then((res) => res.json())
  const first = await health()
  assert.ok(first.ok)
  assert.equal(first.lobby.active, 'a')
  assert.ok(first.lobby.budgetRevision)
  assert.equal(first.lobby.budgetRevision, first.lobby.revision)
  assert.equal(first.lobby.queueRevision, first.lobby.revision)
  assert.equal(first.rooms.a.slot, 'a')
  assert.equal(first.rooms.b.slot, 'b')
  let original
  const report = await runRooms(origin, {
    async flip(code) {
      original = code
      assert.equal(await lease(original), 'a')
      const rooms = (await (await fetch(origin + '/lan')).json()).rooms
      assert.ok(rooms.some((room) => room.code === code && room.phase === 'match'))
      assert.ok(rooms.every((room) => !('members' in room || 'slot' in room || 'accounts' in room)))
      await db.prepare("UPDATE runtime_state SET value='b' WHERE key='ACTIVE_ROOM_SLOT' AND value='a'").run()
      assert.equal((await health()).lobby.active, 'b')
    },
    async verifyNew(code) {
      assert.equal(await lease(original), 'a')
      assert.equal(await lease(code), 'b')
    },
  })
  assert.equal(report.protocol, first.edge.protocol)
  assert.equal(report.results.length, 3)
  assert.ok(report.results[0].verifiedNew)
  for (const result of report.results) t.diagnostic(JSON.stringify(result))
})
