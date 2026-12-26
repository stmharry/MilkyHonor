import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createHost } from '../server/http.ts'
import { SpeechCache, readLine, validMp3, voices } from '../server/tts.ts'
import { FishAudio } from '../server/fish.ts'
import { Rotation } from '../src/broadcast/rotation.ts'
import { Reporter } from '../src/broadcast/reporter.ts'
import { moods, plainLine } from '../src/broadcast/voice-line.ts'
import type { Mood, Highlight } from '../src/broadcast/types.ts'
import { Game } from '../src/sim/game.ts'
import type { Lang } from '../src/sim/types.ts'

const sample = { lang: 'en', text: 'One cup for the road!' } as const

test('only an optional named mood may accompany ordinary, untagged speech', () => {
  assert.deepEqual(readLine(sample), { ...sample, mood: 'calm' })
  for (const mood of moods) assert.deepEqual(readLine({ ...sample, mood }), { ...sample, mood })
  for (const mood of [1, null, [], {}, true, 'HYPE', 'shouting', 'toString', '', undefined, 'hype '])
    assert.equal(readLine({ ...sample, mood }), undefined)
  for (const text of [
    '(excited) Tea',
    '[laughing] Tea',
    '[urgent][fast]',
    '＜speak＞Hey',
    'Hi ［warm］',
    '（whispering）Hi',
    '[sp\u200beaker:0]',
    '<prosody>tea</prosody>',
    'x'.repeat(241),
    'ab'.repeat(16),
  ])
    assert.equal(readLine({ ...sample, text }), undefined, text)
  for (const key of [
    'tags',
    'speaker',
    'model',
    'voice',
    'reference_id',
    'prosody',
    'temperature',
    'latency',
    '__proto__',
  ])
    assert.equal(readLine({ ...sample, mood: 'hype', [key]: 'x' }), undefined)
})

function edgeAudio() {
  const audio = Buffer.alloc(144 * 3)
  for (let offset = 0; offset < audio.length; offset += 144) audio.set([0xff, 0xf3, 0x64], offset)
  return audio
}

test('Edge takes each mood through the HTTP boundary and cache, preserving strict MPEG checks', async (t) => {
  const settings: unknown[] = []
  const cache = new SpeechCache(async (voice, text, _signal, opts) => {
    assert.equal(voice, voices.en)
    settings.push(opts)
    return text === 'truncated' ? edgeAudio().subarray(0, 301) : edgeAudio()
  })
  const host = createHost(
    '.',
    () => {
      throw Error()
    },
    new Set(),
    cache,
  )
  t.after(() => host.close())
  host.server.listen(0, '127.0.0.1')
  await once(host.server, 'listening')
  const addr = host.server.address()
  assert(addr && typeof addr !== 'string')
  const post = (body: unknown) =>
    fetch('http://127.0.0.1:' + addr.port + '/tts', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://www.stmharry.io' },
      body: JSON.stringify(body),
    })
  for (const mood of moods) {
    for (const res of await Promise.all([post({ ...sample, mood }), post({ ...sample, mood })])) {
      assert.equal(res.status, 200)
      assert.equal(res.headers.get('x-voice'), voices.en)
      assert(validMp3(Buffer.from(await res.arrayBuffer())))
    }
  }
  assert.equal((await post(sample)).status, 200)
  assert.deepEqual(settings, [
    { rate: '+12%', pitch: '+6Hz' },
    { rate: '+10%', pitch: '+8Hz' },
    { rate: '+9%', pitch: '+3Hz' },
    { rate: '+3%', pitch: '+4Hz' },
    { rate: '-2%', pitch: '+0Hz' },
  ])
  for (const extra of [
    { mood: '[laugh]' },
    { text: '(whispering) Get ready' },
    { mood: 'hype', model: 's3-pro' },
    { mood: 'shock', pitch: '+8Hz' },
  ])
    assert.equal((await post({ ...sample, ...extra })).status, 400)
  assert.equal(settings.length, 5)
  assert.equal((await post({ ...sample, text: 'truncated', mood: 'hype' })).status, 503)
})

test('one voice take per mood and full voice ID, with simultaneous requests coalesced', async () => {
  const takes: { reference_id: string; text: string }[] = []
  const lead = 'a'.repeat(32),
    cohost = 'a'.repeat(31) + 'b'
  const config = {
    apiKey: 'fixture-key',
    model: 's2-pro',
    latency: 'balanced' as const,
    voice: lead,
    cohosts: { shared: [cohost] },
  }
  const clip = Buffer.alloc(417 * 2)
  for (const i of [0, 417]) clip.set([0xff, 0xfb, 0x90, 0], i)
  const fish = new FishAudio(config, async (_url, init) => {
    takes.push(JSON.parse(String(init?.body)))
    return new Response(clip)
  })
  const cache = new SpeechCache(
    async () => {
      throw Error('unexpected fallback')
    },
    500,
    240,
    24 << 20,
    fish,
  )
  const jobs = moods.map((mood) => cache.say({ ...sample, mood }))
  assert.strictEqual(cache.say(sample), jobs.at(-1))
  await Promise.all(jobs)
  for (const mood of moods) await cache.say({ ...sample, mood })
  assert.deepEqual(
    takes.map((t) => t.reference_id),
    [lead, lead, lead, cohost, cohost],
  )
  assert.deepEqual(
    takes.map((t) => t.text.split(' ')[0]),
    [
      '[excited][shouting]',
      '[surprised][gasping]',
      '[intense][urgent]',
      '[laughing][amused]',
      '[warm][conversational]',
    ],
  )
  config.cohosts.shared = [lead]
  await cache.say(sample)
  assert.equal(takes.length, 6)
  assert.match(takes.at(-1)!.text, /^\[warm\]/)
})

test('seeded shuffle uses every entry and never repeats across bag boundaries', () => {
  const pool = ['a', 'b', 'c', 'd', 'e']
  const run = (seed: number) => {
    const rotation = new Rotation(seed)
    return Array.from({ length: 80 }, () => rotation.pick(pool))
  }
  const lines = run(4567)
  for (let i = 1; i < lines.length; i++) assert.notEqual(lines[i], lines[i - 1])
  for (let i = 0; i < lines.length; i += pool.length)
    assert.deepEqual(lines.slice(i, i + pool.length).sort(), pool)
  assert.deepEqual(run(4567), lines)
  assert.notDeepEqual(run(4568), lines)
})

function highlights(lang: Lang, seed: number, changes: Partial<Highlight>[], mirror = false) {
  const f = new Game({ mode: 'duel', players: [] }).world
  const [a, b] = f.roster
  assert.ok(a.bot && b.bot)
  a.hero = 'frog'
  b.hero = mirror ? 'frog' : 'mouse'
  a.name = b.name = 'untrusted [tag] (fake)'
  const events = changes.map((fields, i): Highlight => ({
    id: i + 1,
    type: 'kill',
    time: i + 1,
    team: 0,
    source: a.id,
    target: b.id,
    x: 0,
    z: 0,
    ...fields,
  }))
  f.time = events.length
  return new Reporter(lang, undefined, seed).update(f, { gold: [], events })
}

for (const lang of ['tw', 'cn', 'en'] as const) {
  test(lang + ' spoken scripts rotate, keep mirrored teams clear and reflect real match stakes', () => {
    const cases: [Partial<Highlight>, Mood][] = [
      [{ first: true }, 'shock'],
      [{ solo: true }, 'playful'],
      [{ shutdown: 4 }, 'shock'],
      [{ ambush: true }, 'shock'],
      [{ ace: true }, 'hype'],
      ...[2, 3, 4, 5].map((multi): [Partial<Highlight>, Mood] => [{ multi }, 'hype']),
      [{ type: 'objective', tag: 'overlord', steal: true }, 'hype'],
      [{ type: 'objective', tag: 'tyrant' }, 'tense'],
      [{ type: 'tower', tag: 'tower' }, 'tense'],
      [{ type: 'effect', tag: 'lead', swing: 539 }, 'calm'],
      [{ type: 'effect', tag: 'lead', swing: 1102, comeback: true }, 'hype'],
      [{ type: 'end' }, 'hype'],
    ]
    const all = highlights(
      lang,
      1250,
      cases.map(([change]) => change),
      true,
    )
    assert.deepEqual(
      all.map((c) => c.mood),
      ['calm', ...cases.map(([, m]) => m)],
    )
    assert.doesNotMatch(JSON.stringify(all), /untrusted|\[tag\]|undefined/)
    for (const line of all) {
      assert(line.spoken)
      assert.equal(plainLine(line.spoken), line.spoken)
    }
    for (const line of all.slice(1, 10)) {
      assert.match(line.spoken!, /藍方奶蛙|蓝方奶蛙|Blue Milky Frog/)
      assert.match(line.spoken!, /紅方奶蛙|红方奶蛙|Red Milky Frog/)
    }
    const run = (seed: number) =>
      highlights(
        lang,
        seed,
        Array.from({ length: 60 }, () => ({ solo: true })),
      )
        .slice(1)
        .map((c) => c.spoken!)
    const takes = run(1234)
    assert.deepEqual(takes, run(1234))
    assert.notDeepEqual(takes, run(1235))
    assert(new Set(takes).size >= 35)
    for (const [i, line] of takes.entries()) {
      assert.notEqual(line, takes[i - 1])
      assert.doesNotMatch(line, /^(藍方|蓝方|Blue|紅方|红方|Red)[，, ]/)
      assert.equal(plainLine(line), line)
    }
  })
}

test('shutdown and contested jungle last hits are recorded before state is cleared', () => {
  const game = new Game({ mode: 'classic', players: [] })
  const f = game.world
  const blue = f.roster.find((u) => u.team === 0)!,
    red = f.roster.find((u) => u.team === 1)!
  red.state.streak = 4
  game.down(red, blue)
  assert.equal(f.events.at(-1)?.shutdown, 4)
  assert.equal(red.state.streak, undefined)
  const other = f.roster.find((u) => u.team === 1 && u !== red)!
  const camps = f.units.filter((u) => u.kind === 'red' || u.kind === 'blue')
  for (const [idx, camp] of camps.slice(0, 2).entries()) {
    camp.hp = camp.stats.hp
    if (!idx) game.combat.damage(other, camp, camp.hp * 0.75, { type: 'true' })
    game.combat.damage(blue, camp, 1e5, { type: 'true' })
    const event = f.events.find((e) => e.type === 'objective' && e.target === camp.id)
    assert(event)
    assert.equal(event.steal, idx === 0)
  }
  assert(camps.length >= 2)
})
