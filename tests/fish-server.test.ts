import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test, type TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { createHost } from '../server/http.ts'
import { CommentarySpeech } from '../src/broadcast/speech.ts'
import { moods } from '../src/broadcast/voice-line.ts'
import { FishAudio as Provider } from '../server/fish.ts'
import { FishBudget } from '../server/fish-budget.ts'
import { SpeechCache, cohosts, voices, validMp3 } from '../server/tts.ts'
import {
  defaultFishCohost,
  defaultFishVoice,
  fishVoice,
  loadFishConfig,
  voiceLabel,
  type FishConfig,
} from '../server/env.ts'

// Direction fixtures exercise hundreds of synthetic calls across models.
// Give each fake transport a fresh quota without changing production defaults.
class FishAudio extends Provider {
  constructor(config: FishConfig, send: typeof fetch, timeout?: number) {
    super(config, send, timeout, new FishBudget({}))
  }
}

function gate<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

const secret = 'synthetic-test-key'
const shared = 'a'.repeat(32)
const english = 'b'.repeat(32)
const config: FishConfig = {
  apiKey: secret,
  model: 's1',
  latency: 'balanced',
  voice: shared,
  voices: { en: english },
}
const tw = { lang: 'tw', text: '藍方奶蛙拿下一血！這杯算外帶！' } as const
const en = { lang: 'en', text: 'A clean catch.' } as const
const clip = (size: number, header: number[]) => {
  const data = Buffer.alloc(size * 3)
  for (let i = 0; i < data.length; i += size) data.set(header, i)
  return data
}
const fishData = clip(417, [0xff, 0xfb, 0x90, 0])
const edgeData = clip(144, [0xff, 0xf3, 0x64, 0xc4])
const response = (data = fishData) =>
  new Response(new Uint8Array(data), { headers: { 'Content-Type': 'audio/mpeg' } })
const server = async (t: TestContext, speech: SpeechCache) => {
  const host = createHost(
    '.',
    () => {
      throw Error('unused')
    },
    new Set(),
    speech,
  )
  t.after(() => host.close())
  host.server.listen(0, '127.0.0.1')
  await once(host.server, 'listening')
  const a = host.server.address()
  assert(a && typeof a !== 'string')
  const url = 'http://127.0.0.1:' + a.port
  const post = (body: unknown) =>
    fetch(url + '/tts', {
      method: 'POST',
      headers: { origin: 'https://www.stmharry.io', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  return { post, socket: url.replace('http:', 'ws:') + '/ws' }
}

test('Fish uses a fixed HTTPS destination, bearer header, model header and optional per-language reference', async () => {
  const sent: { url: string; init: RequestInit }[] = []
  const send: typeof fetch = async (url, init) => {
    sent.push({ url: String(url), init: init! })
    await delay(2)
    return response()
  }
  let edge = 0
  const fish = new FishAudio(config, send)
  const cache = new SpeechCache(
    async () => {
      edge++
      return edgeData
    },
    500,
    240,
    24 << 20,
    fish,
  )
  const jobs = Array.from({ length: 5 }, () => cache.say(tw))
  assert(jobs.every((p) => p === jobs[0]))
  const [first] = await Promise.all(jobs)
  assert.equal(first.voice, fish.label('tw'))
  assert(first.bytes.equals(fishData) && !validMp3(first.bytes))
  assert.strictEqual(await cache.say(tw), first)
  assert.equal(sent.length, 1)
  assert.equal((await cache.say({ ...tw, lang: 'cn' })).voice, fish.label('tw'))
  assert.equal((await cache.say(en)).voice, fish.label('en'))
  const bare = new FishAudio({ apiKey: secret, model: 's1-mini', latency: 'normal' }, send)
  const plain = new SpeechCache(async () => edgeData, 500, 240, 24 << 20, bare)
  assert.equal((await plain.say(en)).voice, bare.label('en'))
  assert.equal(sent.length, 4)
  assert.equal(edge, 0)
  for (const [i, { url, init }] of sent.entries()) {
    const headers = new Headers(init.headers)
    assert.equal(url, 'https://api.fish.audio/v1/tts')
    assert.equal(init.method, 'POST')
    assert.equal(init.redirect, 'error')
    assert.equal(headers.get('model'), i === 3 ? 's1-mini' : 's1')
    assert.equal(headers.get('content-type'), 'application/json')
    assert(headers.get('authorization') === 'Bearer ' + secret)
    assert.deepEqual(JSON.parse(String(init.body)), {
      text: (i === 1 ? '(warm) ' : '(relaxed) ') + (i < 2 ? '蓝方奶蛙拿下一血！这杯算外带！' : en.text),
      format: 'mp3',
      latency: i === 3 ? 'normal' : 'balanced',
      temperature: 0.74,
      top_p: 0.85,
      prosody: { speed: 0.95, volume: 0 },
      ...(i === 3 ? {} : { reference_id: i === 2 ? english : shared }),
    })
  }
  assert(!JSON.stringify(cache).includes(secret))
})

const tuning = {
  hype: [0.82, 0.88, 1.12],
  shock: [0.82, 0.88, 1.08],
  tense: [0.78, 0.86, 1.04],
  playful: [0.83, 0.88, 1],
  calm: [0.74, 0.85, 0.95],
  analytic: [0.72, 0.85, 0.96],
  dry: [0.76, 0.86, 0.96],
  somber: [0.7, 0.84, 0.92],
}
test('Fish alone receives clean mixed-script spacing, simplified glyphs and Taiwanese vocabulary', async () => {
  const requests: string[] = []
  const fish = new FishAudio({ ...config, model: 's3-pro' }, async (_, init) => {
    assert.equal(new Headers(init?.headers).get('model'), 's3-pro')
    requests.push(JSON.parse(String(init?.body)).text)
    return response()
  })
  const display = 'Harry擊倒豆奶！3殺，5v5單中，奶雞雙擊奶貓。藥師體力剩25HP！'
  const line = Object.freeze({ lang: 'tw' as const, text: display, mood: 'hype' as const })
  const cache = new SpeechCache(async () => edgeData, 500, 20, 1 << 20, fish)
  await cache.say(line)
  assert.equal(line.text, display)
  assert.equal(requests[0], '[excited][cheering] Harry 击倒豆奶！3 杀，5v5 单中，奶鸡双击奶猫。药师体力剩 25HP！')
  const fixtures = [
    ['  網路   OK！ 滑鼠、軟體、影片、螢幕和計程車。 ', '网路 OK！ 滑鼠、软体、影片、萤幕和计程车。'],
    ['藍A2紅b1藍，KDA 3/2/9。', '蓝 A2 红 b1 蓝，KDA 3/2/9。'],
    ['Café擊中𠮷3次。', 'Café 击中𠮷 3 次。'],
    ['ヒロA撃、B나。', 'ヒロ A 撃、B 나。'],
    ['Play 5v5 on LAN!', 'Play 5v5 on LAN!'],
  ]
  for (const [source, spoken] of fixtures) {
    await fish.request('en', source, new AbortController().signal)
    assert.equal(requests.at(-1)!.replace(/^(?:\[[a-z]+\])+ /, ''), spoken)
  }
  let audible = ''
  const offline = new FishAudio({ ...config, model: 's3-pro' }, async () => new Response(null, { status: 503 }))
  const fallback = new SpeechCache(async (_, text) => {
    audible = text
    return edgeData
  }, 500, 20, 1 << 20, offline)
  await fallback.say(line)
  assert.equal(audible, display)
})
const s1Tags = {
  hype: ['(excited)', '(cheering)'],
  shock: ['(surprised)', '(excited)'],
  tense: ['(focused)', '(suspenseful)'],
  playful: ['(amused)', '(playful)'],
  calm: ['(relaxed)', '(warm)'],
  analytic: ['(thoughtful)', '(measured)'],
  dry: ['(deadpan)', '(amused)'],
  somber: ['(soft)', '(reflective)'],
}
const bracketTags = {
  hype: ['[excited][cheering]', '[cheering]', '[excited]'],
  shock: ['[surprised][excited]', '[excited]', '[surprised][cheering]'],
  tense: ['[focused][suspenseful]', '[focused][urgent]', '[focused]'],
  playful: ['[amused][warm]', '[playful][amused]', '[playful]'],
  calm: ['[warm][conversational]', '[warm][relaxed]', '[conversational]'],
  analytic: ['[measured][thoughtful]', '[calm][thoughtful]', '[measured][conversational]'],
  dry: ['[deadpan][amused]', '[deadpan][relaxed]', '[dry][amused]'],
  somber: ['[soft][reflective]', '[sighing][reflective]', '[soft][empathetic]'],
}

for (const [model, tags] of [
  ['s1', s1Tags],
  ['s1-mini', s1Tags],
  ['S1', s1Tags],
  ['s2-pro', bracketTags],
  ['s3-pro', bracketTags],
  ['s10', bracketTags],
] as const) {
  test(model + ' rotates directions independently per mood only on Fish requests', async () => {
    const sent: RequestInit[] = []
    const fish = new FishAudio({ ...config, model }, async (_url, init) => {
      sent.push(init!)
      return response()
    })
    const { signal } = new AbortController()
    await assert.rejects(fish.request('en', en.text, AbortSignal.abort()), { name: 'AbortError' })
    assert.equal(sent.length, 0)
    for (let round = 0; round < 4; round++) {
      for (const mood of moods) {
        assert.equal(fish.identity('en', mood, en.text), 'fish:' + model + ':' + english)
        const clip = await fish.request('en', en.text, signal, mood)
        assert.equal(clip.voice, fish.label('en'))
        assert(clip.bytes.equals(fishData))
        const init = sent.shift()!
        assert.equal(new Headers(init.headers).get('model'), model)
        const [temperature, top_p, speed] = tuning[mood]
        const directions = tags[mood]
        assert.deepEqual(JSON.parse(String(init.body)), {
          text: directions[round % directions.length] + ' ' + en.text,
          reference_id: english,
          format: 'mp3',
          latency: 'balanced',
          temperature,
          top_p,
          prosody: { speed, volume: 0 },
        })
      }
    }
    assert.equal(sent.length, 0)
    assert(!JSON.stringify(fish).includes(secret))
    assert(!JSON.stringify(fish).includes(english))
  })
}

test('Fish sends the presets privately and respects language masks and lead collisions', async () => {
  // A regular file cannot contain a .env file.
  const opts = loadFishConfig(
    {
      FISH_AUDIO_API_KEY: secret,
      FISH_AUDIO_VOICE_CN: defaultFishCohost.toUpperCase(),
      FISH_AUDIO_VOICE_EN: 'off',
      FISH_AUDIO_COHOST_EN: '',
    },
    import.meta.filename,
    import.meta.filename,
  )!
  const refs: (string | undefined)[] = []
  const fish = new FishAudio(opts, async (_, init) => {
    refs.push(JSON.parse(String(init?.body)).reference_id)
    return response()
  })
  const cache = new SpeechCache(async () => edgeData, 500, 20, 1 << 20, fish)
  const lead = await cache.say(tw)
  const analyst = await cache.say({ ...tw, speaker: 'cohost' })
  assert.equal(lead.voice, voiceLabel('fish:s3-pro:' + defaultFishVoice))
  assert.equal(analyst.voice, voiceLabel('fish:s3-pro:' + defaultFishCohost))
  assert.notEqual(analyst.voice, lead.voice)
  assert.equal(analyst.voice, fish.label('tw', 'calm', tw.text, 'cohost'))
  assert.equal((await cache.say(en)).voice, voiceLabel('fish:s3-pro:'))
  for (const lang of ['cn', 'en'] as const) {
    const clip = await cache.say({ ...tw, lang, speaker: 'cohost' })
    assert.equal(clip.voice, voiceLabel(cohosts[lang]))
  }
  assert.deepEqual(refs, [defaultFishVoice, defaultFishCohost, undefined])
})

test('an explicit cohost matching the automatic lead shares its opaque voice label regardless of case', () => {
  const opts = loadFishConfig(
    { FISH_AUDIO_API_KEY: secret, FISH_AUDIO_COHOST: defaultFishVoice.toUpperCase() },
    import.meta.filename,
    import.meta.filename,
  )!
  const fish = new FishAudio(opts, async () => response())
  assert(fish.hasCohost('tw'))
  assert.equal(fish.label('tw', 'analytic', tw.text, 'cohost'), fish.label('tw'))
})

test('Fish selects the same full voice ID for cache lookup and dispatch before tagging the line', async () => {
  const cohosts = ['c'.repeat(32), 'c'.repeat(31) + 'd']
  const opts = { ...config, cohosts: { en: cohosts } }
  const refs: string[] = []
  const fish = new FishAudio(opts, async (_url, init) => {
    refs.push(JSON.parse(String(init!.body)).reference_id)
    return response()
  })
  const { signal } = new AbortController()
  const labels = new Set<string>()
  for (const speaker of ['lead', 'cohost'] as const) {
    for (const mood of moods) {
      for (const text of ['Call A', 'Call B']) {
        const ref = fishVoice(opts, 'en', speaker, text)!
        assert.equal(fish.identity('en', mood, text, speaker), 'fish:s1:' + ref)
        const clip = await fish.request('en', text, signal, mood, speaker)
        assert.equal(refs.at(-1), ref)
        assert.equal(clip.voice, fish.label('en', mood, text, speaker))
        labels.add(clip.voice)
      }
    }
  }
  assert.equal(labels.size, 3)
  assert.deepEqual(new Set(refs), new Set([english, ...cohosts]))
})

test('POST /tts returns only the safe provider label and MPEG bytes to the requesting site, ignoring client credentials', async (t) => {
  let calls = 0
  const fish = new FishAudio(config, async () => {
    calls++
    return response()
  })
  const { post } = await server(t, new SpeechCache(async () => edgeData, 100, 240, 24 << 20, fish))
  assert.equal((await post({ ...tw, reference_id: 'f'.repeat(32) })).status, 400)
  assert.equal(calls, 0)
  const res = await post(tw)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('x-voice'), fish.label('tw'))
  assert.equal(res.headers.get('access-control-expose-headers'), 'X-Voice')
  assert.equal(res.headers.get('content-type'), 'audio/mpeg')
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert(!JSON.stringify([...res.headers]).includes(secret))
  assert(!JSON.stringify([...res.headers]).includes(shared))
  assert(Buffer.from(await res.arrayBuffer()).equals(fishData))
  assert.equal((await post(tw)).status, 200)
  assert.equal(calls, 1)
})

test('POST /tts routes the named speaker independently of mood and defaults old clients to lead', async (t) => {
  const refs: string[] = []
  const cohost = shared.slice(0, 31) + 'b'
  const fish = new FishAudio({ ...config, model: 's3-pro', cohosts: { tw: [cohost] } }, async (_, init) => {
    refs.push(JSON.parse(String(init?.body)).reference_id)
    return response()
  })
  const { post } = await server(t, new SpeechCache(async () => edgeData, 100, 240, 24 << 20, fish))
  for (const speaker of ['guest', 'LEAD', '', 0, true, null, ['lead'], {}, '__proto__'])
    assert.equal((await post({ ...tw, speaker })).status, 400)
  assert.equal((await post({ ...tw, mood: 'dry', speaker: 'cohost', voice: cohost })).status, 400)
  assert.equal((await post({ ...tw, mood: 'dry', speaker: 'cohost', text: '[warm] Hi' })).status, 400)
  assert.equal(refs.length, 0)

  async function label(fields: object) {
    const res = await post({ ...tw, ...fields })
    assert.equal(res.status, 200)
    const token = res.headers.get('x-voice')!
    assert.match(token, /^fish:[0-9a-f]{24}$/)
    assert(!token.includes(shared.slice(0, 8)))
    assert(Buffer.from(await res.arrayBuffer()).equals(fishData))
    return token
  }
  const lead = await label({})
  assert.equal(await label({ mood: 'calm', speaker: 'lead' }), lead)
  assert.equal(await label({ mood: 'dry' }), lead)
  const other = await label({ speaker: 'cohost' })
  assert.notEqual(other, lead)
  assert.equal(await label({ speaker: 'cohost', mood: 'hype' }), other)
  assert.deepEqual(refs, [shared, shared, cohost, cohost])
})

for (const status of [401, 402, 403])
  test(
    'Fish ' + status + ' backs off across languages, preserves good clips and retries after five minutes',
    async (t) => {
      let now = 10,
        tries = 0
      t.mock.method(performance, 'now', () => now)
      const fish = new FishAudio(config, async () => {
        if (++tries === 2) return new Response('quota ' + secret, { status })
        return response()
      })
      const edge: string[] = []
      const cache = new SpeechCache(
        async (voice) => {
          edge.push(voice)
          return edgeData
        },
        1000,
        240,
        24 << 20,
        fish,
      )
      const good = await cache.say(tw)
      const [one, two] = await Promise.all([cache.say(en), cache.say(en)])
      assert.strictEqual(one, two)
      assert.equal(one.voice, voiceLabel(voices.en))
      assert.equal(tries, 2)
      assert.strictEqual(await cache.say(tw), good)
      now += 299999
      assert.strictEqual(await cache.say(en), one)
      assert.equal((await cache.say({ lang: 'cn', text: '下一局' })).voice, voiceLabel(voices.cn))
      assert.deepEqual(edge, [voices.en, voices.cn])
      assert.equal(tries, 2)
      now += 2
      assert.equal((await cache.say(en)).voice, fish.label('en'))
      assert.equal(tries, 3)
    },
  )

test('transient 500 and 429 fall through, consecutive errors pause Fish briefly, then retry', async (t) => {
  let now = 20,
    tries = 0
  t.mock.method(performance, 'now', () => now)
  const fish = new FishAudio(config, async () => {
    if (++tries <= 2) return new Response('', { status: tries === 1 ? 500 : 429 })
    return response()
  })
  const cache = new SpeechCache(async () => edgeData, 1000, 240, 24 << 20, fish)
  assert.equal((await cache.say(en)).voice, voiceLabel(voices.en))
  assert.equal((await cache.say(tw)).voice, voiceLabel(voices.tw))
  assert.equal((await cache.say({ ...tw, text: '再來一場' })).voice, voiceLabel(voices.tw))
  assert.equal(tries, 2)
  now += 10001
  assert.equal((await cache.say(tw)).voice, fish.label('tw'))
  assert.equal(tries, 3)
})

test('a stalled Fish request is aborted; all TVs share the entire request including the Edge fallback', async () => {
  let tries = 0,
    edge = 0,
    aborted = false
  const fish = new FishAudio(
    config,
    async (_url, init) => {
      tries++
      return new Promise<Response>(() => init!.signal!.addEventListener('abort', () => (aborted = true)))
    },
    20,
  )
  const began = gate<void>()
  const finish = gate<Buffer>()
  const cache = new SpeechCache(
    async () => {
      edge++
      began.resolve()
      return finish.promise
    },
    1000,
    240,
    24 << 20,
    fish,
  )
  const a = cache.say(en)
  await began.promise
  const b = cache.say(en)
  assert.strictEqual(a, b)
  finish.resolve(edgeData)
  assert.equal((await b).voice, voiceLabel(voices.en))
  assert(aborted && tries === 1 && edge === 1)
})

test('Fish rejects truncated, mislabeled, oversized and redirected responses and retains strict Edge validation', async () => {
  const cases = [
    () => response(fishData.subarray(0, -1)),
    () => response(Buffer.alloc(300)),
    () => new Response('error body ' + secret, { headers: { 'Content-Type': 'text/html' } }),
    () => new Response(new Uint8Array(fishData), { headers: { 'Content-Type': 'text/html' } }),
    () => new Response(new Uint8Array(fishData), { headers: { 'Content-Length': '524289' } }),
    () => new Response(new Uint8Array(fishData), { headers: { 'Content-Length': '2048' } }),
    () => new Response(null, { status: 302, headers: { Location: 'https://example.invalid/' } }),
    () => response(Buffer.alloc(524289)),
  ]
  for (const invalid of cases) {
    const cache = new SpeechCache(
      async () => edgeData,
      100,
      240,
      24 << 20,
      new FishAudio(config, async () => invalid()),
    )
    const result = await cache.say(en)
    assert.equal(result.voice, voiceLabel(voices.en))
    assert.equal(result.bytes, edgeData)
  }
  const strict = new SpeechCache(
    async () => fishData,
    100,
    240,
    24 << 20,
    new FishAudio(config, async () => response(Buffer.alloc(5))),
  )
  await assert.rejects(strict.say(en), /Incomplete/)
})

test('streamed audio over the cap is cancelled immediately, even with no length header', async () => {
  let cancelled = false
  const fish = new FishAudio(
    config,
    async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(524288))
            controller.enqueue(new Uint8Array(1))
          },
          cancel() {
            cancelled = true
          },
        }),
        { headers: { 'Content-Type': 'audio/mpeg' } },
      ),
  )
  const cache = new SpeechCache(async () => edgeData, 350, 240, 24 << 20, fish)
  assert.equal((await cache.say(en)).voice, voiceLabel(voices.en))
  assert(cancelled)
})

test('Fish network errors and both Taiwanese Edge failures give the browser an empty 503 and no upstream details', async (t) => {
  const fish = new FishAudio(config, async () => {
    throw Error('credential: ' + secret)
  })
  const attempted: string[] = []
  const { post } = await server(
    t,
    new SpeechCache(
      async (voice) => {
        attempted.push(voice)
        throw Error('upstream unavailable ' + secret)
      },
      300,
      240,
      24 << 20,
      fish,
    ),
  )
  const r = await post(tw)
  assert.deepEqual(attempted, [voices.tw, 'zh-TW-HsiaoChenNeural'])
  assert.equal(r.status, 503)
  assert(!r.headers.has('x-voice'))
  assert(!JSON.stringify([...r.headers]).includes(secret))
  assert.equal(await r.text(), '')
})

test('LRU accounts for Fish bytes, never confuses a shared prefix and bounds simultaneous requests', async () => {
  let count = 0
  const opts = { ...config }
  const fish = new FishAudio(opts, async () => {
    count++
    return response()
  })
  const cache = new SpeechCache(async () => edgeData, 500, 240, fishData.length * 2, fish)
  const a = await cache.say(tw)
  const b = await cache.say(en)
  assert.strictEqual(a, await cache.say(tw))
  opts.voice = 'a'.repeat(31) + 'b'
  const c = await cache.say(tw)
  assert.notEqual(a.voice, c.voice)
  assert.notStrictEqual(c, a)
  assert.notStrictEqual(await cache.say(en), b)
  assert.equal(count, 4)
  const requests = Array.from({ length: 6 }, (_, i) => cache.say({ ...tw, text: 'test ' + i }))
  await assert.rejects(cache.say({ ...tw, text: 'overflow' }), /Busy/)
  await Promise.all(requests)
  assert.equal(count, 10)
})

test('a response stalled after headers is cancelled before the Mandarin alternate fallback', async () => {
  let cancelled = false
  const seen: string[] = []
  const fish = new FishAudio(
    config,
    async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(fishData))
          },
          cancel() {
            cancelled = true
          },
        }),
      ),
    18,
  )
  const cache = new SpeechCache(
    async (voice) => {
      seen.push(voice)
      if (voice === voices.tw) throw Error('regional outage')
      return edgeData
    },
    500,
    240,
    24 << 20,
    fish,
  )
  assert.equal((await cache.say(tw)).voice, voiceLabel('zh-TW-HsiaoChenNeural'))
  assert.deepEqual(seen, [voices.tw, 'zh-TW-HsiaoChenNeural'])
  assert(cancelled)
})

test(
  'a real failed /tts POST goes from Fish to Edge to one Web Speech call',
  { timeout: 2500 },
  async (t) => {
    const seen: string[] = []
    const fish = new FishAudio(config, async () => {
      seen.push('fish')
      return new Response('no quota', { status: 402 })
    })
    const { socket } = await server(
      t,
      new SpeechCache(
        async (voice) => {
          seen.push(voice)
          throw Error('no connection')
        },
        500,
        240,
        24 << 20,
        fish,
      ),
    )
    const finished = gate<SpeechSynthesisUtterance>()
    const browser = {
      navigator: { onLine: true },
      AudioContext: class {
        state = 'running'
        resume = async () => {}
        close = async () => {}
        createBuffer = () => ({})
        createBufferSource = () => ({ start() {}, connect() {}, disconnect() {} })
      },
      SpeechSynthesisUtterance: class {
        constructor(public text: string) {}
      },
      speechSynthesis: {
        speak(line: SpeechSynthesisUtterance) {
          seen.push('system')
          finished.resolve(line)
        },
        cancel() {},
      },
    }
    Object.defineProperty(globalThis, 'window', { value: browser, configurable: true })
    const voice = new CommentarySpeech('en', socket)
    t.after(() => {
      voice.setVoice(false)
      Reflect.deleteProperty(globalThis, 'window')
    })
    voice.setVoice(true)
    voice.speak(
      { id: 1, time: 0, team: 0, title: 'First blood', body: 'The tea is still warm.', priority: 3 },
      3,
    )
    const utterance = await finished.promise
    assert.equal(voice.mode, 'system')
    assert.equal(utterance.lang, 'en-US')
    assert.match(utterance.text, /First blood/)
    assert.deepEqual(seen, ['fish', voices.en, 'system'])
  },
)

test('a brush approach gets its own whispered delivery without consuming the next fight direction', async () => {
  const takes: { text: string; prosody: { speed: number } }[] = []
  const fish = new FishAudio({ ...config, model: 's2-pro' }, async (_url, init) => {
    takes.push(JSON.parse(String(init?.body)))
    return response()
  })
  for (const line of [
    '草叢有埋伏！',
    '草丛里有人。',
    'A sneaky play from the brush.',
    '[whispering]Time to charge!',
  ]) {
    await fish.request('tw', line, new AbortController().signal, 'tense')
  }
  assert.equal(takes.length, 4)
  for (const take of takes.slice(0, 3)) {
    assert.match(take.text, /^\[whispering\]\[suspenseful\] /)
    assert.equal(take.prosody.speed, 1.04)
  }
  assert.match(takes[3].text, /^\[focused\]\[suspenseful\] Time to charge!/)
})
