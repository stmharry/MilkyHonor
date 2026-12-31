import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import test from 'node:test'
import { hashSecMsGecV2 } from 'msedge-tts/dist/SecMsGec.js'
import { edgeVoice } from '../edge-tts.ts'

const voice = 'zh-TW-YunJheNeural'
const clip = Buffer.alloc(288)
for (const offset of [0, 144]) clip.set([0xff, 0xf3, 0x64, 0xc4], offset)

// Echo the id from the second client message, including on the empty trailer.
function audio(id: string, bytes: Uint8Array, type = 'audio/mpeg') {
  const fields = `X-RequestId:${id}\r\n` + (type ? `Content-Type:${type}\r\n` : '') + 'Path:audio\r\n'
  const data = new ArrayBuffer(2 + fields.length + bytes.length)
  const frame = Buffer.from(data)
  frame.writeUInt16BE(fields.length)
  frame.write(fields, 2)
  frame.set(bytes, fields.length + 2)
  return data
}

class Upgrade extends EventTarget {
  binaryType = 'blob'
  accepted = false
  closed = 0
  sent: string[] = []
  id = ''
  respond: () => void = () => {}
  accept() {
    this.accepted = true
  }
  close() {
    this.closed++
    this.dispatchEvent(new Event('close'))
  }
  send(value: string) {
    if (!this.accepted) throw Error()
    this.sent.push(value)
    if (this.sent.length === 2) {
      this.id = /^X-RequestId:([a-f0-9]{32})\r\n/.exec(value)?.[1] ?? ''
      this.respond()
    }
  }
  receive(data: string | ArrayBuffer) {
    this.dispatchEvent(new MessageEvent('message', { data }))
  }
  control(path: string, body = '{}') {
    this.receive(`X-RequestId:${this.id}\r\nPath:${path}\r\n\r\n${body}`)
  }
}

function say(signal = new AbortController().signal) {
  return edgeVoice(voice, 'Hello', signal, {})
}

test('Workers upgrade matches LAN client and assembles one escaped, correctly formatted turn', async (t) => {
  const now = 1800000123456
  t.mock.method(Date, 'now', () => now)
  let target!: URL, request!: RequestInit
  const ws = new Upgrade()
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    target = url
    request = init
    return { status: 101, webSocket: ws }
  })
  ws.respond = () => {
    ws.control('turn.start')
    ws.control('response', '{"message":"Path:turn.end"}')
    ws.receive(audio(ws.id, clip.subarray(0, 71)))
    ws.control('audio.metadata')
    ws.receive(audio(ws.id, clip.subarray(71)))
    ws.receive(audio(ws.id, Buffer.alloc(0), ''))
    ws.control('turn.end')
  }
  const result = await edgeVoice(voice, `A & <B> "'`, new AbortController().signal, {
    rate: '+12%',
    pitch: '-3Hz',
  })
  assert(Buffer.isBuffer(result) && result.equals(clip))
  assert(ws.accepted && ws.closed === 1 && ws.binaryType === 'arraybuffer')
  assert(target.origin === 'https://speech.platform.bing.com')
  assert(target.pathname === '/consumer/speech/synthesize/readaloud/edge/v1')
  const query = target.searchParams
  const client = query.get('TrustedClientToken')
  assert(client && /^[\dA-F]{32}$/.test(client))
  const ticks = (Math.floor(now / 300000) * 300 + 11644473600) * 1e7
  const checksum = await hashSecMsGecV2(ticks + client)
  assert(query.get('Sec-MS-GEC') === checksum && query.get('Sec-MS-GEC-Version') === '2-143.0.3650.96')
  assert(/^[\da-f-]{36}$/.test(query.get('ConnectionId') ?? ''))
  const headers = new Headers(request.headers)
  assert(request.redirect === 'manual' && headers.get('upgrade') === 'websocket')
  assert(headers.has('Origin') && headers.has('User-Agent'))
  const [config, ssml] = ws.sent
  assert(
    config.includes('Path:speech.config\r\n\r\n') &&
      config.includes('"outputFormat":"audio-24khz-48kbitrate-mono-mp3"'),
  )
  assert(ws.id && ssml.includes('Content-Type:application/ssml+xml\r\nPath:ssml\r\n\r\n'))
  assert(ssml.includes('xml:lang="zh-TW"') && ssml.includes(`<voice name="${voice}">`))
  assert(ssml.includes('pitch="-3Hz" rate="+12%" volume="100"'))
  assert(ssml.includes('A &amp; &lt;B&gt; &quot;&apos;'))
})

test('simultaneous upgrades keep speaker, numeric prosody and clip data request-local', async (t) => {
  const sockets: Upgrade[] = []
  t.mock.method(globalThis, 'fetch', async () => {
    const ws = new Upgrade()
    sockets.push(ws)
    ws.respond = () => {
      if (sockets.filter((socket) => socket.id).length !== 2) return
      for (const socket of sockets) {
        const bytes = Buffer.from(clip)
        bytes[4] = socket.sent[1].includes('en-US-JennyNeural') ? 1 : 2
        socket.receive(audio(socket.id, bytes))
      }
      for (const socket of sockets) socket.control('turn.end')
    }
    return { status: 101, webSocket: ws }
  })
  const signal = new AbortController().signal
  const [a, b] = await Promise.all([
    edgeVoice('en-US-JennyNeural', 'Hello', signal, { rate: 1.1, pitch: 5, volume: 95 }),
    edgeVoice('zh-CN-YunjianNeural', 'Hello', signal, {}),
  ])
  assert(a[4] === 1 && b[4] === 2 && sockets[0].id !== sockets[1].id)
  assert(sockets.some((ws) => ws.sent[1].includes('pitch="+5Hz" rate="1.1" volume="95"')))
  assert(sockets.every((ws) => ws.closed === 1))
})

test('invalid voice, text, prosody or pre-cancellation never reach fetch', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw Error()
  })
  const signal = new AbortController().signal
  for (const input of ['en-US-GuyNeural" x="1', 'en-US-Hi\r\nPath:x', 'unknown']) {
    await assert.rejects(edgeVoice(input, 'hello', signal, {}))
  }
  for (const input of ['', '  ', 'a\0b', 'a\r\nPath:ssml', 'a\u202eb', '\ud800', 'x'.repeat(241)]) {
    await assert.rejects(edgeVoice(voice, input, signal, {}))
  }
  for (const options of [
    { rate: '1\r\nPath:x' },
    { pitch: '1"><' },
    { rate: NaN },
    { volume: 101 },
    { pitch: Infinity },
  ]) {
    await assert.rejects(edgeVoice(voice, 'hello', signal, options))
  }
  await assert.rejects(say(AbortSignal.abort()))
  assert.equal(fetch.mock.callCount(), 0)
})

test('rejects corrupt, mismatched, oversized and incomplete turns and closes each socket once', async (t) => {
  let ws: Upgrade
  t.mock.method(globalThis, 'fetch', async () => ({ status: 101, webSocket: ws }))
  for (const inject of [
    () => ws.receive(new ArrayBuffer(1)),
    () => ws.receive(new Uint8Array([0xff, 0xff]).buffer),
    () => ws.receive(audio('wrong', clip)),
    () => ws.receive(audio(ws.id, clip, 'text/html')),
    () => ws.receive(audio(ws.id, clip, '')),
    () => ws.receive(`X-RequestId:${ws.id}\r\nPath:response\r\nPath:turn.end\r\n\r\n`),
    () => ws.receive('X-RequestId:wrong\r\nPath:turn.end\r\n\r\n'),
    () => ws.control('error'),
    () => ws.receive(audio(ws.id, clip.subarray(1))),
    // Keep the oversized stream aligned so only the aggregate limit catches it.
    () => {
      for (let i = 0; i < 8; i++) ws.receive(audio(ws.id, Buffer.alloc(144 * 456)))
    },
    () => {
      for (let i = 0; i < 4096; i++) ws.control('response')
    },
    () => {
      ws.receive(audio(ws.id, Buffer.alloc(0), ''))
      ws.receive(audio(ws.id, clip))
    },
    () => ws.dispatchEvent(new Event('error')),
    () => ws.dispatchEvent(new Event('close')),
    () => {
      throw Error('private upstream details')
    },
  ]) {
    ws = new Upgrade()
    ws.respond = () => {
      ws.receive(audio(ws.id, clip))
      inject()
      ws.control('turn.end')
    }
    await assert.rejects(say(), { message: 'Edge speech failed' })
    assert.equal(ws.closed, 1)
  }
  ws = new Upgrade()
  ws.respond = () => ws.control('turn.end')
  await assert.rejects(say())
  assert.equal(ws.closed, 1)
})

test('refused upgrades release the body and keep transport errors private', async (t) => {
  let cancelled = false
  const mock = t.mock.method(globalThis, 'fetch', async () => ({
    status: 403,
    body: {
      cancel() {
        cancelled = true
      },
    },
  }))
  await assert.rejects(say(), { message: 'Edge speech failed' })
  assert(cancelled)
  mock.mock.mockImplementation(async () => {
    throw Error('private upstream details')
  })
  await assert.rejects(say(), { message: 'Edge speech failed' })
})

test('abort rejects a stalled upgrade and closes a late socket without sending', async (t) => {
  const controller = new AbortController()
  const ws = new Upgrade()
  let complete!: () => void
  const pending = new Promise<object>((resolve) => {
    complete = () => resolve({ status: 101, webSocket: ws })
  })
  let upstream!: AbortSignal
  t.mock.method(globalThis, 'fetch', (_url: URL, init: RequestInit) => {
    upstream = init.signal!
    controller.abort()
    return pending
  })
  await assert.rejects(say(controller.signal))
  assert(upstream.aborted)
  complete()
  await pending
  assert(ws.closed === 1 && !ws.sent.length)
})

test('caller cancellation and the absolute deadline both stop an active turn', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let ws: Upgrade
  t.mock.method(globalThis, 'fetch', async () => ({ status: 101, webSocket: ws }))
  for (const cancel of [true, false]) {
    const controller = new AbortController()
    ws = new Upgrade()
    ws.respond = () => {
      t.mock.timers.tick(3000)
      ws.receive(audio(ws.id, clip))
      if (cancel) controller.abort()
      else t.mock.timers.tick(500)
      ws.control('turn.end')
    }
    await assert.rejects(say(controller.signal))
    assert.equal(ws.closed, 1)
  }
})
