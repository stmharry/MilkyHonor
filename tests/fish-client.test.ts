import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { CommentarySpeech } from '../src/broadcast/speech.ts'
import type { Callout } from '../src/broadcast/types.ts'

function clip(voice = 'fish:s2-pro', body = 'audio', type = 'audio/mpeg') {
  return new Response(body, { headers: { 'Content-Type': type, 'X-Voice': voice } })
}

function client(t: TestContext, ...responses: (Response | Promise<Response>)[]) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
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
  return { voice, say, playing, spoken, utterances, requests, payloads, browser, audio }
}

for (const [mood, rate, pitch] of [
  ['hype', 1.18, 1.14],
  ['shock', 1.14, 1.16],
  ['tense', 1.12, 1.06],
  ['playful', 1.06, 1.08],
  ['calm', 1, 0.98],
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
  await setImmediate()
  const text = 'é' + '𠮷'.repeat(239)
  assert.deepEqual(payloads, [
    { lang: 'en', text: 'Battle! Call', mood: 'tense' },
    { lang: 'en', text, mood: 'playful' },
  ])
  assert.equal(utterances[0].text, text)
  assert.equal(utterances[0].rate, 1.06)
  assert.equal(utterances[0].pitch, 1.08)
})

test('Fish persists between clips until another provider actually plays', async (t) => {
  const { voice, say, playing, spoken } = client(t, clip(), clip('en-US-GuyNeural'), clip('fish:s2:0123abcd'))
  say('Opening')
  assert.equal(voice.mode, 'pending')
  await setImmediate()
  assert.equal(voice.mode, 'fish')
  say('Tower')
  playing[0].onended!()
  assert.equal(voice.mode, 'fish')
  await setImmediate()
  assert.equal(voice.mode, 'neural')
  say('Victory', 5)
  assert.equal(playing[1].stop.mock.callCount(), 1)
  await setImmediate()
  assert.equal(voice.mode, 'fish')
  playing[2].onended!()
  assert.equal(voice.mode, 'fish')
  assert.deepEqual(spoken, [])
})

test('a victory call can still receive Edge audio after the Fish budget expires', async (t) => {
  let reply!: (response: Response) => void
  const late = new Promise<Response>((resolve) => (reply = resolve))
  const { say, requests, voice, playing, spoken } = client(t, late)
  say('Victory', 5)
  t.mock.timers.tick(5200)
  assert.equal(requests[0].aborted, false)
  reply(clip('en-US-GuyNeural'))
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
  assert.equal(utterances[0].rate, 1.12)
  assert.equal(utterances[0].pitch, 1.06)
  assert.equal(playing.length, 0)
})

test('a late Fish response cannot overwrite victory playback and silence clears Fish', async (t) => {
  let reply!: (response: Response) => void
  const late = new Promise<Response>((resolve) => (reply = resolve))
  const { say, voice, requests, payloads, playing, spoken } = client(t, late, clip('en-US-GuyNeural'), clip())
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
    const response = failure === '503' ? new Response(null, { status: 503 }) : clip('fish:s2', body, type)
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
    const { say, voice, browser, audio, spoken, playing, requests } = client(t, clip())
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
    say('Tribune')
    await setImmediate()
    t.mock.timers.tick(10000)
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
