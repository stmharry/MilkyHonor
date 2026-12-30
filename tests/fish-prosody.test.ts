import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import { decode, encode } from '@msgpack/msgpack'
import { FishAudio } from '../server/fish.ts'
import { FishBudget, FishBudgetExceeded } from '../server/fish-budget.ts'
import { FishFeed } from '../server/fish-live.ts'
import { joinClauses, type VoiceClause } from '../src/broadcast/voice-line.ts'

const signal = new AbortController().signal
const beats = [
  { text: '藍A 🐸。', mood: 'tense', cue: 'whisper' },
  { text: '等等！', mood: 'shock', cue: 'gasp' },
  { text: '紅B搶到！', mood: 'hype', cue: 'cheer' },
] as const
const joined = joinClauses('tw', beats)
const spoken = '[focused][whispering] 蓝 A 🐸。 [surprised][gasp] 等等！ [excited][cheering] 红 B 抢到！'

class Socket extends EventEmitter {
  readonly texts: string[] = []
  send(data: Uint8Array) {
    const message = decode(data) as { event: string; text: string }
    if (message.event === 'text') this.texts.push(message.text)
    if (message.event === 'stop') {
      queueMicrotask(() => {
        this.emit('message', encode({ event: 'audio', audio: Buffer.alloc(1920) }), true)
        this.emit('message', encode({ event: 'finish', reason: 'stop' }), true)
      })
    }
  }
  terminate() {}
}

function fixture(budget = new FishBudget({}), model = 's3-pro') {
  const socket = new Socket()
  const http: string[] = []
  const send: typeof fetch = async (_, init) => {
    http.push(JSON.parse(String(init?.body)).text)
    const mp3 = new Uint8Array(3 * 144)
    for (let i = 0; i < mp3.length; i += 144) mp3.set([0xff, 0xf3, 0x64, 0xc4], i)
    return new Response(mp3)
  }
  const fish = new FishAudio(
    { apiKey: 'fixture', model, latency: 'balanced' },
    send,
    500,
    budget,
    () => socket,
  )
  const request = (clauses: readonly VoiceClause[] = beats) =>
    fish.request('tw', joinClauses('tw', clauses), signal, 'hype', 'lead', clauses)
  return { fish, request, http, socket }
}

function exceeded(reason: FishBudgetExceeded['reason']) {
  return (error: unknown) => error instanceof FishBudgetExceeded && error.reason === reason
}

test('HTTP and live share one deterministic inline script without consuming flat rotation', async () => {
  const { fish, request, http, socket } = fixture()
  await fish.request('en', 'One!', signal, 'hype')
  await request()
  const job = fish.stream('tw', joined, signal, 'hype', 'lead', () => {}, beats)
  socket.emit('open')
  await job
  await fish.request('en', 'Two!', signal, 'hype')
  assert.deepEqual(http, ['[excited][cheering] One!', spoken, '[cheering] Two!'])
  assert.deepEqual(socket.texts, [spoken])
})

test('host directions cover setups, punchlines and changes of pace without doubled tags', async () => {
  const { request, http } = fixture()
  await request([
    { text: 'Two hats.', mood: 'analytic' },
    { text: 'One head.', mood: 'dry', cue: 'amused' },
  ])
  await request([
    { text: 'Run!', mood: 'tense', cue: 'urgent' },
    { text: 'Too late.', mood: 'dry', cue: 'deadpan' },
    { text: 'Again.', mood: 'somber', cue: 'sigh' },
  ])
  assert.deepEqual(http, [
    '[measured] Two hats. [deadpan][amused] One head.',
    '[focused][urgent] Run! [deadpan] Too late. [soft][sighing] Again.',
  ])
})

test('legacy structured speech joins clean copy and spends one slot per beat without inline cues', async () => {
  for (const model of ['s1', 's1-mini', 's2-pro']) {
    const { request, fish, http } = fixture(new FishBudget({ FISH_DAILY_CALLS: '5' }), model)
    await request()
    const clauses = [
      { text: 'Wait.', mood: 'calm' },
      { text: 'Go!', mood: 'hype', cue: 'fast' },
    ] as const
    await fish.request('en', 'Wait. Go!', signal, 'calm', 'lead', clauses)
    await assert.rejects(fish.request('en', 'Next', signal), exceeded('budget-daily-calls'))
    assert.deepEqual(http, ['蓝 A 🐸。等等！红 B 抢到！', 'Wait. Go!'])
  }
})

test('raw directions and unknown cues never dispatch or reserve a clause', async () => {
  const { request, http } = fixture(new FishBudget({ FISH_DAILY_CALLS: '3' }))
  for (const invalid of [
    { ...beats[1], text: '［fast］Wait!' },
    { ...beats[1], text: '<voice>Wait!' },
    { ...beats[1], cue: '[urgent]' },
    { ...beats[1], cue: 'constructor' },
  ]) {
    await assert.rejects(request([beats[0], invalid as VoiceClause]), /Invalid speech clauses/)
  }
  await request()
  assert.deepEqual(http, [spoken])
})

test('inline UTF-8 budget includes both separators, tags and normalized copy, all or nothing', async () => {
  const bytes = Buffer.byteLength(spoken)
  const short = new FishBudget({ FISH_DAILY_CHARS: String(bytes - 1) })
  const { request, http } = fixture(short)
  await assert.rejects(request(), exceeded('budget-daily-chars'))
  assert.deepEqual(http, [])
  short.charge('x'.repeat(bytes - 1))

  const exact = new FishBudget({ FISH_DAILY_CHARS: String(bytes) })
  await fixture(exact).request()
  assert.throws(() => exact.charge('x'), exceeded('budget-daily-chars'))
})

test('a live script larger than the burst cap dispatches nothing and leaves every HTTP slot free', async () => {
  const { fish, socket, request } = fixture(new FishBudget({ FISH_BURST_CALLS: '2' }))
  const job = fish.stream('tw', joined, signal, 'hype', 'lead', () => {}, beats)
  socket.emit('open')
  await assert.rejects(job, exceeded('budget-burst'))
  assert.deepEqual(socket.texts, [])
  await request(beats.slice(0, 2))
})

for (const [limit, reason, window] of [
  ['FISH_BURST_CALLS', 'budget-burst', 600_000],
  ['FISH_DAILY_CALLS', 'budget-daily-calls', 86_400_000],
] as const) {
  test(limit + ' reserves every slot atomically and expires only the eligible attempts', async () => {
    let now = 0
    const budget = new FishBudget({ [limit]: '3' }, () => now)
    const { request, http } = fixture(budget)
    budget.charge('first')
    now++
    await assert.rejects(request(), exceeded(reason))
    await request(beats.slice(0, 2))
    assert.throws(() => budget.charge('over'), exceeded(reason))
    now = window
    await assert.rejects(request(beats.slice(0, 2)), exceeded(reason))
    now++
    await request()
    assert.equal(http.length, 2)
  })
}

test('steering charges only dispatched events, drains the paid prefix and skips an over-budget tail', async () => {
  const texts = ['[focused][whispering] 蓝 A 🐸。', '[excited][fast] 双杀！']
  const budget = new FishBudget({ FISH_DAILY_CHARS: String(Buffer.byteLength(texts.join(''))) })
  const { fish, socket } = fixture(budget)
  const cancelled = new FishFeed()
  const abort = new AbortController()
  const pending = fixture(budget).fish.stream(
    'en',
    'Wait.',
    abort.signal,
    'calm',
    'lead',
    () => {},
    undefined,
    { feed: cancelled },
  )
  cancelled.append(beats[1])
  abort.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(cancelled.sent, 0)
  const feed = new FishFeed()
  const job = fish.stream('tw', beats[0].text, signal, 'tense', 'lead', () => {}, undefined, {
    feed,
    cue: 'whisper',
  })
  feed.append({ text: '雙殺！', mood: 'hype', cue: 'fast' })
  feed.append(beats[1])
  socket.emit('open')
  await job
  assert.deepEqual(socket.texts, texts)
  assert.equal(feed.sent, 2)
  assert.throws(() => budget.charge('x'), exceeded('budget-daily-chars'))
})

test('each live event spends a call even if the session is cancelled after dispatch', async () => {
  const budget = new FishBudget({ FISH_DAILY_CALLS: '2' })
  const { fish, socket } = fixture(budget)
  const feed = new FishFeed()
  const abort = new AbortController()
  const job = fish.stream('en', 'Wait.', abort.signal, 'analytic', 'lead', () => abort.abort(), undefined, {
    feed,
  })
  feed.append(beats[1])
  feed.close()
  socket.emit('open')
  await assert.rejects(job, { name: 'AbortError' })
  assert.deepEqual(socket.texts, ['[measured] Wait.', '[surprised][gasp] 等等！'])
  assert.throws(() => budget.charge('x'), exceeded('budget-daily-calls'))
})
