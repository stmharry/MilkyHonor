import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'

const key = 'milky-honor.preferences.1'
const load = (id: string): Promise<typeof import('../src/prefs.ts')> => import(`../src/prefs.ts?tips-${id}`)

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

test('fresh and legacy preferences start at 60 FPS with first-match tips enabled', async (t) => {
  const data = storage(t)
  const fresh = await load('fresh')
  assert.equal(fresh.prefs.fpsCap, 60)
  assert.equal(fresh.prefs.seenTips, false)
  data.set(key, JSON.stringify({ showFps: true, quality: 'battery' }))
  const legacy = await load('legacy')
  assert.equal(legacy.prefs.fpsCap, 60)
  assert.equal(legacy.prefs.seenTips, false)
  assert.equal(legacy.prefs.showFps, true)
  assert.equal(legacy.prefs.quality, 'battery')
})

test('the FPS cap and tip completion persist independently through a replay', async (t) => {
  const data = storage(t)
  const first = await load('first')
  first.prefs.fpsCap = 30
  first.prefs.seenTips = true
  first.savePrefs()
  const next = await load('next')
  assert.equal(next.prefs.fpsCap, 30)
  assert.equal(next.prefs.showFps, false)
  assert.equal(next.prefs.seenTips, true)
  next.prefs.seenTips = false
  next.savePrefs()
  const replay = await load('replay')
  assert.equal(replay.prefs.fpsCap, 30)
  assert.equal(replay.prefs.seenTips, false)
  replay.prefs.fpsCap = 60
  replay.savePrefs()
  const stored = JSON.parse(data.get(key)!)
  assert.equal(stored.fpsCap, 60)
  assert.equal(stored.seenTips, false)
})

test('invalid caps and tip flags fall back independently without coercion', async (t) => {
  const data = storage(t)
  for (const [i, fpsCap] of [0, 30.5, 45, 120, '30', [30], true, null, {}].entries()) {
    data.set(key, JSON.stringify({ fpsCap, seenTips: true }))
    const { prefs } = await load('cap-' + i)
    assert.equal(prefs.fpsCap, 60)
    assert.equal(prefs.seenTips, true)
  }
  for (const [i, seenTips] of [1, 'true', 'false', [true], null, {}].entries()) {
    data.set(key, JSON.stringify({ fpsCap: 30, seenTips }))
    const { prefs } = await load('seen-' + i)
    assert.equal(prefs.seenTips, false)
    assert.equal(prefs.fpsCap, 30)
  }
})
