import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { voiceLabel } from '../server/env.ts'
import { createHost } from '../server/http.ts'
import { SpeechCache, readLine, validMp3, voices } from '../server/tts.ts'
import { CommentarySpeech, speechEndpoint } from '../src/broadcast/speech.ts'
import type { Callout } from '../src/broadcast/types.ts'
import type { Lang } from '../src/sim/types.ts'

const lang = 'en' as const
const mp3 = Buffer.alloc(144 * 6)
for (let i = 0; i < mp3.length; i += 144) mp3.set([0xff, 0xf3, 0x64, 0xc4], i)
const line = (text: string) => ({ lang, text })
const call = (title: string): Callout => ({ id: 1, time: 0, team: 0, title, body: 'tea', priority: 1 })

test('short plain-text calls, canonical whitespace, no SSML, controls, voice overrides or ambiguous inputs', () => {
  assert.deepEqual(readLine(line('   café   &   tea   ')), { ...line('café & tea'), mood: 'calm', speaker: 'lead' })
  assert.deepEqual(readLine({ lang: 'tw', text: '奶蛙'.repeat(120) }), {
    lang: 'tw',
    text: '奶蛙'.repeat(120),
    mood: 'calm',
    speaker: 'lead',
  })
  for (const invalid of [
    null,
    {},
    [],
    line(' '),
    line('frog\n'),
    line('???'),
    line('\u202elook'),
    line('A'.repeat(241)),
    { lang: 'cn', text: ['hello'] },
    { lang: 'ru', text: 'hello' },
    line('<voice>hello</voice>'),
    { ...line('hi'), voice: 'other' },
  ]) {
    assert.equal(readLine(invalid), undefined)
  }
  assert(validMp3(mp3))
  assert(!validMp3(mp3.subarray(0, mp3.length - 1)))
  assert(!validMp3(Buffer.alloc(288)))
})

test('all three primary voices, per-language cache keys and in-flight coalescing', async () => {
  const seen: string[] = []
  const cache = new SpeechCache(async (voice) => {
    seen.push(voice)
    await wait(5)
    return mp3
  })
  for (const lang of ['tw', 'cn', 'en'] as const) {
    const sample = { lang, text: '奶蛙' }
    const [a, b] = await Promise.all([cache.say(sample), cache.say(sample)])
    assert.equal(a.voice, voiceLabel(voices[lang]))
    assert.strictEqual(a.bytes, b.bytes)
    assert.strictEqual(await cache.say(sample), b)
  }
  assert.deepEqual(seen, ['zh-TW-YunJheNeural', 'zh-CN-YunjianNeural', 'en-US-GuyNeural'])
})

test('cache evicts oldest usage independently by count and byte size', async () => {
  for (const [entries, bytes] of [
    [2, 2000000],
    [160, mp3.length * 2],
  ]) {
    const seen: string[] = []
    const cache = new SpeechCache(
      async (_voice, text) => {
        seen.push(text)
        return mp3
      },
      500,
      entries,
      bytes,
    )
    for (const text of ['one', 'two', 'one', 'three', 'one', 'two']) await cache.say(line(text))
    assert.deepEqual(seen, ['one', 'two', 'three', 'two'])
  }
})

test('an unavailable Taiwan voice is retried later, with the other Taiwan voice cached separately', async () => {
  const seen: string[] = []
  const cache = new SpeechCache(async (voice) => {
    seen.push(voice)
    if (voice === voices.tw) throw Error('Unavailable')
    return mp3
  })
  const a = { lang: 'tw', text: '奶豆' } as const
  const [one, two] = await Promise.all([cache.say(a), cache.say(a)])
  assert.equal(one.voice, voiceLabel('zh-TW-HsiaoChenNeural'))
  assert.strictEqual(one, two)
  assert.strictEqual(one, await cache.say(a))
  await cache.say({ ...a, text: '奶鼠' })
  assert.deepEqual(seen, ['zh-TW-YunJheNeural', 'zh-TW-HsiaoChenNeural', 'zh-TW-HsiaoChenNeural'])
})

test('upstream timeout aborts, incomplete MPEG is rejected, subsequent calls can recover', async () => {
  let attempt = 0,
    aborted = false
  const cache = new SpeechCache(async (_v, _s, signal) => {
    attempt++
    if (attempt === 1)
      return new Promise<Buffer>(() => signal.addEventListener('abort', () => (aborted = true)))
    if (attempt === 2) return Buffer.alloc(1)
    return mp3
  }, 25)
  await assert.rejects(cache.say(line('hi')), /timed out/)
  assert(aborted)
  await assert.rejects(cache.say(line('hi')), /Incomplete/)
  assert.strictEqual((await cache.say(line('hi'))).bytes, mp3)
})

test('POST /tts checks origin, method, type, bytes and quota, returns opaque 503 for offline upstream', async (t) => {
  const cache = new SpeechCache(async (_voice, text) => {
    if (text === 'gone') throw Error('hidden')
    return mp3
  })
  const host = createHost(
    '.',
    () => {
      throw Error()
    },
    new Set(),
    cache,
  )
  t.after(() => host.close())
  host.server.listen(0, '127.0.0.1')
  await once(host.server, 'listening')
  const address = host.server.address()
  assert(address && typeof address !== 'string')
  const url = 'http://127.0.0.1:' + address.port + '/tts'
  const origin = 'https://www.stmharry.io'
  const headers = { 'content-type': 'application/json', origin }
  const post = (text: string, extra = {}) =>
    fetch(url, { headers: { ...headers, ...extra }, method: 'POST', body: JSON.stringify(line(text)) })
  assert.equal((await fetch(url)).status, 405)
  assert.equal((await post('hello', { origin: 'https://other.invalid' })).status, 403)
  assert.equal((await post('hello', { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await post('hello'.repeat(800))).status, 413)
  assert.equal((await post('a'.repeat(241))).status, 400)
  const pre = await fetch(url, { headers, method: 'OPTIONS' })
  assert.equal(pre.status, 204)
  assert.equal(pre.headers.get('access-control-allow-origin'), origin)
  const response = await post('hello')
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'audio/mpeg')
  assert.equal(response.headers.get('x-voice'), voiceLabel(voices.en))
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), mp3)
  const unavailable = await post('gone')
  assert.equal(unavailable.status, 503)
  assert.equal(await unavailable.text(), '')
  const calls = await Promise.all(Array.from({ length: 30 }, () => post('hello')))
  assert(calls.some((c) => c.status === 429))
})

test('voice endpoint follows the connected server only and maps the transport', () => {
  assert.equal(speechEndpoint(), undefined)
  assert.equal(speechEndpoint('wss://private.example:9445/ws'), 'https://private.example:9445/tts')
  assert.equal(speechEndpoint('ws://10.0.0.2:7865/ws'), 'http://10.0.0.2:7865/tts')
})

test('an HTTP 503, offline state or MP3 decoding failure falls back to each system locale', async (t) => {
  const spoken: { lang: string; text: string }[] = []
  let online = true,
    fail = true,
    requests = 0
  class Context {
    state = 'running'
    resume = async () => {}
    close = async () => {}
    createBuffer = () => ({})
    createBufferSource = () => ({ start() {}, connect() {}, disconnect() {} })
    decodeAudioData = async () => {
      throw Error('Decoder unavailable')
    }
  }
  const fake = {
    AudioContext: Context,
    navigator: {
      get onLine() {
        return online
      },
    },
    SpeechSynthesisUtterance: class {
      constructor(public text: string) {}
    },
    speechSynthesis: { speak: (value: SpeechSynthesisUtterance) => spoken.push(value), cancel() {} },
  }
  Object.defineProperty(globalThis, 'window', { value: fake, configurable: true })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'window')
  })
  t.mock.method(globalThis, 'fetch', async () => {
    requests++
    return fail
      ? new Response(null, { status: 503 })
      : new Response('broken', { headers: { 'content-type': 'audio/mpeg' } })
  })
  for (const choice of ['tw', 'cn', 'en'] as Lang[]) {
    const voice = new CommentarySpeech(choice, 'ws://127.0.0.1:7865/ws')
    voice.setVoice(true)
    voice.speak(call('Tea'), 2)
    await wait(0)
    assert.equal(voice.mode, 'system')
    voice.setVoice(false)
    fail = false
    if (choice === 'cn') online = false
  }
  assert.equal(requests, 2)
  assert.deepEqual(
    spoken.map((s) => s.lang),
    ['zh-TW', 'zh-CN', 'en-US'],
  )
})

test('a cached secondary line stays instant when the primary voice is ready to retry', async (t) => {
  let now = 100
  t.mock.method(performance, 'now', () => now)
  const called: string[] = []
  const cache = new SpeechCache(async (voice) => {
    called.push(voice)
    if (voice === voices.tw && now < 1000) throw Error('temporarily unavailable')
    return mp3
  })
  const phrase = { lang: 'tw', text: '團滅' } as const
  const cached = await cache.say(phrase)
  now += 61_000
  assert.strictEqual(await cache.say(phrase), cached)
  assert.equal(called.length, 2)
  assert.equal((await cache.say({ ...phrase, text: '五連絕世' })).voice, voiceLabel(voices.tw))
  assert.equal(called.length, 3)
})

test('priority interrupts cancel pending audio, silence clears stale requests and preserves the unlocked context', async (t) => {
  const controllers: AbortSignal[] = []
  const utterances: string[] = []
  let opens = 0,
    closes = 0
  class Context {
    constructor() {
      opens++
    }
    state = 'running'
    resume = async () => {}
    close = async () => {
      closes++
    }
    createBuffer = () => ({})
    createBufferSource = () => ({ start() {}, connect() {}, disconnect() {} })
  }
  const fake = {
    AudioContext: Context,
    navigator: { onLine: true },
    SpeechSynthesisUtterance: class {
      constructor(public text: string) {}
    },
    speechSynthesis: { speak: (line: SpeechSynthesisUtterance) => utterances.push(line.text), cancel() {} },
  }
  Object.defineProperty(globalThis, 'window', { value: fake, configurable: true })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'window')
  })
  t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    const signal = options.signal!
    controllers.push(signal)
    return new Promise<Response>((_, reject) =>
      signal.addEventListener('abort', () => reject(Error('aborted'))),
    )
  })
  const voice = new CommentarySpeech('tw', 'ws://127.0.0.1/ws')
  voice.setVoice(true)
  voice.speak(call('minor'), 0)
  voice.speak(call('ace'), 4)
  assert.deepEqual(
    controllers.map((s) => s.aborted),
    [true, false],
  )
  voice.silence()
  voice.setVoice(true)
  voice.speak(call('victory'), 5)
  assert.equal(opens, 1)
  assert.equal(closes, 0)
  voice.setVoice(false)
  await wait(0)
  assert.equal(closes, 1)
  assert.deepEqual(
    controllers.map((s) => s.aborted),
    [true, true, true],
  )
  assert.deepEqual(utterances, [])
})

test('neural playback waits for audio to end and ignores a cancelled source ending late', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const requests: unknown[] = []
  const playing: Source[] = []
  class Source {
    onended?: () => void
    stop = t.mock.fn()
    connect() {}
    disconnect() {}
    start() {
      playing.push(this)
    }
  }
  class Context {
    state = 'running'
    currentTime = 0
    resume = async () => {}
    close = async () => {}
    createBuffer = () => ({})
    createBufferSource = () => new Source()
    decodeAudioData = async () => ({ duration: 2 })
  }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { AudioContext: Context } })
  t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    requests.push(JSON.parse(String(options.body)))
    return new Response('audio', { headers: { 'content-type': 'audio/mpeg' } })
  })
  const voice = new CommentarySpeech('en', 'ws://127.0.0.1/ws')
  t.after(() => {
    voice.setVoice(false)
    Reflect.deleteProperty(globalThis, 'window')
  })
  voice.setVoice(true)
  playing.shift() // Silent unlock buffer
  voice.speak(call('Blue · Kill'), 1)
  await wait(0)
  assert.equal(voice.mode, 'neural')
  const lateEnd = playing[0].onended!
  voice.speak(call('Red · Steal'), 3)
  assert.equal(playing[0].stop.mock.callCount(), 0)
  voice.silence()
  assert.equal(playing[0].stop.mock.callCount(), 1)
  voice.speak(call('Red · Steal'), 3)
  voice.speak(call('Wave'), 0)
  await wait(0)
  lateEnd()
  t.mock.timers.tick(150)
  assert.deepEqual(requests, [line('Blue, Kill. tea'), line('Red, Steal! tea')])
  playing[1].onended!()
  t.mock.timers.tick(150)
  await wait(0)
  assert.deepEqual(requests[2], line('Wave. tea'))
  assert.equal(playing.length, 3)
})

function systemSpeech(t: TestContext, language: Lang = 'en') {
  let now = 10_000
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.mock.method(performance, 'now', () => now)
  const queue: SpeechSynthesisUtterance[] = []
  const cancel = t.mock.fn()
  const synth = {
    speaking: false,
    paused: false,
    pending: false,
    speak: (line: SpeechSynthesisUtterance) => queue.push(line),
    cancel,
  }
  function advance(ms: number) {
    now += ms
    t.mock.timers.tick(ms)
  }
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      SpeechSynthesisUtterance: class {
        constructor(public text: string) {}
      },
      speechSynthesis: synth,
    },
  })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'window')
  })
  const voice = new CommentarySpeech(language)
  t.after(() => voice.setVoice(false))
  voice.setVoice(true)
  return {
    voice,
    queue,
    cancel,
    synth,
    advance,
    finish() {
      const current = queue.at(-1)!
      current.onend!.call(current, {} as SpeechSynthesisEvent)
      advance(150)
    },
    spoken: () => queue.map((line) => line.text),
  }
}

test('one newer major call can wait, stale calls and repeat lines never replay', (t) => {
  const { voice, queue, advance, finish, spoken } = systemSpeech(t)
  voice.speak(call('first'), 3)
  voice.speak(call('first'), 3)
  voice.speak(call('minor'), 0)
  voice.speak(call('discard'), 2)
  voice.speak(call('second'), 3)
  assert.equal(queue.length, 1)
  advance(7350)
  finish()
  assert.deepEqual(spoken(), ['first! tea', 'second! tea'])
  voice.speak(call('stale'), 3)
  advance(4000)
  voice.speak(call('stale'), 3)
  advance(3501)
  finish()
  assert.equal(queue.length, 2)
})

test('ambient and regular lines flow on completion, with a short cooldown on idle starts', (t) => {
  const { voice, spoken, finish, advance, cancel } = systemSpeech(t)
  voice.speak(call('kill'), 1)
  voice.speak(call('wave'), 0)
  voice.speak(call('  kill  '), 1)
  assert.deepEqual(spoken(), ['kill. tea'])
  finish()
  finish()
  advance(799)
  voice.speak(call('burst'), 0)
  advance(1)
  voice.speak(call('chase'), 0)
  assert.deepEqual(spoken(), ['kill. tea', 'wave. tea', 'chase. tea'])
  assert.equal(cancel.mock.callCount(), 0)
})

test('a fresh higher priority follow-up wins, then equal priority favors the newest line', (t) => {
  const { voice, spoken, finish, cancel, advance } = systemSpeech(t)
  voice.speak(call('kill'), 1)
  voice.speak(call('tower'), 2)
  voice.speak(call('wave'), 0)
  assert.deepEqual(spoken(), ['kill. tea'])
  finish()
  voice.speak(call('old'), 1)
  voice.speak(call('new'), 1)
  finish()
  voice.speak(call('expired'), 2)
  advance(7501)
  voice.speak(call('fresh'), 0)
  finish()
  finish()
  assert.deepEqual(spoken(), ['kill. tea', 'tower. tea', 'new. tea', 'fresh. tea'])
  assert.equal(cancel.mock.callCount(), 0)
})

test('Web Speech finishes the intro and reads only the best follow-up, ignoring late callbacks', (t) => {
  const { voice, spoken, finish, cancel, queue } = systemSpeech(t)
  voice.speak(call('intro'), 0)
  voice.speak(call('kill'), 1)
  const intro = queue[0]
  const lateEnd = intro.onend!
  voice.speak(call('tower'), 2)
  voice.speak(call('steal'), 3)
  voice.speak(call('triple'), 3)
  assert.deepEqual(spoken(), ['intro. tea'])
  finish()
  assert.deepEqual(spoken(), ['intro. tea', 'triple! tea'])
  voice.speak(call('ace'), 4)
  voice.speak(call('victory'), 5)
  lateEnd.call(intro, {} as SpeechSynthesisEvent)
  voice.nextRound()
  voice.speak(call('opening'), 0)
  finish()
  assert.deepEqual(spoken(), ['intro. tea', 'triple! tea', 'victory! tea'])
  assert.equal(cancel.mock.callCount(), 0)
  voice.setVoice(false)
  assert.equal(cancel.mock.callCount(), 1)
})

test('a lost system end event recovers after the engine is idle without cancelling a slow voice', (t) => {
  const { voice, synth, spoken, cancel, advance } = systemSpeech(t)
  voice.speak(call('intro'), 0)
  synth.speaking = true
  voice.speak(call('victory'), 5)
  advance(12000)
  synth.speaking = false
  synth.paused = true
  advance(1000)
  synth.paused = false
  synth.pending = true
  advance(1000)
  assert.deepEqual(spoken(), ['intro. tea'])
  synth.pending = false
  advance(999)
  assert.deepEqual(spoken(), ['intro. tea'])
  advance(1) // A queued combat call does not need a second timer after recovery.
  assert.deepEqual(spoken(), ['intro. tea', 'victory! tea'])
  assert.equal(cancel.mock.callCount(), 0)
})

for (const [language, title, body, expected] of [
  ['tw', '藍方 · 三殺 · 團滅', '奶蛙擊倒對手. 全桌回泉水!', '藍方，三殺，團滅！奶蛙擊倒對手。全桌回泉水！'],
  ['cn', '蓝方 · 三杀 · 团灭', '奶蛙击倒对手, 全桌回泉水。', '蓝方，三杀，团灭！奶蛙击倒对手，全桌回泉水。'],
  [
    'en',
    'Blue · Triple kill · Ace',
    'Milky Frog   takes\nthem down!',
    'Blue, Triple kill, Ace! Milky Frog takes them down!',
  ],
] as const) {
  test(language + ' uses spoken punctuation without editing ticker text', (t) => {
    const { voice, spoken } = systemSpeech(t, language)
    const entry = Object.freeze({ ...call(title), body })
    voice.speak(entry, 3)
    assert.deepEqual(spoken(), [expected])
    assert.deepEqual(readLine({ lang: language, text: expected }), {
      lang: language,
      text: expected,
      mood: 'calm',
      speaker: 'lead',
    })
  })
}

test('speech fits the server limit without splitting a supplementary character', (t) => {
  const { voice, spoken } = systemSpeech(t, 'tw')
  voice.speak({ ...call('藍方 · 追擊'), body: '𠮷'.repeat(250) }, 0)
  const text = '藍方，追擊，' + '𠮷'.repeat(234)
  assert.deepEqual(spoken(), [text])
  assert.deepEqual(readLine({ lang: 'tw', text }), { lang: 'tw', text, mood: 'calm', speaker: 'lead' })
})

test('the TV can cover a 1.5 s provider delay with one queued take and still wait for the full sentence', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const advance = async (ms: number) => {
    now += ms
    t.mock.timers.tick(ms)
    await wait(0)
  }
  class Source {
    onended?: () => void
    buffer?: { id: string }
    connect() {}
    disconnect() {}
    stop = t.mock.fn()
    start() { if (this.buffer?.id) started.push({ at: now, source: this }) }
  }
  const started: { at: number; source: Source }[] = []
  class Context {
    state = 'running'
    get currentTime() { return now / 1000 }
    resume = async () => {}
    close = async () => {}
    createBuffer = () => ({})
    createBufferSource = () => new Source()
    decodeAudioData = async (bytes: ArrayBuffer) => ({
      id: new TextDecoder().decode(bytes), duration: 4, length: 192000, numberOfChannels: 1,
    })
  }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { AudioContext: Context } })
  const calls: { signal: AbortSignal; text: string }[] = []
  t.mock.method(globalThis, 'fetch', async (_: string, options: RequestInit) => {
    const { text } = JSON.parse(String(options.body))
    calls.push({ signal: options.signal!, text })
    await new Promise(done => setTimeout(done, 1500))
    return new Response(text, { headers: { 'content-type': 'audio/mpeg', 'x-voice': 'fish:0123456789abcdef01234567' } })
  })
  const voice = new CommentarySpeech('en', 'ws://127.0.0.1/ws')
  t.after(() => {
    voice.setVoice(false)
    Reflect.deleteProperty(globalThis, 'window')
  })
  voice.setVoice(true)
  voice.speak(call('One'), 1)
  await advance(1500)
  assert.equal(started[0].at,1500)
  voice.speak(call('Minor'), 1)
  voice.speak(call('Steal'), 3)
  await advance(2300)
  assert.equal(calls.length,2)
  assert.match(calls[1].text,/Steal/)
  await advance(1700)
  assert.equal(started.length,1)
  assert.equal(started[0].source.stop.mock.callCount(),0)
  started[0].source.onended!()
  await advance(0)
  assert.equal(started[1].at,5500)
  assert.match(started[1].source.buffer!.id,/Steal/)
  assert.equal(voice.mode,'fish')
  voice.speak(call('Replace me'),1)
  await advance(2300)
  assert.equal(calls.length,2,'the quiet line would be stale before the lead finishes')
  voice.speak(call('Ace'),4)
  assert.equal(calls.length,3)
  await advance(1700)
  assert.equal(started.length,2)
  started[1].source.onended!()
  await advance(150)
  await advance(1500)
  assert.equal(started.length,3)
  assert.match(started[2].source.buffer!.id,/Ace/)
  voice.speak(call('One'),1)
  await advance(2300)
  assert.equal(calls.length,3,'do not re-order an expired quiet line')
  voice.setVoice(false)
  await advance(5000)
  assert.equal(started.length,3)
})
