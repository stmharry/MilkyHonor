import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { voiceLabel } from '../server/env.ts'
import { FishAudio } from '../server/fish.ts'
import { FishBudget } from '../server/fish-budget.ts'
import { SpeechCache, voices } from '../server/tts.ts'

const config = {
  apiKey: 'fixture-secret',
  model: 's3-pro',
  latency: 'balanced',
  voice: 'a'.repeat(32),
} as const
const line = { lang: 'en', text: 'Private play by play.' } as const
function frames(size: number, header: number[]) {
  const bytes = Buffer.alloc(3 * size)
  for (let i = 0; i < bytes.length; i += size) bytes.set(header, i)
  return bytes
}
const edge = frames(144, [0xff, 0xf3, 0x64, 0xc4])
const fish = frames(417, [0xff, 0xfb, 0x90, 0])
const success = () => new Response(new Uint8Array(fish), { headers: { 'Content-Type': 'audio/mpeg' } })
const failure = (status: number) =>
  new Response('private response body', {
    status,
    statusText: 'private status text',
    headers: { 'Content-Type': 'audio/mpeg', 'X-Private': 'private header' },
  })
const cache = (provider?: FishAudio) => new SpeechCache(async () => edge, 500, 10, 1 << 20, provider)
async function expectEdge(speech: SpeechCache, text: string = line.text) {
  const clip = await speech.say({ ...line, text })
  assert.deepEqual(clip, { voice: voiceLabel(voices.en), bytes: edge })
  return clip
}

function diagnostics(t: TestContext) {
  const clock = { now: 10 }
  t.mock.method(performance, 'now', () => clock.now)
  const warn = t.mock.method(console, 'warn', () => {})
  // Compare every argument so even a second argument containing private data fails.
  const expectWarnings = (...reasons: string[]) =>
    assert.deepEqual(
      warn.mock.calls.map((call) => call.arguments),
      reasons.map((reason) => ['[tts] Fish -> Edge: ' + reason]),
    )
  return { clock, expectWarnings }
}

test('auth warnings share a rolling 30 s window across caches and statuses, independent of quota', async (t) => {
  const { clock, expectWarnings } = diagnostics(t)
  const refused = async (status: number) => {
    const provider = new FishAudio(config, async () => failure(status), 500, new FishBudget({}))
    await expectEdge(cache(provider))
    assert.equal(provider.ready, false)
  }
  await refused(401)
  await refused(402)
  clock.now += 29_999
  await refused(403)
  expectWarnings('auth HTTP 401', 'quota HTTP 402')
  clock.now++
  await refused(403)
  expectWarnings('auth HTTP 401', 'quota HTTP 402', 'auth HTTP 403')
})

test('Edge without Fish, successful Fish requests and cache hits stay quiet', async (t) => {
  const { expectWarnings } = diagnostics(t)
  await expectEdge(cache())
  const provider = new FishAudio(config, async () => success(), 500, new FishBudget({}))
  const speech = cache(provider)
  const good = await speech.say(line)
  assert.deepEqual(good.bytes, fish)
  assert.equal(await speech.say(line), good)
  expectWarnings()
})

test('transport and MPEG failures retain transient backoff and recovery stays quiet', async (t) => {
  const { clock, expectWarnings } = diagnostics(t)
  let attempts = 0
  const send: typeof fetch = async () => {
    if (++attempts === 1) throw Error('private transport error ' + config.apiKey)
    if (attempts === 2) return failure(200)
    if (attempts === 3) return success()
    return failure(503)
  }
  const provider = new FishAudio(config, send, 500, new FishBudget({}))
  const speech = cache(provider)
  await expectEdge(speech)
  assert.equal(provider.ready, true)
  const fallback = await expectEdge(speech, 'Another play.')
  assert.equal(provider.ready, false)
  assert.equal(await speech.say({ ...line, text: 'Another play.' }), fallback)
  await expectEdge(speech, 'During cooldown.')
  assert.equal(attempts, 2)
  clock.now += 30_000
  assert.deepEqual((await speech.say(line)).bytes, fish)
  expectWarnings('upstream', 'invalid-mp3')
  await expectEdge(speech, 'New play.')
  assert.equal(provider.ready, true)
  expectWarnings('upstream', 'invalid-mp3', 'upstream HTTP 503')
})

test('the Fish deadline aborts a stalled transport and reports a timeout before Edge playback', async (t) => {
  const { expectWarnings } = diagnostics(t)
  let aborted = false
  const send: typeof fetch = async (_, init) => {
    const signal = init!.signal!
    return new Promise<Response>((_, reject) => {
      signal.addEventListener('abort', () => {
        aborted = true
        reject(signal.reason)
      })
    })
  }
  await expectEdge(cache(new FishAudio(config, send, 20, new FishBudget({}))))
  assert(aborted)
  expectWarnings('timeout')
})

test('each Fish budget limit warns once without dispatch or cooldown', async (t) => {
  const { expectWarnings } = diagnostics(t)
  const send = t.mock.fn(async () => success())
  for (const budget of [
    new FishBudget({ FISH_BURST_CALLS: '0' }),
    new FishBudget({ FISH_DAILY_CALLS: '0' }),
    new FishBudget({ FISH_DAILY_CHARS: '0' }),
  ]) {
    const provider = new FishAudio(config, send, 500, budget)
    const speech = cache(provider)
    await expectEdge(speech)
    await expectEdge(speech, 'Another play.')
    assert.equal(provider.ready, true)
  }
  assert.equal(send.mock.callCount(), 0)
  expectWarnings('budget-burst', 'budget-daily-calls', 'budget-daily-chars')
})

test('a two-caster opening and all 33 follow-ups stay on Fish with the default limits', async (t) => {
  const { clock, expectWarnings } = diagnostics(t)
  const send = t.mock.fn(async () => success())
  const provider = new FishAudio(
    { ...config, cohosts: { shared: ['b'.repeat(32)] } },
    send,
    500,
    new FishBudget({}),
  )
  const speech = cache(provider)
  // Replay the observed cadence without retaining any real commentary.
  for (let i = 0; i < 93; i++) {
    clock.now = i < 60 ? (i * 160_000) / 59 : 190_000 + ((i - 60) * 389_000) / 32
    const speaker = i % 2 ? 'cohost' : 'lead'
    const clip = await speech.say({ lang: 'en', speaker, text: 'Play ' + i })
    assert.equal(clip.voice, provider.label('en', 'calm', 'Play ' + i, speaker))
  }
  assert.equal(send.mock.callCount(), 93)
  expectWarnings()
})
