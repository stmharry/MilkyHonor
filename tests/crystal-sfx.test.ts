import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import type { Frame, Unit } from '../src/sim/types.ts'
import { Sfx } from '../src/view/sfx.ts'

class Node {
  output?: Node
  connect(output: Node) {
    this.output = output
  }
  disconnect() {
    this.output = undefined
  }
}

class Gain extends Node {
  gain = {
    value: 1,
    setTargetAtTime: (value: number) => {
      this.gain.value = value
    },
  }
}

class Source extends Node {
  buffer!: { duration: number; getChannelData(): Float32Array }
  playbackRate = { value: 1 }
  startTime?: number
  stopped = false
  onended?: () => void
  start(time = 0) {
    this.startTime = time
  }
  stop() {
    this.stopped = true
  }
}

function fixture(t: TestContext) {
  const sources: Source[] = []
  let ctx!: Context
  class Context {
    constructor() {
      ctx = this
    }
    currentTime = 10
    state = 'running'
    sampleRate = 48000
    destination = new Node()
    createGain() {
      return new Gain()
    }
    createBufferSource() {
      const source = new Source()
      sources.push(source)
      return source
    }
    createBuffer(_channels: number, length: number, rate: number) {
      const data = new Float32Array(length)
      return { duration: length / rate, getChannelData: () => data }
    }
    async close() {
      this.state = 'closed'
    }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext')
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: Context })
  const sfx = new Sfx()
  t.after(() => {
    sfx.dispose()
    if (original) Object.defineProperty(globalThis, 'AudioContext', original)
    else Reflect.deleteProperty(globalThis, 'AudioContext')
  })
  sfx.finale('overload')
  assert.equal(sources.length, 0)
  sfx.unlock()
  const master = sources.shift()!.output as Gain // silent unlock buffer
  return { ctx, sfx, sources, master }
}

test('each crystal stage uses one bounded, cached voice with a fading tail', (t) => {
  const { ctx, sfx, sources, master } = fixture(t)
  sfx.finale('overload')
  sfx.finale('overload')
  ctx.currentTime += 0.45
  sfx.finale('detonate')
  assert.deepEqual(
    sources.map((s) => s.startTime),
    [10, 10.45],
  )
  assert.deepEqual(
    sources.map((s) => s.buffer.duration),
    [0.45, 1.5],
  )
  for (const source of sources) {
    assert.equal(source.output?.output, master)
    const data = source.buffer.getChannelData()
    assert(data.every((v) => Math.abs(v) <= 1))
    assert(data.some((v) => Math.abs(v) > 0.5))
    assert.equal(Math.abs(data.at(-1)!), 0)
  }
  const boom = sources[1].buffer.getChannelData()
  const rms = (data: Float32Array) => Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length)
  const tail = rms(boom.subarray(-7200))
  assert(tail > 0.0001 && tail < 0.1 * rms(boom.subarray(0, 7200)))
  ctx.currentTime += 2
  sfx.finale('detonate')
  assert.equal(sources[2].buffer, sources[1].buffer)
})

test('muted or suspended stages stay silent and the usual voice cap and cleanup apply', (t) => {
  const { ctx, sfx, sources, master } = fixture(t)
  sfx.setVolume(0)
  sfx.finale('overload')
  sfx.finale('detonate')
  sfx.setVolume(0.25)
  assert.equal(master.gain.value, 0.25)
  ctx.state = 'suspended'
  sfx.finale('detonate')
  assert.equal(sources.length, 0)
  ctx.state = 'running'
  for (let i = 0; i < 17; i++) {
    sfx.finale('detonate')
    ctx.currentTime += 0.04
  }
  assert.equal(sources.length, 16)
  const first = sources[0],
    level = first.output!
  first.onended!()
  assert.equal(first.output, undefined)
  assert.equal(level.output, undefined)
  sfx.finale('overload')
  assert.equal(sources.length, 17)
  sfx.dispose()
  assert.equal(first.stopped, false)
  assert(sources.slice(1).every((s) => s.stopped))
  assert.equal(master.output, undefined)
  assert.equal(ctx.state, 'closed')
  sfx.finale('detonate')
  assert.equal(sources.length, 17)
})

for (const winner of [0, 1] as const) {
  test(`the ${winner === 0 ? 'win' : 'loss'} cue is delayed, deduplicated and cancelled on disposal`, (t) => {
    const { ctx, sfx, sources } = fixture(t)
    const me = { id: 1, team: 0, x: 0, z: 0 } as Unit
    const event = { time: 8, source: 1, target: 2, team: 0, x: 0, z: 0 } as const
    const frame: Frame = {
      mode: 'duel',
      time: 8,
      tick: 160,
      winner,
      units: [me],
      shots: [],
      walls: [],
      zones: [],
      roster: [me],
      kills: [0, 0],
      runes: [],
      vanguard: [0, 0],
      tyrant: [0, 0],
      events: [
        { ...event, type: 'tower', id: 1, tag: 'crystal' },
        { ...event, type: 'end', id: 2 },
      ],
    }
    sfx.update(frame, me)
    sfx.update({ ...frame, tick: 161 }, me)
    assert.equal(sources.length, 2)
    assert.equal(sources[0].startTime, ctx.currentTime)
    assert.equal(sources[1].startTime, ctx.currentTime + 1.45)
    ctx.currentTime += 0.1
    sfx.play(winner === 0 ? 'victory' : 'defeat')
    assert.equal(sources[2].buffer, sources[1].buffer)
    assert.equal(sources[2].startTime, ctx.currentTime)
    sfx.endMatch()
    sfx.update(frame, me, undefined, undefined, true)
    assert.equal(sources.length, 4, 'the crystal hit plays, with no second sting over the musical intro')
    assert.equal(sources[3].startTime, ctx.currentTime)
    sfx.dispose()
    assert(sources[1].stopped)
  })
}

test('team signals carry across the map, stay muted for opponents and never replay stale calls', (t) => {
  const { ctx, sfx, sources } = fixture(t)
  const me = { id: 1, team: 0, x: 0, z: 0 } as Unit
  let id = 0
  function heard(tag: string, team = 0, age = 0) {
    const event = { time: 8 - age, type: 'signal', tag, source: 2, target: 0, team, id: ++id, x: 100, z: 100 }
    const frame = {
      time: 8,
      tick: 160,
      units: [me],
      events: [event],
      shots: [],
      winner: null,
    } as unknown as Frame
    ctx.currentTime += 0.25
    const before = sources.length
    sfx.update(frame, me)
    sfx.update(frame, me)
    return sources.length - before
  }
  for (const tag of ['gather', 'retreat', 'tyrant', 'beacon', 'nice']) assert.equal(heard(tag), 1)
  assert.equal(new Set(sources.map((s) => s.buffer)).size, 5)
  assert.equal(heard('missing', 1), 0)
  assert.equal(heard('rally'), 0)
  assert.equal(heard('overlord', 0, 0.45), 0)
  sfx.setVolume(0)
  assert.equal(heard('nice'), 0)
})

test('leaving a match drains pending effects without closing the shared music context', (t) => {
  const { ctx, sfx, sources } = fixture(t)
  sfx.finale('overload')
  sfx.play('click')
  assert.equal(sources.length, 2)
  sfx.endMatch()
  assert(sources.every((s) => s.stopped && !s.output))
  assert.equal(ctx.state, 'running')
  sfx.play('click')
  assert.equal(sources.length, 3)
  assert(!sources[2].stopped)
})
