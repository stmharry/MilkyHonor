import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import test from 'node:test'
import { D1Sessions } from '../sessions.ts'
import { runtime } from './runtime.mjs'
import { pick, socket } from './support.mjs'

const random = () => randomBytes(32).toString('base64url')
const party = { type: 'queue:party', mode: 'ranked', primary: 'mid', secondary: 'fill', allowBots: true, pick }

test('regional ranked party hands off private seats and only the signed owner can recover a seat', async (t) => {
  const secrets = { AUTH_SESSION_SECRET: random(), GOOGLE_CLIENT_ID: random(), GOOGLE_CLIENT_SECRET: random() }
  const { db, mf, origin } = await runtime({ secrets, lobbySecrets: { QUEUE_MODE: 'regional' } })
  t.after(() => mf.dispose())
  const sessions = new D1Sessions(db, secrets.AUTH_SESSION_SECRET)
  const privateValues = []
  async function member(id, name) {
    const token = await sessions.issue({ id, name, picture: '' })
    privateValues.push(id, token)
    const cookie = '__Host-mh_session=' + token
    const res = await fetch(origin + '/api/account/name', {
      method: 'POST',
      headers: { cookie, origin, 'X-Milky-Account': id, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    })
    assert.equal(res.status, 200)
    return { headers: { cookie } }
  }
  const owner = await member('a'.repeat(24), 'Cloud')
  const friend = await member('b'.repeat(24), 'Mint')
  const outsider = await member('c'.repeat(24), 'Rain')
  const queue = (options) => socket(t, origin, '/ws?queue=1', options)
  const leader = await queue(owner)
  const partner = await queue(friend)
  leader.send(party)
  const invite = await leader.wait('queue:party')
  assert.equal(invite.leader, true)
  partner.send({ ...party, code: invite.code })
  const joined = await partner.wait('queue:party')
  assert.equal(joined.leader, false)
  assert.deepEqual(joined.members, ['Cloud', 'Mint'])
  await leader.wait('queue:party', (p) => p.members.length === 2)
  leader.send({ type: 'queue:start' })
  const peers = [leader, partner]
  const checks = await Promise.all(peers.map((p) => p.wait('queue:found', undefined, 20000)))
  const { matchId } = checks[0]
  assert.equal(checks[1].matchId, matchId)
  for (const peer of peers) peer.send({ type: 'queue:ready', matchId, accept: true })
  const [seat, other] = await Promise.all(peers.map((p) => p.wait('room')))
  const { code } = seat.room
  assert.equal(seat.room.queue, 'ranked')
  assert.equal(seat.room.matchId, matchId)
  assert.equal(other.room.code, code)
  assert.notEqual(other.key, seat.key)
  assert.ok(seat.token && other.token && seat.token !== other.token)

  const room = (options) => socket(t, origin, '/ws?room=' + code, options)
  const initial = await room(owner)
  initial.send({ type: 'resume', code, token: seat.token })
  assert.equal((await initial.wait('room')).key, seat.key)
  peers.push(initial)
  initial.ws.close()
  await once(initial.ws, 'close')

  for (const [options, reason] of [
    [outsider, 'expired'],
    [undefined, 'login'],
  ]) {
    const denied = await queue(options)
    denied.send({ type: 'queue:resume' })
    assert.equal((await denied.wait('queue:error')).reason, reason)
    const direct = await room(options)
    direct.send({ type: 'resume', code, token: seat.token })
    assert.equal((await direct.wait('error')).code, 'expired')
    for (const peer of [denied, direct]) {
      assert.ok(!peer.replies.some((r) => r.type === 'room'))
      for (const value of [seat.token, other.token, matchId])
        assert.ok(!JSON.stringify(peer.replies).includes(value))
    }
    peers.push(denied, direct)
  }

  const recovery = await queue(owner)
  recovery.send({ type: 'queue:resume' })
  const recovered = await recovery.wait('room')
  assert.equal(recovered.room.code, code)
  assert.equal(recovered.key, seat.key)
  const player = await room(owner)
  player.send({ type: 'resume', code, token: recovered.token })
  const resumed = await player.wait('room')
  assert.equal(resumed.key, seat.key)
  assert.equal(resumed.room.matchId, matchId)
  for (const peer of [...peers, recovery, player]) {
    const wire = JSON.stringify(peer.replies)
    for (const value of privateValues) assert.ok(!wire.includes(value), 'private account or session leaked')
  }
  assert.ok(!JSON.stringify(leader.replies).includes(other.token))
  assert.ok(!JSON.stringify(partner.replies).includes(seat.token))
})
