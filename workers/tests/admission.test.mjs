import assert from 'node:assert/strict'
import test from 'node:test'
import { encodeCommand } from '../../src/net/protocol.ts'
import { runtime } from './runtime.mjs'
import { eventually, pick } from './support.mjs'

// Adjacent /64s. If Miniflare substitutes loopback for the fixture, the
// second network will be refused while the first is still at capacity.
const network = '2001:db8:42:100'
const neighbor = '2001:db8:42:101'

async function fixture(t, path) {
  const { mf, origin, db } = await runtime()
  const sockets = []
  t.after(async () => {
    for (const ws of sockets) if (ws.readyState === 1) ws.close(1000)
    await mf.dispose()
  })
  async function connect(ip) {
    const response = await mf.dispatchFetch(origin + path, {
      headers: { Origin: origin, Upgrade: 'websocket', 'CF-Connecting-IP': ip },
    })
    const ws = response.webSocket
    if (ws) {
      ws.accept()
      sockets.push(ws)
    } else await response.text()
    assert.equal(response.status, ws ? 101 : 429, ip)
    return ws
  }
  return { connect, db }
}

test('LobbyDO shares 16 live sockets across an IPv6 /64 and returns one slot on close', async (t) => {
  const { connect } = await fixture(t, '/ws')
  const peers = await Promise.all(Array.from({ length: 16 }, (_, i) => connect(network + '::' + (i + 1).toString(16))))
  assert.ok(peers.every(Boolean), 'first 16 upgrades')
  const extra = network + ':ffff:ffff:ffff:ffff'
  assert.equal(await connect(extra), null, '17th upgrade in the same /64')
  assert.ok(await connect(neighbor + '::1'), 'adjacent /64 retains capacity')
  assert.ok(peers.every((ws) => ws.readyState === 1))

  peers[0].close(1000)
  await eventually(() => peers[0].readyState === 3, 'lobby close handshake')
  await eventually(() => connect(extra), 'released lobby slot')
  assert.equal(await connect(network + '::1'), null, 'only one slot was released')
})

test('room owners share three reservations per IPv6 /64 until a room retires', async (t) => {
  const { connect, db } = await fixture(t, '/ws?create=1')
  const owners = []
  for (const prefix of [network, neighbor]) {
    const attempts = await Promise.all(['::1', '::2', '::3', ':8000::4'].map((suffix) => connect(prefix + suffix)))
    const accepted = attempts.filter(Boolean)
    assert.equal(accepted.length, 3, prefix + '::/64')
    owners.push(...accepted)
  }
  const leases = () => db.prepare('SELECT count(*) AS n FROM room_leases').first('n')
  assert.equal(await leases(), 6)
  const retire = (ws) => {
    ws.send(encodeCommand({ type: 'create', mode: 'duel', pick }))
    ws.send(encodeCommand({ type: 'leave' }))
  }
  retire(owners.shift())
  await eventually(async () => (await leases()) === 5, 'room owner release')
  const replacement = await connect(network + '::5')
  assert.ok(replacement, 'released owner slot')
  owners.push(replacement)
  assert.equal(await connect(network + '::6'), null, 'only one owner slot was released')
  for (const ws of owners) retire(ws)
  await eventually(async () => (await leases()) === 0, 'room cleanup')
})
