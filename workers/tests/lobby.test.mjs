import assert from 'node:assert/strict'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { randomBytes } from 'node:crypto'
import { prices } from '../../src/meta/profile.ts'
import { D1Sessions } from '../sessions.ts'
import { D1Accounts } from '../accounts.ts'
import { runtime } from './runtime.mjs'
import { eventually, pick, socket } from './support.mjs'

const random = () => randomBytes(32).toString('base64url')
const join = { type: 'queue:join', mode: 'aram', primary: 'mid', secondary: 'fill', allowBots: true, pick }

test('LobbyDO admits two guests, runs its ready check, and relays independent seats to a private RoomDO', async (t) => {
  const { mf, origin } = await runtime()
  t.after(() => mf.dispose())
  const peers = await Promise.all([0, 1].map(() => socket(t, origin, '/ws?queue=1')))
  for (const peer of peers) peer.send(join)
  await Promise.all(peers.map((p) => p.wait('queue:status', (s) => s.count === 2)))
  const checks = await Promise.all(peers.map((p) => p.wait('queue:found', undefined, 17500)))
  assert.equal(checks[0].matchId, checks[1].matchId)
  for (const p of peers) p.send({ type: 'queue:ready', matchId: checks[0].matchId, accept: true })
  const seats = await Promise.all(peers.map((p) => p.wait('room')))
  assert.equal(seats[0].room.code, seats[1].room.code)
  assert.notEqual(seats[0].token, seats[1].token)
  assert.ok(seats.every((s) => s.room.queue === 'aram' && s.token && s.room.aram))
  const [a, b] = await Promise.all(
    seats.map(async ({ token, room: { code } }) => {
      const p = await socket(t, origin, '/ws?room=' + code)
      p.send({ type: 'resume', token, code })
      return p.wait('room')
    }),
  )
  assert.equal(a.key, seats[0].key)
  assert.equal(b.key, seats[1].key)
  assert.deepEqual((await (await fetch(origin + '/lan')).json()).rooms, [])
  const code = a.room.code
  const tv = await socket(t, origin, '/ws?room=' + code)
  tv.send({ type: 'spectate', code, delay: 0 })
  assert.equal((await tv.wait('error')).code, 'not-found')
  assert.equal(
    tv.replies.find((r) => r.ttsToken),
    undefined,
  )
})

for (const flag of ['0', '1']) test(`D1 consent, gift races, presence, invites and logout with D1_READ_REPLICAS=${flag}`, async (t) => {
  const secrets = { AUTH_SESSION_SECRET: random(), GOOGLE_CLIENT_ID: random(), GOOGLE_CLIENT_SECRET: random() }
  const { db, mf, origin } = await runtime({
    secrets: { ...secrets, D1_READ_REPLICAS: flag },
    lobbySecrets: { D1_READ_REPLICAS: flag, ROOM_CODE_LENGTH: flag === '1' ? '6' : '4' },
    roomSecrets: { D1_READ_REPLICAS: flag },
  })
  t.after(() => mf.dispose())
  const sessions = new D1Sessions(db, secrets.AUTH_SESSION_SECRET)
  const accounts = new D1Accounts(db)
  async function member(id, name) {
    const token = await sessions.issue({ id, name, picture: '' })
    const cookie = '__Host-mh_session=' + token
    const headers = { cookie, origin, 'X-Milky-Account': id, 'Content-Type': 'application/json' }
    async function api(path, data) {
      const res = await fetch(origin + path, { headers, method: data ? 'POST' : 'GET', body: JSON.stringify(data) })
      assert.equal(res.status, 200, path)
      return res.json()
    }
    await api('/api/account/name', { name })
    const social = (action) => api('/api/account/social', action)
    return { api, cookie, social, id, name }
  }
  const a = await member('a'.repeat(24), 'Cloud')
  const b = await member('b'.repeat(24), 'Mint')
  assert.ok((await a.social({ kind: 'request', name: b.name })).ok)
  assert.ok((await b.social({ kind: 'accept', name: a.name })).ok)
  const gifts = await Promise.all([1, 2].map(() => a.social({ kind: 'coins', name: b.name })))
  assert.equal(gifts.filter((g) => g.ok).length, 1)
  const gift = (await b.social()).state.received[0]
  const before = (await accounts.read(b.id)).profile.coins
  await Promise.all([1, 2].map(() => b.social({ kind: 'claim', id: gift.id })))
  assert.equal((await accounts.read(b.id)).profile.coins, before + 20)
  const coins = (await accounts.read(a.id)).profile.coins
  const purchases = await Promise.all([1, 2].map(() => a.social({ kind: 'gift', name: b.name, item: 'mint' })))
  assert.equal(purchases.filter((g) => g.ok).length, 1)
  assert.equal((await accounts.read(a.id)).profile.coins, coins - prices.mint)
  assert.ok((await accounts.read(b.id)).profile.owned.includes('mint'))
  const player = await socket(t, origin, '/ws?create=1', { headers: { cookie: a.cookie } })
  player.send({ type: 'create', mode: 'duel', pick })
  const { room } = await player.wait('room')
  assert.equal(room.members[0].name, a.name)
  assert.equal(room.code.length, flag === '1' ? 6 : 4)
  await eventually(async () => (await b.social()).state.friends[0].status === 'lobby', 'room presence')
  assert.ok((await a.social({ kind: 'invite', target: 'room', code: room.code, name: b.name })).ok)
  const { state } = await b.social()
  assert.ok(state.invites.some((i) => i.code === room.code && i.kind === 'room'))
  assert.equal(JSON.stringify(state).includes(a.id), false)
  assert.equal(
    (await fetch(origin + '/auth/logout', { method: 'POST', headers: { origin, cookie: a.cookie } })).status,
    200,
  )
  await eventually(() => player.ws.readyState === 3, 'game socket revocation')
  await eventually(async () => !(await b.social()).state.invites.length, 'invite revocation')
  assert.equal((await fetch(origin + '/api/profile', { headers: { cookie: a.cookie } })).status, 401)
})

test('unhinted clients and auto-follow TV retain the original v19 protocol', async (t) => {
  const { mf, origin } = await runtime()
  t.after(() => mf.dispose())
  const host = await socket(t, origin, '/ws')
  const tv = await socket(t, origin, '/ws')
  tv.send({ type: 'spectate', delay: 0 })
  assert.equal((await tv.wait('watch')).auto, true)
  host.send({ type: 'create', mode: 'classic', pick })
  const { room } = await host.wait('room')
  await tv.wait('watch', (w) => w.auto && w.room?.code === room.code)
  assert.ok(!host.replies.find((r) => r.ttsToken))
  host.send({ type: 'leave' })
})

test('hibernating the coordinator and an idle room preserves the host socket and releases the lease on leave', async (t) => {
  const { mf, origin, db } = await runtime()
  t.after(() => mf.dispose())
  const host = await socket(t, origin, '/ws?create=1')
  host.send({ type: 'create', mode: 'classic', pick })
  const { room } = await host.wait('room')
  const lease = () => db.prepare('SELECT generation,slot FROM room_leases WHERE code=?').bind(room.code).first()
  const { slot, generation } = await lease()
  const info = async () => {
    // Leave room for two full POP cache windows within the public discovery limit.
    await delay(100)
    return (await (await fetch(origin + '/lan')).json()).rooms.find((r) => r.code === room.code)
  }
  await eventually(async () => (await info())?.mode === 'classic', 'admit classic')
  const service = 'honor-of-naiwa-rooms-' + slot
  const instance = { name: room.code + '.' + generation, webSockets: 'hibernate' }
  await mf.unsafeEvictDurableObject(service, 'RoomDO', instance)
  await mf.unsafeEvictDurableObject('honor-of-naiwa-lobby', 'LobbyDO', { name: 'main', webSockets: 'hibernate' })
  assert.equal((await info()).mode, 'classic')
  host.send({ type: 'battlefield', mode: 'duel' })
  await host.wait('room', (reply) => reply.room.mode === 'duel')
  await eventually(async () => (await info())?.mode === 'duel', 'restored host')
  host.send({ type: 'leave' })
  await eventually(async () => !(await lease()), 'retirement')
  await eventually(async () => !(await info()), 'expired directory snapshot')
})
