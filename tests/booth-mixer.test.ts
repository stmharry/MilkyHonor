import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { CommentarySpeech } from '../src/broadcast/speech.ts'
import type { Callout, VoiceTurn } from '../src/broadcast/types.ts'

const lead: VoiceTurn = { speaker: 'lead', mood: 'hype', text: 'One!' }
const reply: VoiceTurn = { speaker: 'cohost', mood: 'shock', text: 'Two!' }
const reaction: VoiceTurn = { ...reply, text: 'Oh!' }
const analysis: VoiceTurn = { speaker: 'cohost', mood: 'analytic', text: 'Their position.' }

function call(...turns: VoiceTurn[]): Callout {
  return { id: 7, time: 0, team: 2, title: 'Headline', body: 'Copy', priority: 1, turns }
}

class Param {
  value = 0
  events: number[][] = []
  setValueAtTime(value: number, at: number) {
    this.events.push([value, at])
  }
  linearRampToValueAtTime(value: number, at: number) {
    this.events.push([value, at])
  }
  cancelScheduledValues(at: number) {
    this.events = this.events.filter((event) => event[1] < at)
  }
}

class Node {
  output?: Node
  disconnected = false
  connect(node: Node) {
    this.output = node
  }
  disconnect() {
    this.disconnected = true
  }
}

class Gain extends Node {
  gain = new Param()
}

type Clip = { voice?: string; duration?: number; decay?: number; wait?: Promise<void>; fail?: boolean }

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => (resolve = done))
  return { promise, resolve }
}

function booth(t: TestContext, clips: Clip[]) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const started: Source[] = []
  const spoken: SpeechSynthesisUtterance[] = []
  const requests: { line: VoiceTurn; signal: AbortSignal }[] = []
  const pans: (Node & { pan: Param })[] = []
  const bus = Object.assign(new Node(), { threshold: new Param(), ratio: new Param(), attack: new Param() })
  class Source extends Node {
    buffer?: { duration: number }
    onended?: () => void
    at = 0
    stops: number[] = []
    start(at = 0) {
      this.at = at
      if (this.buffer?.duration) started.push(this)
    }
    stop(at = 0) {
      this.stops.push(at)
    }
    get gain() {
      return (this.output as Gain).gain
    }
  }
  class Audio {
    get currentTime() {
      return now / 1000
    }
    state = 'running'
    destination = new Node()
    async resume() {}
    async close() {}
    createBuffer = () => ({})
    createBufferSource = () => new Source()
    createGain = () => new Gain()
    createStereoPanner() {
      const pan = Object.assign(new Node(), { pan: new Param() })
      pans.push(pan)
      return pan
    }
    createDynamicsCompressor = () => bus
    async decodeAudioData(bytes: ArrayBuffer) {
      const { duration = 3, decay, wait } = clips[new Uint8Array(bytes)[0]]
      await wait
      const samples = new Float32Array(duration * 1000).fill(1)
      if (decay) samples.fill(0.1, samples.length - decay)
      return {
        duration,
        numberOfChannels: 1,
        length: samples.length,
        sampleRate: 1000,
        getChannelData: () => samples,
      }
    }
  }
  const cancel = t.mock.fn()
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      AudioContext: Audio,
      SpeechSynthesisUtterance: class {
        constructor(public text: string) {}
      },
      speechSynthesis: {
        cancel,
        speak(line: SpeechSynthesisUtterance) {
          spoken.push(line)
        },
        getVoices: () => [
          { lang: 'zh-CN', name: 'Male' },
          { lang: 'en-US', name: 'Samantha' },
          { lang: 'en-US', name: 'Daniel' },
        ],
      },
    },
  })
  t.mock.method(globalThis, 'fetch', async (_: string, options: RequestInit) => {
    const index = requests.length
    requests.push({ line: JSON.parse(String(options.body)), signal: options.signal! })
    const { voice, fail } = clips[index]
    if (fail) return new Response(null, { status: 503 })
    const headers = new Headers({ 'content-type': 'audio/mpeg' })
    if (voice) headers.set('X-Voice', voice)
    return new Response(Uint8Array.of(index), { headers })
  })
  const voice = new CommentarySpeech('en', 'wss://booth.invalid/ws')
  voice.setVoice(true)
  t.after(() => {
    voice.dispose()
    Reflect.deleteProperty(globalThis, 'window')
  })
  function tick(ms: number) {
    now += ms
    t.mock.timers.tick(ms)
  }
  return { voice, started, spoken, requests, pans, bus, cancel, tick }
}

test('the decoded response picks up the first tail on the audio clock and a reaction never takes the floor', async (t) => {
  const { voice, started, requests, pans, bus, tick } = booth(t, [
    { voice: 'fish:A', decay: 300 },
    { voice: 'fish:B' },
    { voice: 'fish:B', duration: 0.7 },
  ])
  voice.speak({ ...call(lead, reply), reaction }, 1)
  assert.equal(voice.floor, undefined)
  await setImmediate()
  assert.deepEqual(
    requests.map((r) => r.line),
    [lead, reply, reaction].map((line) => ({ ...line, lang: 'en' })),
  )
  assert.deepEqual(
    pans.map((p) => p.pan.value),
    [-0.2, 0.2],
  )
  assert(pans.every((p) => p.output === bus))
  assert.deepEqual([bus.threshold.value, bus.ratio.value, bus.attack.value], [-10, 3.5, 0.004])
  const [first, aside, second] = started.sort((a, b) => a.at - b.at)
  assert.equal(first.output!.output, pans[0])
  assert.equal(second.output!.output, pans[1])
  assert.equal(aside.output!.output, pans[1])
  assert.equal(aside.gain.value, 0.72)
  assert(aside.at >= 1.05 && aside.at <= 1.95 && aside.at + 0.7 < second.at)
  assert.equal(second.at, 2.7)
  assert.deepEqual(first.gain.events, [
    [1, 2.78],
    [0.72, 3],
  ])
  tick(1400)
  assert.deepEqual(voice.floor, { id: 7, speaker: 'lead', index: 0 })
  aside.onended!()
  tick(1300)
  assert.deepEqual(voice.floor, { id: 7, speaker: 'cohost', index: 1 })
  tick(300)
  first.onended!()
  assert.deepEqual(voice.floor, { id: 7, speaker: 'cohost', index: 1 })
  second.onended!()
  assert.equal(voice.floor, undefined)
  assert(started.every((s) => !s.stops.length && s.disconnected))
})

for (const [mood, speaker, identity] of [
  ['calm', 'cohost', 'B'],
  ['analytic', 'cohost', 'B'],
  ['somber', 'cohost', 'B'],
  ['hype', 'lead', 'B'],
  ['hype', 'cohost', 'A'],
  ['hype', 'cohost', undefined],
] as const) {
  test(`sequential handoff for ${mood} to ${speaker} with identity ${identity}`, async (t) => {
    const { voice, started, requests, tick } = booth(t, [{ voice: 'A' }, { voice: identity }])
    voice.speak(call({ ...lead, mood }, { ...reply, speaker }), 1)
    await setImmediate()
    assert.equal(requests.length, 2)
    assert.equal(started.length, 1)
    tick(3000)
    started[0].onended!()
    tick(149)
    assert.equal(started.length, 1)
    tick(1)
    await setImmediate()
    assert.equal(started[1].at, 3.15)
    assert.deepEqual(voice.floor, { id: 7, speaker, index: 1 })
    assert.equal(requests.length, 2)
  })
}

test('speaker partitions the short-lived cache even with identical text and delivery', async (t) => {
  const { voice, started, requests, tick } = booth(t, [{ voice: 'A' }, { voice: 'B' }])
  voice.speak(call(lead, { ...lead, speaker: 'cohost' }, lead), 1)
  await setImmediate()
  tick(3000)
  started[0].onended!()
  await setImmediate()
  assert.equal(requests.length, 2)
  assert.equal(started.length, 3)
  assert.equal(started[2].buffer, started[0].buffer)
})

test('a decoded peak ducks only opposite routine analysis and the old end event cannot finish it', async (t) => {
  const gate = deferred()
  const { voice, started, requests, tick } = booth(t, [
    { voice: 'A' },
    { voice: 'B' },
    { voice: 'B', wait: gate.promise },
  ])
  voice.speak(call(analysis, { ...lead, text: 'The next wave.' }), 0)
  await setImmediate()
  voice.speak({ ...call(lead), id: 8, peak: true }, 3)
  assert(requests[1].signal.aborted)
  await setImmediate()
  assert.equal(started.length, 1)
  assert.deepEqual(started[0].gain.events, [])
  tick(1000)
  gate.resolve()
  await setImmediate()
  assert.deepEqual(started[0].gain.events, [
    [1, 1],
    [10 ** (-9 / 20), 1.07],
    [0, 1.35],
  ])
  assert.deepEqual(started[0].stops, [1.35])
  assert.equal(started[1].at, 1)
  tick(350)
  const stale = started[0].onended!
  stale()
  stale()
  assert(started[0].disconnected && !started[1].disconnected)
  assert.equal(requests.length, 3)
  assert.deepEqual(voice.floor, { id: 8, speaker: 'lead', index: 0 })
})

for (const identity of ['A', undefined]) {
  test(`a peak with collapsed or missing identity (${identity}) follows a 20 ms fade without overlap`, async (t) => {
    const { voice, started, requests, tick } = booth(t, [{ voice: 'A' }, { voice: identity }])
    voice.speak(call(analysis), 0)
    await setImmediate()
    tick(500)
    voice.speak({ ...call(lead), id: 8, peak: true }, 4)
    await setImmediate()
    assert.deepEqual(started[0].gain.events, [
      [1, 0.5],
      [0, 0.52],
    ])
    assert.deepEqual(started[0].stops, [0.52])
    assert.equal(started[1].at, started[0].stops[0])
    tick(20)
    started[0].onended!()
    assert.deepEqual(voice.floor, { id: 8, speaker: 'lead', index: 0 })
    assert.equal(requests.length, 2)
  })
}

test('an ace immediately cancels the scheduled reply and taper while the replacement prepares', async (t) => {
  const { voice, started, tick, requests } = booth(t, [{ voice: 'A' }, { voice: 'B' }, { voice: 'A' }])
  voice.speak(call(lead, reply), 1)
  await setImmediate()
  voice.speak({ ...call({ ...lead, text: 'Ace!' }), id: 9 }, 4)
  assert.deepEqual(started[0].stops, [])
  assert.deepEqual(started[0].gain.events, [])
  assert.deepEqual(started[1].stops, [0])
  assert(started[1].disconnected)
  assert(requests[1].signal.aborted)
  started[0].onended!()
  tick(150)
  await setImmediate()
  assert.equal(voice.floor?.id, 9)
  assert.equal(requests.length, 3)
})

test('a rematch fades both voices during a decoded victory overlap', async (t) => {
  const { voice, started, tick, requests } = booth(t, [{ voice: 'A' }, { voice: 'B' }])
  voice.speak({ ...call(lead, reply), id: 22 }, 5)
  await setImmediate()
  assert.equal(started.length, 2)
  tick(2900)
  assert.equal(voice.floor?.speaker, 'cohost')
  voice.nextRound()
  assert.equal(voice.floor, undefined)
  for (const take of started) {
    assert.equal(take.stops.length, 1)
    assert(take.stops[0] <= 2.916)
    take.onended?.()
  }
  tick(1000)
  await setImmediate()
  assert.equal(requests.length, 2)
  assert.equal(voice.floor, undefined)
})

for (const queued of [false, true]) {
  test(`a rematch keeps the ${queued ? 'queued' : 'playing'} winner credit and drops the old response`, async (t) => {
    const { voice, started, tick, requests } = booth(t, Array.from({ length: 5 }, () => ({ voice: 'A' })))
    if (queued) {
      voice.speak(call({ ...lead, text: 'Last fight!' }), 3)
      await setImmediate()
    }
    voice.speak({ ...call({ ...lead, text: 'Mai wins the Duel!' }, reply), id: 22 }, 5)
    await setImmediate()
    voice.nextRound()
    voice.speak({ ...call(analysis), id: 23 }, 0)
    if (queued) {
      started[0].onended!()
      tick(150)
      await setImmediate()
    }
    assert.equal(voice.floor?.id, 22)
    assert.equal(requests[Number(queued)].line.text, 'Mai wins the Duel!')
    const credit = started[Number(queued)]
    assert.deepEqual(credit.stops, [])
    credit.onended!()
    tick(150)
    await setImmediate()
    if (queued) assert.equal(voice.floor, undefined)
    else assert.equal(voice.floor?.id, 23)
  })
}

test('Web Speech uses local voices sequentially and skips reactions when both providers fail', async (t) => {
  const { voice, spoken, tick, cancel } = booth(t, [{ fail: true }, { fail: true }])
  voice.speak({ ...call(lead, { ...reply, mood: lead.mood }), reaction }, 0)
  await setImmediate()
  assert.equal(spoken.length, 1)
  assert.equal(spoken[0].voice?.name, 'Daniel')
  spoken[0].onend!.call(spoken[0], {} as SpeechSynthesisEvent)
  tick(150)
  await setImmediate()
  assert.equal(spoken.length, 2)
  assert.equal(spoken[1].voice?.name, 'Samantha')
  assert(spoken[1].pitch > spoken[0].pitch)
  voice.nextRound()
  assert.equal(cancel.mock.callCount(), 1)
  assert.equal(voice.floor, undefined)
})

for (const reset of ['nextRound', 'silence', 'dispose', 'mute'] as const) {
  test(`${reset} releases scheduled sources and ignores stale decodes, callbacks and queued lines`, async (t) => {
    const gate = deferred()
    const { voice, started, requests, tick } = booth(t, [
      { voice: 'A' },
      { voice: 'B' },
      { voice: 'B', wait: gate.promise, duration: 0.6 },
    ])
    voice.speak({ ...call(lead, reply), reaction }, 1)
    await setImmediate()
    const stale = started[0].onended!
    voice.speak(call(analysis), 0)
    if (reset === 'mute') voice.setVoice(false)
    else voice[reset]()
    assert.equal(voice.floor, undefined)
    assert.equal(started.length, 2)
    assert(started.every((s) => s.stops.length === 1 && s.disconnected))
    assert(requests.every((r) => r.signal.aborted))
    gate.resolve()
    stale()
    tick(10000)
    await setImmediate()
    assert.equal(started.length, 2)
    assert.equal(requests.length, 3)
  })
}

test('a failed response waits for the first audio end and a breath before system speech', async (t) => {
  const { voice, started, spoken, tick } = booth(t, [{ voice: 'A' }, { fail: true }])
  voice.speak(call(lead, reply), 1)
  await setImmediate()
  tick(3000)
  assert.equal(spoken.length, 0)
  started[0].onended!()
  tick(149)
  await setImmediate()
  assert.equal(spoken.length, 0)
  tick(1)
  await setImmediate()
  assert.equal(spoken[0].text, reply.text)
  assert.deepEqual(voice.floor, { id: 7, speaker: 'cohost', index: 1 })
})

for (const kind of ['too late', 'too long', 'same voice', 'short opener', 'same speaker'] as const) {
  test(`a reaction is skipped when it is ineligible (${kind})`, async (t) => {
    const gate = deferred()
    const { voice, started, spoken, tick } = booth(t, [
      { voice: 'A', duration: kind === 'short opener' ? 1.7 : 3 },
      {
        voice: kind === 'same voice' ? 'A' : 'B',
        duration: kind === 'too long' ? 1.2 : 0.5,
        wait: gate.promise,
      },
    ])
    voice.speak({ ...call(lead), reaction: kind === 'same speaker' ? lead : reaction }, 1)
    await setImmediate()
    if (kind === 'too late') tick(2000)
    gate.resolve()
    await setImmediate()
    assert.equal(started.length, 1)
    assert.deepEqual(spoken, [])
  })
}

test('a late second decode waits until the full sentence ends, even for distinct voices', async (t) => {
  const gate = deferred()
  const { voice, started, tick } = booth(t, [{ voice: 'A' }, { voice: 'B', wait: gate.promise }])
  voice.speak(call(lead, reply), 1)
  await setImmediate()
  tick(2950)
  gate.resolve()
  await setImmediate()
  assert.equal(started.length, 1)
  tick(50)
  started[0].onended!()
  tick(150)
  await setImmediate()
  assert.equal(started[1].at, 3.15)
})

test('a short first turn still owns at least seventy percent of its clip', async (t) => {
  const { voice, started } = booth(t, [{ voice: 'A', duration: 0.6, decay: 320 }, { voice: 'B' }])
  voice.speak(call(lead, reply), 1)
  await setImmediate()
  assert(started[1].at >= 0.42 && started[1].at <= 0.44)
})
