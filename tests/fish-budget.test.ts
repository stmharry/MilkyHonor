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

test('the last 60 calls roll off individually, even across a ten-minute boundary', () => {
  let now = 10
  const budget = new FishBudget({}, () => now)
  budget.charge('a')
  now += 100
  for (let i = 1; i < 60; i++) budget.charge('b')
  now = tenMinutes + 9
  assert.throws(() => budget.charge('c'), FishBudgetExceeded)
  now++
  budget.charge('c')
  assert.throws(() => budget.charge('d'), FishBudgetExceeded)
  now += 100
  budget.charge('d')
})

test('daily calls and characters expire exactly 24 hours after each attempt', () => {
  let now = 0
  const calls = new FishBudget({}, () => now)
  for (let i = 0; i < 600; i++) {
    calls.charge('x')
    now += 12_000
  }
  now = day - 1
  assert.throws(() => calls.charge('x'), FishBudgetExceeded)
  now++
  calls.charge('x')
  assert.throws(() => calls.charge('x'), FishBudgetExceeded)

  const chars = new FishBudget({}, () => now)
  chars.charge('🐸')
  now++
  chars.charge('x'.repeat(49_999))
  now = day * 2 - 1
  assert.throws(() => chars.charge('a'), FishBudgetExceeded)
  now++
  assert.throws(() => chars.charge('ab'), FishBudgetExceeded)
  chars.charge('a')
  now++
  chars.charge('b')
})

test('zero disables new calls and malformed or unsafe overrides keep the defaults', () => {
  for (const key of ['FISH_DAILY_CALLS', 'FISH_DAILY_CHARS']) {
    const disabled = new FishBudget({ [key]: ' 0 ' })
    assert.throws(() => disabled.charge('a'), FishBudgetExceeded)
  }
  for (const value of ['', ' ', '-1', '1.5', '1e6', '0x10', '50001x', '9007199254740992']) {
    const budget = new FishBudget({ FISH_DAILY_CALLS: value, FISH_DAILY_CHARS: value })
    budget.charge('x'.repeat(50_000))
    assert.throws(() => budget.charge('x'), FishBudgetExceeded)
  }
})

test('charge the exact normalized, directed payload in code points and skip cancelled or refused calls', async () => {
  const spoken = '[warm][conversational] 蓝 A 🐸'
  const budget = new FishBudget({ FISH_DAILY_CHARS: String([...spoken].length) })
  const texts: string[] = []
  const send: typeof fetch = async (_, init) => {
    texts.push(JSON.parse(String(init?.body)).text)
    return response()
  }
  const fish = new FishAudio(config, send, 500, budget)
  const { signal } = new AbortController()
  await assert.rejects(fish.request('en', 'a', AbortSignal.abort()), { name: 'AbortError' })
  await assert.rejects(fish.request('en', '藍A 🐸!', signal), FishBudgetExceeded)
  await fish.request('en', '藍A 🐸', signal)
  await assert.rejects(fish.request('en', 'a', signal), FishBudgetExceeded)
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
