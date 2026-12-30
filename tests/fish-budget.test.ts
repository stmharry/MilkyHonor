import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { FishAudio } from '../server/fish.ts'
import { FishBudget, FishBudgetExceeded } from '../server/fish-budget.ts'
import { SpeechCache } from '../server/tts.ts'

const tenMinutes = 600_000
const day = 86_400_000
const config = { apiKey: 'fixture', model: 's3-pro', latency: 'balanced' } as const
const line = (text: string) => ({ lang: 'en' as const, text })
const audio = Buffer.alloc(3 * 144)
for (let i = 0; i < audio.length; i += 144) audio.set([0xff, 0xf3, 0x64, 0xc4], i)
const response = () => new Response(Uint8Array.from(audio))

function exceeded(reason: FishBudgetExceeded['reason']) {
  return (error: unknown) => error instanceof FishBudgetExceeded && error.reason === reason
}

test('the last 300 calls roll off individually, even across a ten-minute boundary', () => {
  let now = 10
  const budget = new FishBudget({}, () => now)
  budget.charge('a')
  now += 100
  for (let i = 1; i < 300; i++) budget.charge('b')
  now = tenMinutes + 9
  assert.throws(() => budget.charge('c'), exceeded('budget-burst'))
  now++
  budget.charge('c')
  assert.throws(() => budget.charge('d'), exceeded('budget-burst'))
  now += 100
  budget.charge('d')
})

test('the 3,000 daily calls expire exactly 24 hours after each attempt', () => {
  let now = 0
  const calls = new FishBudget({}, () => now)
  for (let i = 0; i < 3_000; i++) {
    calls.charge('x')
    now += 12_000
  }
  now = day - 1
  assert.throws(() => calls.charge('x'), exceeded('budget-daily-calls'))
  now++
  calls.charge('x')
  assert.throws(() => calls.charge('x'), exceeded('budget-daily-calls'))
  now += 12_000
  calls.charge('x')
})

test('the 250,000 daily UTF-8 bytes expire 24 hours after each attempt', () => {
  let now = 0
  const chars = new FishBudget({}, () => now)
  chars.charge('🐸')
  now++
  chars.charge('x'.repeat(249_996))
  now = day - 1
  assert.throws(() => chars.charge('a'), exceeded('budget-daily-chars'))
  now++
  assert.throws(() => chars.charge('abcde'), exceeded('budget-daily-chars'))
  chars.charge('🐸')
  now++
  chars.charge('b')
})

test('a zero limit prevents even the first Fish dispatch', async () => {
  let sends = 0
  const send: typeof fetch = async () => {
    sends++
    return response()
  }
  for (const [key, reason] of [
    ['FISH_BURST_CALLS', 'budget-burst'],
    ['FISH_DAILY_CALLS', 'budget-daily-calls'],
    ['FISH_DAILY_CHARS', 'budget-daily-chars'],
  ] as const) {
    const fish = new FishAudio(config, send, 500, new FishBudget({ [key]: ' 0 ' }))
    await assert.rejects(fish.request('en', 'a', new AbortController().signal), exceeded(reason))
  }
  assert.equal(sends, 0)
})

test('the burst override can lower or raise the ten-minute limit', () => {
  for (const limit of [2, 301]) {
    let now = 0
    const budget = new FishBudget({ FISH_BURST_CALLS: String(limit) }, () => now)
    for (let i = 0; i < limit; i++) budget.charge('x')
    now = tenMinutes - 1
    assert.throws(() => budget.charge('x'), exceeded('budget-burst'))
    now++
    budget.charge('x')
  }
})

test('malformed or unsafe overrides keep all three default limits', () => {
  for (const value of ['', ' ', '-1', '1.5', '1e6', '0x10', '50001x', '9007199254740992']) {
    let now = 0
    const env = { FISH_BURST_CALLS: value, FISH_DAILY_CALLS: value, FISH_DAILY_CHARS: value }
    const calls = new FishBudget(env, () => now)
    for (let window = 0; window < 10; window++) {
      for (let i = 0; i < 300; i++) calls.charge('x')
      if (window === 0) assert.throws(() => calls.charge('x'), exceeded('budget-burst'))
      now += tenMinutes
    }
    assert.throws(() => calls.charge('x'), exceeded('budget-daily-calls'))
    const chars = new FishBudget(env, () => now)
    chars.charge('x'.repeat(250_000))
    assert.throws(() => chars.charge('x'), exceeded('budget-daily-chars'))
  }
})

test('charge the exact normalized, directed payload in UTF-8 bytes, excluding output audio and skipped calls', async () => {
  const spoken = '[warm][conversational] 蓝 A 🐸'
  const budget = new FishBudget({ FISH_DAILY_CHARS: String(Buffer.byteLength(spoken) + 1) })
  const texts: string[] = []
  const send: typeof fetch = async (_, init) => {
    texts.push(JSON.parse(String(init?.body)).text)
    return response()
  }
  const fish = new FishAudio(config, send, 500, budget)
  const { signal } = new AbortController()
  await assert.rejects(fish.request('en', 'a', AbortSignal.abort()), { name: 'AbortError' })
  await assert.rejects(fish.request('en', '藍A 🐸!!', signal), FishBudgetExceeded)
  await fish.request('en', '藍A 🐸', signal)
  budget.charge('a') // The returned audio leaves the last input byte available.
  assert.throws(() => budget.charge('a'), exceeded('budget-daily-chars'))
  assert.deepEqual(texts, [spoken])
})

test('pending, memory and disk hits are free and Fish clips remain available after exhaustion', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'fish-budget-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const budget = new FishBudget({ FISH_DAILY_CALLS: '2' })
  let sends = 0
  const send: typeof fetch = async () => {
    sends++
    return response()
  }
  const fresh = () =>
    new SpeechCache(async () => audio, 500, 10, 1 << 20, new FishAudio(config, send, 500, budget), root)
  const cache = fresh()
  const first = cache.say(line('one'))
  assert.equal(cache.say(line('one')), first)
  const clip = await first
  assert.match(clip.voice, /^fish:/)
  assert.equal(await cache.say(line('one')), clip)
  const restarted = fresh()
  assert.deepEqual(await restarted.say(line('one')), clip)
  assert.match((await restarted.say(line('two'))).voice, /^fish:/)
  assert.match((await restarted.say(line('three'))).voice, /^edge:/)
  assert.equal(await cache.say(line('one')), clip)
  assert.deepEqual(await fresh().say(line('one')), clip)
  assert.equal(sends, 2)
})

test('concurrent providers share the last slot and refusal never starts a cooldown', async () => {
  let now = 0
  const budget = new FishBudget({ FISH_DAILY_CALLS: '1' }, () => now)
  let sends = 0
  const send: typeof fetch = async () => {
    sends++
    return response()
  }
  const a = new FishAudio(config, send, 500, budget)
  const b = new FishAudio(config, send, 500, budget)
  const first = new SpeechCache(async () => audio, 500, 10, 1 << 20, a)
  const second = new SpeechCache(async () => audio, 500, 10, 1 << 20, b)
  const clips = await Promise.all([
    first.say(line('one')),
    second.say(line('two')),
    second.say(line('three')),
  ])
  assert.deepEqual(
    clips.map((clip) => clip.voice.split(':')[0]),
    ['fish', 'edge', 'edge'],
  )
  assert.equal(sends, 1)
  assert.equal(b.ready, true)
  now = day
  assert.match((await second.say(line('two'))).voice, /^fish:/)
  assert.equal(sends, 2)
})

test('failed attempts consume budget, refusals preserve backoff and Edge failure still rejects', async () => {
  const budget = new FishBudget({ FISH_DAILY_CALLS: '1' })
  let attempts = 0
  const send: typeof fetch = async () => {
    attempts++
    throw Error('offline')
  }
  const fish = new FishAudio(config, send, 500, budget)
  const cache = new SpeechCache(
    async (_, text) => {
      if (text === 'three') throw Error('Edge unavailable')
      return audio
    },
    500,
    10,
    1 << 20,
    fish,
  )
  assert.match((await cache.say(line('one'))).voice, /^edge:/)
  assert.match((await cache.say(line('two'))).voice, /^edge:/)
  await assert.rejects(cache.say(line('three')), /Edge unavailable/)
  assert.equal(attempts, 1)
  assert.equal(fish.ready, true)
  fish.unavailable()
  assert.equal(fish.ready, false)
})
