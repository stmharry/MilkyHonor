import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { fishVoice, loadFishConfig } from '../server/env.ts'

const shared = 'a'.repeat(32)
const tw = 'B'.repeat(32)
const cn = '0123456789abcdef'.repeat(2)
const en = '9'.repeat(32)

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'fish-env-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const home = join(root, 'home')
  const cwd = join(root, 'cwd')
  mkdirSync(home)
  mkdirSync(cwd)
  return {
    homeFile: join(home, '.env'),
    localFile: join(cwd, '.env'),
    load: (env: NodeJS.ProcessEnv) => loadFishConfig(env, home, cwd),
  }
}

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
  const expected = { apiKey: 'local#key=1', model: 'local-1.2_test', latency: 'normal', voice: shared }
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
    model: 's1',
    latency: 'balanced',
  })
})

test('missing and unreadable files are optional', (t) => {
  const { homeFile, localFile, load } = fixture(t)
  assert.equal(load({}), undefined)
  mkdirSync(localFile)
  writeFileSync(homeFile, 'FISH_AUDIO_API_KEY=home')
  assert.deepEqual(load({}), { apiKey: 'home', model: 's1', latency: 'balanced' })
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
        model: 's1',
        latency: 'balanced',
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
  assert.equal(config.model, 's1')
  assert.equal(fishVoice(config, 'en'), undefined)
})
