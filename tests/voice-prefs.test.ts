import assert from 'node:assert/strict'
import test from 'node:test'

test('hero voices default on for new and legacy saves and persist independently of mute', async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const data = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const load = (name: string): Promise<typeof import('../src/prefs.ts')> =>
    import(`../src/prefs.ts?voices-${name}`)
  assert.equal((await load('new')).prefs.heroVoices, true)
  data.set('milky-honor.preferences.1', JSON.stringify({ muted: true, effects: 0.3 }))
  const legacy = await load('legacy')
  assert.equal(legacy.prefs.heroVoices, true)
  assert.equal(legacy.prefs.musicMode, 'auto')
  legacy.prefs.musicMode = 'milky-swing'
  legacy.prefs.heroVoices = false
  legacy.savePrefs()
  const disabled = await load('disabled')
  assert.equal(disabled.prefs.heroVoices, false)
  assert.equal(disabled.prefs.muted, true)
  assert.equal(disabled.prefs.effects, 0.3)
  disabled.prefs.muted = false
  disabled.savePrefs()
  const unmuted = await load('unmuted')
  assert.equal(unmuted.prefs.muted, false)
  assert.equal(unmuted.prefs.heroVoices, false)
  assert.equal(unmuted.prefs.musicMode, 'milky-swing')
  for (const invalid of ['toString', '__proto__', 'missing', 45, ['milky-lofi'], null]) {
    data.set('milky-honor.preferences.1', JSON.stringify({ musicMode: invalid }))
    assert.equal((await load(String(invalid))).prefs.musicMode, 'auto')
  }
})
