import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { CommentarySpeech } from '../src/broadcast/speech.ts'
import { decodeCommand, encodeReply, VERSION, type Reply } from '../src/net/protocol.ts'
import { Watch } from '../src/net/watch.ts'

const first = 'Az_-'.repeat(8)
const second = '0bZ9'.repeat(8)
const subscription = { type: 'watch', delay: 0, auto: true } as const

function booth(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let socket!: Socket
  class Socket {
    constructor() {
      socket = this
    }
    onmessage!: (event: { data: string | Uint8Array }) => void
    onclose!: () => void
    onopen!: () => void
    send(data: string | Uint8Array) {
      assert.deepEqual(decodeCommand(data), { v: VERSION, type: 'spectate', delay: 0 })
    }
    close() {}
    receive(reply: Reply) {
      this.onmessage({ data: encodeReply(reply) })
    }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'WebSocket')
  Object.defineProperty(globalThis, 'WebSocket', { configurable: true, value: Socket })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      setTimeout,
      clearTimeout,
      AudioContext: class {
        state = 'running'
      },
    },
  })
  const requests: { url: string; init: RequestInit }[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push({ url, init })
    return new Response(null, { status: 503 })
  })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'window')
    if (original) Object.defineProperty(globalThis, 'WebSocket', original)
    else Reflect.deleteProperty(globalThis, 'WebSocket')
  })

  return (host: string) => {
    const url = 'wss://' + host + '/ws'
    const speech = new CommentarySpeech('en', url)
    speech.setVoice(true)
    const watch = new Watch(url, undefined, 0, {
      ttsToken: (token) => speech.setTtsToken(token),
      status() {},
      error: assert.fail,
      watch() {},
      play() {},
    })
    socket.onopen()
    function dispose() {
      watch.dispose()
      speech.dispose()
    }
    function check(expected: string | null) {
      speech.speak({ id: 1, time: 0, team: 2, priority: 1, title: 'Final', body: 'Call' }, 1)
      speech.silence()
      const request = requests.shift()!
      assert.equal(request.url, 'https://' + host + '/tts')
      assert.equal(request.init.method, 'POST')
      assert.equal(request.init.redirect, 'error')
      assert.equal(new Headers(request.init.headers).get('X-TTS-Token'), expected)
      assert.deepEqual(JSON.parse(String(request.init.body)), { lang: 'en', text: 'Final. Call' })
    }
    return { socket: () => socket, dispose, check }
  }
}

test('TV keeps finishing calls authorized until reconnect and ignores stale socket greetings', (t) => {
  const { socket, dispose, check } = booth(t)('room.invalid:8443')
  const stale = socket().onmessage
  socket().receive({ type: 'hello', ttsToken: first })
  socket().receive(subscription)
  check(first)
  socket().onclose()
  check(first)
  t.mock.timers.tick(500)
  socket().onopen()
  socket().receive({ type: 'hello', ttsToken: second })
  stale({ data: encodeReply({ type: 'hello', ttsToken: first }) })
  check(second)
  socket().onclose()
  t.mock.timers.tick(1000)
  socket().onopen()
  socket().receive(subscription) // Legacy LAN host without a greeting.
  check(null)
  dispose()
})

test('a new host, a legacy hello or an invalid token sends no authorization header', (t) => {
  const connect = booth(t)
  const old = connect('old.invalid')
  old.socket().receive({ type: 'hello', ttsToken: first })
  old.dispose()
  const { socket, dispose, check } = connect('new.invalid')
  check(null)
  for (const ttsToken of [undefined, [first], first.slice(1), first + 'a', first.slice(1) + '+']) {
    socket().receive({ type: 'hello', ttsToken: second })
    // Deliberately bypass the typed encoder for malformed greetings.
    socket().onmessage({ data: JSON.stringify({ type: 'hello', ttsToken }) })
    check(null)
  }
  dispose()
})
