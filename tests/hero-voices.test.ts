import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { voiceURL, voiceURLs, hasHeroVoice, CURATED_VOICE_HEROES } from '../src/art/voices.ts'
import { HERO_IDS, type Frame, type GameEvent, type Unit } from '../src/sim/types.ts'
import { HeroVoices } from '../src/view/hero-voices.ts'

const me = { id: 1, kind: 'hero', hero: 'frog', team: 0 } as Unit
const enemy = { id: 2, kind: 'hero', hero: 'cat', team: 1 } as Unit
const cast = (id: number, time: number): GameEvent => ({
  id, time, type: 'cast', slot: 2, source: me.id, target: 0, team: 0, x: 0, z: 0,
})
const kill = (id: number, time: number): GameEvent => ({
  ...cast(id, time), type: 'kill', target: enemy.id,
})
function frame(time: number, ...events: GameEvent[]): Frame {
  return {
    time, tick: Math.round(time * 20), mode: 'duel', winner: null, events,
    units: [me], roster: [me, enemy], shots: [], zones: [], walls: [],
    runes: [], kills: [0, 0], vanguard: [0, 0], tyrant: [0, 0],
  }
}

class Source {
  buffer!: string
  output?: GainNode
  stopped = false
  onended?: () => void
  constructor(private started: Source[]) {}
  connect(node: GainNode) {
    this.output = node
  }
  start() {
    this.started.push(this)
  }
  stop() {
    this.stopped = true
  }
  disconnect() {
    this.output = undefined
  }
}

// Identity shuffle for tests about the audio device and the clip catalog.
const keepOrder = () => 1 - Number.EPSILON

function fixture(t: TestContext, random = keepOrder) {
  const requests: string[] = []
  const signals: AbortSignal[] = []
  const started: Source[] = []
  const master = {} as GainNode
  const audio = {
    state: 'running',
    currentTime: 0,
    active: true,
    createBufferSource: () => new Source(started),
    decodeAudioData: async (data: ArrayBuffer) => new TextDecoder().decode(data),
  }
  const bus = { context: audio as unknown as AudioContext, master }
  const voices = new HeroVoices(() => (audio.active ? bus : undefined), undefined, random)
  const network = { get: async (url: string) => new Response(url) }
  const original = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    requests.push(String(input))
    signals.push(init!.signal!)
    return network.get(String(input))
  }
  t.after(() => {
    globalThis.fetch = original
    voices.dispose()
  })
  voices.setEnabled(true)
  return { voices, bus, audio, master, network, requests, signals, started }
}

test('only the latest pick reaches the shared master, even across a slow decode', async (t) => {
  const { voices, audio, master, requests, signals, started } = fixture(t)
  audio.active = false
  voices.select('soy')
  assert.deepEqual(requests, [])
  audio.active = true
  audio.state = 'suspended'
  let release!: () => void
  const slow = new Promise<void>((resolve) => {
    release = resolve
  })
  const decode = audio.decodeAudioData
  audio.decodeAudioData = async (bytes) => {
    const url = await decode(bytes)
    if (url === voiceURL('frog', 'select')) await slow
    return url
  }
  voices.select('frog')
  voices.select('frog')
  await flush()
  audio.state = 'running'
  voices.select('soy')
  await flush()
  assert.equal(signals[0].aborted, true)
  release()
  await flush()
  assert.deepEqual(requests, [voiceURL('frog', 'select'), voiceURL('soy', 'select')])
  assert.deepEqual(started.map((s) => s.buffer), [requests[1]])
  assert.equal(started[0].output, master)
  voices.select('sigma')
  assert(started[0].stopped)
  assert.equal(started[0].output, undefined)
  await flush()
  assert.equal(started[1].buffer, voiceURL('sigma', 'select'))
})

test('an activating pick can finish resuming during load and failed requests are retryable', async (t) => {
  const { voices, network, audio, started, requests } = fixture(t)
  const get = network.get
  network.get = async () => new Response(null, { status: 503 })
  voices.select('soy')
  await flush()
  network.get = get
  const decode = audio.decodeAudioData
  audio.decodeAudioData = async () => {
    throw Error('unsupported data')
  }
  voices.select('soy')
  await flush()
  audio.decodeAudioData = decode
  audio.state = 'suspended'
  voices.select('soy')
  audio.state = 'running'
  await flush()
  assert.equal(requests.length, 3)
  assert.deepEqual(started.map((s) => s.buffer), [voiceURL('soy', 'select')])
})

test('decoded picks use a bounded least-recently-used cache across scenes', async (t) => {
  const { voices, requests } = fixture(t)

  // Wrap Mai back to the first pick, making Sigma the oldest of three clips.
  for (const hero of ['mai', 'sigma', 'mai', 'mai'] as const) {
    voices.select(hero)
    await flush()
    voices.reset()
  }
  voices.preload('rabbit')
  await flush()
  assert.equal(voices['cache'].size, 8)
  voices.reset()
  // Rabbit leaves room for both Mai picks. Cycle Sigma back to the evicted take.
  for (const hero of ['mai', 'mai', 'sigma', 'sigma'] as const) {
    voices.select(hero)
    await flush()
    voices.reset()
  }
  for (const pick of voiceURLs('mai', 'select')) {
    assert.equal(requests.filter((url) => url === pick).length, 1)
  }
  assert.equal(requests.filter((url) => url === voiceURL('sigma', 'select')).length, 2)
})

test('uncurated heroes skip picks, preloads, ultimates and takedowns before fetching or decoding',async t=>{
  const {voices,requests,audio,started}=fixture(t)
  const allowed=['frog','powder','soy','little','sigma','rabbit','rooster','veil','mai']
  assert.deepEqual(CURATED_VOICE_HEROES,allowed)
  assert.deepEqual(HERO_IDS.filter(hasHeroVoice).sort(),allowed.sort())
  let decodes=0
  audio.decodeAudioData=async()=>String(++decodes)
  const silent=HERO_IDS.filter(id=>!hasHeroVoice(id))
  assert.equal(silent.length,9)
  for(const hero of silent){
    const local={...me,hero}
    voices.select(hero)
    voices.preload(hero)
    voices.update(frame(0),local)
    await flush()
    voices.update(frame(1,cast(1,1),kill(2,1)),local)
    await flush()
    voices.reset()
  }
  assert.deepEqual(requests,[])
  assert.equal(started.length,0)
  assert.equal(decodes,0)
  voices.select('soy')
  await flush()
  voices.select('bean')
  assert.equal(started.length,1)
  assert(started[0].stopped)
})

test('every Soy take can open a fresh session for selection, ultimate and takedown', async (t) => {
  const local: Unit = { ...me, hero: 'soy' }
  const cues = ['select', 'ultimate', 'kill'] as const
  const count = voiceURLs('soy', 'select').length
  for (let first = 0; first < count; first++) {
    await t.test('take ' + (first + 1), async (session) => {
      // Swap just this position with index zero in each descending shuffle.
      let step = 0
      const { voices, started } = fixture(session, () => {
        const index = count - 1 - (step++ % (count - 1))
        return index === first ? 0 : keepOrder()
      })
      voices.select('soy')
      await flush()
      started[0].onended!()
      voices.preload('soy')
      await flush()
      voices.update(frame(0), local)
      voices.update(frame(1, cast(1, 1), kill(2, 1)), local)
      started[1].onended!()
      assert.deepEqual(started.map((s) => s.buffer), cues.map((cue) => voiceURLs('soy', cue)[first]))
    })
  }
})

test('selection shuffles before the first pick and swaps a repeated boundary with a random later take', async (t) => {
  // For five takes, swap indices 4, 3, 2, 1 with 0, 2, 0, 1. The last take
  // would open the next (canonical) bag, so the final draw swaps it with index 2.
  const draws = [0, 0.5, 0, keepOrder(), ...Array.from({ length: 4 }, keepOrder), 0.4]
  const { voices, started } = fixture(t, () => draws.shift() ?? keepOrder())
  const picks = voiceURLs('veil', 'select')
  for (let i = 0; i < 2 * picks.length; i++) {
    voices.select('veil')
    await flush()
    started.at(-1)!.onended!()
  }
  assert.deepEqual(started.map((s) => s.buffer), [3, 1, 4, 2, 0, 2, 1, 0, 3, 4].map((i) => picks[i]))
})

test('shuffled picks, ultimates and queued kills keep independent bags across heroes, resets and mute', async (t) => {
  let draw = 0
  const { voices, started } = fixture(t, () => draw)
  const local: Unit = { ...me, hero: 'soy' }
  const picks = voiceURLs('soy', 'select')
  const ultimates = voiceURLs('soy', 'ultimate')
  const kills = voiceURLs('soy', 'kill')
  const other = voiceURLs('rooster', 'select')
  const expected: string[] = []
  // Zero shifts each initial bag left. On refill, canonical order would
  // repeat index 0, and a high draw swaps it with the last take.
  const order = [1, 2, 3, 4, 5, 0, 5, 1, 2, 3, 4, 0]
  for (const [round, take] of order.entries()) {
    if (round < 2) {
      voices.select('rooster')
      await flush()
      expected.push(other[take])
    }
    voices.select('soy')
    await flush()
    expected.push(picks[take])
    voices.preload('soy')
    await flush()
    voices.update(frame(0), local)
    voices.update(frame(1, cast(1, 1), kill(2, 1)), local)
    expected.push(ultimates[take])
    started.at(-1)!.onended!()
    expected.push(kills[take])
    assert.deepEqual(started.map((s) => s.buffer), expected)
    draw = keepOrder()
    voices.reset()
    voices.setEnabled(false)
    voices.select('soy')
    voices.setEnabled(true)
  }
  voices.dispose()
  voices.setEnabled(true)
  voices.select('soy')
  await flush()
  assert.deepEqual(started.map((s) => s.buffer), expected)
})

test('a rejected source start leaves the same shuffled pick ready for retry', async (t) => {
  let draw = 0
  const { voices, audio, started, requests } = fixture(t, () => draw)
  const create = audio.createBufferSource
  const attempts: string[] = []
  audio.createBufferSource = () => {
    const source = create()
    source.start = () => {
      attempts.push(source.buffer)
      throw Error('device interrupted')
    }
    return source
  }
  voices.select('soy')
  await flush()
  const [, first, second] = voiceURLs('soy', 'select')
  assert.deepEqual(attempts, [first])
  assert.equal(started.length, 0)

  draw = keepOrder()
  audio.createBufferSource = create
  voices.select('soy')
  await flush()
  started[0].onended!()
  voices.select('soy')
  await flush()
  assert.deepEqual(started.map((s) => s.buffer), [first, second])
  assert.deepEqual(requests, [first, second])
})

for (const hero of CURATED_VOICE_HEROES) {
  test(hero + ' selection, ultimates and queued kills have independent cycles across matches and mute', async (t) => {
    const { voices, started, requests } = fixture(t)
    const expected: string[] = []
    const local = { ...me, hero }
    const picks = voiceURLs(hero, 'select')
    const ultimates = voiceURLs(hero, 'ultimate')
    const kills = voiceURLs(hero, 'kill')
    const cycles = [picks, ultimates, kills]
    if (hero === 'rooster') {
      const suffixes = ['', '-2', '-3', '-4', '-5', '-6']
      assert.deepEqual(picks, [...suffixes, '-7'].map((s) => `./voices/rooster/select${s}.mp3`))
      assert.deepEqual(ultimates, suffixes.map((s) => `./voices/rooster/ultimate${s}.mp3`))
      assert.deepEqual(kills, suffixes.map((s) => `./voices/rooster/kill${s}.mp3`))
    }
    if (hero === 'veil') assert.deepEqual(cycles.map((takes) => takes.length), [5, 5, 6])
    if (hero === 'soy') {
      assert.deepEqual(cycles.map((takes) => takes.length), [6, 6, 6])
      assert.deepEqual(cycles.map(([first]) => first), [
        './voices/soy/select.mp3', './voices/soy/ultimate.mp3', './voices/soy/kill.mp3',
      ])
    }
    const bank = cycles.flat()
    assert.equal(new Set(bank).size, bank.length)
    // Stagger the first use so even equal-length cycles wrap on different rounds.
    // Nine rounds replay both original Rooster picks and the first of each combat cue.
    for (let round = 0; round < 9; round++) {
      voices.select(hero)
      voices.select(hero)
      await flush()
      started.at(-1)!.onended!()
      expected.push(picks[round % picks.length])
      voices.preload(hero)
      await flush()
      assert.equal(requests.length, bank.length)
      voices.update(frame(0), local)
      if (round >= 1) {
        const events = [cast(1, 1)]
        if (round >= 2) events.push(kill(2, 1))
        voices.update(frame(1, ...events), local)
        expected.push(ultimates[(round - 1) % ultimates.length])
        started.at(-1)!.onended!()
        if (round >= 2) {
          expected.push(kills[(round - 2) % kills.length])
          started.at(-1)!.onended!()
        }
      }
      await flush()
      assert.equal(requests.length, bank.length)
      assert.deepEqual(started.map((s) => s.buffer), expected)
      voices.reset()
      voices.setEnabled(false)
      voices.select(hero)
      voices.setEnabled(true)
    }
    assert.equal(requests.length, bank.length)
    assert.deepEqual(new Set(requests), new Set(expected))
  })
}

for (const hero of ['veil', 'soy', 'rooster'] as const) {
  const duration = 4.5
  test(`${hero} speaks one queued takedown after a ${duration}-second ultimate without new requests`, async (t) => {
    const { voices, audio, started, requests } = fixture(t)
    const local: Unit = { ...me, hero }
    voices.preload(hero)
    await flush()
    const preloaded = requests.slice()
    const expected: string[] = []
    // Exercise both the original clips and the first numbered pair in a rematch.
    for (const take of [0, 1]) {
      if (take) {
        voices.reset()
        voices.preload(hero)
        await flush()
      }
      const start = audio.currentTime
      voices.update(frame(0), local)
      voices.update(frame(1, cast(1, 1), kill(2, 1)), local)
      for (let tick = 1; tick <= duration * 20; tick++) {
        audio.currentTime = start + tick / 20
        voices.update(frame(1 + tick / 20), local)
      }
      expected.push(voiceURLs(hero, 'ultimate')[take])
      assert.deepEqual(started.map((s) => s.buffer), expected)
      started.at(-1)!.onended!()
      await flush()
      expected.push(voiceURLs(hero, 'kill')[take])
      assert.deepEqual(started.map((s) => s.buffer), expected)
      assert.deepEqual(requests, preloaded)
    }
  })
}

test('failed and interrupted loads do not consume an alternate', async (t) => {
  const { voices, started, requests, network } = fixture(t)
  const get = network.get
  network.get = async () => new Response(null, { status: 503 })
  voices.select('frog')
  await flush()
  network.get = get
  voices.select('frog')
  await flush()
  voices.reset()
  voices.select('frog')
  voices.reset()
  await flush()
  voices.select('frog')
  await flush()
  const [first, second] = voiceURLs('frog', 'select')
  assert.deepEqual(requests, [first, first, second, second])
  assert.deepEqual(started.map((s) => s.buffer), [first, second])
})

test('consume late joins, gaps, muted and locked frames without replay, including on rewind', async (t) => {
  const { voices, audio, requests } = fixture(t)
  voices.update(frame(8, cast(1, 8)), me)
  voices.update(frame(8, cast(1, 8)), me)
  voices.update(frame(7, cast(2, 7)), me)
  voices.update(frame(9, cast(3, 8.5)), me)
  voices.update(frame(15, kill(4, 15)), me)
  voices.setEnabled(false)
  voices.update(frame(15.1, cast(5, 15.1)), me)
  voices.setEnabled(true)
  voices.update(frame(15.1, cast(5, 15.1)), me)
  audio.state = 'suspended'
  voices.update(frame(15.2, kill(6, 15.2)), me)
  audio.state = 'running'
  voices.update(frame(15.2, kill(6, 15.2)), me)
  await flush()
  assert.deepEqual(requests, [])
  voices.update(frame(15.2, cast(7, 15.2)), me)
  await flush()
  assert.deepEqual(requests, [voiceURL('frog', 'ultimate')])
})

test('a confirmed local ultimate takes priority over immediate hero kills and allows one quip', async (t) => {
  const { voices, started, requests } = fixture(t)
  voices.update(frame(0), me)
  voices.update(
    frame(
      1,
      cast(-1, 1),
      { ...cast(1, 1), source: enemy.id },
      { ...cast(2, 1), slot: 1 },
      { ...kill(3, 1), source: enemy.id },
      { ...kill(4, 1), target: 99 },
    ),
    me,
  )
  assert.deepEqual(requests, [])
  const accepted = frame(1, cast(5, 1), kill(6, 1))
  voices.update(accepted, me)
  voices.update(accepted, me)
  voices.update(frame(1.1, kill(7, 1.1)), me)
  await flush()
  assert.deepEqual(requests, [voiceURL('frog', 'ultimate')])
  started[0].onended!()
  await flush()
  assert.equal(started[0].output, undefined)
  assert.deepEqual(started.map((s) => s.buffer), [voiceURL('frog', 'ultimate'), voiceURL('frog', 'kill')])
  started[1].onended!()
  voices.update(frame(1.2, cast(5, 1), kill(7, 1.1), cast(8, 1.2), kill(9, 1.2)), me)
  await flush()
  assert.equal(started.length, 2)
  for (let time = 2; time <= 6; time++) voices.update(frame(time), me)
  voices.update(frame(7, kill(10, 7)), me)
  await flush()
  assert.equal(started[2].buffer, voiceURLs('frog', 'kill')[1])
  assert.equal(requests.length, 3)
})

for (const action of ['disable', 'end', 'reset', 'dispose', 'reconnect', 'expire'] as const) {
  test(`${action} prevents a queued kill from speaking after the shout`, async (t) => {
    const { voices, started, audio, requests } = fixture(t)
    voices.update(frame(0), me)
    voices.update(frame(1, cast(1, 1), kill(2, 1)), me)
    await flush()
    const ended = started[0].onended!
    if (action === 'disable') voices.setEnabled(false)
    if (action === 'end') voices.update({ ...frame(1.1), winner: 0 }, me)
    if (action === 'reset') voices.reset()
    if (action === 'dispose') voices.dispose()
    if (action === 'reconnect') voices.update(frame(4, kill(3, 4)), me)
    if (action === 'expire') audio.currentTime += 10
    else assert(started[0].stopped)
    voices.setEnabled(true)
    ended()
    if (action === 'dispose' || action === 'end') voices.update(frame(1.2, kill(3, 1.2)), me)
    await flush()
    assert.equal(started.length, 1)
    assert.deepEqual(requests, [voiceURL('frog', 'ultimate')])
  })
}

test('reset and disable abort unfinished fetches even when the transport ignores cancellation', async (t) => {
  const { voices, started, network, signals, audio } = fixture(t)
  let release!: (response: Response) => void
  network.get = () =>
    new Promise<Response>((resolve) => {
      release = resolve
    })
  let decodes = 0
  audio.decodeAudioData = async () => String(++decodes)
  for (const reset of [true, false]) {
    voices.select('frog')
    if (reset) voices.reset()
    else voices.setEnabled(false)
    assert(signals.at(-1)!.aborted)
    voices.setEnabled(true)
    const late = new Response('late')
    release(late)
    await flush()
    assert.equal(late.bodyUsed, false)
  }
  assert.equal(decodes, 0)
  assert.equal(started.length, 0)
})

test('switching the bus cancels a wedged voice decode without losing selection or take order', async (t) => {
  const { voices, bus, audio, signals, requests, started } = fixture(t)
  const original = audio.decodeAudioData
  audio.decodeAudioData = () => new Promise(() => {})
  voices.select('soy')
  await flush()
  assert.equal(started.length, 0)
  bus.context = { ...audio, decodeAudioData: original } as unknown as AudioContext
  voices.setEnabled(true)
  assert.equal(signals[0].aborted, true)
  voices.select('soy')
  await flush()
  assert.equal(started.length, 1)
  assert.deepEqual(requests, [voiceURL('soy', 'select'), voiceURL('soy', 'select')])
})

test('a selection with a frozen decode releases the next request at its deadline', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { voices, audio, started, signals } = fixture(t)
  const normal = audio.decodeAudioData
  audio.decodeAudioData = () => new Promise(() => {})
  voices.select('soy')
  await flush()
  t.mock.timers.tick(2100)
  assert(signals[0].aborted)
  audio.decodeAudioData = normal
  voices.select('soy')
  await flush()
  assert.equal(started.length, 1)
})
