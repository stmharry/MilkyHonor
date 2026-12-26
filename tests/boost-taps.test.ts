import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'

function storage(t: TestContext, value: unknown = undefined) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  })
}

const load = (name: string): Promise<typeof import('../src/ui/boost.ts')> =>
  import(`../src/ui/boost.ts?${name}`)
const down = (timeStamp: number) => ({ type: 'pointerdown', button: 0, timeStamp })

for (const [target, count, span] of [
  ['home', 5, 2500],
  ['clock', 5, 2000],
] as const) {
  test(`${target} accepts the exact boundary, ignores clicks and resets after each toggle`, async (t) => {
    storage(t)
    const { armed, boostTaps } = await load(target)
    const tap = boostTaps(target)
    assert.equal(armed(), false)
    for (const start of [0, span + 1]) {
      const before = armed()
      for (let i = 0; i < count - 1; i++) {
        const event = down(start + i * 100)
        assert.equal(tap({ ...event, button: 2 }), undefined)
        assert.equal(tap(event), undefined)
        assert.equal(tap({ ...event, type: 'click' }), undefined)
      }
      assert.equal(armed(), before)
      assert.equal(tap(down(start + span)), !before)
      assert.equal(armed(), !before)
    }
  })

  test(`${target} drops only expired taps from its rolling window`, async (t) => {
    storage(t)
    const { boostTaps } = await load(target + '-rolling')
    const tap = boostTaps(target)
    for (let i = 0; i < count - 1; i++) assert.equal(tap(down(i * 100)), undefined)
    assert.equal(tap(down(span + 1)), undefined)
    assert.equal(tap(down(span + 100)), true)
  })
}

test('home and match share the choice across games and reloads but never partial gestures', async (t) => {
  const data = new Map<string, string>()
  storage(t, {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  })
  const page = await load('first')
  const home = page.boostTaps('home')
  const match = page.boostTaps('clock')
  for (let i = 0; i < 4; i++) assert.equal(home(down(i)), undefined)
  assert.equal(match(down(6)), undefined)
  assert.equal(home(down(7)), true)
  assert.equal(page.armed(), true)
  const next = page.boostTaps('clock')
  for (let i = 8; i < 12; i++) assert.equal(next(down(i)), undefined)
  const reload = await load('reload')
  assert.equal(reload.armed(), true)
  const clock = reload.boostTaps('clock')
  for (let i = 0; i < 4; i++) assert.equal(clock(down(i)), undefined)
  assert.equal(clock(down(4)), false)
  assert.equal((await load('again')).armed(), false)
})
