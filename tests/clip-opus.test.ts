import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  existsSync,
  linkSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { ClipStore } from '../server/clip-store.ts'

const clip = Buffer.from('audio')
const opus = 'opus:line'
const hash = (key: string) => createHash('sha256').update(key).digest('hex')

function fixture(t: TestContext) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'clip-opus-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return { root, path: join(root, hash(opus) + '.opus') }
}

test('Opus uses the full key and validates independently of legacy MP3', async (t) => {
  const { root, path } = fixture(t)
  const store = new ClipStore(root)
  await store.write('line', clip)
  assert.equal(await store.has(opus), false)
  await store.write(opus, clip)
  assert.deepEqual(readFileSync(path), clip)
  assert.deepEqual(readFileSync(join(root, hash('line') + '.mp3')), clip)
  assert.deepEqual(await store.read(opus, (bytes) => bytes.equals(clip)), clip)
  assert.equal(await store.read(opus, () => false), undefined)
  assert.equal(await store.has(opus), false)
  assert.equal(await store.has('line'), true)
})

for (const [limit, capacity] of [
  [2, 100],
  [10, 10],
]) {
  test(`mixed clips share LRU after restart at ${limit} entries and ${capacity} bytes`, async (t) => {
    const { root } = fixture(t)
    const store = new ClipStore(root, limit, capacity)
    await store.write(opus, clip)
    await store.write('line', clip)
    store.touch(opus)
    assert.equal(await store.has('line'), true)
    const next = new ClipStore(root, limit, capacity)
    await next.write('other', clip)
    assert.equal(await next.has('line'), false)
    assert.equal(await next.has(opus), true)
    await next.write('last', clip)
    assert.equal(await next.has(opus), false)
  })
}

test('probes leave oversized files and unsafe links untouched', async (t) => {
  const { root, path } = fixture(t)
  const store = new ClipStore(root, 2, 4)
  await store.write(opus, clip)
  assert.ok(!existsSync(path))
  writeFileSync(path, clip)
  assert.equal(await store.has(opus), false)
  assert.deepEqual(readFileSync(path), clip)
  const other = new ClipStore(root)
  const alias = join(root, 'alias')
  symlinkSync(root, alias, 'dir')
  assert.equal(await new ClipStore(alias).has(opus), false)
  const target = join(root, 'target')
  linkSync(path, target)
  assert.equal(await other.has(opus), false)
  rmSync(path)
  symlinkSync(target, path)
  assert.equal(await other.has(opus), false)
  assert.equal(await other.read(opus, () => true), undefined)
  await other.write(opus, Buffer.from('new'))
  assert.deepEqual(readFileSync(target), clip)
})
