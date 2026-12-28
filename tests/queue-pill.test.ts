import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { type TestContext } from 'node:test'
import type { QueueFound, QueueStatus } from '../src/net/queue-types.ts'
import type { Lang } from '../src/sim/types.ts'

const require = createRequire(import.meta.url)
require.extensions['.css'] = () => {}
const { queuePill }: typeof import('../src/ui/queue-pill.ts') = require('../src/ui/queue-pill.ts')
delete require.extensions['.css']

const status: QueueStatus = { type: 'queue:status', mode: 'aram', elapsedMs: 59500, count: 2 }
const found: QueueFound = {
  type: 'queue:found',
  mode: 'aram',
  matchId: 'first-found-match',
  ready: false,
  deadline: 1,
  remainingMs: 12000,
  accepted: 0,
  total: 2,
}

class NodeStub {
  children = new Map<string, NodeStub>()
  attrs = new Map<string, string>()
  dataset = { page: 'home' }
  style = {}
  textContent = ''
  innerHTML = ''
  open = false
  onclick?: () => void
  oncancel?: (event: Event) => void
  mounted?: NodeStub
  querySelector(selector: string): NodeStub {
    if (!this.children.has(selector)) this.children.set(selector, new NodeStub())
    return this.children.get(selector)!
  }
  querySelectorAll() {
    return [this.querySelector('one'), this.querySelector('two')]
  }
  setAttribute(name: string, value: string) {
    this.attrs.set(name, value)
  }
  toggleAttribute(name: string, active: boolean) {
    if (active) this.setAttribute(name, '')
    else this.attrs.delete(name)
  }
  before(child: NodeStub) {
    this.mounted = child
  }
  after(child: NodeStub) {
    this.mounted = child
  }
  append(child: NodeStub) {
    this.mounted = child
  }
  showModal() {
    assert(!this.open)
    this.open = true
  }
  close() {
    this.open = false
  }
  remove() {}
}

function setup(t: TestContext, lang: Lang = 'en') {
  let now = 100
  t.mock.method(performance, 'now', () => now)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const advance = (ms: number) => {
    now += ms
    t.mock.timers.tick(ms)
  }
  const body = new NodeStub(),
    menu = new NodeStub(),
    panels = new NodeStub()
  const panelHost = { querySelector: (selector: string) => panels.children.get(selector) }
  let redraw: () => void
  Object.assign(globalThis, {
    document: {
      body,
      getElementById: (id: string) => (id === 'menu' ? menu : panelHost),
      createElement: () => new NodeStub(),
    },
    MutationObserver: class {
      constructor(observer: () => void) {
        redraw = observer
      }
      observe() {}
      disconnect() {}
    },
  })
  const chime = t.mock.fn(),
    cancel = t.mock.fn(),
    ready = t.mock.fn()
  const view = queuePill({ lang, chime, cancel, ready })
  t.after(() => {
    view.dispose()
    Reflect.deleteProperty(globalThis, 'document')
    Reflect.deleteProperty(globalThis, 'MutationObserver')
  })
  const home = () => menu.querySelector('.home-head').querySelector('.utility').mounted!
  const wardrobe = () => {
    body.dataset.page = 'wardrobe'
    const title = panels
      .querySelector('dialog.mh-meta[open]')
      .querySelector('.surface > header')
      .querySelector('h2')
    redraw()
    return title.mounted
  }
  return { view, body, home, wardrobe, advance, chime, cancel, ready }
}

test('elapsed clock advances between snapshots and cancel stays available in a panel', (t) => {
  const { view, home, advance, wardrobe, cancel } = setup(t)
  view.update(status)
  const pill = home()
  assert.equal(pill.querySelector('time').textContent, '00:59')
  advance(500)
  assert.equal(pill.querySelector('time').textContent, '01:00')
  view.update({ ...status, count: 6, elapsedMs: 60000 })
  assert.equal(pill.querySelector('b').textContent, '6')
  assert.equal(wardrobe(), pill)
  pill.querySelector('button').onclick!()
  assert.equal(cancel.mock.callCount(), 1)
})

test('counts preserve the check, a vote is final, and priority requeue rearms the chime', (t) => {
  const { view, body, home, advance, ready, chime } = setup(t)
  view.update(found)
  const modal = body.mounted!
  assert.match(modal.innerHTML, /data-queue-accept data-confirm autofocus/)
  assert.match(modal.innerHTML, /data-queue-decline data-back/)
  advance(4100)
  view.update({ ...found, accepted: 1 })
  assert.equal(modal.querySelector('.queue-ring b').textContent, '8')
  assert.equal(modal.querySelector('#queue-count b').textContent, '1 / 2')
  assert.equal(body.mounted, modal)
  assert.equal(chime.mock.callCount(), 1)
  modal.querySelector('[data-queue-accept]').onclick!()
  view.update({ ...found, ready: true, accepted: 2 })
  modal.querySelector('[data-queue-decline]').onclick!()
  assert.deepEqual(
    ready.mock.calls.map((c) => c.arguments),
    [[found.matchId, true]],
  )
  view.update({ ...status, priority: true })
  assert(!modal.open)
  assert(home().attrs.has('data-priority'))
  view.update({ ...found, matchId: 'second-found-match' })
  assert.equal(chime.mock.callCount(), 2)
  body.mounted!.oncancel!(new Event('cancel'))
  assert.deepEqual(ready.mock.calls.at(-1)!.arguments, ['second-found-match', false])
})

test('a prior ranked acceptance is respected and a new check invalidates old controls', (t) => {
  const { view, body, ready } = setup(t)
  view.update({ ...found, mode: 'ranked', ready: true, accepted: 1 })
  const old = body.mounted!
  assert(old.innerHTML.includes('Ranked'))
  old.querySelector('[data-queue-decline]').onclick!()
  view.update({ ...found, matchId: 'next-ranked-match', mode: 'ranked' })
  assert(!old.open)
  old.querySelector('[data-queue-accept]').onclick!()
  body.mounted!.querySelector('[data-queue-decline]').onclick!()
  assert.deepEqual(
    ready.mock.calls.map((c) => c.arguments),
    [['next-ranked-match', false]],
  )
})

for (const lang of ['tw', 'en', 'cn'] as const) {
  test(lang + ' expired checks never vote or reopen after disposal', (t) => {
    const { view, body, advance, ready, chime } = setup(t, lang)
    view.update({ ...found, remainingMs: 800 })
    const modal = body.mounted!
    assert(modal.innerHTML.includes({ tw: '拒絕', en: 'Decline', cn: '拒绝' }[lang]))
    advance(800)
    assert.equal(modal.querySelector('.queue-ring b').textContent, '0')
    modal.querySelector('[data-queue-accept]').onclick!()
    assert.equal(ready.mock.callCount(), 0)
    view.dispose()
    view.update(found)
    assert(!modal.open)
    assert.equal(chime.mock.callCount(), 1)
  })
}
