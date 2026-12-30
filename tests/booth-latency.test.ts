import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import type { LiveOutput } from '../src/broadcast/live-output.ts'
import { CommentarySpeech } from '../src/broadcast/speech.ts'
import type { Callout, FightCue } from '../src/broadcast/types.ts'
import { VoiceBuffer, type Copy, type Take } from '../src/broadcast/voice-buffer.ts'

function play(id: number, kind: FightCue['kind'], rank = 3): Callout {
  const text = 'Play ' + id
  const next = { text, mood: 'hype', cue: 'cheer' } as const
  return {
    id,
    team: 0,
    time: id / 10,
    title: text,
    body: 'Now!',
    priority: rank,
    peak: rank === 3,
    turns: [{ text, mood: 'hype', speaker: 'lead' }],
    fight: { kind, next, open: kind === 'kill' ? next : undefined, reversal: { ...next, cue: 'gasp' } },
  }
}

function desk(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let now = 0
  t.mock.method(performance, 'now', () => now)
  class Clock {
    state = 'running'
    get currentTime() {
      return now / 1000
    }
    createGain() {
      return {
        gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} },
        connect() {},
        disconnect() {},
      }
    }
  }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { AudioContext: Clock } })
  const speech = new CommentarySpeech('en', 'ws://127.0.0.1/ws')
  const requests: Copy[] = []
  const starts: { line: Copy; at: number; drain: () => void }[] = []
  const stopped: Copy[] = []
  const pcm = { playedSamples: 0, bufferedSamples: 48000, remainingSamples: 48000 }
  const append = t.mock.fn(() => true)
  t.mock.method(
    VoiceBuffer.prototype,
    'get',
    async (...args: Parameters<VoiceBuffer['get']>): Promise<Take> => {
      const [line, , , , , fight] = args
      fight?.attach({ append, cancel() {}, close() {} })
      requests.push(line)
      const live = Object.assign(Object.create(pcm), {
        playLength: Infinity,
        start(_output: AudioNode, time: number, drain: () => void) {
          starts.push({ line, at: time * 1000, drain })
        },
        stop() {
          stopped.push(line)
        },
      })
      Object.defineProperty(live, 'lengthKnown', {
        get() {
          assert.fail('waited for EOF')
        },
      })
      return { live: live as LiveOutput, voice: line.speaker!, claim() {}, fish: true }
    },
  )
  speech.setVoice(true)
  t.after(() => {
    speech.dispose()
    Reflect.deleteProperty(globalThis, 'window')
  })
  async function advance(ms: number, played = ms) {
    now += ms
    pcm.playedSamples += played * 48
    pcm.remainingSamples = pcm.bufferedSamples = 48000 - pcm.playedSamples
    t.mock.timers.tick(ms)
    await setImmediate()
  }
  return { speech, requests, starts, stopped, advance, append, pcm }
}

for (const stop of ['mute', 'rematch', 'delay']) {
  test('a steal reacts to played samples across a stall and releases both on ' + stop, async (t) => {
    const { speech, starts, requests, stopped, advance } = desk(t)
    speech.speak(play(1, 'steal'), 3)
    await advance(0)
    assert.deepEqual(
      requests.map((r) => r.speaker),
      ['lead', 'cohost'],
    )
    assert.deepEqual(
      starts.map((s) => s.at),
      [0],
    )
    await advance(420, 0)
    assert.equal(starts.length, 1, 'wall time during a stalled lead must not trigger the cohost')
    await advance(270)
    assert.equal(starts[1].at, 420 + 340)
    await advance(110)
    if (stop === 'rematch') speech.nextRound()
    else if (stop === 'mute') speech.setVoice(false)
    else speech.silence()
    assert.deepEqual(stopped.map((r) => r.speaker).sort(), ['cohost', 'lead'])
    await advance(1600, 0)
    assert.equal(starts.length, 2)
    assert.equal(speech.floor, undefined)
    assert.equal(speech.watermark.lead.ms + speech.watermark.cohost.ms, 0)
  })
}

test('an accepted reversal lands at the appended beat, never at receipt, and respects cooldown', async (t) => {
  const { speech, starts, advance, append, requests } = desk(t)
  speech.speak(play(1, 'kill', 2), 2)
  await advance(100, 0)
  await advance(220)
  speech.speak({ ...play(2, 'kill', 2), team: 1 }, 2)
  await advance(0)
  assert.equal(append.mock.callCount(), 1)
  assert.match(requests[1].text, /turned it/)
  assert.equal(starts.length, 1)
  await advance(710)
  assert.equal(starts[1].at, 1100)
  starts[0].drain()
  await advance(200, 0)
  speech.speak(play(4, 'steal'), 3)
  await advance(0)
  assert.deepEqual(
    requests.map((r) => r.speaker),
    ['lead', 'cohost', 'lead'],
  )
})

test('ready combat preempts analysis, cancels its reply and takes a queued handoff with no breath', async (t) => {
  const { speech, starts, advance, stopped, requests } = desk(t)
  speech.speak(
    {
      id: 1,
      team: 2,
      time: 0,
      title: 'Gold',
      body: 'The lanes',
      priority: 0,
      turns: [
        { speaker: 'cohost', text: 'Quiet lanes', mood: 'analytic' },
        { speaker: 'lead', text: 'An aside', mood: 'dry' },
      ],
    },
    0,
  )
  await advance(0)
  await advance(670)
  speech.speak(play(2, 'kill', 2), 2)
  await advance(0)
  assert.equal(starts[1].at, 670)
  assert.equal(stopped[0].speaker, 'cohost')
  const tower = { ...play(3, 'base', 2), fight: undefined }
  speech.speak(tower, 2)
  await advance(0)
  assert.equal(requests.at(-1)?.text, 'Play 3')
  starts[1].drain()
  await advance(0)
  assert.equal(starts[2].at, 670)
  assert.deepEqual(
    starts.map((s) => s.line.text),
    ['Quiet lanes', 'Play 2', 'Play 3'],
  )
})
