import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { MAX_PACKETS } from '../src/broadcast/live-packet.ts'
import { LiveSocket } from '../src/broadcast/live-socket.ts'
import { LiveOutput } from '../src/broadcast/live-output.ts'
import { VoiceBuffer } from '../src/broadcast/voice-buffer.ts'

const protocol = 'mh-tts-v1'
const line = { lang: 'en', text: 'On the way.' } as const
const opening = { ...line, speaker: 'lead', mood: 'tense', cue: 'urgent' } as const
const next = { text: 'Two down!', mood: 'hype', cue: 'fast' } as const
const reversal = { text: 'And back the other way!', mood: 'shock', cue: 'gasp' } as const
const fish = { voice: 'fish:' + 'a'.repeat(24), provider: 'fish', cached: false, preSkip: 312 }
const edge = { voice: 'edge:' + '0'.repeat(24), provider: 'neural', cached: true, preSkip: 312 }
const start = (id: number, info = fish) => ({
  type: 'start',
  id,
  codec: 'opus',
  sampleRate: 48000,
  channels: 1,
  ...info,
})
const end = (id: number) => ({ type: 'end', id })

function packet(id: number, toc = 0xf8, bytes = 90) {
  const data = new ArrayBuffer(4 + bytes)
  const view = new DataView(data)
  view.setUint32(0, id)
  view.setUint8(4, toc)
  return data
}

function recorder() {
  const events: unknown[] = []
  return {
    events,
    start(info: unknown) {
      events.push(info)
    },
    packet(data: Uint8Array) {
      events.push(data)
    },
    end(sent?: number) {
      events.push(sent === undefined ? 'end' : { sent })
    },
    error(edgeOnly: boolean) {
      events.push(edgeOnly)
    },
  }
}

function fixture(t: TestContext, url = 'https://tv.invalid:8443/tts') {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const sockets: Socket[] = []
  class Socket {
    static OPEN = 1
    static blocked = false
    readyState = 0
    bufferedAmount = 0
    binaryType = 'blob'
    protocol = protocol
    sent: { type: string; id: number }[] = []
    failAt = Infinity
    onopen?: () => void
    onerror?: () => void
    onclose?: () => void
    onmessage?: (e: { data: unknown }) => void
    constructor(
      readonly url: string,
      readonly protocols: string[],
    ) {
      if (Socket.blocked) throw Error('WebSocket unavailable')
      sockets.push(this)
    }
    open() {
      this.readyState = Socket.OPEN
      this.onopen?.()
    }
    close() {
      this.readyState = 3
      this.onclose?.()
    }
    send(data: string) {
      if (this.readyState !== Socket.OPEN || this.sent.length === this.failAt) throw Error()
      this.sent.push(JSON.parse(data))
    }
    receive(frame: object | string) {
      const data = frame instanceof ArrayBuffer || typeof frame === 'string' ? frame : JSON.stringify(frame)
      this.onmessage?.({ data })
    }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'WebSocket')
  Object.defineProperty(globalThis, 'WebSocket', { configurable: true, value: Socket })
  const live = new LiveSocket(url)
  t.after(() => {
    live.close()
    if (original) Object.defineProperty(globalThis, 'WebSocket', original)
    else Reflect.deleteProperty(globalThis, 'WebSocket')
  })
  return { live, sockets, Socket, tick: (ms: number) => t.mock.timers.tick(ms) }
}

test('one authenticated connection multiplexes speakers and strips the big-endian packet id', (t) => {
  const { live, sockets } = fixture(t, 'https://tv.invalid:8443/tts?unused=1#ignored')
  const token = 'abc_'.repeat(8)
  live.setToken(token)
  const lead = recorder(),
    cohost = recorder()
  live.request(line, lead)
  const reply = { ...line, lang: 'tw', speaker: 'cohost', mood: 'dry' } as const
  live.request(reply, cohost)
  assert.equal(sockets.length, 1)
  const [ws] = sockets
  assert.equal(ws.url, 'wss://tv.invalid:8443/tts/live')
  assert.deepEqual(ws.protocols, [protocol, 'tts.' + token])
  assert.ok(!JSON.stringify(live).includes(token))
  assert.equal(ws.binaryType, 'arraybuffer')
  assert.equal(ws.sent.length, 0)
  ws.open()
  const [a, b] = ws.sent.map((m) => m.id)
  assert.ok(a > 0 && b > 0 && a !== b)
  assert.deepEqual(ws.sent, [
    { type: 'speak', id: a, ...line, speaker: 'lead', mood: 'calm' },
    { type: 'speak', id: b, ...reply },
  ])
  ws.receive(start(b, edge))
  ws.receive(start(a))
  ws.receive(packet(a))
  ws.receive(packet(b, 0x08))
  ws.receive(end(b))
  ws.receive(end(a))
  assert.deepEqual(lead.events, [fish, new Uint8Array(packet(a), 4), 'end'])
  assert.deepEqual(cohost.events, [edge, new Uint8Array(packet(b, 0x08), 4), 'end'])
})

test('structured speaks validate and snapshot plain beats, with or without matching text', (t) => {
  const { live, sockets } = fixture(t)
  const sink = recorder()
  const setup = { text: '  One   down. ', mood: 'calm' } as const
  const clauses = [setup, next]
  live.request({ lang: 'en', clauses, text: ' One down.  Two down!' }, sink)
  live.request({ lang: 'en', clauses }, sink)
  clauses.pop()
  const [ws] = sockets
  ws.open()
  const command = {
    type: 'speak',
    lang: 'en',
    speaker: 'lead',
    mood: 'calm',
    clauses: [{ text: 'One down.', mood: 'calm' }, next],
  }
  const [a, b] = ws.sent.map((m) => m.id)
  assert.deepEqual(ws.sent, [
    { ...command, id: a, text: 'One down. Two down!' },
    { ...command, id: b },
  ])
  ws.receive(start(a, edge))
  ws.receive(packet(a))
  ws.receive(end(a))
  ws.receive({ ...end(a), sent: 1 })
  ws.receive({ type: 'error', id: b, code: 'mp3' })
  assert.deepEqual(sink.events, [edge, new Uint8Array(packet(a), 4), 'end', false])
})

test('long structured speaks omit duplicate text to stay under the host frame limit', (t) => {
  const { live, sockets } = fixture(t)
  const beat = { ...next, text: '\u{10400}'.repeat(119) }
  const clauses = [beat, beat]
  live.request({ lang: 'en', clauses, text: beat.text + ' ' + beat.text }, recorder())
  const [ws] = sockets
  ws.open()
  const [sent] = ws.sent
  assert.ok(Buffer.byteLength(JSON.stringify(sent)) <= 2048)
  assert.deepEqual(sent, { type: 'speak', id: sent.id, lang: 'en', speaker: 'lead', mood: 'calm', clauses })
})

test('cold steering preserves command order through early close and reports only the dispatched prefix', (t) => {
  const { live, sockets } = fixture(t)
  const sink = recorder()
  const sent = t.mock.fn()
  const steer = live.open(opening, { ...sink, sent })
  live.request(line, recorder())
  assert.ok(steer.append(next))
  assert.ok(steer.append(reversal))
  steer.close()
  steer.close()
  assert.equal(steer.append(next), false)
  const [ws] = sockets
  assert.deepEqual(ws.sent, [])
  assert.equal(sent.mock.callCount(), 0)
  ws.open()
  const [{ id }, { id: other }] = ws.sent
  assert.deepEqual(ws.sent, [
    { type: 'open', id, ...opening },
    { type: 'speak', id: other, ...line, mood: 'calm', speaker: 'lead' },
    { type: 'append', id, ...next },
    { type: 'append', id, ...reversal },
    { type: 'close', id },
  ])
  assert.equal(sent.mock.callCount(), 1)
  ws.receive(start(id))
  ws.receive(packet(id))
  ws.receive({ ...end(id), sent: 2 })
  ws.receive(packet(id))
  ws.receive({ ...end(id), sent: 3 })
  steer.cancel()
  assert.equal(ws.sent.length, 5)
  assert.deepEqual(sink.events, [fish, new Uint8Array(packet(id), 4), { sent: 2 }])
})

test('steering appends during audio, enforces one active input per speaker and cancels only its own id', async (t) => {
  const { live, sockets } = fixture(t)
  const lead = recorder(),
    cohost = recorder(),
    duplicate = recorder()
  const first = live.open(opening, lead)
  first.append(next)
  first.close()
  const other = live.open({ ...opening, speaker: 'cohost' }, cohost)
  first.cancel()
  first.cancel()
  const sent = t.mock.fn()
  const active = live.open(opening, { ...lead, sent })
  live.open(opening, duplicate)
  await Promise.resolve()
  assert.deepEqual(duplicate.events, [false])
  const [ws] = sockets
  ws.open()
  assert.equal(ws.sent.length, 2)
  const [{ id: b }, { id }] = ws.sent
  ws.receive(start(id))
  ws.receive(packet(id))
  assert.ok(active.append(next))
  assert.ok(active.append(reversal))
  assert.equal(sent.mock.callCount(), 1)
  active.cancel()
  active.cancel()
  active.close()
  assert.equal(active.append(next), false)
  ws.receive(packet(id))
  ws.receive({ ...end(id), sent: 3 })
  ws.receive({ type: 'error', id, code: 'edge' })
  assert.deepEqual(ws.sent.slice(2), [
    { type: 'append', id, ...next },
    { type: 'append', id, ...reversal },
    { type: 'cancel', id },
  ])
  assert.deepEqual(lead.events, [fish, new Uint8Array(packet(id), 4)])
  ws.receive(start(b))
  ws.receive(packet(b))
  ws.receive({ ...end(b), sent: 1 })
  assert.equal(other.append(next), false)
  assert.deepEqual(cohost.events, [fish, new Uint8Array(packet(b), 4), { sent: 1 }])
})

test('cancelling from the sent callback discards the queued append and close before flushing a sibling', (t) => {
  const { live, sockets } = fixture(t)
  const steer = live.open(opening, { ...recorder(), sent: () => steer.cancel() })
  steer.append(next)
  steer.close()
  live.request(line, recorder())
  const [ws] = sockets
  ws.open()
  assert.deepEqual(
    ws.sent.map((m) => m.type),
    ['open', 'cancel', 'speak'],
  )
})

test('invalid structured copy, openers and appends never reach the wire or consume an input slot', async (t) => {
  const { live, sockets } = fixture(t)
  const sink = recorder()
  const bad = [
    { text: '[cheer] Stolen!' },
    { text: '＜gasp＞ Stolen!' },
    { text: 'Invalid\ud800' },
    { mood: 'loud' },
    { cue: 'unknown' },
    { voice: 'untrusted' },
    { toJSON: () => null },
  ]
  for (const patch of bad) {
    const handle = live.open({ ...opening, ...patch } as typeof opening, sink)
    assert.equal(handle.append(next), false)
    live.request({ lang: 'en', clauses: [next, { ...next, ...patch } as typeof next] }, sink)
  }
  live.request({ ...line, clauses: [next, reversal] }, sink)
  live.request({ lang: 'en', clauses: [next] }, sink)
  live.open({ ...opening, text: 'x'.repeat(241) }, sink).cancel()
  await Promise.resolve()
  assert.deepEqual(sink.events, Array(bad.length * 2 + 2).fill(false))
  assert.equal(sockets.length, 0)
  const steer = live.open(opening, recorder())
  for (const patch of bad) assert.equal(steer.append({ ...next, ...patch } as typeof next), false)
  for (let i = 0; i < 4; i++) assert.ok(steer.append(next))
  assert.equal(steer.append(reversal), false)
  const [ws] = sockets
  ws.open()
  assert.deepEqual(
    ws.sent.map((m) => m.type),
    ['open', 'append', 'append', 'append', 'append'],
  )
})

test('steering accounts for normalized code points and UTF-8 bytes across appends', async (t) => {
  const { live, sockets } = fixture(t)
  const sink = recorder()
  const letter = '\u{10400}'
  live.open({ ...opening, text: letter.repeat(193) }, sink)
  await Promise.resolve()
  assert.deepEqual(sink.events, [false])
  const chars = live.open({ ...opening, text: 'x'.repeat(239) }, sink)
  const bytes = live.open({ ...opening, speaker: 'cohost', text: letter.repeat(191) }, sink)
  assert.ok(chars.append({ ...next, text: ' x ' }))
  assert.ok(bytes.append({ ...next, text: letter }))
  for (const handle of [chars, bytes]) assert.equal(handle.append({ ...next, text: 'x' }), false)
  const [ws] = sockets
  ws.open()
  assert.deepEqual(
    ws.sent.map((m) => m.type),
    ['open', 'open', 'append', 'append'],
  )
})

test('cancel is idempotent before and after open and drops late events for only that id', (t) => {
  const { live, sockets } = fixture(t, 'http://lan.invalid:8080/tts')
  const a = recorder(),
    b = recorder(),
    c = recorder()
  const before = live.request(line, a)
  const during = live.request(line, b)
  before()
  const [ws] = sockets
  ws.open()
  const after = live.request(line, c)
  assert.equal(ws.url, 'ws://lan.invalid:8080/tts/live')
  assert.deepEqual(ws.protocols, [protocol])
  const [{ id }, { id: other }] = ws.sent
  ws.receive(start(id))
  during()
  during()
  ws.receive(packet(id))
  ws.receive(end(id))
  ws.receive({ type: 'error', id, code: 'edge' })
  ws.receive(start(other))
  ws.receive(packet(other))
  ws.receive(end(other))
  after()
  assert.deepEqual(ws.sent.slice(2), [{ type: 'cancel', id }])
  assert.deepEqual(a.events, [])
  assert.deepEqual(b.events, [fish])
  assert.deepEqual(c.events, [fish, new Uint8Array(packet(other), 4), 'end'])
})

test('token rotation retires the old connection and stale callbacks cannot reach a new request', (t) => {
  const { live, sockets } = fixture(t)
  const a = recorder(),
    b = recorder()
  const token = 'x'.repeat(32)
  live.request(line, a)
  const [old] = sockets
  const lateOpen = old.onopen!,
    lateMessage = old.onmessage!,
    lateClose = old.onclose!
  old.open()
  live.setToken(token)
  assert.equal(old.readyState, 3)
  assert.deepEqual(a.events, [true])
  live.request(line, b)
  live.setToken(token)
  const ws = sockets[1]
  assert.deepEqual(ws.protocols, [protocol, 'tts.' + token])
  ws.open()
  const { id } = ws.sent[0]
  lateOpen()
  lateMessage({ data: JSON.stringify(start(id)) })
  lateClose()
  assert.equal(old.sent.length, 1)
  ws.receive({ type: 'error', id, code: 'mp3' })
  assert.deepEqual(b.events, [false])
  live.setToken()
  live.request(line, recorder())()
  assert.deepEqual(sockets[2].protocols, [protocol])
})

test('only successful sends risk billing when the handshake or a queued send fails', async (t) => {
  const { live, sockets, Socket } = fixture(t)
  const sink = recorder()
  Socket.blocked = true
  live.request(line, sink)()
  live.request(line, sink)
  await Promise.resolve()
  Socket.blocked = false
  live.request(line, sink)
  sockets[0].protocol = ''
  sockets[0].open()
  assert.deepEqual(sockets[0].sent, [])
  live.request(line, sink)
  sockets[1].onerror!()
  assert.deepEqual(sink.events, [false, false, false])
  live.request(line, sink)
  live.request(line, sink)
  sockets[2].failAt = 1
  sockets[2].open()
  assert.deepEqual(sink.events.slice(3), [true, false])
  live.request(line, sink)
  sockets[3].open()
  sockets[3].close()
  assert.deepEqual(sink.events.slice(5), [true])
})

test('steering distinguishes handshake failure from ambiguous open, append, close and connection failures', async (t) => {
  const { live, sockets, Socket } = fixture(t)
  const sink = recorder()
  Socket.blocked = true
  live.open(opening, sink).cancel()
  live.open(opening, sink)
  await Promise.resolve()
  Socket.blocked = false
  live.open(opening, sink).append(next)
  sockets[0].onerror!()
  assert.deepEqual(sink.events, [false, false])
  for (const failAt of [0, 1, 2]) {
    const steer = live.open(opening, sink)
    steer.append(next)
    steer.close()
    const ws = sockets.at(-1)!
    ws.failAt = failAt
    ws.open()
    assert.equal(ws.sent.length, failAt)
    assert.equal(ws.readyState, 3)
    assert.equal(steer.append(next), false)
  }
  const connected = live.open(opening, sink)
  const ws = sockets.at(-1)!
  ws.open()
  ws.failAt = 1
  assert.equal(connected.append(next), false)
  const lost = live.open(opening, sink)
  const last = sockets.at(-1)!
  last.open()
  last.close()
  lost.close()
  assert.deepEqual(
    last.sent.map((m) => m.type),
    ['open'],
  )
  assert.deepEqual(sink.events.slice(2), [true, true, true, true, true])
  assert.equal(sockets.length, 6)
})

test('no paid replay after a steering error or a late mp3 error on an ordinary stream', (t) => {
  const { live, sockets } = fixture(t)
  const sink = recorder()
  live.open(opening, sink)
  const [ws] = sockets
  ws.open()
  const { id } = ws.sent[0]
  ws.receive({ type: 'error', id, code: 'mp3' })
  live.request(line, sink)
  const other = ws.sent.at(-1)!.id
  ws.receive(start(other))
  ws.receive({ type: 'error', id: other, code: 'mp3' })
  assert.deepEqual(sink.events, [true, fish, true])
})

test('a synchronous send failure on a warm socket cannot replay a structured speak or opener', async (t) => {
  const { live, sockets } = fixture(t)
  const sink = recorder()
  for (const type of ['speak', 'open']) {
    const cancel = live.request(line, recorder())
    const ws = sockets.at(-1)!
    ws.open()
    cancel()
    ws.failAt = ws.sent.length
    if (type === 'speak') live.request({ lang: 'en', clauses: [next, reversal] }, sink)
    else live.open(opening, sink)
    await Promise.resolve()
    assert.equal(ws.readyState, 3)
  }
  assert.deepEqual(sink.events, [true, true])
})

test('backpressure refuses an append without charging a slot or disturbing a sibling', (t) => {
  const { live, sockets } = fixture(t)
  const sink = recorder()
  const steer = live.open(opening, sink)
  live.request(line, recorder())
  const [ws] = sockets
  ws.open()
  ws.bufferedAmount = 64 * 1024
  assert.equal(steer.append(next), false)
  assert.equal(ws.sent.length, 2)
  ws.bufferedAmount = 0
  for (let i = 0; i < 4; i++) assert.ok(steer.append(next))
  assert.deepEqual(sink.events, [])
  assert.equal(ws.readyState, 1)
})

test('the steering deadline begins at send and still expires with a steady packet flow', (t) => {
  const { live, sockets, tick } = fixture(t)
  const sink = recorder()
  const steer = live.open(opening, sink)
  const [ws] = sockets
  tick(1700)
  ws.open()
  const { id } = ws.sent[0]
  ws.receive(start(id))
  steer.close()
  for (let i = 0; i < 2; i++) {
    ws.receive(packet(id))
    tick(6000)
  }
  tick(1999)
  assert.equal(sink.events.length, 3)
  tick(1)
  ws.receive({ ...end(id), sent: 1 })
  assert.equal(sink.events.at(-1), true)
  assert.deepEqual(ws.sent.at(-1), { type: 'cancel', id })
})

test('handshake, response and idle deadlines recover, including after an idle peer close', (t) => {
  const { live, sockets, tick } = fixture(t)
  const sink = recorder()
  live.request(line, sink)
  tick(3000)
  assert.deepEqual(sink.events, [false])
  live.request(line, sink)
  sockets[1].open()
  tick(7000)
  assert.deepEqual(sink.events, [false, true])
  assert.equal(sockets[1].sent[1].type, 'cancel')
  tick(60_000)
  assert.equal(sockets[1].readyState, 3)
  live.request(line, sink)
  sockets[2].open()
  sockets[2].receive({ type: 'error', id: sockets[2].sent[0].id, code: 'edge' })
  sockets[2].close()
  live.close()
  live.request(line, sink)
  sockets[3].open()
  sockets[3].receive(start(sockets[3].sent[0].id))
  tick(90_000)
  assert.deepEqual(sink.events, [false, true, true, fish, true])
})

test('opening a TV socket does not spend the line’s synthesis deadline', async (t) => {
  const { Socket, sockets, tick } = fixture(t)
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { value: { WebSocket: Socket }, configurable: true })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'window', original)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  t.mock.method(LiveOutput, 'prepare', async () => true)
  const fallback = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('fixture fallback')
  })
  const buffer = new VoiceBuffer('https://tv.invalid/tts', 'en')
  const audio = { state: 'running', audioWorklet: {} } as AudioContext
  const reset = t.mock.fn()
  const result = buffer.get(line, new AbortController().signal, audio, reset)
  await Promise.resolve()
  tick(1700)
  const [ws] = sockets
  ws.open()
  tick(3400)
  await Promise.resolve()
  assert.deepEqual(
    ws.sent.map((p) => p.type),
    ['speak'],
  )
  assert.equal(fallback.mock.callCount(), 0)
  assert.equal(reset.mock.callCount(), 1)
  tick(1050)
  await assert.rejects(result, /fixture fallback/)
  assert.deepEqual(
    ws.sent.map((p) => p.type),
    ['speak', 'cancel'],
  )
  assert.equal(fallback.mock.callCount(), 1)
  assert.equal(new Headers(fallback.mock.calls[0].arguments[1]?.headers).get('X-TTS-Fallback'), 'edge')
  assert.equal(reset.mock.callCount(), 2)
  buffer.clear()
})

test('invalid copy and bounded queues reject unsent lines without disturbing active speakers', async (t) => {
  const { live, sockets } = fixture(t)
  const overflow = recorder()
  live.request({ ...line, text: 'x'.repeat(241) }, overflow)
  assert.equal(sockets.length, 0)
  const cancels = Array.from({ length: 8 }, () => live.request(line, recorder()))
  live.request(line, overflow)
  const [ws] = sockets
  ws.open()
  assert.equal(ws.sent.length, 8)
  cancels[0]()
  ws.bufferedAmount = 64 * 1024
  live.request(line, overflow)
  await Promise.resolve()
  assert.deepEqual(overflow.events, [false, false, false])
  ws.bufferedAmount = 0
  live.request(line, recorder())
  assert.equal(ws.sent.filter((m) => m.type === 'speak').length, 9)
  assert.equal(sockets.length, 1)
})

test('a fallback may open a fresh stream during close and only stalled streams expire', (t) => {
  const { live, sockets, tick } = fixture(t)
  const next = recorder()
  live.request(line, {
    ...recorder(),
    error() {
      live.request(line, next)
    },
  })
  sockets[0].open()
  sockets[0].close()
  const ws = sockets[1]
  ws.open()
  const { id } = ws.sent[0]
  ws.receive(start(id))
  ws.receive(packet(id))
  tick(6000)
  ws.receive(packet(id))
  tick(6000)
  assert.equal(next.events.length, 3)
  tick(6000)
  assert.equal(next.events.at(-1), true)
  assert.deepEqual(ws.sent[1], { type: 'cancel', id })
})

test('invalid metadata, control order and raw Opus frames fail only the addressed line', (t) => {
  const { live, sockets } = fixture(t)
  const sibling = recorder()
  live.request(line, sibling)
  const [ws] = sockets
  ws.open()
  function invalid(frames: (id: number) => object[], started = false) {
    const sink = recorder()
    live.request(line, sink)
    const id = ws.sent.at(-1)!.id
    if (started) ws.receive(start(id))
    for (const frame of frames(id)) ws.receive(frame)
    assert.deepEqual(sink.events, started ? [fish, true] : [true])
  }
  for (const patch of [
    { codec: 'mp3' },
    { sampleRate: 24000 },
    { channels: 2 },
    { cached: 1 },
    { provider: 'edge' },
    { voice: edge.voice },
    { voice: fish.voice + '0' },
    { voice: 'fish:' + 'g'.repeat(24) },
    { preSkip: -1 },
    { preSkip: 0.5 },
    { preSkip: 960 },
  ])
    invalid((id) => [{ ...start(id), ...patch }])
  invalid((id) => [packet(id)])
  invalid((id) => [end(id)])
  invalid((id) => [start(id)], true)
  invalid((id) => [end(id)], true)
  invalid((id) => [packet(id, 0xfc)], true)
  invalid((id) => [packet(id, 0xf8, 89)], true)
  invalid((id) => [packet(id, 0xf8, 91)], true)
  invalid((id) => [{ type: 'error', id, code: 'other' }])
  invalid((id) => [{ type: 'error', id, code: 'mp3', extra: 1 }])
  const { id } = ws.sent[0]
  ws.receive(start(id))
  ws.receive(packet(id))
  ws.receive(end(id))
  assert.deepEqual(sibling.events, [fish, new Uint8Array(packet(id), 4), 'end'])
})

test('steering requires an uncached Fish start and an exact, possible sent count on end', (t) => {
  const { live, sockets } = fixture(t)
  const sibling = recorder()
  live.request(line, sibling)
  const [ws] = sockets
  ws.open()
  for (const info of [edge, { ...fish, cached: true }]) {
    const sink = recorder()
    live.open(opening, sink)
    const { id } = ws.sent.at(-1)!
    ws.receive(start(id, info))
    assert.deepEqual(sink.events, [true])
    assert.deepEqual(ws.sent.at(-1), { type: 'cancel', id })
  }
  for (const patch of [
    {},
    { sent: 1, extra: 0 },
    ...[0, -1, 1.5, 2, 6, '1', null].map((sent) => ({ sent })),
  ]) {
    const sink = recorder()
    live.open(opening, sink)
    const { id } = ws.sent.at(-1)!
    ws.receive(start(id))
    ws.receive(packet(id))
    ws.receive({ ...end(id), ...patch })
    ws.receive({ ...end(id), sent: 1 })
    assert.deepEqual(sink.events, [fish, new Uint8Array(packet(id), 4), true])
    assert.deepEqual(ws.sent.at(-1), { type: 'cancel', id })
  }
  assert.deepEqual(sibling.events, [])
  const { id } = ws.sent[0]
  ws.receive(start(id))
  ws.receive(packet(id))
  ws.receive({ ...end(id), sent: 1 })
  assert.deepEqual(sibling.events, [fish, new Uint8Array(packet(id), 4), true])
  assert.equal(ws.readyState, 1)
})

test('a stream cannot exceed the packet budget or finish twice', (t) => {
  const { live, sockets } = fixture(t)
  const sink = recorder()
  let count = 0
  live.request(line, {
    ...sink,
    packet() {
      count++
    },
  })
  const [ws] = sockets
  ws.open()
  const { id } = ws.sent[0]
  ws.receive(start(id))
  const data = packet(id)
  for (let i = 0; i <= MAX_PACKETS; i++) ws.receive(data)
  ws.receive(end(id))
  assert.equal(count, MAX_PACKETS)
  assert.deepEqual(sink.events, [fish, true])
})

test('unaddressable frames fail closed and leave a new connection usable', (t) => {
  const { live, sockets } = fixture(t)
  for (const frame of [
    '{',
    'null',
    ' '.repeat(513),
    new ArrayBuffer(3),
    packet(0),
    end(-1),
    end(1.5),
    end(2 ** 32),
    { type: 'end', id: '1' },
  ]) {
    const sink = recorder()
    live.request(line, sink)
    const ws = sockets.at(-1)!
    ws.open()
    ws.receive(frame)
    assert.equal(ws.readyState, 3)
    assert.deepEqual(sink.events, [true])
  }
})

test('a throwing decoder or fallback cannot strand another listener', (t) => {
  const { live, sockets } = fixture(t)
  const fail = () => {
    throw Error('decoder disposed')
  }
  live.request(line, { ...recorder(), error: fail })
  const [ws] = sockets
  ws.open()
  for (const callback of ['start', 'packet', 'end']) {
    const sink = recorder()
    live.request(line, { ...sink, [callback]: fail })
    const { id } = ws.sent.at(-1)!
    ws.receive(start(id))
    ws.receive(packet(id))
    ws.receive(end(id))
    assert.equal(sink.events.at(-1), true)
  }
  const last = recorder()
  live.request(line, last)
  ws.close()
  assert.deepEqual(last.events, [true])
})

const follow = { key: 'A_9-'.repeat(8), lang: 'tw' } as const

test('preconnect warms one silent socket for 90 seconds without a retry loop', (t) => {
  const { live, sockets, tick } = fixture(t)
  live.preconnect()
  live.preconnect()
  const [ws] = sockets
  ws.open()
  live.preconnect()
  assert.deepEqual(ws.sent, [])
  tick(30_000)
  live.preconnect()
  tick(59_999)
  assert.equal(ws.readyState, 1)
  tick(1)
  assert.equal(ws.readyState, 3)
  tick(100_000)
  assert.equal(sockets.length, 1)
  const cancel = live.request(line, recorder())
  sockets[1].open()
  cancel()
  tick(89_999)
  assert.equal(sockets[1].readyState, 1)
  tick(1)
  assert.equal(sockets[1].readyState, 3)
})

test('delayed follow precedes speech once per connection and expires with the grant', (t) => {
  const { live, sockets, tick } = fixture(t)
  live.preconnect(follow)
  live.preconnect(follow)
  assert.ok(!JSON.stringify(live).includes(follow.key))
  live.request(line, recorder())
  const [ws] = sockets
  const stale = ws.onopen!
  ws.open()
  live.preconnect(follow)
  const frame = { type: 'follow', ...follow }
  assert.deepEqual(ws.sent, [frame, { id: 1, type: 'speak', ...line, mood: 'calm', speaker: 'lead' }])
  ws.close()
  tick(100_000)
  assert.equal(sockets.length, 1)
  live.open(opening, recorder())
  stale()
  sockets[1].open()
  assert.deepEqual(sockets[1].sent[0], frame)
  assert.equal(sockets[1].sent[1].type, 'open')
  live.setToken('b'.repeat(32))
  const cancel = live.request(line, recorder())
  sockets[2].open()
  assert.equal(sockets[2].sent[0].type, 'speak')
  cancel()
  tick(29_999)
  assert.equal(sockets[2].readyState, 1)
  tick(1)
  assert.equal(sockets[2].readyState, 3)
})

test('only a valid delayed key attaches to an already warm socket and close forgets it', (t) => {
  const { live, sockets } = fixture(t)
  live.preconnect()
  sockets[0].open()
  for (const key of [follow.key.slice(1), follow.key + 'x', '/'.repeat(32)])
    live.preconnect({ ...follow, key })
  live.preconnect(follow)
  live.preconnect(follow)
  assert.deepEqual(sockets[0].sent, [{ type: 'follow', ...follow }])
  const replacement = { ...follow, key: 'K'.repeat(32) }
  live.preconnect(replacement)
  live.preconnect(replacement)
  assert.deepEqual(sockets[0].sent, [{ type: 'follow', ...follow }, { type: 'follow', ...replacement }])
  live.close()
  live.preconnect()
  sockets[1].open()
  assert.deepEqual(sockets[1].sent, [])
})
