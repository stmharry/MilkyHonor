import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { test } from 'node:test'
import { decode, encode } from '@msgpack/msgpack'
import { WebSocket, WebSocketServer } from 'ws'
import { FishBudgetExceeded } from '../server/fish-budget.ts'
import { FishFeed, FishSessions, streamFish, type ConnectFish } from '../server/fish-live.ts'
import { createOpus } from '../server/opus.ts'
import type { VoiceClause } from '../src/broadcast/voice-line.ts'

const second = { text: 'Two', mood: 'tense', cue: 'urgent' } as const
const third = { text: 'Three', mood: 'shock' } as const
const finish = { event: 'finish', reason: 'stop' }
const audio = (audio = Buffer.alloc(960)) => ({ event: 'audio', audio })
const unavailable = { message: 'Speech unavailable' }
const deadline = () => ({ signal: AbortSignal.timeout(3000) })

class Socket extends EventEmitter {
  readonly sent: { event: string; text?: string }[] = []
  terminated = 0

  send(bytes: Uint8Array, callback: (error?: Error) => void) {
    const message = decode(bytes) as { event: string; text?: string }
    this.sent.push(message)
    this.emit(message.event, callback)
  }

  terminate() {
    this.terminated++
  }

  reply(message: object) {
    this.emit('message', encode(message), true)
  }

  async open(until = 'flush') {
    const sent = once(this, until, deadline())
    this.emit('open')
    await sent
  }
}

function fixture() {
  const feed = new FishFeed()
  const socket = new Socket()
  const cancel = new AbortController()
  const calls: string[] = []
  const packets: Buffer[] = []
  const dispatch = ({ text }: VoiceClause) => {
    calls.push(text)
    return text
  }
  const start = (send = dispatch, connect: ConnectFish = () => socket) =>
    streamFish(
      connect,
      {},
      {},
      () => send({ text: 'One', mood: 'calm' }),
      cancel.signal,
      (packet) => packets.push(packet),
      new FishSessions(),
      { feed, dispatch: send },
    )
  return { socket, feed, cancel, calls, packets, start }
}

test('closing before readiness preserves queued clauses and dispatches only after start', async () => {
  const { feed, socket, start } = fixture()
  const calls: VoiceClause[] = []
  assert(feed.append(second))
  const job = start((clause) => {
    calls.push(clause)
    return clause.text
  })
  assert(feed.append(third))
  feed.close()
  assert(!feed.append(second))
  assert.equal(feed.sent, 0)
  assert.deepEqual(calls, [])
  await socket.open('stop')
  feed.close()
  assert.equal(feed.sent, 3)
  assert.deepEqual(calls, [{ text: 'One', mood: 'calm' }, second, third])
  assert.deepEqual(socket.sent, [
    { event: 'start', request: { text: '', format: 'pcm', sample_rate: 24000, latency: 'low' } },
    { event: 'text', text: 'One' },
    { event: 'flush' },
    { event: 'text', text: 'Two' },
    { event: 'flush' },
    { event: 'text', text: 'Three' },
    { event: 'flush' },
    { event: 'stop' },
  ])
  socket.reply(audio())
  socket.reply(finish)
  await job
  assert(!feed.append(third))
})

test('the first budget refusal propagates unchanged and never spends a queued clause', async () => {
  const { feed, socket, start, calls } = fixture()
  const error = new FishBudgetExceeded('budget-burst')
  feed.append(second)
  const job = start(({ text }) => {
    calls.push(text)
    throw error
  })
  socket.emit('open')
  await assert.rejects(job, (reason) => reason === error)
  assert.deepEqual(calls, ['One'])
  assert.deepEqual(socket.sent.map((m) => m.event), ['start'])
  assert.equal(socket.terminated, 1)
  assert.equal(feed.sent, 0)
  assert(!feed.append(third))
})

test('a later budget refusal stops once, drops the tail and drains the accepted prefix', async () => {
  const { feed, socket, start, calls, packets } = fixture()
  const job = start(({ text }) => {
    calls.push(text)
    if (text === third.text) throw new FishBudgetExceeded('budget-daily-chars')
    return text
  })
  feed.append(second)
  feed.append(third)
  feed.append({ text: 'Four', mood: 'calm' })
  await socket.open('stop')
  assert(!feed.append(second))
  feed.close()
  assert.deepEqual(calls, ['One', 'Two', 'Three'])
  assert.equal(feed.sent, 2)
  assert.deepEqual(socket.sent.map((m) => m.event), ['start', 'text', 'flush', 'text', 'flush', 'stop'])
  assert.equal(socket.terminated, 0)
  socket.reply(audio())
  assert.equal(packets.length, 1)
  socket.reply(finish)
  await job
  assert.equal(packets.length, 2)
})

test('a ready feed reports an immediate refusal and belongs to just one context', async () => {
  const { feed, socket, start } = fixture()
  const job = start(({ text }) => {
    if (text === second.text) throw new FishBudgetExceeded('budget-daily-calls')
    return text
  })
  await assert.rejects(start(), unavailable)
  await socket.open()
  socket.reply(audio())
  assert(!feed.append(second))
  assert(!feed.append(third))
  assert.equal(feed.sent, 1)
  assert.deepEqual(socket.sent.map((m) => m.event), ['start', 'text', 'flush', 'stop'])
  socket.reply(finish)
  await job
  await assert.rejects(start(), unavailable)
})

test('abort before connection, during handshake or after a flush prevents further dispatch and audio', async () => {
  for (const phase of ['before', 'connecting', 'streaming']) {
    const { feed, socket, start, cancel, calls, packets } = fixture()
    let connects = 0
    if (phase === 'before') cancel.abort()
    const job = start(undefined, () => {
      connects++
      return socket
    })
    if (phase === 'streaming') {
      socket.once('flush', () => cancel.abort())
      feed.append(second)
      await socket.open()
    } else {
      if (phase === 'connecting') feed.append(second)
      cancel.abort()
      socket.emit('open')
    }
    socket.reply(audio())
    socket.reply(finish)
    assert(!feed.append(third))
    feed.close()
    await assert.rejects(job, unavailable)
    assert.equal(connects, phase === 'before' ? 0 : 1)
    assert.equal(socket.terminated, connects)
    assert.deepEqual(calls, phase === 'streaming' ? ['One'] : [])
    assert.equal(feed.sent, calls.length)
    assert.equal(packets.length, 0)
    assert(!socket.sent.some((m) => m.event === 'stop'))
  }
})

test('a failed write stops the queue immediately and closes input', async () => {
  const { feed, socket, start, calls } = fixture()
  const job = start()
  feed.append(second)
  socket.once('flush', (callback) => callback(Error('write failed')))
  socket.emit('open')
  await assert.rejects(job, unavailable)
  assert.deepEqual(calls, ['One'])
  assert.equal(feed.sent, 1)
  assert(!feed.append(third))
  assert.equal(socket.terminated, 1)
})

test('one continuous encoder spans flushes and only stopped contexts reenter the socket pool', async (t) => {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  const sessions = new FishSessions()
  t.after(async () => {
    sessions.close()
    for (const client of server.clients) client.terminate()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })
  await once(server, 'listening')
  const addr = server.address()
  assert(addr && typeof addr !== 'string')
  const events: string[] = []
  server.on('connection', (socket) => {
    socket.on('message', (bytes) => {
      const { event } = decode(bytes as Buffer) as { event: string }
      events.push(event)
      server.emit(event, socket)
    })
  })
  const next = async (event: string) => (await once(server, event, deadline()))[0] as WebSocket
  const packets: Buffer[] = []
  const skips: number[] = []
  const start = (feed?: FishFeed) =>
    streamFish(
      (_, options) => new WebSocket('ws://127.0.0.1:' + addr.port, options),
      {},
      {},
      () => 'One',
      AbortSignal.timeout(3000),
      (packet, skip) => {
        packets.push(packet)
        skips.push(skip)
        server.emit('packet')
      },
      sessions,
      feed && { feed, dispatch: (clause) => clause.text },
    )

  const feed = new FishFeed()
  const first = next('flush')
  const job = start(feed)
  const peer = await first
  const pcm = Buffer.alloc(3 * 960)
  for (let i = 0; i < pcm.length; i++) pcm[i] = i % 251
  const audible = once(server, 'packet', deadline())
  peer.send(encode(audio(pcm.subarray(0, 961))))
  await audible
  assert.equal(packets.length, 1)
  const more = next('flush')
  assert(feed.append(second))
  assert.equal(await more, peer)
  const stop = next('stop')
  feed.close()
  feed.close()
  assert.equal(await stop, peer)
  peer.send(encode(audio(pcm.subarray(961))))
  peer.send(encode(finish))
  await job
  assert.equal(feed.sent, 2)
  assert.deepEqual(events, ['start', 'text', 'flush', 'text', 'flush', 'stop'])
  const expected: Buffer[] = []
  const codec = await createOpus((packet) => expected.push(packet))
  codec.write(pcm)
  codec.finish()
  assert.deepEqual(packets, expected)
  assert.deepEqual(skips, expected.map(() => codec.preSkip))

  events.length = 0
  const ordinary = next('stop')
  const plain = start()
  assert.equal(await ordinary, peer)
  assert.deepEqual(events, ['start', 'text', 'stop'])
  peer.send(encode(audio()))
  peer.send(encode(finish))
  await plain

  const premature = new FishFeed()
  const last = next('flush')
  const bad = start(premature)
  assert.equal(await last, peer)
  peer.send(encode(audio()))
  peer.send(encode(finish))
  await assert.rejects(bad, unavailable)
  assert(!premature.append(second))
  assert.equal(sessions.take(), undefined)
})
