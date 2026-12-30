import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { test, type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { decode, encode } from '@msgpack/msgpack'
import { WebSocket } from 'ws'
import { ClipStore } from '../server/clip-store.ts'
import { FishAudio } from '../server/fish.ts'
import { FishBudget } from '../server/fish-budget.ts'
import { RequestLimits } from '../server/limits.ts'
import { LiveSockets } from '../server/live-socket.ts'
import { SpeechCache } from '../server/tts.ts'

const open = {
  type: 'open',
  id: 1,
  lang: 'en',
  speaker: 'lead',
  text: 'First',
  mood: 'calm',
}
const append = {
  type: 'append',
  id: 1,
  text: 'Next',
  mood: 'hype',
  cue: 'urgent',
}
const close = { type: 'close', id: 1 }
const cancel = { type: 'cancel', id: 1 }
const speak = { ...open, type: 'speak' }
const ip = '192.0.2.101'

class Provider extends EventEmitter {
  events: string[] = []
  texts: string[] = []
  terminated = false
  send(data: Uint8Array) {
    const { event, text } = decode(data) as { event: string; text: string }
    this.events.push(event)
    if (event === 'text') this.texts.push(text)
    this.emit(event)
  }
  terminate() {
    this.terminated = true
  }
  finish() {
    for (const reply of [
      { event: 'audio', audio: Buffer.alloc(4800) },
      { event: 'finish', reason: 'stop' },
    ])
      this.emit('message', Buffer.from(encode(reply)), true)
  }
}

function fixture(t: TestContext, enabled = true, burst = 12) {
  const providers: Provider[] = []
  const offline = async (): Promise<never> => assert.fail('unexpected HTTP')
  const fish = enabled
    ? new FishAudio(
        {
          apiKey: 'fixture',
          model: 's3-pro',
          latency: 'balanced',
          voice: 'a'.repeat(32),
          cohosts: { en: ['b'.repeat(32)] },
        },
        offline,
        30000,
        new FishBudget({}),
        () => {
          const socket = new Provider()
          providers.push(socket)
          queueMicrotask(() => socket.emit('open'))
          return socket
        },
      )
    : undefined
  const disk = new ClipStore('.')
  const reads = t.mock.method(disk, 'read', async () => undefined)
  const writes = t.mock.method(disk, 'write', async () => {})
  const speech = new SpeechCache(offline, 30000, 240, undefined, fish, disk)
  const hub = new LiveSockets(speech, new RequestLimits(burst, 0))
  const replies: Record<string, unknown>[] = []
  const packets: Buffer[] = []
  const peer = Object.assign(new EventEmitter(), {
    readyState: Number(WebSocket.OPEN),
    bufferedAmount: 0,
    authorized: true,
    send(value: string | Buffer) {
      if (typeof value === 'string') replies.push(JSON.parse(value))
      else packets.push(value)
    },
    terminate(this: EventEmitter & { readyState: number }) {
      this.readyState = WebSocket.CLOSED
      this.emit('close')
    },
  })
  hub.attach(peer as unknown as WebSocket, ip, () => peer.authorized)
  t.after(async () => {
    hub.close()
    await speech.flush()
    assert.equal(reads.mock.callCount(), 0)
    assert.equal(writes.mock.callCount(), 0)
  })
  function send(command: unknown) {
    peer.emit('message', Buffer.from(JSON.stringify(command)), false)
  }
  async function start(command = open) {
    const index = providers.length
    send(command)
    await setImmediate()
    const socket = providers[index]
    assert(socket, JSON.stringify(replies))
    if (!socket.events.includes('flush')) await once(socket, 'flush', { signal: AbortSignal.timeout(3000) })
    return socket
  }
  return { start, send, peer, providers, replies, packets, hub }
}

test('invalid steering commands and inline directions drop the peer even without Fish', (t) => {
  for (const command of [
    { ...open, cue: 'invented' },
    { ...open, mood: null },
    { ...open, id: 0 },
    { ...open, extra: true },
    { ...append, speaker: 'lead' },
    { ...append, mood: 'invented' },
    { ...close, text: 'extra' },
    { ...cancel, extra: true },
    ...[speak, open, append].map((command) => ({
      ...command,
      text: '[angry] First',
    })),
    {
      ...speak,
      text: 'First Next',
      clauses: [
        { text: 'First', mood: 'calm' },
        { text: '＜break＞Next', mood: 'dry' },
      ],
    },
  ]) {
    const { send, hub, replies } = fixture(t, false)
    send(command)
    assert.equal(hub.size, 0, JSON.stringify(command))
    assert.deepEqual(replies, [])
  }
})

test('close drains accepted audio, ignores late appends and never caches a mutable take', async (t) => {
  const { start, send, replies, packets } = fixture(t)
  for (let i = 0; i < 2; i++) {
    const socket = await start()
    send(append)
    send(close)
    send(append)
    await setImmediate()
    assert.deepEqual(socket.events, ['start', 'text', 'flush', 'text', 'flush', 'stop'])
    assert.match(socket.texts[1], /Next/)
    socket.finish()
    await setImmediate()
    assert.deepEqual(replies.at(-1), { type: 'end', id: 1, sent: 2 })
    assert.equal(replies[2 * i].cached, false)
    assert(packets.some((packet) => packet.readUInt32BE() === 1))
    packets.length = 0
    send(append)
  }
})

for (const [name, first, tail, sent] of [
  ['five clauses', 'First', ['Two', 'Three', 'Four', 'Five'], 5],
  ['240 points', 'x'.repeat(150), ['y'.repeat(91)], 1],
  ['768 bytes', '𠀀'.repeat(150), ['𠀀'.repeat(43)], 1],
  ['exact point cap', 'x'.repeat(240), [], 1],
  ['exact byte cap', '𠀀'.repeat(192), [], 1],
] as const) {
  test('steering stops gracefully at ' + name, async (t) => {
    const { start, send, replies } = fixture(t)
    const socket = await start({ ...open, text: first })
    for (const text of tail) send({ ...append, text })
    await setImmediate()
    assert.equal(socket.events.at(-1), 'stop')
    send(append)
    assert.equal(socket.texts.length, sent)
    socket.finish()
    await setImmediate()
    assert.deepEqual(replies.at(-1), { type: 'end', id: 1, sent })
  })
}

test('a speaker can steer once per socket while the partner may speak independently', async (t) => {
  const { start, send, replies, providers } = fixture(t)
  await start()
  send({ ...open, id: 2 })
  await setImmediate()
  assert.deepEqual(replies, [{ type: 'error', id: 2, code: 'rate' }])
  await start({ ...open, id: 3, speaker: 'cohost' })
  assert.equal(providers.length, 2)
})

test('the IP opening limit survives cancellation', async (t) => {
  const { start, send, replies, providers } = fixture(t, true, 1)
  const socket = await start()
  send(cancel)
  await setImmediate()
  assert(socket.terminated)
  send({ ...open, id: 2 })
  await setImmediate()
  assert.deepEqual(replies, [{ type: 'error', id: 2, code: 'rate' }])
  assert.equal(providers.length, 1)
})

for (const command of [append, close]) {
  test('revoked audience grant aborts on ' + command.type, async (t) => {
    const { start, send, peer, hub } = fixture(t)
    const socket = await start()
    peer.authorized = false
    send(command)
    await setImmediate()
    assert.equal(hub.size, 0)
    assert(socket.terminated)
    assert.equal(socket.texts.length, 1)
  })
}

test('cancel and immediate ID reuse isolate the new timeline', async (t) => {
  const { start, send, replies } = fixture(t)
  const old = await start()
  send(cancel)
  const current = await start()
  assert(old.terminated)
  old.finish()
  send(close)
  await setImmediate()
  current.finish()
  await setImmediate()
  assert.deepEqual(
    replies.map((reply) => reply.type),
    ['start', 'end'],
  )
  assert.deepEqual(replies.at(-1), { type: 'end', id: 1, sent: 1 })
})

test('append restarts 1350 ms input idle but the 14 s deadline still aborts a stalled drain', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { start, send, replies } = fixture(t)
  const socket = await start()
  t.mock.timers.tick(1000)
  send(append)
  t.mock.timers.tick(1349)
  assert(!socket.events.includes('stop'))
  t.mock.timers.tick(1)
  await setImmediate()
  assert.equal(socket.events.at(-1), 'stop')
  t.mock.timers.tick(11649)
  assert(!socket.terminated)
  t.mock.timers.tick(1)
  await setImmediate()
  assert(socket.terminated)
  assert.equal(replies.at(-1)?.type, 'error')
})
