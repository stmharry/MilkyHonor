import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { defaultFishCohost, defaultFishVoice, fishBudgetSettings, fishVoice, loadFishConfig } from '../server/env.ts'
import { moods } from '../src/broadcast/voice-line.ts'

const shared = 'a'.repeat(32)
const tw = 'B'.repeat(32)
const cn = '0123456789abcdef'.repeat(2)
const en = '9'.repeat(32)
const automatic = { shared: [defaultFishCohost] }

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'fish-env-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const home = join(root, 'home')
  const cwd = join(root, 'cwd')
  mkdirSync(home)
  mkdirSync(cwd)
  return {
    budget: (env: NodeJS.ProcessEnv) => fishBudgetSettings(env, home, cwd),
    homeFile: join(home, '.env'),
    localFile: join(cwd, '.env'),
    load: (env: NodeJS.ProcessEnv) => loadFishConfig(env, home, cwd),
  }
}

test('spending limits resolve per key from environment, working directory, then home', (t) => {
  const { homeFile, localFile, budget } = fixture(t)
  writeFileSync(homeFile, 'FISH_BURST_CALLS=9\nFISH_DAILY_CALLS=90\nFISH_DAILY_CHARS=900')
  assert.deepEqual(budget({}), { FISH_BURST_CALLS: '9', FISH_DAILY_CALLS: '90', FISH_DAILY_CHARS: '900' })
  writeFileSync(localFile, 'FISH_BURST_CALLS=3\nFISH_DAILY_CALLS=30')
  const local = { FISH_BURST_CALLS: '3', FISH_DAILY_CALLS: '30', FISH_DAILY_CHARS: '900' }
  assert.deepEqual(budget({}), local)
  assert.deepEqual(budget({ FISH_BURST_CALLS: '0' }), { ...local, FISH_BURST_CALLS: '0' })
  assert.deepEqual(budget({ FISH_DAILY_CHARS: '0' }), { ...local, FISH_DAILY_CHARS: '0' })
})

test('Fish settings resolve per key from environment, working directory, then home', (t) => {
  const { homeFile, localFile, load } = fixture(t)
  writeFileSync(homeFile, `FISH_AUDIO_API_KEY=home\nFISH_AUDIO_MODEL=home\nFISH_AUDIO_VOICE=${shared}`)
  writeFileSync(
    localFile,
    [
      '  # FISH_AUDIO_API_KEY=ignored',
      '',
      'FISH_AUDIO_API_KEY = "local#key=1" # comment',
      "FISH_AUDIO_MODEL='local-1.2_test'",
      'FISH_AUDIO_LATENCY=normal # comment',
    ].join('\r\n'),
  )
  const expected = {
    apiKey: 'local#key=1',
    model: 'local-1.2_test',
    latency: 'normal',
    voice: shared,
    cohosts: automatic,
  }
  assert.deepEqual(load({}), expected)
  const env = Object.freeze({
    FISH_AUDIO_API_KEY: 'process',
    FISH_AUDIO_LATENCY: 'balanced',
    get UNRELATED(): string {
      throw Error('Unexpected environment access')
    },
  })
  assert.deepEqual(load(env), { ...expected, apiKey: 'process', latency: 'balanced' })
})

test('empty entries mask lower sources, including an explicit provider opt-out', (t) => {
  const { homeFile, localFile, load } = fixture(t)
  writeFileSync(homeFile, `FISH_AUDIO_API_KEY=home\nFISH_AUDIO_VOICE=${shared}\nFISH_AUDIO_MODEL=home`)
  assert.equal(load({ FISH_AUDIO_API_KEY: '' }), undefined)
  assert.equal(load({ FISH_AUDIO_API_KEY: '   ' }), undefined)
  writeFileSync(localFile, 'FISH_AUDIO_API_KEY=\nFISH_AUDIO_MODEL=""\nFISH_AUDIO_LATENCY=normal')
  assert.equal(load({}), undefined)
  assert.deepEqual(load({ FISH_AUDIO_API_KEY: 'test', FISH_AUDIO_VOICE: '', FISH_AUDIO_LATENCY: '' }), {
    apiKey: 'test',
    model: 's3-pro',
    latency: 'balanced',
    cohosts: automatic,
  })
})

test('missing and unreadable files are optional', (t) => {
  const { homeFile, localFile, load } = fixture(t)
  assert.equal(load({}), undefined)
  mkdirSync(localFile)
  writeFileSync(homeFile, 'FISH_AUDIO_API_KEY=home')
  assert.deepEqual(load({}), {
    apiKey: 'home',
    model: 's3-pro',
    latency: 'balanced',
    voice: defaultFishVoice,
    cohosts: automatic,
  })
})

test('only Fish settings are used and unsafe header values are rejected', (t) => {
  const { localFile, load } = fixture(t)
  writeFileSync(localFile, 'API_KEY=other\nFISH_AUDIO_URL=other\nFISH_AUDIO_VOICE_FR=' + shared)
  assert.equal(load({}), undefined)
  for (const invalid of ['test\r\nX-Test: injected', 'test\0value', 'test\u202evalue']) {
    assert.equal(load({ FISH_AUDIO_API_KEY: invalid }), undefined)
    assert.deepEqual(
      load({ FISH_AUDIO_API_KEY: 'test', FISH_AUDIO_MODEL: invalid, FISH_AUDIO_LATENCY: 'fast' }),
      {
        apiKey: 'test',
        model: 's3-pro',
        latency: 'balanced',
        voice: defaultFishVoice,
        cohosts: automatic,
      },
    )
  }
})

test('valid language voices override the shared voice, then fall back to no voice', (t) => {
  const { homeFile, load } = fixture(t)
  writeFileSync(homeFile, `FISH_AUDIO_API_KEY=test\nFISH_AUDIO_VOICE=${shared}\nFISH_AUDIO_VOICE_TW=${tw}`)
  const config = load({ FISH_AUDIO_VOICE_CN: cn, FISH_AUDIO_VOICE_EN: en })!
  assert.deepEqual(config.voices, { tw, cn, en })
  assert.equal(fishVoice(config, 'tw'), tw)
  assert.equal(fishVoice(config, 'cn'), cn)
  assert.equal(fishVoice(config, 'en'), en)
  const fallback = load({
    FISH_AUDIO_VOICE_TW: '',
    FISH_AUDIO_VOICE_CN: cn.slice(1),
    FISH_AUDIO_VOICE_EN: en + '0',
  })!
  assert.equal(fallback.voices, undefined)
  assert.equal(fishVoice(fallback, 'tw'), shared)
  const none = load({ FISH_AUDIO_VOICE: 'g'.repeat(32) })!
  assert.equal(fishVoice(none, 'cn'), undefined)
})

test('accidentally assigning the credential as a public label or reference cannot echo it', (t) => {
  const { load } = fixture(t)
  const key = 'abc01234'.repeat(4)
  const config = load({
    FISH_AUDIO_API_KEY: key,
    FISH_AUDIO_MODEL: key,
    FISH_AUDIO_VOICE: key,
    FISH_AUDIO_VOICE_EN: key,
  })!
  assert.equal(config.model, 's3-pro')
  assert.equal(fishVoice(config, 'en'), undefined)
  assert.equal(load({ FISH_AUDIO_API_KEY: 's3-pro' }), undefined)
  assert.equal(load({ FISH_AUDIO_API_KEY: defaultFishVoice.toUpperCase() })!.voice, undefined)
  assert.equal(load({ FISH_AUDIO_API_KEY: defaultFishVoice.slice(4, 20) })!.voice, undefined)
  assert.equal(load({ FISH_AUDIO_API_KEY: defaultFishCohost.toUpperCase() })!.cohosts, undefined)
})

test('a key alone selects the shared Fish lead and analyst in all languages', (t) => {
  const { load } = fixture(t)
  const config = load({ FISH_AUDIO_API_KEY: 'test' })!
  assert.equal(config.voice, defaultFishVoice)
  assert.equal(config.model, 's3-pro')
  assert.deepEqual(config.cohosts, automatic)
  for (const lang of ['tw', 'cn', 'en'] as const) {
    assert.equal(fishVoice(config, lang), defaultFishVoice)
    assert.equal(fishVoice(config, lang, 'cohost'), defaultFishCohost)
  }
})

test('shared opt-outs suppress the preset and lower sources without clearing language choices', (t) => {
  const { homeFile, localFile, load } = fixture(t)
  writeFileSync(homeFile, `FISH_AUDIO_API_KEY=test\nFISH_AUDIO_VOICE=${shared}\nFISH_AUDIO_VOICE_EN=${en}`)
  writeFileSync(localFile, 'FISH_AUDIO_VOICE=off')
  assert.equal(load({})!.voice, undefined)
  writeFileSync(localFile, `FISH_AUDIO_VOICE=${tw}`)
  assert.equal(load({})!.voice, tw)
  for (const value of ['', '   ', ' OFF ']) {
    const config = load({ FISH_AUDIO_VOICE: value })!
    assert.equal(config.voice, undefined)
    assert.equal(fishVoice(config, 'tw'), undefined)
    assert.equal(fishVoice(config, 'en'), en)
    assert.equal(fishVoice(config, 'tw', 'cohost'), defaultFishCohost)
  }
})

test('language opt-outs mask only the automatic lead, even when the same ID is chosen explicitly', (t) => {
  const { homeFile, localFile, load } = fixture(t)
  writeFileSync(homeFile, `FISH_AUDIO_API_KEY=test\nFISH_AUDIO_VOICE_TW=${tw}\nFISH_AUDIO_VOICE_EN=${en}`)
  writeFileSync(localFile, `FISH_AUDIO_VOICE_TW=\nFISH_AUDIO_VOICE_EN=${cn},${tw}`)
  const local = load({})!
  assert.equal(fishVoice(local, 'tw'), undefined)
  assert.equal(fishVoice(local, 'cn'), defaultFishVoice)
  assert.equal(fishVoice(local, 'en'), cn)
  assert.equal(fishVoice(local, 'en', 'cohost'), tw)
  for (const value of ['', '  ', ' Off ']) {
    const config = load({ FISH_AUDIO_VOICE_EN: value })!
    assert.equal(fishVoice(config, 'en'), undefined)
    assert.equal(fishVoice(config, 'en', 'cohost'), defaultFishCohost)
    assert.equal(fishVoice(config, 'cn'), defaultFishVoice)
    const explicit = load({ FISH_AUDIO_VOICE: defaultFishVoice, FISH_AUDIO_VOICE_EN: value })!
    assert.equal(fishVoice(explicit, 'en'), defaultFishVoice)
  }
})

test('the automatic analyst leaves configured leads in place for every mood', (t) => {
  const { load } = fixture(t)
  const config = load({
    FISH_AUDIO_API_KEY: 'test',
    FISH_AUDIO_MODEL: 's1',
    FISH_AUDIO_VOICE: shared,
    FISH_AUDIO_VOICE_EN: en,
  })!
  assert.deepEqual(config, {
    apiKey: 'test',
    model: 's1',
    latency: 'balanced',
    voice: shared,
    voices: { en },
    cohosts: automatic,
  })
  for (const mood of moods) {
    assert.equal(fishVoice(config, 'tw', mood), shared)
    assert.equal(fishVoice(config, 'en', mood), en)
  }
})

test('a cohost or voice list in any one language disables automatic choices everywhere', (t) => {
  const { load } = fixture(t)
  for (const settings of [{ FISH_AUDIO_COHOST_EN: en }, { FISH_AUDIO_VOICE_EN: `${tw},${en}` }]) {
    const config = load({ FISH_AUDIO_API_KEY: 'test', FISH_AUDIO_VOICE: shared, ...settings })!
    assert.deepEqual(config.cohosts, { en: [en] })
    assert.equal(fishVoice(config, 'en', 'cohost'), en)
    assert.equal(fishVoice(config, 'tw', 'cohost'), shared)
  }
})

test('empty and off cohost settings mask lower sources and opt out of automatic selection', (t) => {
  const { homeFile, localFile, load } = fixture(t)
  writeFileSync(homeFile, `FISH_AUDIO_API_KEY=test\nFISH_AUDIO_COHOST=${tw}`)
  writeFileSync(localFile, 'FISH_AUDIO_COHOST=')
  assert.equal(load({})!.cohosts, undefined)
  assert.deepEqual(load({ FISH_AUDIO_COHOST: en })!.cohosts, { shared: [en] })
  writeFileSync(localFile, `FISH_AUDIO_COHOST=${cn}`)
  for (const value of ['', ' OFF ']) assert.equal(load({ FISH_AUDIO_COHOST: value })!.cohosts, undefined)
  writeFileSync(homeFile, `FISH_AUDIO_API_KEY=test\nFISH_AUDIO_COHOST_EN=${tw}`)
  writeFileSync(localFile, 'FISH_AUDIO_COHOST_EN=off')
  const config = load({ FISH_AUDIO_VOICE: shared })!
  assert.equal(fishVoice(config, 'en', 'cohost'), shared)
  assert.equal(fishVoice(config, 'tw', 'cohost'), defaultFishCohost)
})

test('only an explicit choice may reuse the lead as analyst, regardless of ID case', (t) => {
  const { load } = fixture(t)
  const env = { FISH_AUDIO_API_KEY: 'test', FISH_AUDIO_VOICE: defaultFishCohost.toUpperCase() }
  assert.equal(load(env)!.cohosts, undefined)
  assert.deepEqual(load({ ...env, FISH_AUDIO_COHOST: defaultFishCohost })!.cohosts, automatic)
  const local = load({ ...env, FISH_AUDIO_VOICE: shared, FISH_AUDIO_VOICE_CN: env.FISH_AUDIO_VOICE })!
  assert.deepEqual(local.cohosts, { ...automatic, cn: [] })
  assert.equal(fishVoice(local, 'cn', 'cohost'), env.FISH_AUDIO_VOICE)
  assert.equal(fishVoice(local, 'tw', 'cohost'), defaultFishCohost)
})

test('language cohosts and list extras precede shared cohosts and list extras', (t) => {
  const { load } = fixture(t)
  const env = {
    FISH_AUDIO_API_KEY: 'test',
    FISH_AUDIO_VOICE: ` ${shared}, ${en} `,
    FISH_AUDIO_COHOST: cn,
    FISH_AUDIO_VOICE_TW: `${tw}, ${cn}`,
    FISH_AUDIO_COHOST_TW: shared,
    FISH_AUDIO_VOICE_CN: `${cn},${tw}`,
    FISH_AUDIO_VOICE_EN: en,
  }
  const config = load(env)!
  assert.equal(config.voice, shared)
  assert.deepEqual(config.voices, { tw, cn, en })
  for (const mood of moods) {
    assert.equal(fishVoice(config, 'tw', mood), tw)
    assert.equal(fishVoice(config, 'cn', mood), cn)
    assert.equal(fishVoice(config, 'en', mood), en)
  }
  assert.equal(fishVoice(config, 'tw', 'cohost'), shared)
  assert.equal(fishVoice(config, 'cn', 'cohost'), tw)
  assert.equal(fishVoice(config, 'en', 'cohost'), cn)
  const fallback = load({ ...env, FISH_AUDIO_COHOST: '', FISH_AUDIO_VOICE_EN: '' })!
  assert.equal(fishVoice(fallback, 'en', 'tense'), shared)
  assert.equal(fishVoice(fallback, 'en', 'cohost'), en)
})

test('voice lists and cohosts resolve per setting, including empty overrides', (t) => {
  const { homeFile, localFile, load } = fixture(t)
  writeFileSync(
    homeFile,
    [
      'FISH_AUDIO_API_KEY=test',
      `FISH_AUDIO_VOICE=${shared},${en}`,
      `FISH_AUDIO_COHOST_CN=${tw}`,
      `FISH_AUDIO_COHOST_EN=${cn}`,
      `FISH_AUDIO_COHOST=${tw}`,
    ].join('\n'),
  )
  writeFileSync(
    localFile,
    [
      `FISH_AUDIO_VOICE=${tw},${cn}`,
      `FISH_AUDIO_COHOST_CN=${en}`,
      'FISH_AUDIO_COHOST_EN=',
      'FISH_AUDIO_COHOST=',
    ].join('\n'),
  )
  const local = load({})!
  assert.equal(fishVoice(local, 'en', 'hype'), tw)
  assert.equal(fishVoice(local, 'en', 'cohost'), cn)
  assert.equal(fishVoice(local, 'cn', 'cohost'), en)
  const processConfig = load({
    FISH_AUDIO_VOICE: `${en},${shared}`,
    FISH_AUDIO_COHOST_CN: ' ',
    FISH_AUDIO_COHOST_EN: tw,
  })!
  assert.equal(fishVoice(processConfig, 'cn', 'shock'), en)
  assert.equal(fishVoice(processConfig, 'cn', 'cohost'), shared)
  assert.equal(fishVoice(processConfig, 'en', 'cohost'), tw)
  const cohostOnly = load({ FISH_AUDIO_VOICE: '' })!
  assert.equal(fishVoice(cohostOnly, 'cn', 'shock'), undefined)
  assert.equal(fishVoice(cohostOnly, 'cn', 'cohost'), en)
  assert.equal(fishVoice(cohostOnly, 'tw', 'cohost'), undefined)
})

test('additional cohosts vary by text and stay stable across lookups and reloads', (t) => {
  const { load } = fixture(t)
  const env = {
    FISH_AUDIO_API_KEY: 'test',
    FISH_AUDIO_VOICE: `${shared},${tw},${cn},${en}`,
    FISH_AUDIO_COHOST_EN: `${tw},${cn}`,
  }
  const config = load(env)!
  const reloaded = load(env)!
  assert.equal(fishVoice(config, 'tw', 'cohost'), tw)
  const lines = Array.from({ length: 20 }, (_, i) => `精彩！ ${i}`)
  for (const lang of ['tw', 'en'] as const) {
    const selected = lines.map((text) => fishVoice(config, lang, 'cohost', text))
    assert.deepEqual(new Set(selected), new Set(lang === 'tw' ? [tw, cn, en] : [tw, cn]))
    for (const [i, text] of lines.entries()) {
      assert.equal(fishVoice(config, lang, 'hype', text), shared)
      assert.equal(fishVoice(reloaded, lang, 'cohost', text), selected[i])
    }
  }
})

test('invalid tokens and credentials never enter lead or cohost lists or the model', (t) => {
  const { load } = fixture(t)
  const key = 'abc01234'.repeat(4)
  const invalid = ['', 'wrong', key, key.toUpperCase(), en.slice(1), tw + '0', en + '\r\nX-Test: 1'].join(',')
  const config = load({
    FISH_AUDIO_API_KEY: key,
    FISH_AUDIO_MODEL: 'prefix-' + key,
    FISH_AUDIO_VOICE: `${invalid},${shared},${invalid},${cn}`,
    FISH_AUDIO_COHOST: invalid,
    FISH_AUDIO_VOICE_EN: `${en},${invalid}`,
    FISH_AUDIO_COHOST_EN: `${invalid}, ${tw},${invalid}`,
    FISH_AUDIO_COHOST_FR: en,
  })!
  assert.deepEqual(config, {
    apiKey: key,
    model: 's3-pro',
    latency: 'balanced',
    voice: shared,
    voices: { en },
    cohosts: { shared: [cn], en: [tw] },
  })
})
