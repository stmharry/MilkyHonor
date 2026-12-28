import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { ClipStore } from '../server/clip-store.ts'

const key = 'tw|fish:s2-pro:host|hype|精彩！'
const clip = Buffer.from('audio')
const valid = (bytes: Buffer) => clip.equals(bytes)

function fixture(t: TestContext) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'clip-store-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'speech')
  const path = (key: string) => join(dir, createHash('sha256').update(key).digest('hex') + '.mp3')
  return { root, dir, path }
}

test('clips survive restart as private audio files keyed by the entire line', async (t) => {
  const { dir, path } = fixture(t)
  const store = new ClipStore(dir)
  assert.equal(await store.read(key, valid), undefined)
  assert.ok(!existsSync(dir))
  await store.write(key, clip)
  assert.deepEqual(await store.read(key, valid), clip)
  assert.deepEqual(
    readdirSync(dir).map((name) => join(dir, name)),
    [path(key)],
  )
  assert.deepEqual(readFileSync(path(key)), clip)
  if (process.platform !== 'win32') {
    assert.equal(lstatSync(dir).mode & 0o777, 0o700)
    assert.equal(lstatSync(path(key)).mode & 0o777, 0o600)
  }
  const next = new ClipStore(dir)
  assert.deepEqual(await next.read(key, valid), clip)
  for (const other of [
    key.replace('tw', 'cn'),
    key.replace('host', 'guest'),
    key.replace('hype', 'calm'),
    key + '!',
  ])
    assert.equal(await next.read(other, valid), undefined)
})

test('reads and memory hits persist recency across restarts and count eviction', async (t) => {
  const { dir, path } = fixture(t)
  const store = new ClipStore(dir, 2)
  await store.write('a', clip)
  await store.write('b', clip)
  assert.deepEqual(await store.read('a', valid), clip)
  const next = new ClipStore(dir, 2)
  await next.write('c', clip)
  assert.ok(!existsSync(path('b')))
  for (let i = 0; i < 100; i++) next.touch('a')
  await new ClipStore(dir, 2).write('d', clip)
  assert.ok(!existsSync(path('c')))
  assert.deepEqual(readFileSync(path('a')), clip)
  assert.deepEqual(readFileSync(path('d')), clip)
})

test('a cold writer rebuilds LRU from mtimes and ignores unrelated files', async (t) => {
  const { dir, path } = fixture(t)
  mkdirSync(dir, { mode: 0o700 })
  writeFileSync(path('hot'), clip)
  writeFileSync(path('old'), clip)
  utimesSync(path('hot'), 2, 2)
  utimesSync(path('old'), 1, 1)
  const other = join(dir, 'notes.mp3')
  writeFileSync(other, 'untouched')
  await new ClipStore(dir, 2).write('new', clip)
  assert.deepEqual(readFileSync(path('hot')), clip)
  assert.deepEqual(readFileSync(path('new')), clip)
  assert.ok(!existsSync(path('old')))
  assert.equal(readFileSync(other, 'utf8'), 'untouched')
})

test('oversized files are removed before validation', async (t) => {
  const { dir, path } = fixture(t)
  mkdirSync(dir, { mode: 0o700 })
  writeFileSync(path(key), Buffer.alloc(512 * 1024 + 1))
  const store = new ClipStore(dir)
  let validated = false
  assert.equal(await store.read(key, () => (validated = true)), undefined)
  assert.ok(!validated)
  assert.ok(!existsSync(path(key)))
})

test('replacement adjusts byte accounting and large inserts evict multiple old clips', async (t) => {
  const { dir, path } = fixture(t)
  const store = new ClipStore(dir, 8, 10)
  await store.write('a', clip)
  await store.write('b', clip)
  await store.write('a', Buffer.alloc(2))
  await store.write('c', Buffer.alloc(3))
  assert.equal(readdirSync(dir).length, 3)
  await store.write('too large', Buffer.alloc(11))
  assert.equal(readdirSync(dir).length, 3)
  await new ClipStore(dir, 8, 10).write('d', Buffer.alloc(7))
  assert.ok(!existsSync(path('a')))
  assert.ok(!existsSync(path('b')))
  assert.ok(existsSync(path('c')))
  assert.ok(existsSync(path('d')))
})

test('corrupt clips are removed without losing a queued replacement or unrelated files', async (t) => {
  const { dir, path } = fixture(t)
  const store = new ClipStore(dir, 1)
  await store.write(key, clip)
  const other = join(dir, 'song.mp3')
  writeFileSync(other, 'music')
  writeFileSync(path(key), 'broken')
  assert.equal(await store.read(key, valid), undefined)
  assert.ok(!existsSync(path(key)))
  writeFileSync(path(key), 'broken')
  const miss = store.read(key, valid)
  await store.write(key, clip)
  assert.equal(await miss, undefined)
  assert.deepEqual(await store.read(key, valid), clip)
  await store.write('new', clip)
  assert.ok(!existsSync(path(key)))
  assert.equal(readFileSync(other, 'utf8'), 'music')
})

test('concurrent writes serialize replacements and eviction without leaving temporary files', async (t) => {
  const { dir, path } = fixture(t)
  const store = new ClipStore(dir, 3)
  await Promise.all(Array.from({ length: 20 }, (_, n) => store.write(String(n >> 1), Buffer.alloc(128, n))))
  assert.equal(readdirSync(dir).length, 3)
  for (const n of [7, 8, 9]) assert.deepEqual(readFileSync(path(String(n))), Buffer.alloc(128, n * 2 + 1))
})

test('a blocked directory behaves like an empty cache and can recover', async (t) => {
  const { dir } = fixture(t)
  writeFileSync(dir, 'keep')
  const store = new ClipStore(dir)
  await store.write(key, clip)
  store.touch(key)
  assert.equal(await store.read(key, valid), undefined)
  assert.equal(readFileSync(dir, 'utf8'), 'keep')
  rmSync(dir)
  await store.write(key, clip)
  assert.deepEqual(await store.read(key, valid), clip)
})

test(
  'cache operations leave links and their targets alone',
  { skip: process.platform === 'win32' },
  async (t) => {
    const { root, dir, path } = fixture(t)
    const outside = join(root, 'unrelated')
    writeFileSync(outside, clip)
    utimesSync(outside, 1, 1)
    mkdirSync(dir, { mode: 0o700 })
    symlinkSync(outside, path('soft'))
    linkSync(outside, path('hard'))
    const store = new ClipStore(dir, 1)
    for (const name of ['soft', 'hard']) {
      assert.equal(await store.read(name, valid), undefined)
      store.touch(name)
      await store.write(name, Buffer.from('changed'))
    }
    await store.write(key, clip)
    assert.ok(lstatSync(path('soft')).isSymbolicLink())
    assert.equal(lstatSync(path('hard')).nlink, 2)
    assert.deepEqual(readFileSync(outside), clip)
    assert.equal(lstatSync(outside).mtimeMs, 1000)
    const linked = join(root, 'linked')
    symlinkSync(dir, linked)
    assert.equal(await new ClipStore(linked).read(key, valid), undefined)
    await new ClipStore(join(linked, 'nested')).write(key, clip)
    assert.ok(!existsSync(join(dir, 'nested')))
  },
)

test('an active writer honors hits from another store in the same directory', async (t) => {
  const { dir, path } = fixture(t)
  const store = new ClipStore(dir, 2)
  const reader = new ClipStore(dir, 2)
  await store.write('a', clip)
  await store.write('b', clip)
  assert.deepEqual(await reader.read('a', valid), clip)
  await store.write('c', clip)
  assert.ok(existsSync(path('a')))
  assert.ok(!existsSync(path('b')))
})

test('exact-limit clips remain private and return independent complete buffers', async (t) => {
  const { dir, path } = fixture(t)
  const store = new ClipStore(dir)
  const full = Buffer.alloc(512 * 1024, 42)
  full[full.length - 1] = 7
  await store.write(key, full)
  await store.write(key, Buffer.alloc(full.length + 1))
  const first = await store.read(key, (bytes) => bytes.equals(full))
  assert.deepEqual(first, full)
  first.fill(0)
  assert.deepEqual(await store.read(key, () => true), full)
  if (process.platform !== 'win32') {
    assert.equal(lstatSync(dir).mode & 0o777, 0o700)
    assert.equal(lstatSync(path(key)).mode & 0o777, 0o600)
  }
})

test('an empty clip reaches validation and is evicted on rejection', async (t) => {
  const { dir, path } = fixture(t)
  const store = new ClipStore(dir)
  await store.write(key, Buffer.alloc(0))
  const lengths: number[] = []
  const result = await store.read(key, (bytes) => {
    lengths.push(bytes.length)
    return valid(bytes)
  })
  assert.equal(result, undefined)
  assert.deepEqual(lengths, [0])
  assert.ok(!existsSync(path(key)))
})
