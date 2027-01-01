import { encode } from '@msgpack/msgpack'
import assert from 'node:assert/strict'
import { createHmac, randomBytes } from 'node:crypto'
import test from 'node:test'
import { validOpusPacket } from '../../src/broadcast/live-packet.ts'
import { fishBudgetLimits } from '../../server/fish-budget.ts'
import { D1Sessions } from '../sessions.ts'
import { runtime } from './runtime.mjs'
import { booth, eventually, pick, socket } from './support.mjs'

const pack = (value) => Buffer.from(encode(value)).toString('base64')
// Only the upstream services are fakes. Bindings, authorization, native
// upgrades, encoding, sequencing, cache, quotas and playback bytes are real.
const provider = `
  function bytes(s) { return Uint8Array.from(atob(s), (x) => x.charCodeAt(0)) }
  let fishPosts = 0, requests = 0, clauses = 0
  export default {
    fetch(req) {
      const url = new URL(req.url)
      if (url.href === 'https://fixture.test/counts') return Response.json({ requests, clauses })
      if (url.origin === 'https://api.fish.audio') requests++
      if (url.href === 'https://fixture.test/fish-posts') return Response.json(fishPosts)
      if (url.href === 'https://api.fish.audio/v1/tts' && req.method === 'POST' && req.headers.has('Authorization')) {
        fishPosts++
        return new Response(null, { status: 403 })
      }
      const fish = url.origin === 'https://api.fish.audio' && url.pathname === '/v1/tts/live'
      const edge = url.origin === 'https://speech.platform.bing.com'
      if (!(fish || edge) || !req.headers.has('Upgrade') || fish !== req.headers.has('Authorization'))
        return new Response(null, { status: 403 })
      const [client, ws] = Object.values(new WebSocketPair())
      ws.binaryType = 'arraybuffer'
      ws.accept()
      let received = 0
      ws.addEventListener('message', ({data}) => {
        if (fish) {
          const message = new TextDecoder().decode(data)
          if (/event.text/.test(message)) { received++; clauses++ }
          if (message.includes('stop') && received) {
            ws.send(bytes('${pack({ event: 'audio', audio: new Uint8Array(1920) })}'))
            ws.send(bytes('${pack({ event: 'finish', reason: 'stop' })}'))
          }
        } else if (typeof data === 'string' && data.includes('Path:ssml')) {
          const id = /^X-RequestId:([a-f0-9]{32})/.exec(data)[1]
          const header = 'X-RequestId:' + id + '\\r\\n'
          const fields = new TextEncoder().encode(header + 'Content-Type:audio/mpeg\\r\\nPath:audio\\r\\n')
          const frame = new Uint8Array(2 + fields.length + 288)
          new DataView(frame.buffer).setUint16(0, fields.length)
          frame.set(fields, 2)
          for (const offset of [0, 144]) frame.set([255,243,100,196], 2 + fields.length + offset)
          ws.send(header + 'Path:turn.start\\r\\n\\r\\n{}')
          ws.send(frame)
          ws.send(header + 'Path:turn.end\\r\\n\\r\\n{}')
        }
      })
      return new Response(null, { status: 101, webSocket: client })
    }
  }
`

const id = 'a'.repeat(24)
const email = 'viewer@example.test'
const random = () => randomBytes(32).toString('base64url')

async function paidBooth(t, allowed, role = 'viewer') {
  const secrets = {
    FISH_AUDIO_API_KEY: random(),
    AUTH_SESSION_SECRET: random(),
    GOOGLE_CLIENT_ID: random(),
    GOOGLE_CLIENT_SECRET: random(),
    ...allowed,
  }
  const { mf, db, origin, bucket } = await runtime({ provider, secrets })
  t.after(() => mf.dispose())
  const options = {}
  for (const member of role === 'both' ? ['host', 'viewer'] : role === 'guest' ? [] : [role]) {
    const id = (member === 'viewer' && role === 'both' ? 'c' : 'a').repeat(24)
    const emailDigest = createHmac('sha256', secrets.AUTH_SESSION_SECRET)
      .update('milky-honor:email:v1\0' + email)
      .digest('hex')
    const name = member === 'host' ? 'Cloud' : 'Mist'
    const token = await new D1Sessions(db, secrets.AUTH_SESSION_SECRET).issue({ id, name, picture: '', emailDigest })
    const cookie = '__Host-mh_session=' + token
    const res = await fetch(origin + '/api/account/name', {
      method: 'POST',
      headers: { cookie, origin, 'X-Milky-Account': id, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    })
    assert.equal(res.status, 200)
    assert.equal((await res.json()).handle, name)
    options[member + 'Headers'] = { cookie }
  }
  const peers = await booth(t, origin, options)
  if (role === 'host') assert.equal(peers.room.members[0].name, 'Cloud')
  return { mf, origin, bucket, ...peers }
}

test('live Opus and overlapping speakers, ordered continuations, R2 replay and revocation', async (t) => {
  const { origin, bucket, tv, live, ttsToken } = await paidBooth(t, { FISH_AUDIO_ALLOWED_ACCOUNTS: id })
  const opening = { type: 'open', id: 1, speaker: 'lead', text: 'First hit', lang: 'en', mood: 'tense', cue: 'urgent' }
  live.send(opening)
  live.send({ ...opening, id: 2, speaker: 'cohost', mood: 'dry', text: 'A narrow escape' })
  live.send({ type: 'append', id: 1, text: 'And another', mood: 'shock', cue: 'gasp' })
  live.send({ type: 'close', id: 1 })
  live.send({ type: 'close', id: 2 })
  const [a, b] = await Promise.all([1, 2].map((id) => live.wait('end', (r) => r.id === id)))
  assert.equal(a.sent, 2)
  assert.equal(b.sent, 1)
  const headers = live.replies.filter((r) => r.type === 'start')
  assert.equal(new Set(headers.map((r) => r.voice)).size, 2)
  assert.ok(headers.every((r) => r.provider === 'fish' && r.codec === 'opus' && r.sampleRate === 48000))
  assert.deepEqual(new Set(live.packets.map((p) => p.readUInt32BE(0))), new Set([1, 2]))
  assert.ok(live.packets.every((p) => validOpusPacket(p.subarray(4))))
  assert.equal((await bucket.list()).objects.length, 0)
  const line = { type: 'speak', id: 3, text: 'The gate is open', lang: 'en', mood: 'calm' }
  live.send(line)
  await live.wait('end', (r) => r.id === 3)
  await eventually(
    async () => (await bucket.list({ prefix: 'tts/' })).objects.some((o) => /\.opus$/.test(o.key)),
    'Opus archive',
  )
  const other = await socket(t, origin, '/tts/live', { protocols: ['mh-tts-v1', 'tts.' + ttsToken], speech: true })
  other.send(line)
  assert.equal((await other.wait('start')).cached, true)
  await other.wait('end')
  assert.deepEqual(
    other.packets,
    live.packets.filter((p) => p.readUInt32BE(0) === 3),
  )
  tv.send({ type: 'leave' })
  await eventually(
    async () =>
      (await fetch(origin + '/tts', { method: 'POST', headers: { origin, 'X-TTS-Token': ttsToken } })).status === 403,
    'voice grant revocation',
  )
  live.send({ ...line, id: 4 })
  await eventually(() => live.ws.readyState === 3, 'stream closed on revoke')
})

test('without secrets, only an active TV gets the Edge fallback and private R2 MP3 cache', async (t) => {
  const { mf, origin, bucket } = await runtime({ provider })
  t.after(() => mf.dispose())
  const { live, ttsToken } = await booth(t, origin)
  const line = { lang: 'en', text: 'A clean finish' }
  live.send({ type: 'speak', id: 1, ...line })
  assert.equal((await live.wait('error')).code, 'mp3')
  const send = (token) =>
    fetch(origin + '/tts', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json', 'X-TTS-Token': token },
      body: JSON.stringify(line),
    })
  assert.equal((await send(ttsToken.slice(0, 4) + 'X'.repeat(28))).status, 403)
  const res = await send(ttsToken)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('Content-Type'), 'audio/mpeg')
  const clip = await res.arrayBuffer()
  assert.equal(clip.byteLength, 288)
  const entries = (await bucket.list({ prefix: 'tts/' })).objects
  assert.equal(entries.length, 1)
  assert.match(entries[0].key, /^tts\/[a-f0-9]{64}\.mp3$/)
  assert.deepEqual(await (await send(ttsToken)).arrayBuffer(), clip)
})

test('one client can hold four live speech sockets and reuse a released slot', async (t) => {
  const { mf, origin } = await runtime({ provider })
  t.after(() => mf.dispose())
  const { live, ttsToken } = await booth(t, origin)
  const connect = () => socket(t, origin, '/tts/live', { protocols: ['mh-tts-v1', 'tts.' + ttsToken], speech: true })
  const others = await Promise.all([connect(), connect(), connect()])
  await assert.rejects(connect(), /Unexpected server response: 429/)
  live.ws.close()
  await eventually(() => live.ws.readyState === 3, 'first live socket closed')
  const replacement = await connect()
  for (const peer of [...others, replacement]) assert.equal(peer.ws.readyState, 1)
})

test('Fish 403 suppresses another upstream POST across distinct HTTP speech requests', async (t) => {
  const { mf, origin, ttsToken } = await paidBooth(t, { FISH_AUDIO_ALLOWED_EMAILS: email })
  const fixture = await mf.getWorker('provider-fixture')
  for (const text of ['First hit', 'A narrow escape']) {
    const response = await fetch(origin + '/tts', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json', 'X-TTS-Token': ttsToken },
      body: JSON.stringify({ lang: 'en', text }),
    })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Content-Type'), 'audio/mpeg')
    assert.equal((await response.arrayBuffer()).byteLength, 288)
    assert.equal(await (await fixture.fetch('https://fixture.test/fish-posts')).json(), 1)
  }
})

async function counts(mf) {
  const fixture = await mf.getWorker('provider-fixture')
  return (await fixture.fetch('https://fixture.test/counts')).json()
}

async function edgeOnly({ mf, origin, live, ttsToken }, previous = { requests: 0, clauses: 0 }) {
  live.send({ type: 'speak', id: 1, lang: 'en', text: 'The tower falls' })
  assert.equal((await live.wait('error')).code, 'mp3')
  assert.equal(live.packets.length, 0)
  const response = await fetch(origin + '/tts', {
    method: 'POST',
    headers: { origin, 'Content-Type': 'application/json', 'X-TTS-Token': ttsToken },
    body: JSON.stringify({ lang: 'en', text: 'The river is clear' }),
  })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('X-Voice'), /^edge:/)
  assert.equal(response.headers.get('Content-Type'), 'audio/mpeg')
  assert.equal((await response.arrayBuffer()).byteLength, 288)
  assert.deepEqual(await counts(mf), previous)

  // Reserve every remaining slot in this isolated runtime. A stray charge
  // fails this probe even if the request never reached the fake provider.
  const lobby = await mf.getWorker('honor-of-naiwa-lobby')
  const slots = fishBudgetLimits({}).burstCalls - previous.clauses
  const probe = await lobby.fetch('https://internal/budget', {
    method: 'POST',
    body: JSON.stringify({ bytes: 1, slots }),
  })
  assert.equal(probe.status, 200)
  assert.equal(await probe.json(), null)
}

for (const [label, role, allowed] of [
  ['anonymous host and viewer', 'guest', { FISH_AUDIO_ALLOWED_ACCOUNTS: id }],
  [
    'unlisted viewer and host',
    'both',
    { FISH_AUDIO_ALLOWED_ACCOUNTS: 'b'.repeat(24), FISH_AUDIO_ALLOWED_EMAILS: 'other@example.test' },
  ],
  ['empty allowlist', 'viewer', {}],
]) {
  test('Fish key stays unused with ' + label, async (t) => {
    await edgeOnly(await paidBooth(t, allowed, role))
  })
}

test('a disconnected viewer retains Fish access during the 60 second TV grace period', async (t) => {
  const { origin, tv, ttsToken } = await paidBooth(t, { FISH_AUDIO_ALLOWED_EMAILS: email })
  tv.ws.close()
  await eventually(() => tv.ws.readyState === 3, 'TV disconnected')
  const fresh = await socket(t, origin, '/tts/live', { protocols: ['mh-tts-v1', 'tts.' + ttsToken], speech: true })
  fresh.send({ type: 'speak', id: 1, lang: 'en', text: 'The final shot' })
  assert.equal((await fresh.wait('start')).provider, 'fish')
  await fresh.wait('end')
})

test('guest TV loses the current host’s Fish access on transfer during a live turn', async (t) => {
  const peers = await paidBooth(t, { FISH_AUDIO_ALLOWED_ACCOUNTS: id }, 'host')
  const { mf, origin, host, live, room, ttsToken } = peers
  const guest = await socket(t, origin, '/ws?room=' + room.code)
  guest.send({ type: 'join', code: room.code, pick: { ...pick, team: 1 } })
  const { key } = await guest.wait('room')
  live.send({ type: 'open', id: 1, speaker: 'lead', lang: 'en', text: 'First hit', mood: 'tense', cue: 'urgent' })
  await eventually(async () => (await counts(mf)).clauses === 1, 'first Fish clause')
  host.send({ type: 'transfer', key })
  await guest.wait('room', (r) => r.room.host === key)
  if (live.ws.readyState === 1) live.send({ type: 'append', id: 1, text: 'One more hit', mood: 'shock', cue: 'gasp' })
  await eventually(() => live.ws.readyState === 3, 'old Fish stream dropped')
  const fresh = await socket(t, origin, '/tts/live', { protocols: ['mh-tts-v1', 'tts.' + ttsToken], speech: true })
  await edgeOnly({ ...peers, live: fresh }, { requests: 1, clauses: 1 })
})
