import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { CommentarySpeech } from '../src/broadcast/speech.ts'

function clip(voice = 'fish:s2-pro', body = 'audio', type = 'audio/mpeg') {
  return new Response(body, { headers: { 'Content-Type': type, 'X-Voice': voice } })
}

function client(t: TestContext, ...responses: (Response | Promise<Response>)[]) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const spoken: string[] = []
  const requests: AbortSignal[] = []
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
  const browser = {
    AudioContext: Context,
    navigator: { onLine: true },
    SpeechSynthesisUtterance: class {
      constructor(public text: string) {}
    },
    speechSynthesis: { speak: (line: SpeechSynthesisUtterance) => spoken.push(line.text), cancel() {} },
  }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser })
  t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    requests.push(options.signal!)
    return responses.shift()
  })
  const voice = new CommentarySpeech('en', 'wss://room.invalid/ws')
  t.after(() => {
    voice.setVoice(false)
    Reflect.deleteProperty(globalThis, 'window')
  })
  voice.setVoice(true)
  playing.shift() // Silent unlock buffer
  function say(title: string, rank = 1) {
    voice.speak({ id: 1, time: 0, team: 2, priority: 1, title, body: 'Call' }, rank)
  }
  return { voice, say, playing, spoken, requests, browser, audio }
}

test('Fish is shown only during playback, including reference-tagged audio, and Edge stays neural', async (t) => {
  const { voice, say, playing, spoken } = client(t, clip(), clip('en-US-GuyNeural'), clip('fish:s2:0123abcd'))
  say('Opening')
  assert.equal(voice.mode, 'pending')
  await setImmediate()
  assert.equal(voice.mode, 'fish')
  say('Tower')
  playing[0].onended!()
  assert.equal(voice.mode, 'pending')
  await setImmediate()
  assert.equal(voice.mode, 'neural')
  say('Victory', 5)
  assert.equal(playing[1].stop.mock.callCount(), 1)
  await setImmediate()
  assert.equal(voice.mode, 'fish')
  playing[2].onended!()
  assert.equal(voice.mode, 'pending')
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
  const { say, voice, requests, playing, spoken, audio } = client(t, clip())
  let decoded!: (buffer: { duration: number }) => void
  const pending = new Promise<{ duration: number }>((resolve) => (decoded = resolve))
  audio.decodeAudioData = () => pending
  say('Tower')
  await setImmediate()
  t.mock.timers.tick(5599)
  assert.equal(voice.mode, 'pending')
  t.mock.timers.tick(1)
  assert.equal(requests[0].aborted, true)
  decoded({ duration: 2 })
  await setImmediate()
  assert.equal(voice.mode, 'system')
  assert.deepEqual(spoken, ['Tower. Call'])
  assert.equal(playing.length, 0)
})

test('a late Fish response cannot overwrite victory playback and silence clears Fish', async (t) => {
  let reply!: (response: Response) => void
  const late = new Promise<Response>((resolve) => (reply = resolve))
  const { say, voice, requests, playing, spoken } = client(t, late, clip('en-US-GuyNeural'), clip())
  say('Ace', 4)
  say('Victory', 5)
  assert.equal(requests[0].aborted, true)
  await setImmediate()
  reply(clip())
  await setImmediate()
  assert.equal(voice.mode, 'neural')
  assert.equal(playing.length, 1)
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

for (const failure of ['503', 'offline', 'wrong type', 'empty', 'decode', 'invalid duration', 'suspended']) {
  test(`${failure} uses Web Speech without a Fish badge`, async (t) => {
    const body = failure === 'empty' ? '' : 'audio'
    const type = failure === 'wrong type' ? 'text/plain' : 'audio/mpeg'
    const response = failure === '503' ? new Response(null, { status: 503 }) : clip('fish:s2', body, type)
    const { say, voice, browser, requests, playing, spoken, audio } = client(t, response)
    if (failure === 'offline') browser.navigator.onLine = false
    if (failure === 'decode') audio.decodeAudioData = () => Promise.reject(Error())
    if (failure === 'invalid duration') audio.decodeAudioData = async () => ({ duration: -1 })
    if (failure === 'suspended') audio.state = 'suspended'
    say('Tower')
    await setImmediate()
    assert.equal(requests.length, failure === 'offline' ? 0 : 1)
    assert.equal(voice.mode, 'system')
    assert.deepEqual(spoken, ['Tower. Call'])
    assert.equal(playing.length, 0)
  })
}
