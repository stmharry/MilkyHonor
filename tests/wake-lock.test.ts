import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import { test } from 'node:test'
import { setImmediate as turn } from 'node:timers/promises'
import { watchWakeLock } from '../src/ui/wake-lock.ts'

class Sentinel extends EventTarget {
  released = false
  releases = 0
  revoke() {
    this.released = true
    this.dispatchEvent(new Event('release'))
  }
  async release() {
    this.releases++
    this.revoke()
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function browser(page = 'home', grant = async () => new Sentinel()) {
  let notify: (() => void) | undefined
  let queued = false
  const requests: string[] = []
  const locks: Sentinel[] = []
  const body = {
    dataset: { page },
    hasAttribute: (key: string) => key === 'data-queuing' && queued,
  }
  const doc = Object.assign(new EventTarget(), { body, hidden: false })
  const win = Object.assign(new EventTarget(), {
    document: doc,
    navigator: {
      wakeLock: {
        async request(type: string) {
          requests.push(type)
          const lock = await grant()
          locks.push(lock)
          return lock
        },
      },
    },
    MutationObserver: class {
      constructor(private callback: () => void) {}
      observe(target: unknown, options: MutationObserverInit) {
        assert.equal(target, body)
        assert.equal(options.attributes, true)
        assert.deepEqual(options.attributeFilter?.slice().sort(), ['data-page', 'data-queuing'])
        notify = this.callback
      }
      disconnect() {
        notify = undefined
      }
    },
  })
  return {
    win,
    requests,
    locks,
    start: () => watchWakeLock(win as unknown as typeof window),
    visit(page: string, searching = false) {
      body.dataset.page = page
      queued = searching
      notify?.()
    },
    hide(hidden: boolean) {
      doc.hidden = hidden
      doc.dispatchEvent(new Event('visibilitychange'))
    },
    page(event: 'pagehide' | 'pageshow') {
      win.dispatchEvent(new Event(event))
    },
    checkDisposed() {
      assert.equal(notify, undefined)
      assert.equal(getEventListeners(doc, 'visibilitychange').length, 0)
      assert.equal(getEventListeners(win, 'pageshow').length, 0)
      assert.equal(getEventListeners(win, 'pagehide').length, 0)
    },
  }
}

test('a queue stays awake across browsing through lobby and battle until settlement', async () => {
  const b = browser()
  const stop = b.start()
  for (const page of ['ranked', 'battlefields', 'wardrobe', 'prep', 'result']) b.visit(page)
  assert.equal(b.requests.length, 0)
  b.visit('home', true)
  await turn()
  for (const page of ['wardrobe', 'prep', 'home']) b.visit(page, true)
  b.visit('lobby')
  b.visit('battle')
  assert.deepEqual(b.requests, ['screen'])
  assert.equal(b.locks[0].released, false)
  b.visit('result')
  await turn()
  assert.equal(b.locks[0].releases, 1)
  b.visit('wardrobe', true)
  await turn()
  b.visit('wardrobe')
  assert.equal(b.locks[1].releases, 1)
  stop()
})

test('each active page acquires on boot and disposal releases and detaches once', async () => {
  for (const page of ['lobby', 'draft', 'aram-draft', 'battle', 'broadcast']) {
    const b = browser(page)
    const stop = b.start()
    await turn()
    stop()
    stop()
    b.checkDisposed()
    b.page('pageshow')
    b.hide(false)
    b.visit('battle')
    assert.deepEqual(b.requests, ['screen'], page)
    assert.equal(b.locks[0].releases, 1, page)
  }
})

test('TV requires both a shown page and a visible document, including on restoration', async () => {
  const b = browser('broadcast')
  b.hide(true)
  const stop = b.start()
  assert.equal(b.requests.length, 0)
  b.hide(false)
  await turn()
  b.page('pagehide')
  b.hide(true)
  b.hide(false)
  await turn()
  assert.equal(b.locks[0].releases, 1)
  assert.equal(b.requests.length, 1)
  b.page('pageshow')
  await turn()
  b.hide(true)
  await turn()
  assert.equal(b.locks[1].releases, 1)
  b.hide(false)
  b.page('pageshow')
  await turn()
  assert.equal(b.requests.length, 3)
  b.locks[2].revoke()
  await turn()
  assert.equal(b.requests.length, 3)
  b.page('pageshow')
  await turn()
  assert.equal(b.requests.length, 4)
  stop()
})

test('a stale grant is released before another request after a quick return', async () => {
  const delayed = deferred<Sentinel>()
  const releasing = deferred<void>()
  const grants = [delayed.promise, Promise.resolve(new Sentinel())]
  const b = browser('draft', () => grants.shift()!)
  const stop = b.start()
  b.visit('battle')
  b.hide(true)
  b.hide(false)
  assert.equal(b.requests.length, 1)
  const stale = new Sentinel()
  stale.release = async () => {
    stale.releases++
    await releasing.promise
    stale.revoke()
  }
  delayed.resolve(stale)
  await turn()
  assert.equal(stale.releases, 1)
  assert.equal(b.requests.length, 1)
  releasing.resolve()
  await turn()
  assert.equal(b.requests.length, 2)
  assert.equal(b.locks[1].released, false)
  stop()
})

test('a late denial from a hidden page does not swallow the foreground request', async () => {
  const pending = deferred<void>()
  const b = browser('battle', async () => {
    if (b.requests.length > 1) return new Sentinel()
    await pending.promise
    throw new Error('hidden')
  })
  const stop = b.start()
  b.page('pagehide')
  b.page('pageshow')
  pending.resolve()
  await turn()
  assert.equal(b.requests.length, 2)
  assert.equal(b.locks.length, 1)
  stop()
})

test('a request that settles after leaving play or disposal cannot keep the screen awake', async () => {
  for (const dispose of [false, true]) {
    const b = browser('battle')
    const stop = b.start()
    if (dispose) stop()
    else b.visit('result')
    await turn()
    assert.equal(b.locks[0].releases, 1)
    assert.equal(b.requests.length, 1)
    stop()
  }
})

test('missing or restricted wake lock access is harmless and denial waits for a future event', async () => {
  for (const navigator of [{}, { get wakeLock() { throw new Error('blocked') } }]) {
    const b = browser('battle')
    Object.defineProperty(b.win, 'navigator', { value: navigator })
    b.start()()
    b.checkDisposed()
  }
  let denied = true
  const b = browser('battle', async () => {
    if (denied) throw new Error('denied')
    return new Sentinel()
  })
  const stop = b.start()
  await turn()
  assert.equal(b.requests.length, 1)
  denied = false
  b.hide(true)
  b.hide(false)
  await turn()
  assert.equal(b.requests.length, 2)
  assert.equal(b.locks.length, 1)
  stop()
})
