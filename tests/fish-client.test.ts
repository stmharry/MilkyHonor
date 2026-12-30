import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { CommentarySpeech } from '../src/broadcast/speech.ts'
import type { Callout } from '../src/broadcast/types.ts'

const fishLabel = 'fish:0123456789abcdef01234567'
const edgeLabel = 'edge:0123456789abcdef01234567'

function clip(voice = fishLabel, body = 'audio', type = 'audio/mpeg') {
  return new Response(body, { headers: { 'Content-Type': type, 'X-Voice': voice } })
}

function client(t: TestContext, ...responses: (Response | Promise<Response>)[]) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let now = 0
  t.mock.method(performance, 'now', () => now)
  function advance(ms: number) {
    now += ms
    t.mock.timers.tick(ms)
  }
  const spoken: string[] = []
  const utterances: SpeechSynthesisUtterance[] = []
  const requests: AbortSignal[] = []
  const payloads: unknown[] = []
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
  let audio!: Context
  class Context {
    constructor() {
      audio = this
    }
    state = 'running'
    get currentTime() {
      return now / 1000
    }
    resume = async () => {}
    close = async () => {}
    createBuffer = () => ({})
    createBufferSource = () => new Source()
    decodeAudioData = async () => ({ duration: 2 })
  }
  const gestures = new EventTarget()
  const browser = {
    addEventListener: gestures.addEventListener.bind(gestures),
    removeEventListener: gestures.removeEventListener.bind(gestures),
    dispatchEvent: gestures.dispatchEvent.bind(gestures),
    AudioContext: Context,
    navigator: { onLine: true },
    SpeechSynthesisUtterance: class {
      constructor(public text: string) {}
    },
    speechSynthesis: {
      speak(line: SpeechSynthesisUtterance) {
        spoken.push(line.text)
        utterances.push(line)
      },
      cancel() {},
    },
  }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser })
  t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    requests.push(options.signal!)
    payloads.push(JSON.parse(String(options.body)))
    return responses.shift()
  })
  const voice = new CommentarySpeech('en', 'wss://room.invalid/ws')
  t.after(() => {
    voice.setVoice(false)
    Reflect.deleteProperty(globalThis, 'window')
  })
  voice.setVoice(true)
  playing.shift() // Silent unlock buffer
  function say(title: string, rank = 1, copy: Pick<Callout, 'spoken' | 'mood'> = {}) {
    voice.speak({ id: 1, time: 0, team: 2, priority: 1, title, body: 'Call', ...copy }, rank)
  }
  return { voice, say, playing, spoken, utterances, requests, payloads, browser, audio, advance }
}

for (const from of [0, 1]) {
  for (const to of [1, 3, 5]) {
    test(`gainless rank ${from} hands off to rank ${to} with ${to < 2 ? 150 : 0} ms of silence`, async (t) => {
      const { say, playing, requests, payloads, advance } = client(t, clip(), clip())
      say('Current', from)
      await setImmediate()
      const first = playing[0]
      say('Next', to)
      say('Aside', 0)
      assert.equal(first.stop.mock.callCount(), 0)
      assert.equal(requests[0].aborted, false)
      assert.equal(requests.length, 1)
      advance(to === 5 ? 12000 : to === 3 ? 6000 : 900)
      assert.equal(playing.length, 1)
      first.onended!()
      if (to < 2) {
        advance(149)
        say('Another aside', 0)
        assert.equal(requests.length, 1)
        advance(1)
      }
      await setImmediate()
      assert.equal(playing.length, 2)
      assert.equal(first.stop.mock.callCount(), 0)
      assert.deepEqual(payloads[1], { lang: 'en', text: to >= 3 ? 'Next! Call' : 'Next. Call' })
    })
  }
}

test('a headline supersedes an unstarted opening request and a late response stays silent', async (t) => {
  let resolve!: (response: Response) => void
  const pending = new Promise<Response>((done) => (resolve = done))
  const { say, requests, playing, payloads, spoken } = client(t, pending, clip())
  say('Opening', 0)
  say('First blood', 3)
  assert.equal(requests[0].aborted, true)
  assert.equal(requests.length, 2)
  await setImmediate()
  resolve(clip())
  await setImmediate()
  assert.equal(playing.length, 1)
  assert.deepEqual(payloads[1], { lang: 'en', text: 'First blood! Call' })
  assert.deepEqual(spoken, [])
})

test('an unstarted decoder can be superseded even by a rank two call', async (t) => {
  const { say, audio, requests, playing, payloads } = client(t, clip(), clip())
  let resolve!: (buffer: { duration: number }) => void
  const decode = audio.decodeAudioData
  audio.decodeAudioData = () => new Promise((done) => (resolve = done))
  say('Kill', 1)
  await setImmediate()
  audio.decodeAudioData = decode
  say('Tower', 2)
  assert.equal(requests[0].aborted, true)
  await setImmediate()
  resolve({ duration: 4 })
  await setImmediate()
  assert.equal(playing.length, 1)
  assert.deepEqual(payloads[1], { lang: 'en', text: 'Tower. Call' })
})

test('matching copy can gain priority in the queue and during preparation without repeating', async (t) => {
  const { say, requests, payloads, playing, advance } = client(t, clip(), clip())
  say('Opening', 0)
  await setImmediate()
  const copy = { spoken: 'Blue takes it!' }
  say('Kill', 1, copy)
  say('First blood', 3, copy)
  say('Tower', 2)
  playing[0].onended!()
  advance(150)
  assert.deepEqual(payloads[1], { lang: 'en', text: copy.spoken })
  say('Final headline', 5, copy)
  say('Another ace', 4)
  assert.equal(requests.length, 2)
  assert.equal(requests[1].aborted, false)
  await setImmediate()
  assert.equal(playing.length, 2)
})

test('quiet commentary older than 1.5 seconds expires without buying a take', async (t) => {
  const { say, playing, requests, advance } = client(t, clip())
  say('Opening', 0)
  await setImmediate()
  say('Old analysis', 1)
  advance(1501)
  playing[0].onended!()
  advance(150)
  await setImmediate()
  assert.equal(requests.length, 1)
  assert.equal(playing.length, 1)
})

test('an ace survives a long sentence and only a victory can outrank it in the queue', async (t) => {
  const { say, playing, advance, payloads } = client(t, clip(), clip(), clip())
  say('Analysis', 0)
  await setImmediate()
  say('Ace', 4)
  advance(15000)
  say('Tower', 2)
  playing[0].onended!()
  advance(150)
  await setImmediate()
  assert.deepEqual(payloads[1], { lang: 'en', text: 'Ace! Call' })
  say('Another ace', 4)
  advance(50)
  say('Victory', 5)
  say('Late kill', 3)
  assert.equal(payloads.length, 2)
  playing[1].onended!()
  await setImmediate()
  assert.deepEqual(payloads[2], { lang: 'en', text: 'Victory! Call' })
})

for (const reset of ['silence', 'mute']) {
  test(`${reset} cancels an immediate victory handoff even after voice is re-enabled`, async (t) => {
    const { voice, say, playing, advance, requests } = client(t, clip(), clip(), clip())
    say('Opening', 0)
    await setImmediate()
    say('Victory', 5)
    playing[0].onended!()
    assert.equal(requests.length, 2)
    if (reset === 'silence') voice.silence()
    else voice.setVoice(false)
    voice.setVoice(true)
    if (reset === 'mute') playing.pop() // New context's silent unlock buffer.
    advance(500)
    await setImmediate()
    assert.equal(requests[1].aborted, true)
    assert.equal(playing.length, 1)
    say('Next room', 0)
    await setImmediate()
    assert.equal(requests.length, 3)
    assert.equal(playing.length, 2)
  })
}

for (const [mood, rate, pitch] of [
  ['hype', 1.11, 1.1],
  ['shock', 1.08, 1.12],
  ['tense', 1.04, 1.04],
  ['playful', 1, 1.05],
  ['calm', 1, 0.98],
  ['analytic', 0.96, 0.97],
  ['dry', 0.96, 0.96],
  ['somber', 0.94, 0.92],
] as const) {
  test(`${mood} sends plain spoken copy and uses matching Web Speech prosody on failure`, async (t) => {
    const { say, payloads, utterances } = client(t, new Response(null, { status: 503 }))
    say('Ticker', 3, { mood, spoken: '  Blue   wins!  ' })
    await setImmediate()
    assert.deepEqual(payloads, [{ lang: 'en', text: 'Blue wins!', mood }])
    assert.equal(utterances.length, 1)
    assert.equal(utterances[0].text, 'Blue wins!')
    assert.equal(utterances[0].rate, rate)
    assert.equal(utterances[0].pitch, pitch)
  })
}

test('legacy and malformed copy fall back to plain ticker text and calm delivery', async (t) => {
  const { voice, say, payloads, utterances } = client(t, clip('', ''), clip('', ''), clip('', ''))
  say('Blue · Tower')
  await setImmediate()
  voice.silence()
  say('Ace', 4, { spoken: '[shout] Hey!', mood: 'constructor' as Callout['mood'] })
  await setImmediate()
  voice.silence()
  say('Victory', 5, { spoken: 42 as unknown as string })
  await setImmediate()
  const lines = ['Blue, Tower. Call', 'Ace! Call', 'Victory! Call']
  assert.deepEqual(
    payloads,
    lines.map((text) => ({ lang: 'en', text })),
  )
  assert.deepEqual(
    utterances.map(({ text, rate, pitch }) => [text, rate, pitch]),
    lines.map((text) => [text, 1, 0.98]),
  )
})

test('unsafe copy in both sources cannot reach the server or the browser', async (t) => {
  const { say, requests, spoken } = client(t)
  for (const text of ['<voice>Hey</voice>', '[shout] Hey', '（laugh）Hey', 'a'.repeat(32), 'Hey\u0000']) {
    say(text, 3, { spoken: text, mood: 'shock' })
  }
  await setImmediate()
  assert.equal(requests.length, 0)
  assert.deepEqual(spoken, [])
})

test('the newest queued copy retains its own mood and clips on code points', async (t) => {
  const { say, playing, payloads, utterances } = client(t, clip(), new Response(null, { status: 503 }))
  say('Battle', 3, { mood: 'tense' })
  say('Discard', 2, { mood: 'shock' })
  say('Aside', 2, { mood: 'playful', spoken: 'e\u0301' + '𠮷'.repeat(240) })
  await setImmediate()
  assert.equal(payloads.length, 1)
  playing[0].onended!()
  t.mock.timers.tick(150)
  await setImmediate()
  const text = 'é' + '𠮷'.repeat(239)
  assert.deepEqual(payloads, [
    { lang: 'en', text: 'Battle! Call', mood: 'tense' },
    { lang: 'en', text, mood: 'playful' },
  ])
  assert.equal(utterances[0].text, text)
  assert.equal(utterances[0].rate, 1)
  assert.equal(utterances[0].pitch, 1.05)
})

test('Fish persists between clips until another provider actually plays', async (t) => {
  const { voice, say, playing, spoken } = client(t, clip(), clip(edgeLabel), clip('fish:abcdef0123456789abcdef01'))
  say('Opening')
  assert.equal(voice.mode, 'pending')
  await setImmediate()
  assert.equal(voice.mode, 'fish')
  say('Tower')
  playing[0].onended!()
  assert.equal(voice.mode, 'fish')
  t.mock.timers.tick(150)
  await setImmediate()
  assert.equal(voice.mode, 'neural')
  say('Victory', 5)
  assert.equal(playing[1].stop.mock.callCount(), 0)
  playing[1].onended!()
  t.mock.timers.tick(150)
  await setImmediate()
  assert.equal(voice.mode, 'fish')
  playing[2].onended!()
  assert.equal(voice.mode, 'fish')
  assert.deepEqual(spoken, [])
})

for (const stage of ['queued', 'between calls', 'loading', 'playing']) {
  test(`a rematch preserves the MVP while ${stage}`, async (t) => {
    let resolve!: (response: Response) => void
    const pending = new Promise<Response>((done) => (resolve = done))
    const { voice, say, playing, payloads, advance, requests } = client(t, clip(), pending, clip())
    const rematch = () => {
      voice.nextRound()
      say('New match', 0)
    }
    say('Last fight', 3)
    await setImmediate()
    say('Victory and MVP', 5)
    if (stage === 'queued') rematch()
    advance(8000)
    assert.equal(playing[0].stop.mock.callCount(), 0)
    playing[0].onended!()
    if (stage === 'between calls') rematch()
    advance(150)
    assert.deepEqual(payloads[1], { lang: 'en', text: 'Victory and MVP! Call' })
    if (stage === 'loading') rematch()
    assert.equal(requests[1].aborted, false)
    resolve(clip())
    await setImmediate()
    if (stage === 'playing') rematch()
    say('First blood', 3)
    assert.equal(playing[1].stop.mock.callCount(), 0)
    assert.equal(requests.length, 2)
    playing[1].onended!()
    advance(150)
    await setImmediate()
    assert.deepEqual(payloads[2], { lang: 'en', text: 'First blood! Call' })
    assert.equal(playing.length, 3)
  })
}

test('the first audio gesture drops expired analysis and promotes a fresh queued call', async t => {
  const { say, audio, browser, playing, advance, payloads } = client(t, clip(), clip())
  audio.state = 'suspended'
  say('Old tower', 2)
  await setImmediate()
  advance(9000)
  say('Fresh lane', 1)
  audio.state = 'running'
  browser.dispatchEvent(new Event('pointerdown'))
  await setImmediate()
  assert.equal(playing.length, 0)
  advance(150)
  await setImmediate()
  assert.equal(playing.length, 1)
  assert.deepEqual(payloads[1], { lang: 'en', text: 'Fresh lane. Call' })
})

test('a rematch drops old analysis and preserves a gesture-blocked victory until unlock', async (t) => {
  const { voice, say, playing, audio, browser, requests, advance } = client(t, clip(), clip(), clip())
  audio.state = 'suspended'
  say('Old analysis', 0)
  await setImmediate()
  voice.nextRound()
  assert.equal(requests[0].aborted, true)
  say('Victory', 5)
  await setImmediate()
  say('Late tower', 3)
  voice.nextRound()
  assert.equal(requests[1].aborted, false)
  advance(60_000)
  audio.state = 'running'
  browser.dispatchEvent(new Event('pointerdown'))
  await setImmediate()
  assert.equal(playing.length, 1)
  playing[0].onended!()
  advance(150)
  assert.equal(requests.length, 2)
})

test('a victory call can still receive Edge audio after the Fish budget expires', async (t) => {
  let reply!: (response: Response) => void
  const late = new Promise<Response>((resolve) => (reply = resolve))
  const { say, requests, voice, playing, spoken } = client(t, late)
  say('Victory', 5)
  t.mock.timers.tick(5200)
  assert.equal(requests[0].aborted, false)
  reply(clip(edgeLabel))
  await setImmediate()
  t.mock.timers.tick(1000)
  assert.equal(voice.mode, 'neural')
  assert.equal(playing.length, 1)
  assert.deepEqual(spoken, [])
})

test('the 5.6s deadline falls back once and ignores late Fish decoding', async (t) => {
  const { say, voice, requests, playing, spoken, utterances, audio } = client(t, clip())
  let decoded!: (buffer: { duration: number }) => void
  const pending = new Promise<{ duration: number }>((resolve) => (decoded = resolve))
  audio.decodeAudioData = () => pending
  say('Tower', 1, { mood: 'tense' })
  await setImmediate()
  t.mock.timers.tick(5599)
  assert.equal(voice.mode, 'pending')
  t.mock.timers.tick(1)
  assert.equal(requests[0].aborted, true)
  decoded({ duration: 2 })
  await setImmediate()
  assert.equal(voice.mode, 'system')
  assert.deepEqual(spoken, ['Tower. Call'])
  assert.equal(utterances[0].rate, 1.04)
  assert.equal(utterances[0].pitch, 1.04)
  assert.equal(playing.length, 0)
})

test('a late Fish response cannot overwrite victory playback and silence clears Fish', async (t) => {
  let reply!: (response: Response) => void
  const late = new Promise<Response>((resolve) => (reply = resolve))
  const { say, voice, requests, payloads, playing, spoken } = client(t, late, clip(edgeLabel), clip())
  say('Ace', 4, { mood: 'shock' })
  say('Aside', 1, { mood: 'playful' })
  say('Victory', 5, { mood: 'hype', spoken: 'Blue wins!' })
  assert.equal(requests[0].aborted, true)
  await setImmediate()
  reply(clip())
  await setImmediate()
  assert.equal(voice.mode, 'neural')
  assert.equal(playing.length, 1)
  assert.deepEqual(payloads, [
    { lang: 'en', text: 'Ace! Call', mood: 'shock' },
    { lang: 'en', text: 'Blue wins!', mood: 'hype' },
  ])
  voice.silence()
  say('Next match')
  await setImmediate()
  assert.equal(voice.mode, 'fish')
  voice.silence()
  assert.equal(voice.mode, 'pending')
  assert.equal(playing[1].stop.mock.callCount(), 1)
  assert.deepEqual(spoken, [])
})

test('a Fish clip that cannot start is disconnected and falls back to Web Speech', async (t) => {
  const { say, voice, audio, spoken } = client(t, clip())
  const source = audio.createBufferSource()
  const disconnect = t.mock.method(source, 'disconnect')
  source.start = () => {
    throw Error('Device unavailable')
  }
  audio.createBufferSource = () => source
  say('Tower')
  await setImmediate()
  assert.equal(disconnect.mock.callCount(), 1)
  assert.equal(voice.mode, 'system')
  assert.deepEqual(spoken, ['Tower. Call'])
})

for (const failure of ['503', 'offline', 'wrong type', 'empty', 'decode', 'invalid duration']) {
  test(`${failure} uses Web Speech without a Fish badge`, async (t) => {
    const body = failure === 'empty' ? '' : 'audio'
    const type = failure === 'wrong type' ? 'text/plain' : 'audio/mpeg'
    const response = failure === '503' ? new Response(null, { status: 503 }) : clip(fishLabel, body, type)
    const { say, voice, browser, requests, playing, spoken, audio } = client(t, response)
    if (failure === 'offline') browser.navigator.onLine = false
    if (failure === 'decode') audio.decodeAudioData = () => Promise.reject(Error())
    if (failure === 'invalid duration') audio.decodeAudioData = async () => ({ duration: -1 })
    say('Tower')
    await setImmediate()
    assert.equal(requests.length, failure === 'offline' ? 0 : 1)
    assert.equal(voice.mode, 'system')
    assert.deepEqual(spoken, ['Tower. Call'])
    assert.equal(playing.length, 0)
  })
}

for (const event of ['pointerdown', 'keydown']) {
  test('a valid Fish clip waits past the deadline for ' + event + ' without a system fallback', async (t) => {
    const { say, voice, browser, audio, spoken, playing, requests, advance } = client(t, clip())
    audio.state = 'suspended'
    let attempts = 0
    audio.resume = async () => {
      attempts++
      if (attempts === 1) {
        if (event === 'keydown') throw new Error('gesture required')
        return new Promise<void>(() => {})
      }
      audio.state = 'running'
    }
    say('Tribune', 2)
    await setImmediate()
    advance(6000)
    assert.equal(requests[0].aborted, false)
    assert.deepEqual(spoken, [])
    assert.equal(playing.length, 0)
    browser.dispatchEvent(new Event(event))
    await setImmediate()
    browser.dispatchEvent(new Event('pointerdown'))
    browser.dispatchEvent(new Event('keydown'))
    assert.equal(attempts, 2)
    assert.equal(playing.length, 1)
    assert.equal(voice.mode, 'fish')
    playing[0].onended!()
    assert.equal(voice.mode, 'fish')
    assert.deepEqual(spoken, [])
  })
}

test('muting while awaiting an autoplay gesture discards pending audio and removes both listeners', async (t) => {
  const { say, voice, browser, audio, spoken, playing } = client(t, clip())
  audio.state = 'suspended'
  const resume = t.mock.method(audio, 'resume')
  say('Tribune')
  await setImmediate()
  voice.setVoice(false)
  browser.dispatchEvent(new Event('keydown'))
  browser.dispatchEvent(new Event('pointerdown'))
  await setImmediate()
  assert.equal(resume.mock.callCount(), 1)
  assert.equal(playing.length, 0)
  assert.deepEqual(spoken, [])
})

for (const length of [undefined, '1']) {
  test('TV caps streamed audio with ' + (length ? 'an inaccurate' : 'no') + ' length header', async (t) => {
    const cancelled = t.mock.fn()
    const headers = new Headers({ 'Content-Type': 'audio/mpeg', 'X-Voice': fishLabel })
    if (length) headers.set('Content-Length', length)
    const response = new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(512 * 1024))
        controller.enqueue(new Uint8Array(1))
      },
      cancel: cancelled,
    }), { headers })
    const { say, audio, spoken, playing } = client(t, response)
    const decode = t.mock.method(audio, 'decodeAudioData')
    say('Tower')
    await setImmediate()
    assert.equal(cancelled.mock.callCount(), 1)
    assert.equal(decode.mock.callCount(), 0)
    assert.equal(playing.length, 0)
    assert.deepEqual(spoken, ['Tower. Call'])
  })
}

test('TV sends exactly the received bytes to the decoder at the transfer limit', async (t) => {
  const response = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(512 * 1024 - 1))
      controller.enqueue(Uint8Array.of(17))
      controller.close()
    },
  }), { headers: { 'Content-Type': 'audio/mpeg', 'X-Voice': fishLabel } })
  const { say, audio, playing } = client(t, response)
  let data: Uint8Array | undefined
  t.mock.method(audio, 'decodeAudioData', async (buffer: ArrayBuffer) => {
    data = new Uint8Array(buffer)
    return { duration: 2 }
  })
  say('Tower')
  await setImmediate()
  assert.equal(data?.length, 512 * 1024)
  assert.equal(data?.at(-1), 17)
  assert.equal(playing.length, 1)
})
