import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { decode, encode } from '@msgpack/msgpack'
import { WebSocket, WebSocketServer } from 'ws'
import { hostPolicy } from '../server/access.ts'
import { ClipStore } from '../server/clip-store.ts'
import { FishAudio } from '../server/fish.ts'
import { FishBudget } from '../server/fish-budget.ts'
import { createHost } from '../server/http.ts'
import { packTake, validTake, type Listener } from '../server/live-take.ts'
import { BufferedSpeech, SpeechCache } from '../server/tts.ts'
import { validOpusPacket } from '../src/broadcast/live-packet.ts'

const line = { lang: 'en', text: 'The river is theirs.', speaker: 'lead', mood: 'tense' } as const
const config = { apiKey: 'mock-service', voice: 'c'.repeat(32), model: 's3-pro', latency: 'normal' } as const
const mp3 = Buffer.alloc(144 * 3)
for (let i = 0; i < mp3.length; i += 144) mp3.set([0xff, 0xf3, 0x64, 0xc4], i)
const audio = (socket: WebSocket, frames = 1) =>
  socket.send(encode({ event: 'audio', audio: Buffer.alloc(960 * frames, 21) }))
const finish = (socket: WebSocket) => socket.send(encode({ event: 'finish', reason: 'stop' }))
const deadline = () => ({ signal: AbortSignal.timeout(3000) })

async function provider(t: TestContext, timeout = 2000) {
  const service = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  await once(service, 'listening')
  const addr = service.address()
  assert(addr && typeof addr !== 'string')
  const count = { dispatch: 0, mp3: 0, edge: 0 }
  service.on('connection', (ws) => {
    ws.on('message', (bytes) => {
      const packet = decode(bytes as Buffer) as { event: string }
      if (packet.event === 'stop') {
        count.dispatch++
        service.emit('request', ws)
      }
    })
  })
  t.after(async () => {
    for (const client of service.clients) client.terminate()
    await new Promise<void>((resolve) => service.close(() => resolve()))
  })
  const fish = new FishAudio(
    config,
    async () => {
      count.mp3++
      return new Response(new Uint8Array(mp3), { headers: { 'Content-Type': 'audio/mpeg' } })
    },
    timeout,
    new FishBudget({}),
    (_, options) => new WebSocket('ws://127.0.0.1:' + addr.port, options),
  )
  const cache = (storage?: ClipStore | string) =>
    new SpeechCache(
      async () => {
        count.edge++
        return mp3
      },
      1000,
      12,
      1 << 20,
      fish,
      storage,
    )
  const next = async () => (await once(service, 'request', deadline()))[0] as WebSocket
  return { cache, count, next, fish }
}

function listener() {
  const packets: Buffer[] = []
  const starts: [string, number, boolean][] = []
  const sink: Listener = {
    start(...args) {
      starts.push(args)
    },
    packet(bytes) {
      assert(validOpusPacket(bytes))
      packets.push(bytes)
    },
  }
  return { packets, starts, sink }
}

function latch() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

async function dir(t: TestContext) {
  const path = await mkdtemp(join(await realpath(tmpdir()), 'booth-clips-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  return path
}

test('live miss fans out a prefix, persists after end and restores a checked disk stream across restart', async (t) => {
  const root = await dir(t)
  const { count, next, cache, fish } = await provider(t)
  const gate = latch()
  const store = new ClipStore(root)
  const write = store.write.bind(store)
  store.write = async (key, bytes) => {
    await gate.promise
    await write(key, bytes)
  }
  const host = cache(store)
  const a = listener()
  const b = listener()
  const before = new AbortController()
  const controller = new AbortController()
  const signal = controller.signal
  const first = latch()
  const request = next()
  const one = host.live(line, before.signal, {
    ...a.sink,
    packet(bytes) {
      a.sink.packet(bytes)
      first.resolve()
    },
  })
  const socket = await request
  audio(socket, 4)
  await first.promise
  const two = host.live(line, signal, b.sink)
  assert.deepEqual(a.packets, b.packets)
  assert.deepEqual(a.starts, [[fish.label('en'), 312, false]])
  assert.deepEqual(a.starts, b.starts)
  before.abort()
  await assert.rejects(one, { name: 'AbortError' })
  assert.equal(socket.readyState, WebSocket.OPEN)
  audio(socket, 3)
  finish(socket)
  await two
  assert.equal(a.packets.length, 4)
  assert.equal(b.packets.length, 8)
  assert.deepEqual(await readdir(root), [])
  const ram = listener()
  await host.live(line, signal, ram.sink)
  assert.deepEqual(ram.packets, b.packets)
  assert.deepEqual(ram.starts, [[fish.label('en'), 312, true]])
  gate.resolve()
  await host.flush()
  const [file] = await readdir(root)
  assert.match(file, /^[a-f\d]{64}\.opus$/)
  const disk = listener()
  await cache(root).live(line, signal, disk.sink)
  assert.deepEqual(disk.packets, b.packets)
  assert.deepEqual(disk.starts, ram.starts)
  assert.equal(count.dispatch, 1)
  // A legacy TV cannot use the Opus payload. Never ask Fish to bill it again.
  assert.match((await cache(root).say(line)).voice, /^edge:/)
  assert.equal(count.mp3, 0)
  const bytes = await readFile(join(root, file))
  assert(!bytes.includes(config.voice) && !bytes.includes(line.text))
  bytes[bytes.length - 1] ^= 1
  await writeFile(join(root, file), bytes)
  const retry = next()
  const fresh = cache(root)
  const again = listener()
  const done = fresh.live(line, signal, again.sink)
  const second = await retry
  audio(second)
  finish(second)
  await done
  await fresh.flush()
  assert.equal(again.starts[0][2], false)
  assert.equal(count.dispatch, 2)
})

test('clean FinishEvents reuse a connected provider, with isolated audio and idle teardown', async (t) => {
  const { cache, next, count } = await provider(t)
  const host = cache()
  const signal = new AbortController().signal
  let providerSocket
  for (let index = 0; index < 13; index++) {
    const request = next()
    const viewer = listener()
    const done = host.live({ ...line, text: 'Next ' + index }, signal, viewer.sink)
    const connection = await request
    providerSocket ??= connection
    assert.equal(connection, providerSocket)
    audio(connection, index + 1)
    finish(connection)
    await done
    assert.equal(viewer.starts.length, 1)
    assert.equal(viewer.packets.length, index + 2)
  }
  assert.equal(count.dispatch, 13)
  const closed = once(providerSocket!, 'close', deadline())
  host.closeIdle()
  assert.equal((await closed)[0], 1000)
})

test('late upstream audio invalidates an idle connection and cannot enter another take', async (t) => {
  const { cache, next } = await provider(t)
  const host = cache()
  const signal = new AbortController().signal
  const first = next()
  const one = host.live(line, signal, listener().sink)
  const previous = await first
  audio(previous)
  finish(previous)
  await one
  const closed = once(previous, 'close', deadline())
  audio(previous)
  await closed
  const second = next()
  const viewer = listener()
  const two = host.live({ ...line, text: 'Changed' }, signal, viewer.sink)
  const fresh = await second
  assert.notEqual(fresh, previous)
  audio(fresh)
  finish(fresh)
  await two
  assert.equal(viewer.packets.length, 2)
  host.closeIdle()
})

test('raw packet records reject wrong key, altered metadata, truncation and valid-checksum invalid audio', () => {
  const valid = Buffer.alloc(90)
  valid[0] = 0xf8
  const bytes = packTake('take', 312, [valid])
  assert(validTake('take', bytes))
  assert(!validTake('other', bytes))
  assert(!validTake('take', bytes.subarray(1)))
  assert(!validTake('take', bytes.subarray(0, -1)))
  assert(!validTake('take', packTake('take', 312, [])))
  assert(!validTake('take', packTake('take', 960, [valid])))
  assert(!validTake('take', packTake('take', 312, [Buffer.alloc(90)])))
  bytes[4] ^= 1
  assert(!validTake('take', bytes))
})

test('a pending or completed MP3 is reused without buying a second live synthesis', async (t) => {
  const { cache, count } = await provider(t)
  const root = await dir(t)
  const host = cache(root)
  const original = host.say(line)
  const mp3Only = (speech: SpeechCache) =>
    assert.rejects(
      speech.live(line, new AbortController().signal, listener().sink),
      (err) => err instanceof BufferedSpeech && err.code === 'mp3',
    )
  await mp3Only(host)
  const paid = await original
  await mp3Only(host)
  const restart = cache(root)
  await mp3Only(restart)
  assert.deepEqual(await restart.say(line), paid)
  assert.deepEqual(count, { dispatch: 0, mp3: 1, edge: 0 })
})

async function booth(t: TestContext, host: SpeechCache) {
  const game = createHost('.', () => assert.fail('No game'), new Set(), host, undefined, hostPolicy({}))
  game.server.listen(0, '127.0.0.1')
  await once(game.server, 'listening')
  const addr = game.server.address()
  assert(addr && typeof addr !== 'string')
  const base = '127.0.0.1:' + addr.port
  const ws = new WebSocket('ws://' + base + '/tts/live', 'mh-tts-v1')
  t.after(async () => {
    ws.terminate()
    await game.close()
  })
  await once(ws, 'open')
  const controls: { type: string; code?: string; id: number; cached?: boolean }[] = []
  const frames: Buffer[] = []
  ws.on('message', (bytes, binary) => {
    if (binary) {
      const frame = bytes as Buffer
      assert.equal(frame.length, 94)
      assert(validOpusPacket(frame.subarray(4)))
      frames.push(frame)
    } else {
      const control = JSON.parse(bytes.toString())
      controls.push(control)
      if (control.type !== 'error') ws.emit(control.type, control)
    }
  })
  return {
    ws,
    frames,
    controls,
    base,
    speak(id: number) {
      ws.send(JSON.stringify({ type: 'speak', id, ...line }))
    },
    cancel(id: number) {
      ws.send(JSON.stringify({ type: 'cancel', id }))
    },
  }
}

test('a socket cancel aborts upstream without cache pollution or stale end, and supports a fresh request', async (t) => {
  const { cache, count, next, fish } = await provider(t)
  const { ws, speak, cancel, controls, frames } = await booth(t, cache())
  const request = next()
  const started = once(ws, 'start', deadline())
  speak(0xf1e2d3c4)
  const upstream = await request
  audio(upstream)
  await started
  const closed = once(upstream, 'close', deadline())
  cancel(0xf1e2d3c4)
  await closed
  assert.equal(frames[0].readUInt32BE(), 0xf1e2d3c4)
  assert.deepEqual(controls, [
    {
      type: 'start',
      id: 0xf1e2d3c4,
      voice: fish.label('en'),
      codec: 'opus',
      sampleRate: 48000,
      channels: 1,
      preSkip: 312,
      provider: 'fish',
      cached: false,
    },
  ])
  const retry = next()
  const ended = once(ws, 'end', deadline())
  speak(2)
  const again = await retry
  audio(again)
  finish(again)
  await ended
  assert.deepEqual(
    controls.map((item) => [item.id, item.type]),
    [
      [0xf1e2d3c4, 'start'],
      [2, 'start'],
      [2, 'end'],
    ],
  )
  assert.deepEqual(
    frames.map((frame) => frame.readUInt32BE()),
    [0xf1e2d3c4, 2, 2],
  )
  assert.equal(count.dispatch, 2)
  const replay = once(ws, 'end', deadline())
  speak(3)
  await replay
  assert.equal(controls[3].cached, true)
  assert.equal(count.dispatch, 2)
})

test('the last viewer disconnecting closes live synthesis even before its first packet', async (t) => {
  const { cache, next, fish } = await provider(t)
  const { ws, speak } = await booth(t, cache())
  const request = next()
  speak(1)
  const upstream = await request
  const closed = once(upstream, 'close', deadline())
  ws.terminate()
  await closed
  assert(fish.ready)
})

for (const failure of ['rejected', 'timeout']) {
  test('Fish ' + failure + ' before first audio falls through once to HTTP Edge', async (t) => {
    const { cache, next, count } = await provider(t, failure === 'timeout' ? 120 : 2000)
    const { ws, speak, base, controls, frames } = await booth(t, cache())
    const request = next()
    const control = once(ws, 'message', deadline())
    speak(1)
    const upstream = await request
    const closed = once(upstream, 'close', deadline())
    if (failure === 'rejected') upstream.send(encode({ event: 'error', code: 402 }))
    await Promise.all([control, closed])
    assert.deepEqual(controls, [{ type: 'error', id: 1, code: 'edge' }])
    assert.deepEqual(frames, [])
    const response = await fetch('http://' + base + '/tts', {
      method: 'POST',
      body: JSON.stringify(line),
      headers: { 'Content-Type': 'application/json', 'X-TTS-Fallback': 'edge' },
    })
    assert.equal(response.status, 200)
    assert.match(response.headers.get('X-Voice')!, /^edge:/)
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), mp3)
    assert.deepEqual(count, { dispatch: 1, mp3: 0, edge: 1 })
    await setImmediate()
  })
}
