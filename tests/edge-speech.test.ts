import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { decode, encode } from '@msgpack/msgpack'
import { FightInput } from '../server/fight-input.ts'
import { BufferedSpeech, readLine, type SpeechCache } from '../server/speech-core.ts'
import { defaultFishCohost } from '../server/voice-config.ts'
import { validOpusPacket } from '../src/broadcast/live-packet.ts'

const key = 'fixture-only'
const url = 'https://api.fish.audio/v1/tts'
const line = readLine({
  lang: 'tw',
  speaker: 'cohost',
  clauses: [
    { text: '藍A。', mood: 'tense', cue: 'whisper' },
    { text: '雙殺！', mood: 'hype', cue: 'fast' },
  ],
})!
const spoken = '[focused][whispering] 蓝 A。 [excited][fast] 双杀！'
const cost = (text: string, slots = 1) => ({ bytes: Buffer.byteLength(text), slots })
const signal = new AbortController().signal

async function audio() {
  const mp3 = new Uint8Array(3 * 144)
  for (let offset = 0; offset < mp3.length; offset += 144) mp3.set([0xff, 0xf3, 0x64, 0xc4], offset)
  return new Response(mp3)
}

function bucket() {
  const entries = new Map<string, Buffer>()
  return {
    entries,
    async head(name: string) {
      const bytes = entries.get(name)
      return bytes && { size: bytes.length }
    },
    async get(name: string) {
      const bytes = entries.get(name)
      return bytes && { size: bytes.length, body: new Response(Uint8Array.from(bytes)).body! }
    },
    async put(name: string, bytes: Uint8Array) {
      entries.set(name, Buffer.from(bytes))
    },
  }
}

// Keep the Worker's ambient platform declarations out of the Node test project.
type Bindings = {
  BUCKET: ReturnType<typeof bucket>
  FISH_AUDIO_API_KEY?: string
  LOBBY: { fetch(url: string, options: RequestInit): Promise<Response> }
}
const {
  workerSpeech,
}: {
  workerSpeech(env: Bindings, ctx: { waitUntil(p: Promise<unknown>): void }): SpeechCache
} = await import(new URL('../workers/speech.ts', import.meta.url).href)

function fixture(
  decide: (call: number, signal: AbortSignal) => Promise<Response> = async () => Response.json(null),
) {
  const charges: unknown[] = []
  const writes: Promise<unknown>[] = []
  const store = bucket()
  const requests: string[] = []
  const fresh = (apiKey = key) =>
    workerSpeech(
      {
        BUCKET: store,
        FISH_AUDIO_API_KEY: apiKey,
        LOBBY: {
          async fetch(input, options) {
            requests.push(input)
            charges.push(JSON.parse(String(options.body)))
            return decide(charges.length, options.signal!)
          },
        },
      },
      { waitUntil: (write) => writes.push(write) },
    )
  return { fresh, store, writes, charges, requests }
}

function listener() {
  const packets: Buffer[] = []
  const starts: [string, number, boolean][] = []
  return {
    packets,
    starts,
    start(voice: string, skip: number, cached: boolean) {
      starts.push([voice, skip, cached])
    },
    packet(bytes: Buffer) {
      packets.push(bytes)
    },
  }
}

class Socket extends EventTarget {
  binaryType = 'blob'
  readyState = 0
  closes = 0
  messages: { event: string; text?: string }[] = []
  failOn?: string

  response() {
    return Object.defineProperties(new Response(), { status: { value: 101 }, webSocket: { value: this } })
  }

  accept() {
    this.readyState = 1
  }

  close() {
    this.readyState = 3
    this.closes++
  }

  send(data: Uint8Array) {
    const message = decode(data) as (typeof this.messages)[number]
    this.messages.push(message)
    if (message.event === this.failOn) throw Error(key)
    if (message.event === 'stop')
      queueMicrotask(() => {
        for (const frame of [
          { event: 'audio', audio: Buffer.alloc(1920) },
          { event: 'finish', reason: 'stop' },
        ]) {
          this.dispatchEvent(new MessageEvent('message', { data: Uint8Array.from(encode(frame)).buffer }))
        }
      })
  }

  get events() {
    return this.messages.map((message) => message.event)
  }
}

const edgeOnly = (error: unknown) => error instanceof BufferedSpeech && error.code === 'edge'

test('Worker HTTP authorizes final clause bytes once and shares validated R2 clips between requests', async (t) => {
  const { fresh, charges, store, requests } = fixture()
  const send = t.mock.method(globalThis, 'fetch', audio)
  const speech = fresh()
  assert(!JSON.stringify(speech).includes(key))
  const first = speech.say(line)
  assert.equal(speech.say(line), first)
  const clip = await first
  assert.match(clip.voice, /^fish:[a-f0-9]{24}$/)
  assert.deepEqual(await fresh().say(line), clip)
  assert.deepEqual(charges, [cost(spoken, 2)])
  assert.deepEqual(requests, ['https://internal/budget'])
  assert.equal(send.mock.callCount(), 1)
  const [input, init] = send.mock.calls[0].arguments
  assert.equal(input, url)
  assert.equal(init?.redirect, 'manual')
  assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer ' + key)
  const body = JSON.parse(String(init?.body))
  assert.equal(body.text, spoken)
  assert.equal(body.reference_id, defaultFishCohost)
  assert.deepEqual(body.prosody, { speed: 0.95, volume: 0 })
  assert.match([...store.entries.keys()][0], /^tts\/[a-f0-9]{64}\.mp3$/)
})

test('Worker live upgrades before charging, encodes and caches once and releases its socket', async (t) => {
  const socket = new Socket()
  const atCharge: string[][] = []
  const { fresh, writes, charges } = fixture(async () => {
    atCharge.push(socket.events)
    return Response.json(null)
  })
  const send = t.mock.method(globalThis, 'fetch', async () => socket.response())
  const original = listener()
  await fresh().live(line, signal, original)
  assert.deepEqual(atCharge, [['start']])
  assert.deepEqual(charges, [cost(spoken, 2)])
  assert.equal(socket.binaryType, 'arraybuffer')
  assert.equal(socket.closes, 1)
  assert.deepEqual(socket.events, ['start', 'text', 'stop'])
  assert.equal(socket.messages[1].text, spoken)
  assert(original.packets.length && original.packets.every(validOpusPacket))
  assert.equal(writes.length, 1)
  await Promise.all(writes)
  const replay = listener()
  await fresh().live(line, signal, replay)
  assert.deepEqual(replay.packets, original.packets)
  assert.equal(replay.starts[0][2], true)
  assert.equal(send.mock.callCount(), 1)
  const [input, init] = send.mock.calls[0].arguments
  assert.equal(input, url + '/live')
  assert.equal(init?.redirect, 'manual')
  const headers = new Headers(init?.headers)
  assert.equal(headers.get('upgrade'), 'websocket')
  assert.equal(headers.get('authorization'), 'Bearer ' + key)
  assert.equal(headers.get('model'), 's3-pro')
})

test('concurrent append and close serialize remote charges and finish only the paid prefix', async (t) => {
  const socket = new Socket()
  t.mock.method(globalThis, 'fetch', async () => socket.response())
  let grant!: () => void
  const pending = new Promise<void>((resolve) => {
    grant = resolve
  })
  let started!: () => void
  const charging = new Promise<void>((resolve) => {
    started = resolve
  })
  const { fresh, charges, writes } = fixture(async (call) => {
    if (call === 1) {
      started()
      await pending
    }
    return Response.json(call === 3 ? 'budget-daily-chars' : null)
  })
  const input = new FightInput({ lang: 'en', speaker: 'lead', text: 'One', mood: 'tense' })
  const sink = listener()
  const job = fresh().steer(input, signal, sink)
  await charging
  for (const text of ['Two', 'Three', 'Four']) input.append({ text, mood: 'shock', cue: 'gasp' }, () => true)
  input.close()
  assert.equal(charges.length, 1)
  assert.deepEqual(socket.events, ['start'])
  grant()
  assert.equal(await job, 2)
  assert.deepEqual(charges, [
    cost('[focused] One'),
    cost('[surprised][gasp] Two'),
    cost('[surprised][gasp] Three'),
  ])
  assert.deepEqual(socket.events, ['start', 'text', 'flush', 'text', 'flush', 'stop'])
  assert(sink.packets.length)
  assert.equal(writes.length, 0)
})

test('cancellation during a budget call cannot release late text or charge the queued tail', async (t) => {
  const socket = new Socket()
  t.mock.method(globalThis, 'fetch', async () => socket.response())
  let grant!: () => void
  const pending = new Promise<void>((resolve) => {
    grant = resolve
  })
  const cancel = new AbortController()
  let active!: AbortSignal
  const { fresh, charges } = fixture(async (_, signal) => {
    active = signal
    cancel.abort()
    await pending
    return Response.json(null)
  })
  const input = new FightInput({ lang: 'en', speaker: 'lead', text: 'One', mood: 'dry' })
  input.append({ text: 'Two', mood: 'hype' }, () => true)
  input.close()
  await assert.rejects(fresh().steer(input, cancel.signal, listener()), { name: 'AbortError' })
  assert(active.aborted)
  grant()
  await setImmediate()
  assert.deepEqual(charges, [cost('[deadpan] One')])
  assert.deepEqual(socket.events, ['start'])
  assert.equal(socket.closes, 1)
})

test('handshake and start failures spend nothing and a failed text never retries Fish', async (t) => {
  for (const stage of ['handshake', 'start', 'text']) {
    const socket = new Socket()
    socket.failOn = stage
    const send = t.mock.method(globalThis, 'fetch', async () =>
      stage === 'handshake' ? new Response(key, { status: 403 }) : socket.response(),
    )
    const { fresh, charges } = fixture()
    await assert.rejects(fresh().live(line, signal, listener()), edgeOnly)
    assert.equal(send.mock.callCount(), 1)
    assert.equal(charges.length, stage === 'text' ? 1 : 0)
    send.mock.restore()
  }
})

test('only a successful null budget decision permits dispatch', async (t) => {
  for (const response of [
    Response.json('budget-burst'),
    Response.json('budget-daily-calls'),
    Response.json('budget-daily-chars'),
    Response.json(null, { status: 503 }),
    Response.json(false),
    new Response('{'),
    undefined,
  ]) {
    const socket = new Socket()
    const send = t.mock.method(globalThis, 'fetch', async () => socket.response())
    const { fresh, charges } = fixture(async () => {
      if (!response) throw Error(key)
      return response
    })
    await assert.rejects(fresh().live(line, signal, listener()), edgeOnly)
    assert.deepEqual(socket.events, ['start'])
    assert.equal(socket.closes, 1)
    assert.equal(charges.length, 1)
    send.mock.restore()
  }
})

test('an abandoned upgrade closes a late socket without buying a line', async (t) => {
  const socket = new Socket()
  const cancel = new AbortController()
  const { fresh, charges } = fixture()
  const send = t.mock.method(globalThis, 'fetch', async () => {
    cancel.abort()
    return socket.response()
  })
  await assert.rejects(fresh().live(line, cancel.signal, listener()), { name: 'AbortError' })
  await setImmediate()
  assert(send.mock.calls[0].arguments[1]?.signal?.aborted)
  assert.equal(socket.closes, 1)
  assert.deepEqual(socket.events, [])
  assert.deepEqual(charges, [])
})

test('an unconfigured request cannot use another request’s provider credentials', async (t) => {
  const { fresh, charges } = fixture()
  const socket = new Socket()
  const send = t.mock.method(globalThis, 'fetch', async () => socket.response())
  const active = fresh().live(line, signal, listener())
  await assert.rejects(
    fresh(' ').live(line, signal, listener()),
    (error) => error instanceof BufferedSpeech && error.code === 'mp3',
  )
  await active
  assert.deepEqual(charges, [cost(spoken, 2)])
  assert.equal(send.mock.callCount(), 1)
})

test('two speakers sharing a mood rotate directions across asynchronous decisions', async (t) => {
  const { fresh, charges } = fixture()
  const send = t.mock.method(globalThis, 'fetch', audio)
  const speech = fresh()
  await Promise.all([
    speech.say({ lang: 'en', text: 'One', mood: 'hype' }),
    speech.say({ lang: 'en', text: 'Two', mood: 'hype', speaker: 'cohost' }),
  ])
  const expected = ['[excited][cheering] One', '[cheering] Two']
  assert.deepEqual(
    charges,
    expected.map((text) => cost(text)),
  )
  assert.deepEqual(
    send.mock.calls.map((call) => JSON.parse(String(call.arguments[1]?.body)).text),
    expected,
  )
})
