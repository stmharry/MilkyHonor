import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import type { StickerWheel } from '../src/sim/stickers.ts'

const key = 'milky-honor.preferences.1'
const defaults = ['smug', 'grin', 'shook', 'gg']
const custom: StickerWheel = ['huh', 'sly', 'cheers', 'sweat']
const load = (id: string): Promise<typeof import('../src/prefs.ts')> =>
  import(`../src/prefs.ts?stickers-${id}`)

function storage(t: TestContext) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const data = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (name: string) => data.get(name) ?? null,
      setItem: (name: string, value: string) => data.set(name, value),
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  return data
}

test('new and legacy preferences start with the default wheel and automatic emotes enabled', async (t) => {
  const data = storage(t)
  const fresh = await load('fresh')
  assert.deepEqual(fresh.prefs.stickerWheel, defaults)
  assert.equal(fresh.prefs.autoEmote, true)
  fresh.prefs.stickerWheel[0] = 'sly'
  data.set(key, JSON.stringify({ lang: 'en', muted: true }))
  const legacy = await load('legacy')
  assert.deepEqual(legacy.prefs.stickerWheel, defaults)
  assert.equal(legacy.prefs.autoEmote, true)
  legacy.savePrefs()
  const stored = JSON.parse(data.get(key)!)
  assert.deepEqual(stored.stickerWheel, defaults)
  assert.equal(stored.autoEmote, true)
  assert.equal(stored.lang, 'en')
  assert.equal(stored.muted, true)
})

test('wheel order survives disabling and re-enabling automatic emotes', async (t) => {
  storage(t)
  let current = await load('initial')
  current.prefs.stickerWheel = [...custom]
  for (const enabled of [false, true]) {
    current.prefs.autoEmote = enabled
    current.savePrefs()
    current = await load(String(enabled))
    assert.deepEqual(current.prefs.stickerWheel, custom)
    assert.equal(current.prefs.autoEmote, enabled)
  }
})

test('malformed wheels and emote flags fall back independently on load and save', async (t) => {
  const data = storage(t)
  const invalidWheels = [
    undefined,
    null,
    'smug',
    {},
    custom.slice(1),
    [...custom, 'gg'],
    ['huh', 'sly', 'cheers', 'huh'],
    ['huh', 'sly', null, 'gg'],
    ['huh', 'sly', 1, 'gg'],
    ['huh', 'sly', 'unknown', 'gg'],
  ]
  const cases = [
    ...invalidWheels.map((stickerWheel) => ({
      raw: { stickerWheel, autoEmote: false },
      wheel: defaults,
      enabled: false,
    })),
    ...[undefined, 0, 'false', null, [], {}].map((autoEmote) => ({
      raw: { stickerWheel: custom, autoEmote },
      wheel: custom,
      enabled: true,
    })),
  ]
  for (const [i, { raw, wheel, enabled }] of cases.entries()) {
    data.set(key, JSON.stringify(raw))
    const { prefs, savePrefs } = await load('invalid-' + i)
    assert.deepEqual(prefs.stickerWheel, wheel)
    assert.equal(prefs.autoEmote, enabled)
    Object.assign(prefs, raw)
    savePrefs()
    const stored = JSON.parse(data.get(key)!)
    assert.deepEqual(stored.stickerWheel, wheel)
    assert.equal(stored.autoEmote, enabled)
  }
})
