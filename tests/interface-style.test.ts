import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { initInterfaceStyle, interfaceStyle, setInterfaceStyle } from '../src/ui/interface-style.ts'

const key = 'milky-honor.ui-style.1'

function browser(t: TestContext, storage: PropertyDescriptor) {
  const dataset: DOMStringMap = {}
  const window = new EventTarget()
  const changes: string[] = []
  window.addEventListener('interface-style-change', () => changes.push(interfaceStyle()))
  const globals = {
    document: { value: { documentElement: { dataset } } },
    window: { value: window },
    localStorage: storage,
  }
  for (const [name, descriptor] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, ...descriptor })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  return { dataset, changes }
}

test('only an explicit device opt-in restores Prestige and Classic removes it', (t) => {
  const data = new Map<string, string>()
  const { dataset, changes } = browser(t, {
    value: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, value: string) => data.set(k, value),
      removeItem: (k: string) => data.delete(k),
    },
  })
  initInterfaceStyle()
  assert.equal(interfaceStyle(), 'classic')
  assert.deepEqual(dataset, {})
  assert.equal(data.size, 0)
  data.set(key, 'unknown')
  initInterfaceStyle()
  assert.equal(interfaceStyle(), 'classic')

  setInterfaceStyle('prestige')
  assert.deepEqual([...data], [[key, 'prestige']])
  delete dataset.uiStyle
  initInterfaceStyle()
  assert.equal(dataset.uiStyle, 'prestige')
  setInterfaceStyle('prestige')
  setInterfaceStyle('classic')
  assert.equal(data.size, 0)
  assert.deepEqual(dataset, {})
  assert.deepEqual(changes, ['prestige', 'classic'])
})

test('blocked storage allows live changes and starts the next session in Classic', (t) => {
  const { dataset, changes } = browser(t, {
    get() {
      throw new Error('Storage blocked')
    },
  })
  initInterfaceStyle()
  setInterfaceStyle('prestige')
  assert.equal(interfaceStyle(), 'prestige')
  initInterfaceStyle()
  assert.deepEqual(dataset, {})
  assert.deepEqual(changes, ['prestige'])
})
