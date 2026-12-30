import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sharePng } from '../src/ui/share-png.ts'

const png = new Blob([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)], { type: 'image/png' })
const title = 'Player / 42'
const text = 'Match details'

function browser(overrides: Partial<Navigator> = {}, pointer = 'coarse') {
  const probes: ShareData[] = []
  const shares: ShareData[] = []
  const events: string[] = []
  const nav = {
    userAgent: 'Android', maxTouchPoints: 5,
    canShare(data: ShareData) {
      probes.push(data)
      return true
    },
    async share(data: ShareData) {
      shares.push(data)
    },
    ...overrides,
  }
  const link = {
    href: '', download: '',
    click() { events.push('click') },
    remove() { events.push('remove') },
  }
  let revoke: (() => void) | undefined
  const win = {
    navigator: nav,
    matchMedia: (query: string) => ({ matches: query === `(pointer: ${pointer})` }),
    File: File as typeof File | undefined,
    document: {
      createElement(tag: string) {
        assert.equal(tag, 'a')
        return link
      },
      body: {
        append(node: unknown) {
          assert.equal(node, link)
          events.push('append')
        },
      },
    },
    URL: {
      createObjectURL(blob: Blob) {
        assert.equal(blob, png)
        events.push('create')
        return 'blob:local'
      },
      revokeObjectURL(url: string) { events.push(`revoke ${url}`) },
    },
    setTimeout(callback: () => void, delay: number) {
      assert.ok(delay > 0)
      revoke = callback
    },
  }
  const tap = () => sharePng(png, title, text, win as unknown as typeof globalThis)
  return { tap, win, probes, shares, events, link, flush: () => revoke?.() }
}

test('mobile checks the actual file and starts sharing it before the tap handler yields', async () => {
  for (const device of [
    browser({ userAgent: 'iPhone' }),
    browser({ userAgent: 'Android' }, 'fine'),
    browser({ userAgent: 'Macintosh', platform: 'MacIntel' }, 'fine'),
    browser({ userAgent: '', maxTouchPoints: 0 }),
    browser({ userAgent: '' }, 'none'),
  ]) {
    const result = device.tap()
    assert.equal(device.probes.length, 1)
    assert.equal(device.shares.length, 1)
    const files = device.probes[0].files!
    assert.deepEqual(device.probes[0], { files })
    assert.deepEqual(device.shares[0], { files, title, text })
    assert.equal(device.shares[0].files, files)
    assert.equal(files.length, 1)
    assert.equal(files[0].name, 'honor-of-naiwa.png')
    assert.equal(files[0].type, 'image/png')
    assert.deepEqual(await files[0].arrayBuffer(), await png.arrayBuffer())
    assert.equal(await result, 'shared')
    assert.deepEqual(device.events, [])
  }
})

test('desktop downloads once during the click and releases the URL later, even with Web Share', async () => {
  for (const device of [
    browser({ userAgent: 'Macintosh', maxTouchPoints: 0 }, 'fine'),
    browser({ userAgent: 'Windows', maxTouchPoints: 10 }, 'fine'),
  ]) {
    const result = device.tap()
    assert.deepEqual(device.events, ['create', 'append', 'click', 'remove'])
    assert.equal(device.link.download, 'honor-of-naiwa.png')
    assert.equal(device.link.href, 'blob:local')
    assert.equal(await result, 'downloaded')
    assert.deepEqual(device.probes, [])
    assert.deepEqual(device.shares, [])
    device.flush()
    assert.deepEqual(device.events, ['create', 'append', 'click', 'remove', 'revoke blob:local'])
  }
})

test('missing or throwing file capabilities fall back immediately without a text-only share', async () => {
  const noFile = browser()
  noFile.win.File = undefined
  const restricted = browser()
  Object.defineProperty(restricted.win, 'navigator', { get() { throw new Error('restricted') } })
  for (const device of [
    noFile, restricted,
    browser({ share: undefined }),
    browser({ canShare: undefined }),
    browser({ canShare: () => false }),
    browser({ canShare() { throw new DOMException('probe failed', 'AbortError') } }),
  ]) {
    const result = device.tap()
    assert.deepEqual(device.events, ['create', 'append', 'click', 'remove'])
    assert.equal(await result, 'downloaded')
    assert.deepEqual(device.shares, [])
  }
})

test('dismissing the share sheet never triggers a download', async () => {
  for (const device of [
    browser({ share: () => Promise.reject(new DOMException('dismissed', 'AbortError')) }),
    browser({ share() { throw { name: 'AbortError' } } }),
  ]) {
    assert.equal(await device.tap(), 'cancelled')
    assert.deepEqual(device.events, [])
  }
})

test('a failed native share downloads the original blob once', async () => {
  for (const device of [
    browser({ share: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) }),
    browser({ share() { throw new TypeError('unsupported file') } }),
  ]) {
    assert.equal(await device.tap(), 'downloaded')
    assert.deepEqual(device.events, ['create', 'append', 'click', 'remove'])
  }
})

test('a blocked download still removes the anchor and releases the URL', async () => {
  const device = browser({ share: undefined })
  device.link.click = () => { throw new Error('download blocked') }
  await assert.rejects(device.tap(), /download blocked/)
  assert.deepEqual(device.events, ['create', 'append', 'remove'])
  device.flush()
  assert.deepEqual(device.events, ['create', 'append', 'remove', 'revoke blob:local'])
})
