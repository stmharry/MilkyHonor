import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { voiceURLs } from '../src/art/voices.ts'
import type { Frame, GameEvent, Unit } from '../src/sim/types.ts'
import { HeroVoices } from '../src/view/hero-voices.ts'

const me = { id: 1, hero: 'frog', kind: 'hero' } as Unit
const rival = { id: 2, hero: 'cat', kind: 'hero' } as Unit
const ultimates = voiceURLs('frog', 'ultimate')
const clips = [...ultimates, ...voiceURLs('frog', 'kill'), ...voiceURLs('frog', 'select')]
const frame = (time: number, ...events: GameEvent[]) =>
  ({ tick: time * 20, time, winner: null, events, roster: [me, rival] }) as Frame
const cast: GameEvent = { id: 1, type: 'cast', slot: 2, source: 1, team: 0, target: 0, x: 0, z: 0, time: 1 }

function setup(t: TestContext, random = () => 0.9999) {
  const requests: string[] = [], started: string[] = [], signals: AbortSignal[] = []
  const decoded: string[] = []
  const network = { get: async (url: string) => new Response(url) }
  const audio = {
    active: true,
    state: 'running',
    currentTime: 0,
    decodeAudioData: async (bytes: ArrayBuffer) => {
      const path = new TextDecoder().decode(bytes)
      decoded.push(path)
      // Like Web Audio, transfer ownership of the compressed input.
      structuredClone(bytes, { transfer: [bytes] })
      return path
    },
    createBufferSource: () => ({
      buffer: '',
      connect() {},
      disconnect() {},
      stop() {},
      start() { started.push(this.buffer) },
    }),
  }
  const bus = { context: audio as unknown as AudioContext, master: {} as GainNode }
  const voices = new HeroVoices(() => audio.active ? bus : undefined, undefined, random)
  const fetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    requests.push(String(url))
    signals.push(init!.signal!)
    return network.get(String(url))
  }
  voices.setEnabled(true)
  t.after(() => {
    voices.dispose()
    globalThis.fetch = fetch
  })
  return { audio, bus, voices, started, requests, signals, decoded, network }
}

test('launch fetches two at a time and warms one take per frame, with no work on cast', async (t) => {
  const { voices, requests, started, decoded } = setup(t)
  const frames: FrameRequestCallback[] = []
  Object.defineProperty(globalThis, 'requestAnimationFrame', {
    configurable: true,
    value: (callback: FrameRequestCallback) => frames.push(callback),
  })
  Object.defineProperty(globalThis, 'cancelAnimationFrame', {
    configurable: true,
    value: () => { frames.length = 0 },
  })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'requestAnimationFrame')
    Reflect.deleteProperty(globalThis, 'cancelAnimationFrame')
  })
  voices.preload('frog')
  voices.preload('frog')
  assert.deepEqual(requests, ultimates)
  voices.update(frame(0), me)
  for (let i = 0; i < clips.length; i++) {
    voices.resumeWarm()
    await flush()
    assert.deepEqual(decoded, clips.slice(0, i + 1))
    assert.equal(frames.length, i + 1 < clips.length ? 1 : 0)
    frames.shift()?.(i * 16)
  }
  assert.deepEqual(requests, clips)
  assert.deepEqual(started, [])
  voices.update(frame(1, cast), me)
  assert.deepEqual(started, [clips[0]])
  await flush()
  voices.reset()
  voices.preload('frog')
  await flush()
  assert.deepEqual(requests, clips)
  assert.deepEqual(decoded, clips)
})

for (const mode of ['absent', 'suspended']) {
  test(mode + ' device still fetches once and unlock warms without replay', async (t) => {
    const { voices, audio, requests, started, decoded } = setup(t)
    audio.active = mode !== 'absent'
    audio.state = 'suspended'
    voices.setEnabled(true)
    voices.preload('frog')
    voices.update(frame(0), me)
    await flush()
    assert.deepEqual(requests, clips)
    assert.deepEqual(decoded, [])
    voices.update(frame(1, cast), me)
    audio.active = true
    audio.state = 'running'
    voices.setEnabled(true)
    voices.resumeWarm()
    voices.resumeWarm()
    voices.update(frame(1.05, cast), me)
    await flush()
    assert.deepEqual(decoded, clips)
    assert.deepEqual(started, [])
    voices.update(frame(2, { ...cast, id: 2, time: 2 }), me)
    assert.deepEqual(started, [clips[0]])
    assert.deepEqual(requests, clips)
  })
}

test('a cast unlocking the device shares the first running decode within the freshness window', async (t) => {
  const { voices, audio, requests, started, decoded } = setup(t)
  audio.state = 'suspended'
  voices.preload('frog')
  voices.update(frame(0), me)
  await flush()
  audio.state = 'running'
  voices.resumeWarm()
  voices.update(frame(1, cast), me)
  await flush()
  assert.deepEqual(started, [clips[0]])
  assert.deepEqual(requests, clips)
  assert.deepEqual(decoded, clips)
})

for (const [hero, size] of [['veil', 16], ['soy', 18], ['rooster', 19]] as const) {
  test(hero + ' keeps the full bank through activation, rematch and switching back', async (t) => {
    const { voices, audio, requests, started, decoded } = setup(t)
    const local: Unit = { ...me, hero }
    const ultimates = voiceURLs(hero, 'ultimate')
    const kills = voiceURLs(hero, 'kill')
    const picks = voiceURLs(hero, 'select')
    const bank = [...ultimates, ...kills, ...picks]
    assert.equal(bank.length, size)
    for (const preview of [hero, 'frog', 'sigma'] as const) {
      voices.select(preview)
      await flush()
      voices.reset()
    }
    const prior = [picks[0], voiceURLs('frog', 'select')[0], voiceURLs('sigma', 'select')[0]]
    assert.deepEqual(started, prior)
    audio.state = 'suspended'
    voices.preload(hero)
    await flush()
    const expected = [...prior, ...bank.filter((url) => url !== picks[0])].sort()
    assert.deepEqual([...requests].sort(), expected)
    assert.deepEqual(decoded, prior)

    audio.state = 'running'
    voices.resumeWarm()
    await flush()
    assert.deepEqual([...decoded].sort(), expected)
    assert.deepEqual(new Set(voices['cache'].keys()), new Set(bank))
    // The first combat takes were decoded earliest and are most exposed to eviction.
    voices.update(frame(0), local)
    voices.update(frame(1, { ...cast, type: 'kill', target: rival.id }), local)
    voices.update(frame(2, { ...cast, id: 2, time: 2 }), local)
    assert.deepEqual(started, [...prior, kills[0], ultimates[0]])
    voices.reset()
    voices.preload(hero)
    await flush()
    assert.equal(requests.length, expected.length)
    assert.equal(decoded.length, expected.length)
    assert.deepEqual(new Set(voices['cache'].keys()), new Set(bank))
    voices.reset()
    voices.preload('frog')
    await flush()
    assert.equal(voices['cache'].size, 8)
    for (const clip of clips) assert(voices['cache'].has(clip), clip)
    voices.update(frame(0), me)
    voices.update(frame(1, cast), me)
    assert.equal(started.at(-1), clips[0])
    voices.reset()
    const missing = bank.filter((url) => !voices['cache'].has(url)).sort()
    assert.equal(missing.length, size - 1) // Frog's seven takes leave one resident clip.
    const fetched = requests.length
    const warmed = decoded.length
    voices.preload(hero)
    await flush()
    assert.deepEqual(requests.slice(fetched).sort(), missing)
    assert.deepEqual(decoded.slice(warmed).sort(), missing)
    assert.deepEqual(new Set(voices['cache'].keys()), new Set(bank))
    voices.update(frame(0), local)
    voices.update(frame(1, cast), local)
    assert.equal(started.at(-1), ultimates[1])
  })
}

test('after eviction each shuffled cue warms from its next take and wraps through the used takes', async (t) => {
  let draw = 0.25
  const { voices, audio, requests, decoded, started, network } = setup(t, () => draw)
  const local: Unit = { ...me, hero: 'soy' }
  const kill: GameEvent = { ...cast, type: 'kill', target: rival.id }
  const ultimate: GameEvent = { ...cast, id: 2, time: 2 }
  // Fisher–Yates with 0.25 swaps indices 5 through 1 with 1, 1, 1, 0, 0.
  const shuffled = ([a, b, c, d, e, f]: string[]) => [d, c, a, e, f, b]
  const ults = shuffled(voiceURLs('soy', 'ultimate'))
  const kills = shuffled(voiceURLs('soy', 'kill'))
  const picks = shuffled(voiceURLs('soy', 'select'))
  const bank = [...ults, ...kills, ...picks]
  voices.preload('soy')
  assert.deepEqual(requests, ults.slice(0, 2))
  await flush()
  assert.deepEqual(requests, bank)
  assert.deepEqual(decoded, bank)

  draw = 0.9999 // Rebuilding any bag now would restore canonical order.
  voices.update(frame(0), local)
  voices.update(frame(1, kill), local)
  voices.update(frame(2, ultimate), local)
  voices.select('soy')
  voices.reset()
  voices.select('soy')
  assert.deepEqual(started, [kills[0], ults[0], picks[0], picks[1]])
  voices.reset()
  voices.preload('rooster')
  await flush()
  assert.ok(bank.every((url) => !voices['cache'].has(url)))
  voices.reset()
  requests.length = decoded.length = started.length = 0

  const next = [
    ...ults.slice(1), ults[0],
    ...kills.slice(1), kills[0],
    ...picks.slice(2), ...picks.slice(0, 2),
  ]
  // The next ultimate arrives last, but should decode first on unlock.
  let release!: () => void
  const wait = new Promise<void>((resolve) => { release = resolve })
  const get = network.get
  network.get = async (url) => {
    if (url === ults[1]) await wait
    return get(url)
  }
  audio.state = 'suspended'
  voices.preload('soy')
  assert.deepEqual(requests, ults.slice(1, 3))
  await flush()
  assert.deepEqual(requests, next)
  release()
  await flush()
  assert.deepEqual(decoded, [])
  audio.state = 'running'
  voices.resumeWarm()
  await flush()
  assert.deepEqual(decoded, next)
  voices.update(frame(0), local)
  voices.update(frame(1, kill), local)
  voices.update(frame(2, ultimate), local)
  assert.deepEqual(started, [kills[1], ults[1]])
  await flush()
  assert.deepEqual(requests, next)
  assert.deepEqual(decoded, next)
})

test('opt-out suppresses downloads until permission returns, with no queued play', async (t) => {
  const { voices, requests, started, decoded } = setup(t)
  voices.setEnabled(false)
  voices.preload('frog')
  voices.resumeWarm()
  voices.update(frame(0), me)
  voices.update(frame(1, cast), me)
  await flush()
  assert.deepEqual(requests, [])
  voices.setEnabled(true)
  voices.resumeWarm()
  voices.update(frame(1.05, cast), me)
  await flush()
  assert.deepEqual(requests, clips)
  assert.deepEqual(decoded, clips)
  assert.deepEqual(started, [])
})

test('late responses cannot fetch, decode or replay a missed cast after mute', async (t) => {
  const { voices, requests, signals, decoded, started, network } = setup(t)
  let release!: () => void
  const wait = new Promise<void>((resolve) => { release = resolve })
  const get = network.get
  network.get = async (url) => {
    await wait
    return get(url)
  }
  voices.preload('frog')
  voices.update(frame(0), me)
  voices.update(frame(1, cast), me)
  assert.deepEqual(requests, ultimates)
  voices.setEnabled(false)
  assert(signals.every((s) => s.aborted))
  release()
  await flush()
  assert.deepEqual(decoded, [])
  assert.deepEqual(started, [])
  assert.deepEqual(requests, ultimates)
  voices.setEnabled(true)
  voices.resumeWarm()
  await flush()
  assert.deepEqual(decoded, clips)
  assert.deepEqual(started, [])
})

test('a replaced context reuses compressed bytes and ignores the old native completion', async (t) => {
  const { voices, bus, requests, started, audio, decoded } = setup(t)
  let release!: () => void
  const wait = new Promise<void>((resolve) => { release = resolve })
  const decode = audio.decodeAudioData
  audio.decodeAudioData = async (bytes) => {
    await decode(bytes)
    await wait
    return 'obsolete'
  }
  voices.preload('frog')
  voices.update(frame(0), me)
  await flush()
  assert.deepEqual(decoded, [clips[0]])
  voices.update(frame(1, cast), me)
  bus.context = { ...audio, decodeAudioData: decode } as unknown as AudioContext
  voices.resumeWarm()
  await flush()
  release()
  await flush()
  assert.deepEqual(requests, clips)
  assert.deepEqual(decoded, [clips[0], ...clips])
  assert.deepEqual(started, [])
  voices.update(frame(2, { ...cast, id: 2, time: 2 }), me)
  assert.deepEqual(started, [clips[0]])
})

for (const action of ['mute', 'reset', 'winner', 'gap', 'dispose']) {
  test(action + ' cancels warm and live consumers through a late decode', async (t) => {
    const { voices, audio, signals, started, decoded } = setup(t)
    let release!: () => void
    const wait = new Promise<void>((resolve) => { release = resolve })
    const decode = audio.decodeAudioData
    audio.decodeAudioData = async (bytes) => {
      await wait
      return decode(bytes)
    }
    voices.preload('frog')
    voices.update(frame(0), me)
    await flush()
    voices.update(frame(1, cast), me)
    if (action === 'mute') voices.setEnabled(false)
    if (action === 'reset') voices.reset()
    if (action === 'winner') voices.update({ ...frame(2), winner: 1 }, me)
    if (action === 'gap') voices.update(frame(4, cast), me)
    if (action === 'dispose') voices.dispose()
    assert.equal(signals.length, clips.length)
    assert.ok(signals.every((s) => s.aborted))
    release()
    await flush()
    assert.deepEqual(decoded, [clips[0]])
    assert.equal(started.length, 0)
    assert.equal(voices['cache'].size, 0)
  })
}

test('a wedged decode expires, retries after sibling clips and never replays the stale cast', async (t) => {
  const { voices, requests, started, audio, decoded } = setup(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const decode = audio.decodeAudioData
  audio.decodeAudioData = async (bytes) => {
    await decode(bytes)
    return new Promise<string>(() => {})
  }
  voices.preload('frog')
  voices.update(frame(0), me)
  await flush()
  voices.update(frame(1, cast), me)
  t.mock.timers.tick(351)
  assert.equal(voices['current'], undefined)
  audio.decodeAudioData = decode
  t.mock.timers.tick(5000)
  await flush()
  assert.deepEqual(started, [])
  assert.deepEqual(decoded, [...clips, clips[0]])
  assert.equal(voices['pending'].size, 0)
  voices.update(frame(2, { ...cast, id: 2, time: 2 }), me)
  assert.deepEqual(started, [clips[0]])
  assert.deepEqual(requests, clips)
})

test('a missing recording has bounded retries and a cast never starts new work', async (t) => {
  const { voices, requests, started, network, decoded } = setup(t)
  const get = network.get
  network.get = async (url) => url === clips[0] ? new Response(null, { status: 503 }) : get(url)
  voices.preload('frog')
  voices.update(frame(0), me)
  await flush()
  assert.deepEqual(requests, [...clips, clips[0]])
  assert.deepEqual(decoded, clips.slice(1))
  voices.resumeWarm()
  voices.update(frame(1, cast), me)
  await flush()
  assert.deepEqual(started, [])
  assert.deepEqual(requests, [...clips, clips[0]])
  assert.deepEqual(decoded, clips.slice(1))
})

test('suspending the same device drops an interrupted cast and primes its take again', async (t) => {
  const { voices, requests, audio, decoded, started } = setup(t)
  const decode = audio.decodeAudioData
  audio.decodeAudioData = async (bytes) => {
    await decode(bytes)
    return new Promise<string>(() => {})
  }
  voices.preload('frog')
  voices.update(frame(0), me)
  await flush()
  voices.update(frame(1, cast), me)
  audio.state = 'suspended'
  voices.setEnabled(true)
  assert.equal(voices['pending'].size, 0)
  audio.decodeAudioData = decode
  audio.state = 'running'
  voices.resumeWarm()
  await flush()
  assert.deepEqual(decoded, [clips[0], ...clips])
  assert.deepEqual(requests, clips)
  assert.deepEqual(started, [])
  voices.update(frame(2, { ...cast, id: 2, time: 2 }), me)
  assert.deepEqual(started, [clips[0]])
})

test('a stalled shuffled take leaves the other lane free and only the deadline triggers a retry', async (t) => {
  const { voices, requests, network, decoded, signals, started } = setup(t, () => 0)
  const shifted = (urls: string[]) => [...urls.slice(1), urls[0]]
  const bank = [
    ...shifted(ultimates),
    ...shifted(voiceURLs('frog', 'kill')),
    ...shifted(voiceURLs('frog', 'select')),
  ]
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const get = network.get
  network.get = async (url) => url === bank[0] ? new Promise<Response>(() => {}) : get(url)
  voices.preload('frog')
  voices.update(frame(0), me)
  await flush()
  assert.deepEqual(decoded, bank.slice(1))
  assert.deepEqual(requests, bank)
  voices.update(frame(1, cast), me)
  t.mock.timers.tick(4999)
  await flush()
  assert.equal(signals[0].aborted, false)
  assert.deepEqual(started, [])
  assert.deepEqual(requests, bank)
  assert.deepEqual(decoded, bank.slice(1))
  network.get = get
  t.mock.timers.tick(2)
  await flush()
  assert(signals[0].aborted)
  assert.deepEqual(requests, [...bank, bank[0]])
  assert.deepEqual(decoded, [...bank.slice(1), bank[0]])
  assert.deepEqual(started, [])
  voices.update(frame(2, { ...cast, id: 2, time: 2 }), me)
  assert.deepEqual(started, [bank[0]])
})
