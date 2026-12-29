import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import type { Frame, GameEvent } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { Sfx } from '../src/view/sfx.ts'

const ids = ['lockOn', 'cancelAim', 'quickBuy'] as const

class Channel {
  output?: Channel
  gain = {
    value: 1,
    setTargetAtTime: (value: number) => {
      this.gain.value = value
    },
  }
  connect(to: Channel) {
    this.output = to
  }
  disconnect() {
    this.output = undefined
  }
}

class Source extends Channel {
  playbackRate = { value: 1 }
  buffer!: AudioBuffer
  stopped = false
  onended?: () => void
  args!: number[]
  start(...args: number[]) {
    this.args = args
  }
  stop() {
    this.stopped = true
  }
}

function fixture(t: TestContext) {
  const sources: Source[] = []
  const page = { hidden: false }
  class Context {
    currentTime = 1
    state = 'running'
    destination = new Channel()
    createGain = () => new Channel()
    createBufferSource() {
      const source = new Source()
      sources.push(source)
      return source
    }
    createBuffer(_channels: number, length: number, rate: number) {
      const data = new Float32Array(length)
      return { duration: length / rate, getChannelData: () => data }
    }
    async close() {}
  }
  for (const [name, value] of Object.entries({ AudioContext: Context, document: page })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }))
  const duck = t.mock.fn(() => () => {})
  const sfx = new Sfx(undefined, duck)
  t.after(() => sfx.dispose())
  sfx.unlock(false)
  const { context, master } = sfx.voiceBus()!
  return { sfx, sources, page, duck, master, clock: context as unknown as Context }
}

test('tactile cues have distinct soft attacks, silent edges and one cached voice per press', (t) => {
  const { sfx, sources, duck, master, clock } = fixture(t)
  sfx.setVolume(0.4)
  for (const id of ids) {
    sfx.play(id)
    sfx.play(id)
  }
  assert.equal(sources.length, 3)
  assert.equal(duck.mock.callCount(), 0)
  assert.equal(master.gain.value, 0.4)
  const pitches = sources.map((source) => {
    assert.equal(source.output?.output, master)
    assert.equal(source.playbackRate.value, 1)
    const { duration } = source.buffer
    assert.deepEqual(source.args, [clock.currentTime, 0, duration])
    assert(duration > 0 && duration < 0.05)
    const data = source.buffer.getChannelData(0)
    assert.equal(Math.abs(data[0]), 0)
    assert.equal(Math.abs(data.at(-1)!), 0)
    const peak = Math.max(...data.map(Math.abs)) * source.output!.gain.value
    assert(peak > 0.01 && peak < 0.08)
    return data.filter((v, i) => v > 0 && data[i - 1] <= 0).length / duration
  })
  const [lock, cancel, buy] = pitches
  assert(cancel < lock * 0.7 && lock < buy * 0.8)
  clock.currentTime += 0.1
  for (const id of ids) sfx.play(id)
  assert.equal(sources.length, 6)
  for (let i = 0; i < 3; i++) assert.equal(sources[i].buffer, sources[i + 3].buffer)
})

test('a quick buy suppresses its predicted till but keeps Mouse’s cast and later purchases audible', (t) => {
  const { sfx, sources, clock } = fixture(t)
  const me = unit(1, 'hero', 0, { x: 10, z: 10 })
  me.hero = 'mouse'
  const frame = { mode: 'duel', time: 8, tick: 160, winner: null, events: [], shots: [] } as unknown as Frame
  const buy: GameEvent = { type: 'buy', id: -1, source: 1, target: 0, team: 0, time: 8, x: 10, z: 10 }
  const cast: GameEvent = { ...buy, type: 'cast', id: -2, tag: 'mouse', slot: 2 }
  sfx.play('quickBuy')
  clock.currentTime += 0.05
  sfx.update(frame, me, {
    cues: [buy, cast].map((event) => ({ event, seq: -event.id, age: 0 })),
    hiddenEvents: new Set(),
    quietShots: new Set(),
  })
  assert.equal(sources.length, 2)
  assert(sources[1].playbackRate.value < 0.95)
  clock.currentTime += 0.1
  sfx.play('buy')
  assert.equal(sources.length, 3)
  assert.equal(sources[1].buffer, sources[2].buffer)
})

test('muted, background and suspended inputs are dropped and alerts keep their reserved slots', (t) => {
  const { sfx, sources, clock, page } = fixture(t)
  const playAll = () => ids.forEach((id) => sfx.play(id))
  sfx.setVolume(0)
  playAll()
  sfx.setVolume(1)
  page.hidden = true
  playAll()
  page.hidden = false
  clock.state = 'suspended'
  playAll()
  clock.state = 'running'
  assert.equal(sources.length, 0)
  for (let i = 0; i < 6; i++) {
    playAll()
    clock.currentTime += 0.1
  }
  assert.equal(sources.length, 14)
  sources[0].onended!()
  assert.equal(sources[0].output, undefined)
  playAll()
  assert.equal(sources.length, 15)
  sfx.setVolume(0)
  assert(sources.slice(1).every((s) => s.stopped && !s.output))
})
