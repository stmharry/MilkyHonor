import assert from 'node:assert/strict'
import { mkdtemp, readdir, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { FishAudio } from '../server/fish.ts'
import { SpeechCache, readLine } from '../server/tts.ts'
import { isSpeaker, moods } from '../src/broadcast/voice-line.ts'

const line = { lang: 'en', text: 'A clean catch.' } as const
const audio = Buffer.alloc(144 * 3)
for (let i = 0; i < audio.length; i += 144) audio.set([0xff, 0xf3, 0x64, 0xc4], i)

test('only explicit booth roles and named moods can accompany a plain line', () => {
  for (const speaker of ['lead', 'cohost']) {
    assert(isSpeaker(speaker))
    for (const mood of moods) {
      const input: typeof line & { mood: typeof mood; speaker: typeof speaker } = { ...line, mood, speaker }
      assert.deepEqual(readLine(input), input)
    }
  }
  for (const speaker of [null, undefined, 'lead ', 'calm', 'constructor', 1, ['cohost']]) {
    assert(!isSpeaker(speaker))
    assert.equal(readLine({ ...line, speaker }), undefined)
  }
  assert.deepEqual(readLine({ ...line, speaker: 'cohost' }), { ...line, speaker: 'cohost', mood: 'calm' })
})

test('Fish shares the resolved label but isolates both roles in flight, in memory and on disk', async (t) => {
  const dir = await mkdtemp(join(await realpath(tmpdir()), 'booth-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const voice = 'abc1'.repeat(8)
  const config = { apiKey: 'fixture', model: 's3-pro', latency: 'balanced', voice } as const
  let calls = 0
  const create = (shared: boolean) => {
    const cohosts = shared ? { en: [voice.toUpperCase()] } : { shared: [voice] }
    const fish = new FishAudio({ ...config, cohosts }, async (_, init) => {
      assert.equal(JSON.parse(String(init?.body)).reference_id.toLowerCase(), voice)
      const bytes = Uint8Array.from(audio)
      bytes[10] = ++calls
      return new Response(bytes)
    })
    return new SpeechCache(async () => assert.fail('unexpected Edge request'), 500, 10, 1 << 20, fish, dir)
  }
  const cache = create(false)
  const other = { ...line, speaker: 'cohost' } as const
  const lead = cache.say(line)
  assert.strictEqual(lead, cache.say({ ...line, speaker: 'lead', mood: 'calm' }))
  const cohost = cache.say(other)
  assert.notStrictEqual(lead, cohost)
  assert.strictEqual(cohost, cache.say(other))
  const [a, b] = await Promise.all([lead, cohost])
  assert.match(a.voice, /^fish:[0-9a-f]{24}$/)
  assert.equal(a.voice, b.voice)
  assert.notDeepEqual(a.bytes, b.bytes)
  assert.strictEqual(await cache.say(line), a)
  assert.strictEqual(await cache.say(other), b)
  assert.equal((await readdir(dir)).length, 2)
  const restarted = create(true)
  assert.deepEqual(await restarted.say(other), b)
  assert.deepEqual(await restarted.say(line), a)
  assert.equal(calls, 2)
})

test('Edge uses the locale pair after Fish fails and varies pitch only on new takes', async () => {
  const settings: unknown[] = []
  const fish = new FishAudio(
    { apiKey: 'fixture', model: 's3-pro', latency: 'normal' },
    async () => new Response(null, { status: 403 }),
  )
  const cache = new SpeechCache(
    async (voice, _, _signal, options) => {
      settings.push([voice, options.rate, options.pitch])
      return audio
    },
    500,
    20,
    1 << 20,
    fish,
  )
  const labels = new Set<string>()
  for (const lang of ['tw', 'cn', 'en'] as const) {
    for (const speaker of ['cohost', 'lead'] as const) {
      const input = { ...line, speaker, lang, mood: 'analytic' } as const
      const clip = await cache.say(input)
      assert.strictEqual(await cache.say(input), clip)
      assert.match(clip.voice, /^edge:[0-9a-f]{24}$/)
      labels.add(clip.voice)
    }
  }
  assert.equal(labels.size, 6)
  assert.deepEqual(settings, [
    ['zh-TW-HsiaoChenNeural', '-4%', '-1Hz'],
    ['zh-TW-YunJheNeural', '-4%', '+0Hz'],
    ['zh-CN-XiaoxiaoNeural', '-4%', '-1Hz'],
    ['zh-CN-YunjianNeural', '-4%', '+0Hz'],
    ['en-US-JennyNeural', '-4%', '-1Hz'],
    ['en-US-GuyNeural', '-4%', '+0Hz'],
  ])
})

test('Edge reserves the fastest delivery for shock and hype without changing identity', async () => {
  const rates = new Map<string, string | number | undefined>()
  const cache = new SpeechCache(async (_, text, _signal, options) => {
    rates.set(text, options.rate)
    return audio
  })
  const labels = new Set<string>()
  for (const mood of moods) labels.add((await cache.say({ ...line, text: mood, mood })).voice)
  assert.equal(labels.size, 1)
  assert.deepEqual(Object.fromEntries(rates), {
    calm: '-5%',
    analytic: '-4%',
    dry: '-4%',
    somber: '-8%',
    tense: '+4%',
    playful: '+0%',
    shock: '+8%',
    hype: '+12%',
  })
})

test('Taiwan cohost fallback shares the actual lead label and leaves lead routing intact', async () => {
  const seen: string[] = []
  const cache = new SpeechCache(async (voice) => {
    seen.push(voice)
    if (voice === 'zh-TW-HsiaoChenNeural') throw Error('unavailable')
    return audio
  })
  const tw = { ...line, lang: 'tw' } as const
  const cohost = await cache.say({ ...tw, speaker: 'cohost' })
  const lead = await cache.say(tw)
  assert.equal(cohost.voice, lead.voice)
  assert.notStrictEqual(cohost, lead)
  assert.deepEqual(seen, ['zh-TW-HsiaoChenNeural', 'zh-TW-YunJheNeural', 'zh-TW-YunJheNeural'])
})

test('a host with only an anchor gets a separate neural analyst in all three languages', async () => {
  const fish = new FishAudio(
    { apiKey: 'fixture', model: 's3-pro', latency: 'balanced', voice: 'abcd'.repeat(8) },
    async () => new Response(Uint8Array.from(audio)),
  )
  const choices: string[] = []
  const cache = new SpeechCache(
    async (voice) => {
      choices.push(voice)
      return audio
    },
    500,
    10,
    1 << 20,
    fish,
  )
  for (const lang of ['tw', 'cn', 'en'] as const) {
    const anchor = await cache.say({ ...line, lang })
    const analyst = await cache.say({ ...line, lang, speaker: 'cohost' })
    assert.match(anchor.voice, /^fish:/)
    assert.match(analyst.voice, /^edge:/)
    assert.strictEqual(await cache.say({ ...line, lang, speaker: 'cohost' }), analyst)
  }
  assert.deepEqual(choices, ['zh-TW-HsiaoChenNeural', 'zh-CN-XiaoxiaoNeural', 'en-US-JennyNeural'])
})
