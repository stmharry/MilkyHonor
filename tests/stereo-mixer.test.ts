import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { BoothMixer, type Track } from '../src/broadcast/booth-mixer.ts'
import type { LiveOutput } from '../src/broadcast/live-output.ts'
import type { Take } from '../src/broadcast/voice-buffer.ts'

class Node {
  disconnected = 0
  connect(_to: unknown) {}
  disconnect() {
    this.disconnected++
  }
}

class Gain extends Node {
  pan = 0
  events: number[][] = []
  gain = {
    value: 1,
    setValueAtTime: (level: number, at: number) => this.events.push([level, at]),
    linearRampToValueAtTime: (level: number, at: number) => this.events.push([level, at]),
    cancelScheduledValues: (at: number) => {
      this.events = this.events.filter((event) => event[1] < at)
    },
  }
  connect(to: { pan: { value: number } }) {
    this.pan = to.pan.value
  }
}

class Source extends Node {
  stops: number[] = []
  start() {}
  stop(at = 0) {
    this.stops.push(at)
  }
}

const gain = (track: Track) => track.gain as unknown as Gain

function booth(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const audio = {
    state: 'running',
    currentTime: 0,
    createGain: () => new Gain(),
    createStereoPanner: () => Object.assign(new Node(), { pan: { value: 0 } }),
    createBufferSource: () => new Source(),
  }
  const mixer = new BoothMixer(audio as unknown as AudioContext)
  const ended = t.mock.fn((_track: Track) => {})
  function stream(voice: string, bufferedSamples = 648) {
    let drain!: () => void
    const stops: (number | undefined)[] = []
    const live = {
      bufferedSamples,
      remainingSamples: bufferedSamples,
      playLength: Infinity,
      get lengthKnown(): never {
        throw Error('Mixer must never wait for EOF')
      },
      start: t.mock.fn((_to: AudioNode, _start: number, done: () => void) => {
        drain = done
      }),
      stop(at?: number) {
        stops.push(at)
      },
    }
    const claim = t.mock.fn()
    const take: Take = { live: live as unknown as LiveOutput, voice, claim, fish: true }
    return { live, claim, take, stops, finish: () => drain() }
  }
  t.after(() => mixer.clear())
  return { mixer, audio, ended, stream }
}

function clip(voice?: string, duration = 3): Take {
  return { decoded: { duration } as AudioBuffer, voice, fish: false }
}

test('the first ready lead packet interrupts a live analyst and the old drain cannot end the peak', (t) => {
  const { mixer, audio, stream, ended } = booth(t)
  const analyst = stream('B', 48_000)
  const lead = stream('A')
  const first = mixer.play('cohost', analyst.take, ended)!
  assert.equal(first.end, Infinity)
  audio.currentTime = 1
  const peak = mixer.interrupt(first, 'lead', lead.take, ended)!
  assert.equal(peak.start, 1)
  assert.equal(lead.live.start.mock.calls[0].arguments[1], 1)
  assert.equal(lead.claim.mock.callCount(), 1)
  assert.equal(gain(peak).pan, -0.2)
  assert.equal(gain(first).pan, 0.2)
  assert.deepEqual(gain(first).events, [
    [1, 1],
    [10 ** (-9 / 20), 1.07],
    [0, 1.35],
  ])
  assert.deepEqual(analyst.stops, [1.35])
  assert.equal(gain(first).disconnected, 0)
  assert.deepEqual(mixer.watermark(), {
    lead: { samples: 648, ms: 13.5 },
    cohost: { samples: 16_800, ms: 350 },
  })
  const reaction = mixer.peakReaction(peak, clip('B', 0.6), 1.25)!
  assert.equal(reaction.start, 1.35)
  audio.currentTime = 1.35
  analyst.finish()
  analyst.finish()
  assert.equal(ended.mock.callCount(), 0)
  assert.equal(gain(first).disconnected, 1)
  assert.equal(gain(peak).disconnected, 0)
  assert.deepEqual(analyst.stops, [1.35])
  lead.finish()
  assert.equal(ended.mock.callCount(), 1)
  assert.equal(ended.mock.calls[0].arguments[0], peak)
})

test('a thin analyst buffer shortens the trail without delaying the lead', (t) => {
  const { mixer, stream, ended } = booth(t)
  const analyst = stream('B', 4_800)
  const first = mixer.play('cohost', analyst.take, ended)!
  const peak = mixer.interrupt(first, 'lead', stream('A').take, ended)!
  assert.equal(peak.start, 0)
  assert.deepEqual(analyst.stops, [0.1])
  assert.deepEqual(gain(first).events, [
    [1, 0],
    [10 ** (-9 / 20), 0.05],
    [0, 0.1],
  ])
})

test('same voice, unknown voice and same speaker all require a sequential live cutoff', (t) => {
  const { mixer, stream, ended, audio } = booth(t)
  for (const [speaker, voice] of [
    ['lead', 'A'],
    ['lead', ' '],
    ['cohost', 'B'],
  ] as const) {
    const old = stream('A', 48_000)
    const next = stream(voice)
    const first = mixer.play('cohost', old.take, ended)!
    const end = audio.currentTime + 0.02
    const peak = mixer.interrupt(first, speaker, next.take, ended)!
    assert.deepEqual(gain(first).events, [
      [1, audio.currentTime],
      [0, end],
    ])
    assert.deepEqual(old.stops, [end])
    assert.equal(peak.start, end)
    assert.equal(next.live.start.mock.calls[0].arguments[1], end)
    audio.currentTime++
    old.finish()
    next.finish()
  }
})

test('a failed start leaves the original stream playing at full gain', (t) => {
  const { mixer, stream, ended } = booth(t)
  const old = stream('B')
  const first = mixer.play('cohost', old.take, ended)!
  const next = stream('A')
  next.live.start.mock.mockImplementationOnce(() => {
    throw Error('Worklet closed')
  })
  assert.equal(mixer.interrupt(first, 'lead', next.take, ended), undefined)
  assert.equal(first.end, Infinity)
  assert.deepEqual(gain(first).events, [])
  assert.deepEqual(old.stops, [])
  assert.deepEqual(next.stops, [undefined])
  old.finish()
  assert.equal(ended.mock.callCount(), 1)
})

test('the reaction cap follows the audio clock and allows the live decoder to feed the entire take', (t) => {
  const { mixer, audio, stream, ended } = booth(t)
  const first = mixer.play('lead', stream('A').take, ended)!
  const cheer = stream('B')
  const aside = mixer.peakReaction(first, cheer.take, 0.3)!
  assert.equal(aside.speaker, 'cohost')
  assert.equal(gain(aside).pan, 0.2)
  assert.equal(aside.start, 0.3)
  assert.equal(aside.end, 1.5)
  assert.equal(cheer.live.start.mock.calls[0].arguments[1], 0.3)
  const trim = 10 ** (-2 / 20)
  assert.equal(aside.gain!.gain.value, trim)
  assert.deepEqual(gain(aside).events, [
    [trim, 1.42],
    [0, 1.5],
  ])
  assert.deepEqual(cheer.stops, [])
  cheer.live.bufferedSamples = 96_000
  audio.currentTime = 1
  t.mock.timers.tick(1500)
  assert.deepEqual(mixer.watermark().cohost, { samples: 24_000, ms: 500 })
  assert.deepEqual(cheer.stops, [])
  audio.currentTime = 1.5
  t.mock.timers.tick(500)
  assert.deepEqual(cheer.stops, [undefined])
  assert.equal(gain(aside).disconnected, 0)
  cheer.finish()
  assert.equal(gain(aside).disconnected, 1)
  assert.equal(ended.mock.callCount(), 0)
  assert.equal(mixer.watermark().cohost.samples, 0)
})

test('a short reaction drains naturally and a long decoded one fades at its own cap', (t) => {
  const { mixer, audio, stream, ended } = booth(t)
  const first = mixer.play('lead', clip('A'), ended)!
  const short = stream('B')
  const reaction = mixer.peakReaction(first, short.take, 0.25)!
  audio.currentTime = 1
  short.finish()
  const long = mixer.peakReaction(first, clip('B', 3), 0.8)!
  assert.equal(long.start, 1)
  assert.equal(long.end, 2.2)
  assert.deepEqual(gain(long).events.at(-1), [0, 2.2])
  assert.deepEqual((long.source as unknown as Source).stops, [2.2])
  audio.currentTime = 2
  t.mock.timers.tick(2000)
  assert.deepEqual(short.stops, [])
  assert.equal(gain(reaction).disconnected, 1)
  assert.equal(gain(long).disconnected, 0)
  assert.equal(ended.mock.callCount(), 0)
})

test('every overlap requires distinct channels and resolved identities, including a stalled EOF and a future pickup', (t) => {
  const { mixer, audio, stream, ended } = booth(t)
  const lead = stream('A', 48_000)
  const first = mixer.play('lead', lead.take, ended)!
  lead.live.playLength = 1
  assert.equal(first.end, 1)
  lead.live.remainingSamples = 4800
  audio.currentTime = 2
  assert.equal(first.end, 2.1)
  assert.equal(mixer.play('cohost', clip('A'), ended, 2.5), undefined)
  assert.equal(mixer.play('lead', clip('B'), ended, 2.5), undefined)
  assert.equal(mixer.peakReaction(first, clip('A'), 2), undefined)
  assert.equal(mixer.peakReaction(first, clip(), 2), undefined)
  assert.equal(mixer.peakReaction(first, clip('B'), 2.2), undefined)
  lead.finish()
  assert.equal(mixer.peakReaction(first, clip('B'), 2), undefined)

  const next = mixer.play('lead', clip('A'), ended)!
  const reply = mixer.pickup(next, 'hype', 'cohost', 'hype', clip('B'), ended)!
  const aside = stream('B')
  aside.live.playLength = 0.01
  assert.equal(mixer.peakReaction(next, aside.take, reply.start - 0.5), undefined)
  assert.equal(aside.claim.mock.callCount(), 0)
  assert(mixer.cancelPickup(next, reply))
  const active = mixer.peakReaction(next, aside.take, 2)!
  audio.currentTime = 2.5
  assert.equal(mixer.play('cohost', clip('B'), ended), undefined)
  assert.equal(mixer.interrupt(next, 'lead', clip('B'), ended), undefined)
  assert.deepEqual(gain(next).events, [])
  mixer.cancel(active)
  const peak = mixer.interrupt(next, 'lead', clip('B'), ended)!
  assert(peak.start >= active.end)
  assert.deepEqual(aside.stops, [undefined])
})

test('a reaction that outlasts its lead still reserves its voice and channel', (t) => {
  const { mixer, audio, stream, ended } = booth(t)
  const first = mixer.play('lead', clip('A', 0.5), ended)!
  const cheer = stream('B')
  const aside = mixer.peakReaction(first, cheer.take, 0.3)!
  audio.currentTime = 0.5
  first.source!.onended!(new Event('ended'))
  assert.equal(ended.mock.callCount(), 1)
  assert.equal(mixer.play('lead', clip('B'), ended), undefined)
  assert.equal(mixer.play('cohost', clip('C'), ended), undefined)
  assert.equal(mixer.play('lead', clip(), ended), undefined)
  assert.equal(mixer.peakReaction(aside, clip('A'), 0.55), undefined)
  assert.equal(mixer.play('lead', clip('A'), ended)?.start, 0.5)
  cheer.finish()
  assert.equal(ended.mock.callCount(), 1)
})

test('clear cancels both live channels, reserves the fade and leaves no stale release or cap', (t) => {
  const { mixer, audio, stream, ended } = booth(t)
  const lead = stream('A')
  const cheer = stream('B')
  const first = mixer.play('lead', lead.take, ended)!
  const aside = mixer.peakReaction(first, cheer.take, 0.3)!
  audio.currentTime = 0.5
  mixer.clear()
  mixer.clear()
  assert.deepEqual(mixer.watermark(), { lead: { samples: 0, ms: 0 }, cohost: { samples: 0, ms: 0 } })
  assert.equal(first.end, 0.515)
  assert.equal(aside.end, 0.515)
  const next = mixer.play('lead', stream('B').take, ended)!
  assert.equal(next.start, 0.515)
  lead.finish()
  cheer.finish()
  audio.currentTime = 5
  t.mock.timers.tick(5000)
  assert.deepEqual(lead.stops, [undefined])
  assert.deepEqual(cheer.stops, [undefined])
  assert.equal(ended.mock.callCount(), 0)
  assert.equal(gain(first).disconnected, 1)
  assert.equal(gain(aside).disconnected, 1)
  assert.equal(gain(next).disconnected, 0)
})

test('cancelling a scheduled reaction releases it now and never touches its replacement', (t) => {
  const { mixer, audio, stream, ended } = booth(t)
  const lead = stream('A')
  const effect = stream('B')
  const first = mixer.play('lead', lead.take, ended)!
  const aside = mixer.peakReaction(first, effect.take, 0.5)!
  mixer.cancel(aside)
  mixer.cancel(aside)
  assert.equal(gain(aside).disconnected, 1)
  const next = stream('B')
  const second = mixer.peakReaction(first, next.take, 1)!
  assert.equal(second.start, 1)
  audio.currentTime = 1.8
  t.mock.timers.tick(1800)
  effect.finish()
  assert.deepEqual(effect.stops, [undefined])
  assert.equal(gain(second).disconnected, 0)
  assert.deepEqual(next.stops, [])
  assert.deepEqual(lead.stops, [])
})

test('muting during a duck shortens both envelopes and revokes the scheduled reaction', (t) => {
  const { mixer, audio, stream, ended } = booth(t)
  const analyst = stream('B', 48_000)
  const lead = stream('A')
  const aside = stream('B')
  const first = mixer.play('cohost', analyst.take, ended)!
  const peak = mixer.interrupt(first, 'lead', lead.take, ended)!
  const reaction = mixer.peakReaction(peak, aside.take, 0.25)!
  audio.currentTime = 0.125
  mixer.clear()
  const closed = t.mock.fn()
  mixer.dispose(closed)
  assert.deepEqual(analyst.stops, [0.35, undefined])
  assert.deepEqual(lead.stops, [undefined])
  assert.deepEqual(aside.stops, [undefined])
  assert.deepEqual(gain(first).events.at(-1), [0, 0.14])
  assert.deepEqual(gain(peak).events.at(-1), [0, 0.14])
  assert.equal(gain(reaction).disconnected, 1)
  assert.equal(closed.mock.callCount(), 0)
  audio.currentTime = 5
  t.mock.timers.tick(5000)
  analyst.finish()
  lead.finish()
  aside.finish()
  assert.equal(closed.mock.callCount(), 1)
  assert.equal(ended.mock.callCount(), 0)
  assert.equal(gain(first).disconnected, 1)
  assert.equal(gain(peak).disconnected, 1)
  assert.deepEqual(aside.stops, [undefined])
})
