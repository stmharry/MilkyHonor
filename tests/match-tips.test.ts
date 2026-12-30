import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { type TestContext } from 'node:test'
import type { Lang } from '../src/sim/types.ts'

const require = createRequire(import.meta.url)
require.extensions['.css'] = () => {}
const { matchTips }: typeof import('../src/ui/match-tips.ts') = require('../src/ui/match-tips.ts')
const { prefs }: typeof import('../src/prefs.ts') = require('../src/prefs.ts')
delete require.extensions['.css']

class NodeStub {
  dataset: Record<string, string> = {}
  hidden = false
  textContent = ''
  innerHTML = ''
  child?: NodeStub
  parent?: NodeStub
  nodes = new Map<string, NodeStub>()
  onclick?: () => void
  querySelector(key: string) {
    if (!this.nodes.has(key)) this.nodes.set(key, new NodeStub())
    return this.nodes.get(key)!
  }
  append(child: NodeStub) {
    this.child = child
    child.parent = this
  }
  remove() {
    if (this.parent) this.parent.child = undefined
  }
}

function setup(t: TestContext, lang: Lang = 'en') {
  const original = { ...prefs }
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const writes: boolean[] = []
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { setItem: (_: string, value: string) => writes.push(JSON.parse(value).seenTips) },
  })
  Object.assign(globalThis, { document: { createElement: () => new NodeStub() } })
  t.after(() => {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage)
    else Reflect.deleteProperty(globalThis, 'localStorage')
    Reflect.deleteProperty(globalThis, 'document')
    Object.assign(prefs, original)
  })
  prefs.seenTips = false
  prefs.aimCancelMode = 'button'
  const host = new NodeStub()
  const start = () => matchTips(host as unknown as HTMLElement, lang)
  const step = () => host.child?.dataset.tipStep
  return { start, host, step, writes }
}

test('an abandoned first match counts and a manual replay stays local to this match', (t) => {
  const { start, step, writes, host } = setup(t)
  const first = start()
  assert.equal(step(), 'move')
  assert.deepEqual(writes, [true])
  first.dispose()
  first.replay()
  assert.equal(step(), undefined)
  const next = start()
  assert.equal(step(), undefined)
  next.update(true)
  next.replay()
  assert.equal(host.child?.hidden, true)
  next.update(false)
  assert.equal(host.child?.hidden, false)
  assert.equal(step(), 'move')
  next.dispose()
  assert.deepEqual(writes, [true])
})

test('credit early purchases and aims even behind a panel, ignoring duplicate actions', (t) => {
  const { start, step } = setup(t)
  const tips = start()
  tips.update(true)
  tips.action('buy')
  tips.action('buy')
  tips.update(false)
  assert.equal(step(), 'move')
  tips.action('move')
  tips.action('move')
  assert.equal(step(), 'aim')
  tips.action('aim')
  assert.equal(step(), undefined)
  tips.replay()
  tips.action('aim')
  tips.action('move')
  assert.equal(step(), 'buy')
  tips.action('buy')
  assert.equal(step(), undefined)
})

for (const lang of ['tw', 'en', 'cn'] as const) {
  test(lang + ' follows live aim cancellation settings and allows dismissal at every step', (t) => {
    const { start, host, step } = setup(t, lang)
    const tips = start()
    for (const target of ['move', 'aim', 'buy']) {
      tips.replay()
      const pill = host.child!
      assert.match(pill.innerHTML, /data-tip-dismiss aria-label="[^"]+"/)
      if (target !== 'move') tips.action('move')
      if (target === 'aim') {
        const hint = () => pill.querySelector('span').child!.textContent
        assert.match(hint(), /×/)
        tips.update(true)
        prefs.aimCancelMode = 'distance'
        tips.update(false)
        assert.match(hint(), /圈外|outside the ring/)
      }
      if (target === 'buy') tips.action('aim')
      assert.equal(step(), target)
      pill.querySelector('button').onclick!()
      tips.action('move')
      tips.update(false)
      assert.equal(step(), undefined)
    }
  })
}
