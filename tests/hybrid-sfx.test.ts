import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test, type TestContext } from 'node:test'
import { itemList } from '../src/sim/items.ts'
import { signalWords } from '../src/sim/signals.ts'
import { HERO_IDS, SPELLS } from '../src/sim/types.ts'
import { ceiling, Hybrid, originOf, type Sample } from '../src/view/hybrid.ts'
import { heroes, items, signals, spells, type Layer } from '../src/view/sound-routes.ts'

const mp3 = readFileSync('public/audio/sfx-sprite.mp3')
const manifest = JSON.parse(readFileSync('public/audio/sprite-manifest.json', 'utf8'))
const keys = Object.keys(manifest) as Sample[]
test('the CC0 pack retains every frame, guard band, layer and source credit', () => {
  assert.equal(
    createHash('sha256').update(mp3).digest('hex'),
    '399237116a464b1ce759ae687a2059241f4cb754fddb4d7a994b929280cec4fe',
  )
  assert.equal(mp3.length, 1119 * 288)
  for (let i = 0; i < mp3.length; i += 288) {
    assert.equal(mp3.readUIntBE(i, 3), 0xfff3a4)
    assert.equal(mp3[i + 3] >> 6, 3)
  }
  assert.equal(mp3.toString('ascii', 13, 17), 'Info')
  const credits = readFileSync('docs/sound-credits.md', 'utf8')
  let end = 0
  assert.equal(keys.length, 45)
  for (const key of keys) {
    const { start, duration, gain, jitter, sourceUrl, license } = manifest[key]
    assert.equal(license, 'CC0-1.0')
    assert(credits.includes(sourceUrl), key)
    assert(
      start - end >= 0.05999 &&
        duration > 0 &&
        duration < 1.5 &&
        gain > 0 &&
        gain <= 1.2 &&
        jitter >= 0.06 &&
        jitter <= 0.09,
      key,
    )
    end = start + duration
  }
  assert(Math.abs(end - 26.641) < 1e-6)
  const check = ({ cue, gain = 1, rate = 1, trim = 1 }: Layer) => {
    assert(Object.hasOwn(manifest, cue), cue)
    assert(gain > 0 && rate >= 0.56 && rate <= 1.65 && trim > 0)
  }
  assert.deepEqual(Object.keys(heroes).sort(), [...HERO_IDS].sort())
  assert.equal(new Set(Object.values(heroes).map((h) => JSON.stringify(h.basic))).size, 18)
  let effects = 0
  for (const hero of HERO_IDS) {
    const { basic, skills, effects: fx } = heroes[hero]
    assert.equal(skills.length, 3)
    for (const group of [basic, ...skills]) {
      assert(group.length > 0)
      group.forEach(check)
    }
    for (const [tag, ls] of Object.entries(fx)) {
      assert(tag.startsWith(hero + '-'))
      ls.forEach(check)
      effects++
    }
  }
  assert.equal(effects, 91)
  assert.deepEqual(Object.keys(items).sort(), itemList.map((i) => i.id).sort())
  assert.equal(itemList.length, 88)
  for (const [id, v] of Object.entries(items)) {
    assert.equal(!!v.layers.length, ['effect', 'active', 'hit'].includes(v.channel), id)
    v.layers.forEach(check)
  }
  assert.deepEqual(Object.keys(signals).sort(), Object.keys(signalWords).sort())
  for (const cue of Object.values(signals)) check({ cue })
  assert.deepEqual(Object.keys(spells).sort(), [...SPELLS, 'restore'].sort())
  Object.values(spells).flat().forEach(check)
})

function mono(d: number, rate = 24000, delay = 0) {
  const samples = new Float32Array(Math.round(d * rate))
  samples[Math.round(rate * (0.122792 + delay))] = 0.9
  return {
    sampleRate: rate,
    numberOfChannels: 1,
    duration: d,
    length: samples.length,
    getChannelData: () => samples,
  } as unknown as AudioBuffer
}

test('decoder-dependent calibration accepts gapless and padded MP3s and rejects unrelated audio', () => {
  for (const rate of [24000, 44100, 48000]) {
    assert.equal(originOf(mono(26.784, rate)), 0)
    for (const d of [0.023, 0.04604, 0.092]) {
      assert(Math.abs(originOf(mono(26.88, rate, d)) - d) < 1 / rate)
    }
  }
  assert.throws(() => originOf(mono(26.8, 24000, 0.13)))
  assert.throws(() => originOf(mono(25)))
  const silent = mono(26.784)
  silent.getChannelData(0).fill(0)
  assert.throws(() => originOf(silent))
})

class Node {
  output?: Node
  connect(to: Node) {
    this.output = to
  }
  disconnect() {
    this.output = undefined
  }
}
class Gain extends Node {
  ramp = [0, 0]
  cancelled = 0
  gain = {
    value: 0,
    cancelScheduledValues: (since: number) => {
      assert.equal(since, 0)
      this.cancelled++
      this.ramp = [0, 0]
    },
    setValueAtTime() {},
    linearRampToValueAtTime: (level: number, end: number) => {
      this.ramp = [level, end]
    },
  }
}
class Source extends Node {
  playbackRate = { value: 1 }
  buffer!: AudioBuffer
  onended?: () => void
  stopped = false
  args!: number[]
  start(...args: number[]) {
    this.args = args
  }
  stop() {
    this.stopped = true
  }
}
function rig(random = () => 0.5, pan = true, duck?: (start: number) => () => void) {
  const sources: Source[] = [],
    gains: Gain[] = [],
    pans: { value: number }[] = [],
    curves: { curve: Float32Array }[] = []
  const clock = {
    currentTime: 1,
    state: 'running',
    destination: new Node(),
    createWaveShaper() {
      const n = Object.assign(new Node(), { curve: new Float32Array() })
      curves.push(n)
      return n
    },
    createStereoPanner: pan
      ? () => {
          const p = { value: 0 }
          pans.push(p)
          return Object.assign(new Node(), { pan: p })
        }
      : undefined,
    createGain() {
      const g = new Gain()
      gains.push(g)
      return g
    },
    createBufferSource() {
      const s = new Source()
      sources.push(s)
      return s
    },
    createBuffer(_ch: number, n: number, rate: number) {
      return mono(n / rate, rate)
    },
    decodeAudioData: async () => mono(26.88, 48000, 0.046),
  }
  const ctx = clock as unknown as AudioContext
  const master = new Gain() as unknown as GainNode
  const h = new Hybrid(ctx, master, random, duck)
  return { h, clock, sources, gains, pans, curves, ctx }
}
function http(t: TestContext, meta = manifest, bad = false) {
  const reads: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    reads.push(url)
    if (bad) return new Response(null, { status: 503 })
    return url.endsWith('.json') ? Response.json(meta) : new Response(mp3)
  })
  return reads
}
test('the bank loads once, switches atomically and schedules rate-correct fades, trims and panning', async (t) => {
  const reads = http(t),
    { h, sources, clock, gains, pans } = rig(() => 1)
  const promise = h.load()
  assert.equal(h.load(), promise)
  assert(h.play('jab', { pan: 2, priority: 1 }))
  assert.equal(sources[0].buffer.duration, 0.095)
  assert.equal(pans[0].value, 0.55)
  assert(await promise)
  assert.equal(reads.length, 2)
  assert(!sources[0].stopped)
  for (const [index, key] of keys.entries()) {
    clock.currentTime++
    assert(h.play(key, { pan: -1, delay: 0.125, rate: 1.1, trim: 0.2 }))
    const s = sources[index + 1],
      l = s.output as Gain,
      e = manifest[key]
    assert.equal(s.buffer, sources[1].buffer)
    assert.equal(pans.at(-1)?.value, -0.55)
    assert(Math.abs(s.args[1] - e.start - 0.046) < 0.00003)
    assert.equal(s.args[2], Math.min(0.2, e.duration))
    assert.equal(s.playbackRate.value, 1.1 * (1 + e.jitter))
    assert.equal(l.ramp[1], s.args[0] + s.args[2] / s.playbackRate.value)
    assert.equal(l.ramp[0], 0)
    s.onended!()
    assert(!s.output && !l.output)
  }
  assert.equal(h.voices, 1)
  assert.equal(gains.length, 2)
  assert.equal(pans.length, 2)
  h.dispose()
  assert(sources[0].stopped)
  assert.equal(h.voices, 0)
  assert(!h.play('till'))
})

test('all seven procedural families work before decode and after an offline failure without panning', async (t) => {
  const reads = http(t, manifest, true),
    { h, clock, sources, pans } = rig(() => 0, false)
  assert.equal(await h.load(), false)
  assert.equal(await h.load(), false)
  assert.equal(reads.length, 2)
  const unique = new Set<string>()
  for (const key of keys) {
    clock.currentTime++
    assert(h.play(key, { pan: 0.3 }))
    const s = sources.at(-1)!,
      pcm = s.buffer.getChannelData(0)
    assert.equal(Math.abs(pcm[0]) + Math.abs(pcm.at(-1)!), 0)
    assert(pcm.some((x) => Math.abs(x) > 0.25))
    assert(pcm.every((x) => Number.isFinite(x) && Math.abs(x) <= 0.65))
    unique.add(createHash('sha256').update(pcm).digest('hex'))
    s.onended!()
    clock.currentTime++
    assert(h.play(key))
    assert.equal(sources.at(-1)?.buffer, s.buffer)
    sources.at(-1)!.onended!()
  }
  assert.equal(pans.length, 0)
  assert.equal(unique.size, 45)
})

test('malformed timing, silent decoding and disposal during decode never publish a partial bank', async (t) => {
  http(t, { ...manifest, jab: { ...manifest.jab, duration: 1 } })
  const { h, sources } = rig()
  assert.equal(await h.load(), false)
  assert(h.play('slash'))
  assert.equal(sources[0].args[1], 0)
  const failed = rig()
  failed.clock.decodeAudioData = async () => {
    throw Error('unsupported codec')
  }
  assert.equal(await failed.h.load(), false)
  const late = rig()
  let release!: (buffer: AudioBuffer) => void, start!: () => void
  const wait = new Promise<AudioBuffer>((resolve) => {
    release = resolve
  })
  const begun = new Promise<void>((resolve) => {
    start = resolve
  })
  late.clock.decodeAudioData = () => {
    start()
    return wait
  }
  const loading = late.h.load()
  await begun
  late.h.dispose()
  release(mono(26.784))
  assert.equal(await loading, false)
  assert(!late.h.play('zap'))
})

test('priority headroom is shared with crystal stingers, optional layers, delayed notes and the final mix', () => {
  const { h, ctx, sources, curves } = rig()
  ceiling(ctx, ctx.destination, 0.65, 0.94)
  for (const [i, { curve }] of curves.entries()) {
    assert.equal(curve[2048], 0)
    assert.equal(curve[2304], 0.125)
    assert(curve.every((v, k) => Math.abs(v) <= (i ? 0.94 : 0.72) && (!k || v >= curve[k - 1])))
    assert.equal(curve[0], -curve.at(-1)!)
  }
  assert.equal(curves.length, 2)
  for (let i = 0; i < 10; i++) assert(h.play(keys[i]))
  assert(!h.play(keys[10]))
  for (let i = 0; i < 4; i++) assert(h.play(keys[i], { priority: 1 }))
  assert(!h.play('heal', { priority: 1 }))
  assert(h.takedown(3, true, true))
  assert.equal(h.voices, 16)
  assert(!h.stinger('detonate', mono(1.5), 1))
  sources[0].onended!()
  assert(h.stinger('detonate', mono(1.5), 1))
  h.mute(true)
  assert.equal(h.voices, 0)
  assert(sources.slice(1).every((s) => s.stopped && !s.output))
  assert(!h.play('jab'))
  h.mute(false)
  assert(h.play('jab'))
  assert(!h.play('jab'))
})

test('damage, repeated hits, critical bass and takedown tiers affect playback rates and gains', () => {
  const { h, clock, sources, pans, gains } = rig()
  assert(h.impact(30, false, 1, { pan: 0.5 }))
  assert.equal(sources.length, 1)
  assert(!h.impact(35, false, 2, {}))
  clock.currentTime++
  assert(h.impact(310, false, 6, { pan: 0.5 }))
  assert.equal(sources.length, 3)
  assert.equal(sources[1].playbackRate.value, 2 ** (3.1 / 12))
  assert(gains[1].gain.value > gains[0].gain.value)
  assert.equal(sources[2].args[0], 2.004)
  assert.equal(pans[2].value, 0.14)
  assert(h.impact(290, true, 1, { priority: 1 }))
  assert.equal(sources.length, 4, 'one bass note across priority groups')
  clock.currentTime++
  h.reset()
  assert(h.impact(55, true, 1))
  assert(Math.abs((sources[5].output as Gain).gain.value / (sources[4].output as Gain).gain.value - 0.48) < 1e-7)
  h.reset()
  const rates: number[] = []
  for (let i = 1; i <= 5; i++) {
    clock.currentTime++
    const before: number = sources.length
    assert(h.takedown(i, true, i === 5))
    assert.equal(sources.length - before, i === 1 ? 1 : 2)
    rates.push(sources[before].playbackRate.value)
    if (i > 1) assert.equal(sources[before + 1].args[0], clock.currentTime + 0.086)
  }
  assert(rates.every((v, i) => !i || v > rates[i - 1]))
  clock.currentTime++
  assert(h.takedown(1, false))
  assert(sources.at(-1)!.playbackRate.value < rates[0])
})

test('mute clears delayed fades and an old ended callback cannot release a reused channel', () => {
  const { h, sources, gains, pans } = rig()
  assert(h.play('jab', { delay: 1, pan: 0.4 }))
  const late = sources[0].onended!
  assert(gains[0].ramp[1] > 2)
  h.mute(true)
  assert.equal(gains[0].cancelled, 1)
  assert(!gains[0].output)
  h.mute(false)
  assert(h.play('jab'))
  late()
  assert.equal(h.voices, 1)
  assert.equal(sources[1].output, gains[0])
  assert(gains[0].output && gains[0].ramp[1] < 2)
  sources[1].onended!()
  assert(h.play('crack', { pan: -0.25 }))
  assert.equal(pans[0].value, -0.25)
  assert.equal(pans.length, 1)
  assert.equal(gains.length, 1)
  h.dispose()
  assert(!gains[0].output)
})

test('only audible stingers and takedowns duck music and every finished or muted source releases once', () => {
  const holds: number[] = []
  let releases = 0
  const { h, sources, clock } = rig(() => 0.5, true, (start) => {
    holds.push(start)
    return () => { releases++ }
  })
  assert(h.play('bonk'))
  assert.equal(holds.length, 0)
  assert(h.stinger('win', mono(1), 1, 1.45))
  assert(!h.stinger('win', mono(1), 1))
  assert.deepEqual(holds, [clock.currentTime + 1.45])
  clock.currentTime += 2
  assert(h.takedown(2, true))
  assert.deepEqual(holds, [2.45, 3])
  const ended = sources[1].onended!
  ended()
  ended()
  assert.equal(releases, 1)
  h.mute(true)
  assert.equal(releases, 2)
  assert(!h.stinger('lose', mono(0.4), 1))
  assert.equal(holds.length, 2)
  h.mute(false)
  assert(h.stinger('overload', mono(1.1), 1))
  assert(h.stinger('detonate', mono(1.5), 1))
  h.reset()
  assert.equal(releases,4)
  h.dispose()
  assert.equal(releases,4)
})

test('a replacement mixer reuses only validated PCM and never the old output nodes', async (t) => {
  const reads = http(t)
  const first = rig()
  assert(await first.h.load())
  const sprite = first.h.sprite
  assert.ok(sprite)
  first.h.dispose()
  const next = rig()
  const restored = new Hybrid(next.ctx, new Gain() as unknown as GainNode, () => 0.5, undefined, sprite)
  assert(restored.play('jab'))
  assert.equal(next.sources[0].buffer, sprite.audio)
  assert.equal(first.sources.length, 0)
  assert(await restored.load())
  assert.equal(reads.length, 2)
  restored.dispose()
})

test('suspension releases a hung sprite decoder and a fresh load on this device can complete', async (t) => {
  http(t)
  const { h, clock } = rig()
  const normal = clock.decodeAudioData
  let ready!: () => void
  const started = new Promise<void>((resolve) => {
    ready = resolve
  })
  clock.decodeAudioData = () => {
    ready()
    return new Promise(() => {})
  }
  const blocked = h.load()
  await started
  h.interrupt()
  assert.equal(await blocked, false)
  clock.decodeAudioData = normal
  assert(await h.load())
  assert(h.sprite)
  h.dispose()
})
