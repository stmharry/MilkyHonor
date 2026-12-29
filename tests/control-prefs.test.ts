import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import type { Prefs } from '../src/prefs.ts'

const key = 'milky-honor.preferences.1'
const defaults = {
  targetPriority: 'lowestPct',
  joystickMode: 'floating',
  controlScale: 'standard',
  aimCancelMode: 'button',
} as const

function controls({ targetPriority, joystickMode, controlScale, aimCancelMode }: Prefs) {
  return { targetPriority, joystickMode, controlScale, aimCancelMode }
}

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

const load = (id: string): Promise<typeof import('../src/prefs.ts')> =>
  import(`../src/prefs.ts?controls-${id}`)

test('new and legacy saves use the control defaults and retain prior settings', async (t) => {
  const data = storage(t)
  assert.deepEqual(controls((await load('new')).prefs), defaults)
  data.set(key, JSON.stringify({ lang: 'en', haptics: true, padFace: [1, 0, 3, 2] }))
  const legacy = await load('legacy')
  assert.deepEqual(controls(legacy.prefs), defaults)
  legacy.savePrefs()
  const { prefs } = await load('upgraded')
  assert.equal(prefs.lang, 'en')
  assert.equal(prefs.haptics, true)
  assert.deepEqual(prefs.padFace, [1, 0, 3, 2])
  assert.deepEqual(controls(JSON.parse(data.get(key)!)), defaults)
})

test('each control choice survives saving and reloading', async (t) => {
  storage(t)
  let current = await load('initial')
  for (const choices of [
    {
      targetPriority: 'lowestHp',
      joystickMode: 'fixed',
      controlScale: 'compact',
      aimCancelMode: 'distance',
    },
    { ...defaults, targetPriority: 'nearest', controlScale: 'large' },
    defaults,
  ] as const) {
    Object.assign(current.prefs, choices)
    current.savePrefs()
    current = await load(choices.targetPriority)
    assert.deepEqual(controls(current.prefs), choices)
  }
})

test('invalid controls fall back independently of valid choices', async (t) => {
  const data = storage(t)
  data.set(
    key,
    JSON.stringify({
      targetPriority: 'nearest',
      joystickMode: ['fixed'],
      controlScale: 1,
      aimCancelMode: true,
    }),
  )
  assert.deepEqual(controls((await load('invalid')).prefs), { ...defaults, targetPriority: 'nearest' })
  data.set(
    key,
    JSON.stringify({
      targetPriority: 'toString',
      joystickMode: 'fixed',
      controlScale: null,
      aimCancelMode: 'none',
    }),
  )
  assert.deepEqual(controls((await load('unknown')).prefs), { ...defaults, joystickMode: 'fixed' })
})

test('corrupt or inaccessible storage leaves controls usable in memory', async (t) => {
  const data = storage(t)
  data.set(key, '{')
  assert.deepEqual(controls((await load('corrupt')).prefs), defaults)
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('Storage blocked')
    },
  })
  const { prefs, savePrefs } = await load('blocked')
  assert.deepEqual(controls(prefs), defaults)
  prefs.joystickMode = 'fixed'
  savePrefs()
  assert.equal(prefs.joystickMode, 'fixed')
})
