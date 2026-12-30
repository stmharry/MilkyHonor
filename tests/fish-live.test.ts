import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { test } from 'node:test'
import { decode, encode } from '@msgpack/msgpack'
import { FishAudio, FishResponseError } from '../server/fish.ts'
import { FishBudget, FishBudgetExceeded } from '../server/fish-budget.ts'
import type { ConnectFish } from '../server/fish-live.ts'

const config = {
  apiKey: 'fixture-secret',
  model: 's3-pro',
  latency: 'balanced',
  voice: 'a'.repeat(32),
  cohosts: { tw: ['b'.repeat(32)] },
} as const
const offline: typeof fetch = async () => assert.fail('unexpected HTTP call')
const signal = new AbortController().signal
const audio = { event: 'audio', audio: Buffer.alloc(4800) }
const finish = { event: 'finish', reason: 'stop' }
const unavailable = { message: 'Speech unavailable' }

class Socket extends EventEmitter {
  readonly sent: Record<string, unknown>[] = []
  terminated = 0
  send(data: Uint8Array) {
    const message = decode(data) as Record<string, unknown>
    this.sent.push(message)
    if (message.event === 'stop') this.emit('sent')
  }
  terminate() {
    this.terminated++
  }
  open() {
    const sent = once(this, 'sent')
    this.emit('open')
    return sent
  }
  reply(message: unknown) {
    this.emit('message', Buffer.from(encode(message)), true)
  }
}

const provider = (socket: Socket) => new FishAudio(config, offline, 500, new FishBudget({}), () => socket)
const stream = (fish: FishAudio, cancel = signal) =>
  fish.stream('en', 'Play', cancel, 'calm', 'lead', () => {})

test('only s3-pro enables live speech and an injected HTTP transport alone stays offline', async () => {
  assert(new FishAudio(config).supportsLive)
  for (const fish of [
    new FishAudio(config, offline),
    new FishAudio({ ...config, model: 's1' }, offline, 500, new FishBudget({}), () => assert.fail()),
    new FishAudio({ ...config, model: 's2-pro' }),
  ]) {
    assert(!fish.supportsLive)
    await assert.rejects(stream(fish), unavailable)
  }
})

test('live sends directed cohost text separately, emits Opus before finish and shares HTTP rotation', async () => {
  const socket = new Socket()
  let handshake!: Parameters<ConnectFish>
  let httpText = ''
  const fish = new FishAudio(
    config,
    async (_, init) => {
      httpText = JSON.parse(String(init?.body)).text
      return new Response(null, { status: 503 })
    },
    500,
    new FishBudget({}),
    (...args) => {
      handshake = args
      return socket
    },
  )
  const packets: [Buffer, number][] = []
  const job = fish.stream('tw', '[angry]藍A 🐸', signal, 'hype', 'cohost', (packet, preSkip) => {
    packets.push([packet, preSkip])
  })
  await socket.open()
  const [url, options] = handshake
  assert.equal(url, 'wss://api.fish.audio/v1/tts/live')
  assert.deepEqual(options.headers, { Authorization: 'Bearer ' + config.apiKey, model: 's3-pro' })
  assert.equal(options.followRedirects, false)
  assert.equal(options.perMessageDeflate, false)
  assert(options.maxPayload && options.maxPayload <= 512 * 1024)
  assert.deepEqual(socket.sent, [
    {
      event: 'start',
      request: {
        text: '',
        format: 'pcm',
        sample_rate: 24000,
        latency: 'low',
        reference_id: config.cohosts.tw[0],
        temperature: 0.82,
        top_p: 0.88,
        prosody: { speed: 1.12, volume: 0 },
      },
    },
    { event: 'text', text: '[excited][cheering] 蓝 A 🐸' },
    { event: 'stop' },
  ])
  assert(!JSON.stringify(fish).includes(config.apiKey))
  assert(!JSON.stringify(fish).includes(config.cohosts.tw[0]))
  socket.reply(audio)
  assert(packets.length > 0)
  socket.reply(finish)
  await job
  assert.equal(socket.terminated, 1)
  assert(
    packets.every(
      ([packet, skip]) => Buffer.isBuffer(packet) && packet.length && skip > 0 && skip === packets[0][1],
    ),
  )
  await assert.rejects(fish.request('tw', 'Next', signal, 'hype'), FishResponseError)
  assert.equal(httpText, '[cheering] Next')
})

test('only a dispatched text consumes the exact spoken budget, even on a later abort', async () => {
  const spoken = '[warm][conversational] 蓝 A 🐸'
  const budget = new FishBudget({ FISH_DAILY_CHARS: String(Buffer.byteLength(spoken, 'utf8')) })
  let socket = new Socket()
  let calls = 0
  const fish = new FishAudio(config, offline, 500, budget, () => {
    calls++
    return socket
  })
  await assert.rejects(stream(fish, AbortSignal.abort()), { name: 'AbortError' })
  assert.equal(calls, 0)
  const before = new AbortController()
  const connecting = stream(fish, before.signal)
  before.abort(Error(config.apiKey))
  assert.equal(socket.terminated, 1)
  socket.emit('open')
  socket.emit('error', Error(config.apiKey))
  await assert.rejects(connecting, { name: 'AbortError', message: 'Speech cancelled' })
  assert.deepEqual(socket.sent, [])

  socket = new Socket()
  const over = fish.stream('en', '藍A 🐸!', signal, 'calm', 'lead', () => {})
  socket.emit('open')
  await assert.rejects(over, FishBudgetExceeded)
  assert.deepEqual(
    socket.sent.map((message) => message.event),
    ['start'],
  )
  assert.equal(socket.terminated, 1)

  socket = new Socket()
  const after = new AbortController()
  let packets = 0
  const sent = fish.stream('en', '藍A 🐸', after.signal, 'calm', 'lead', () => packets++)
  await socket.open()
  assert.equal(socket.sent[1].text, spoken)
  after.abort()
  assert.equal(socket.terminated, 1)
  socket.reply(audio)
  socket.reply(finish)
  await assert.rejects(sent, { name: 'AbortError' })
  assert.equal(packets, 0)
  await assert.rejects(fish.request('en', 'Next', signal), FishBudgetExceeded)
  assert(fish.ready)
})

test('a failed start leaves the last call available and abort during encoding stops further packets', async () => {
  const budget = new FishBudget({ FISH_DAILY_CALLS: '1' })
  let socket = new Socket()
  const fish = new FishAudio(config, offline, 500, budget, () => socket)
  socket.send = () => {
    throw Error(config.apiKey)
  }
  const failed = stream(fish)
  socket.emit('open')
  await assert.rejects(failed, unavailable)
  assert.equal(socket.terminated, 1)

  socket = new Socket()
  const abort = new AbortController()
  let packets = 0
  const job = fish.stream('en', 'Play', abort.signal, 'calm', 'lead', () => {
    packets++
    abort.abort()
  })
  await socket.open()
  assert.equal(socket.sent[1].text, '[warm][conversational] Play')
  socket.reply(audio)
  socket.reply(finish)
  await assert.rejects(job, { name: 'AbortError' })
  assert.equal(packets, 1)
  assert.equal(socket.terminated, 1)
})

test('handshake auth and quota failures retain only a status and share account cooldown', async (t) => {
  let now = 1
  t.mock.method(performance, 'now', () => now)
  for (const statusCode of [401, 402, 403, 503]) {
    const socket = new Socket()
    const fish = provider(socket)
    const job = stream(fish)
    socket.emit('unexpected-response', {}, { statusCode, statusMessage: config.apiKey })
    await assert.rejects(
      job,
      (error) =>
        error instanceof FishResponseError &&
        error.status === statusCode &&
        !JSON.stringify(error).includes(config.apiKey),
    )
    assert.equal(socket.terminated, 1)
    now += 299_999
    assert.equal(fish.ready, statusCode === 503)
    now++
    assert(fish.ready)
  }
})

test('a live quota error after opening also blocks the account', async () => {
  const socket = new Socket()
  const fish = provider(socket)
  const job = stream(fish)
  await socket.open()
  socket.reply({ event: 'error', code: 402, message: config.apiKey })
  await assert.rejects(job, { ...unavailable, status: 402 })
  assert(!fish.ready)
})

test('a complete live line resets consecutive failures and preserves stealth directions', async () => {
  const socket = new Socket()
  const fish = provider(socket)
  fish.unavailable()
  const job = fish.stream('en', 'From cover', signal, 'tense', 'lead', () => {})
  await socket.open()
  assert.equal(socket.sent[1].text, '[whispering][suspenseful] From cover')
  socket.reply(audio)
  socket.reply(finish)
  await job
  fish.unavailable()
  assert(fish.ready)
})

test('truncated, malformed and oversized responses cannot complete or expose upstream errors', async () => {
  const bad: ((s: Socket) => void)[] = [
    (s) => s.emit('error', Error(config.apiKey)),
    (s) => s.emit('close', 1000),
    (s) => s.emit('message', encode(audio), false),
    (s) => s.emit('message', encode(audio).subarray(0, -1), true),
    (s) => s.emit('message', Buffer.from([0xdd, 0xff, 0xff, 0xff, 0xff]), true),
    (s) => s.reply({ ...audio, audio: Buffer.alloc(512 * 1024) }),
    (s) => s.reply({ ...audio, audio: config.apiKey }),
    (s) => s.reply({ ...audio, audio: Buffer.alloc(1) }),
    (s) => s.reply({ ...finish, reason: 'error', message: config.apiKey }),
    (s) => s.reply({ event: 'unknown' }),
  ]
  for (const sendBad of bad) {
    const socket = new Socket()
    const job = stream(provider(socket))
    await socket.open()
    socket.reply(audio)
    sendBad(socket)
    socket.reply(finish)
    await assert.rejects(job, unavailable)
    assert.equal(socket.terminated, 1)
  }
  const empty = new Socket()
  const job = stream(provider(empty))
  await empty.open()
  empty.reply(finish)
  await assert.rejects(job, unavailable)
})
