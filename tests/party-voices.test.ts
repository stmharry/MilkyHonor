import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FishAudio } from '../server/fish.ts'
import { SpeechCache, voices, readLine } from '../server/tts.ts'
import { speechDirectory } from '../server/env.ts'
import { castName, spokenName } from '../src/broadcast/names.ts'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'

const root = async (t: TestContext) => {
  const location = await mkdtemp(join(await realpath(tmpdir()), 'party-voices-'))
  t.after(() => rm(location, { recursive: true, force: true }))
  return location
}
const data = (size: number, header: number[]) => {
  const buf = Buffer.alloc(size * 5)
  for (let offset = 0; offset < buf.length; offset += size) buf.set(header, offset)
  return buf
}
const edge = data(144, [0xff, 0xf3, 0x64, 0xc4])
const fish = data(417, [0xff, 0xfb, 0x90, 0])
const audio = () => new Response(Uint8Array.from(fish), { headers: { 'Content-Type': 'audio/mpeg' } })
const line = { lang: 'tw', text: '阿超的奶蛙出手了！', mood: 'hype' } as const
const voice = 'e3'.repeat(16)
const config = { apiKey: 'test', model: 's3-pro', latency: 'normal', voice } as const

test('names strip compatibility markup, bidi text, broken delimiters and excess code points', () => {
  for (const raw of [
    '[whispering]<script>Harry',
    '［shout］（laughing） Harry',
    '{bad}  Harry',
    '<voice>Harry</voice>',
    '  Harry\u200d\u202c',
  ]) {
    assert.equal(spokenName(raw), 'Harry')
  }
  assert.equal(spokenName('李\u0000  小\u202E明'), '李 小 明')
  assert.equal(spokenName('𠮷'.repeat(24)), '𠮷'.repeat(16))
  assert.equal(spokenName('Amy\n    Lee'), 'Amy Lee')
  assert.equal(spokenName('() []{}<>\u200f'), '')
  assert.equal(spokenName('$&$1+周'), '1+周')
  assert.equal(readLine({ ...line, text: '小狗{fast}' }), undefined)
  const u = new Game({ mode: 'duel', players: [] }).world.roster[0]
  u.hero = 'frog'
  u.bot = false
  for (const value of [...heroes.frog.name, '', '[shout]', '🧋']) {
    u.name = value
    assert.equal(castName('en', u, true), heroes.frog.name[1])
  }
  u.name = '[quiet]Sam'
  assert.equal(castName('tw', u), 'Sam')
  assert.equal(castName('tw', u, true), 'Sam的奶蛙')
  assert.equal(castName('en', u, true), 'Sam on Milky Frog')
  u.bot = true
  assert.equal(castName('tw', u, true), '奶蛙')
})

test('raw Fish client calls strip injected directions before adding the host direction', async () => {
  for (const model of ['s1', 's2-pro', 's3-pro']) {
    let body = ''
    const api = new FishAudio({ ...config, model }, async (_path, init) => {
      body = JSON.parse(String(init?.body)).text
      return audio()
    })
    await api.request(
      'tw',
      '[angry](sleepy)［slow］{fast}<voice>Harry (',
      new AbortController().signal,
      'hype',
    )
    assert.equal(body.trim(), (model === 's1' ? '(excited)' : '[excited][shouting]') + ' Harry')
  }
})

test('Fish hits survive a restart, coalesce across TVs, retain public voice and isolate private identities', async (t) => {
  const dir = await root(t)
  let upstream = 0
  const create = (reference = voice) =>
    new SpeechCache(
      async () => {
        throw Error('unexpected Edge')
      },
      200,
      2,
      1 << 20,
      new FishAudio({ ...config, voice: reference }, async () => {
        upstream++
        return audio()
      }),
      dir,
    )
  const a = await create().say(line)
  const filename =
    createHash('sha256')
      .update('tw|fish:s3-pro:' + voice + ':v2|hype|' + line.text)
      .digest('hex') + '.mp3'
  assert.deepEqual(await readdir(dir), [filename])
  const fresh = create()
  const requests = Array.from({ length: 12 }, () => fresh.say(line))
  assert(requests.every((job) => job === requests[0]))
  for (const clip of await Promise.all(requests)) {
    assert.deepEqual(clip, a)
    assert.equal(clip.voice, 'fish:s3-pro:' + voice.slice(0, 8))
  }
  assert.equal(upstream, 1)
  await create().say({ ...line, mood: 'calm' })
  await create().say({ ...line, lang: 'cn' })
  await create(voice.slice(0, 8) + 'a'.repeat(24)).say(line)
  assert.equal(upstream, 4)
  await writeFile(join(dir, filename), fish.subarray(0, fish.length - 1))
  assert.deepEqual(await create().say(line), a)
  assert.equal(upstream, 5)
  await create().say(line)
  assert.equal(upstream, 5)
})

test('new speech settings bypass old S3 disk hits and isolate explicit model overrides', async (t) => {
  const dir = await root(t)
  const stale = createHash('sha256').update('tw|fish:s3-pro:' + voice + '|hype|' + line.text).digest('hex')
  await writeFile(join(dir, stale + '.mp3'), fish)
  const calls: string[] = []
  for (const model of ['s3-pro', 's3-pro', 's2-pro', 's3-pro']) {
    const provider = new FishAudio({ ...config, model }, async () => {
      calls.push(model)
      return audio()
    })
    const cache = new SpeechCache(async () => edge, 500, 2, 1 << 20, provider, dir)
    assert.equal((await cache.say(line)).voice, 'fish:' + model + ':' + voice.slice(0, 8))
  }
  assert.deepEqual(calls, ['s3-pro', 's2-pro'])
})

test('balanced Fish preserves the final byte of a split MP3 through disk replay and rejects a short cache hit', async (t) => {
  const dir = await root(t)
  const bytes = await readFile(new URL('../public/voices/frog/select.mp3', import.meta.url))
  let requests = 0
  const fish = new FishAudio({ ...config, latency: 'balanced' }, async (_, init) => {
    requests++
    assert.equal(JSON.parse(String(init?.body)).latency, 'balanced')
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.subarray(0, -1))
        controller.enqueue(bytes.subarray(-1))
        controller.close()
      },
    })
    return new Response(stream, { headers: { 'Content-Type': 'audio/mpeg' } })
  })
  const restart = () => new SpeechCache(async () => edge, 500, 10, 1 << 20, fish, dir)
  assert.deepEqual((await restart().say(line)).bytes, bytes)
  assert.deepEqual((await restart().say(line)).bytes, bytes)
  assert.equal(requests, 1)
  const [cached] = await readdir(dir)
  await writeFile(join(dir, cached), bytes.subarray(0, -1))
  assert.deepEqual((await restart().say(line)).bytes, bytes)
  assert.equal(requests, 2)
})

test('Edge disk cache restores both Taiwan voices and rejects a non-Edge MP3', async (t) => {
  const dir = await root(t)
  let calls = 0
  const build = () =>
    new SpeechCache(
      async (name, text) => {
        calls++
        if (name === voices.tw && text === line.text) throw Error('No primary')
        return edge
      },
      500,
      2,
      1 << 20,
      undefined,
      dir,
    )
  const a = await build().say(line)
  assert.equal(a.voice, 'zh-TW-HsiaoChenNeural')
  assert.deepEqual(await build().say(line), a)
  assert.equal(calls, 2)
  const [file] = await readdir(dir)
  await writeFile(join(dir, file), fish)
  assert.deepEqual(await build().say(line), a)
  assert.equal(calls, 4)
  const other = { ...line, text: '午安！' }
  const b = await build().say(other)
  assert.equal(b.voice, voices.tw)
  assert.deepEqual(await build().say(other), b)
  assert.equal(calls, 5)
  // A cached Edge fallback must not keep a healthy Fish host off the air.
  const premium = new SpeechCache(
    async () => edge,
    200,
    2,
    1 << 20,
    new FishAudio(config, async () => audio()),
    dir,
  )
  assert.equal((await premium.say(line)).voice, 'fish:s3-pro:' + voice.slice(0, 8))
})
test('a host can override or disable storage, tests and injected providers stay hermetic', async (t) => {
  const home = await root(t)
  const cwd = join(home, 'kit')
  await mkdir(cwd)
  assert.equal(speechDirectory({}, home, cwd), join(home, '.cache', 'milky-honor', 'tts'))
  await writeFile(join(home, '.env'), 'TTS_CACHE_DIR=~/tts')
  assert.equal(speechDirectory({}, home, cwd), join(home, 'tts'))
  await writeFile(join(cwd, '.env'), 'TTS_CACHE_DIR=immediate')
  assert.equal(speechDirectory({}, home, cwd), join(cwd, 'immediate'))
  for (const choice of ['', 'off'])
    assert.equal(speechDirectory({ TTS_CACHE_DIR: choice }, home, cwd), undefined)
  assert.equal(speechDirectory({ TTS_CACHE_DIR: home }, home, cwd), home)
  const cache = new SpeechCache(async () => edge)
  const another = new SpeechCache(async () => edge)
  await cache.say(line)
  await another.say(line)
  assert.deepEqual((await readdir(home)).sort(), ['.env', 'kit'])
})
