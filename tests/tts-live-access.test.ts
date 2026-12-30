import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { RequestLimits } from '../server/limits.ts'
import { LiveSockets } from '../server/live-socket.ts'
import { test, type TestContext } from 'node:test'
import { WebSocket } from 'ws'
import { hostPolicy } from '../server/access.ts'
import { createHost } from '../server/http.ts'
import { SpeechCache } from '../server/tts.ts'
import { decodeReply, encodeCommand } from '../src/net/protocol.ts'

const protocol = 'mh-tts-v1'
const pages = 'https://www.stmharry.io'
const ip = '192.0.2.101'
const speak = {
  type: 'speak',
  id: 1,
  lang: 'en',
  text: 'Hi',
  speaker: 'lead',
  mood: 'calm',
}
const wait = (ws: WebSocket, event: string) => once(ws, event, { signal: AbortSignal.timeout(3000) })

async function fixture(t: TestContext, fly = false) {
  let calls = 0
  const speech = new SpeechCache(async () => {
    calls++
    return Buffer.from('fake')
  })
  const game = createHost(
    '.',
    () => assert.fail('Unexpected match'),
    new Set(['cup']),
    speech,
    undefined,
    hostPolicy(fly ? { FLY_APP_NAME: 'arena' } : {}),
  )
  const sockets = new Set<WebSocket>()
  t.after(async () => {
    for (const ws of sockets) ws.terminate()
    if (game.server.listening) await game.close()
    assert.equal(calls, 0)
  })
  game.server.listen(0, '127.0.0.1')
  await once(game.server, 'listening')
  const addr = game.server.address()
  assert(addr && typeof addr !== 'string')
  const base = '127.0.0.1:' + addr.port
  function connect(protocols = [protocol], path = '/tts/live', origin = pages, address = ip) {
    const ws = new WebSocket('ws://' + base + path, protocols, {
      origin,
      headers: { 'fly-client-ip': address },
    })
    sockets.add(ws)
    ws.once('close', () => sockets.delete(ws))
    return ws
  }
  async function live(protocols = [protocol]) {
    const ws = connect(protocols)
    await wait(ws, 'open')
    assert.equal(ws.protocol, protocol)
    return ws
  }
  return { connect, live, base, game }
}

async function denied(ws: WebSocket) {
  await assert.rejects(wait(ws, 'open'), (err: Error) => err.name !== 'AbortError')
  assert.equal(ws.protocol, '')
}

async function fallback(ws: WebSocket, id = 1) {
  const reply = wait(ws, 'message')
  ws.send(JSON.stringify({ ...speak, id }))
  const [data] = await reply
  assert.deepEqual(JSON.parse(data.toString()), {
    type: 'error',
    id,
    code: 'mp3',
  })
}

test('live speech binds the public greeting to a watching TV, origin and IP and shares POST quota', async (t) => {
  const { connect, live, base } = await fixture(t, true)
  const tv = connect([], '/ws')
  const [data, binary] = await wait(tv, 'message')
  const hello = decodeReply(binary ? data : data.toString())
  assert(hello.type === 'hello' && hello.ttsToken)
  const token = hello.ttsToken
  const protocols = [protocol, 'tts.' + token]
  await denied(connect(protocols))
  const watching = wait(tv, 'message')
  tv.send(encodeCommand({ type: 'spectate', delay: 0 }))
  const [packet, isBinary] = await watching
  assert.equal(decodeReply(isBinary ? packet : packet.toString()).type, 'watch')
  await denied(connect())
  await denied(connect([protocol], '/tts/live?token=' + token))
  await denied(connect(protocols, '/tts/live', 'https://stmharry.github.io'))
  await denied(connect(protocols, '/tts/live', pages, '192.0.2.102'))
  const ws = await live(protocols)
  for (let id = 1; id <= 12; id++) await fallback(ws, id)
  const response = await fetch('http://' + base + '/tts', {
    method: 'POST',
    headers: {
      origin: pages,
      'fly-client-ip': ip,
      'x-tts-token': token,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ lang: 'en', text: 'Hi' }),
  })
  await response.arrayBuffer()
  assert.equal(response.status, 429)
  tv.send(encodeCommand({ type: 'leave' }))
  const ack = wait(tv, 'pong')
  tv.ping()
  await ack
  // A previously authorized, still-open socket cannot speak after leaving.
  const closed = wait(ws, 'close')
  ws.send(JSON.stringify({ ...speak, id: 13 }))
  await closed
})

test('an overflowing viewer releases its provider instead of growing a backlog', async () => {
  const speech = new SpeechCache(async () => assert.fail('no HTTP'))
  const peer = Object.assign(new EventEmitter(), {
    readyState: WebSocket.OPEN,
    bufferedAmount: 0,
    send(value: unknown) {
      assert.equal(typeof value, 'string')
      this.bufferedAmount = 128 * 1024 - 93
    },
    terminate() {
      peer.emit('close')
    },
  })
  let subscriber: AbortSignal | undefined
  speech.live = async (_, signal, sink) => {
    subscriber = signal
    sink.start('fish:' + 'd'.repeat(24), 312, false)
    sink.packet(Buffer.alloc(90))
  }
  const hub = new LiveSockets(speech, new RequestLimits(2, 1))
  hub.attach(peer as unknown as WebSocket, ip, () => true)
  peer.emit('message', Buffer.from(JSON.stringify(speak)), false)
  await Promise.resolve()
  assert(subscriber?.aborted)
  assert.equal(hub.size, 0)
  hub.close()
})

test('LAN live speech requires exact path, allowed origin and protocol but no token', async (t) => {
  const { connect, live } = await fixture(t)
  await denied(connect([]))
  await denied(connect(['other']))
  await denied(connect([protocol], '/tts/live?extra=1'))
  await denied(connect([protocol], '/tts/live', 'https://unrelated.invalid'))
  const ws = await live()
  ws.send(JSON.stringify({ type: 'cancel', id: 1 }))
  await fallback(ws, 2)
})

test('live speech rejects malformed commands and frames over 2 KiB before MP3 fallback', async (t) => {
  const { live } = await fixture(t)
  const valid = JSON.stringify(speak)
  for (const raw of [
    '{',
    JSON.stringify({ ...speak, extra: true }),
    JSON.stringify({ ...speak, id: -1 }),
    JSON.stringify({ type: 'cancel', id: '1' }),
    valid.padEnd(2049),
  ]) {
    const ws = await live()
    const closed = wait(ws, 'close')
    const outcome = Promise.race([
      closed.then(() => null),
      wait(ws, 'message').then(([data]) => JSON.parse(data.toString())),
    ])
    ws.send(raw)
    const reply = await outcome
    if (reply !== null) {
      assert.equal(reply.type, 'error')
      assert.notEqual(reply.code, 'mp3')
      ws.close()
    }
    await closed
  }
})

test(
  'the fifth live socket is denied, closing releases capacity and host shutdown drains open sockets',
  { timeout: 5000 },
  async (t) => {
    const { connect, live, game } = await fixture(t)
    const sockets = await Promise.all(Array.from({ length: 4 }, () => live()))
    await denied(connect())
    const first = sockets.shift()!
    const closed = wait(first, 'close')
    first.close()
    await closed
    sockets.push(await live())
    await Promise.all([...sockets.map((ws) => wait(ws, 'close')), game.close()])
  },
)
