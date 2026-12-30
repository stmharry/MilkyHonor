import { freshCareer } from '../src/career.ts'
import assert from 'node:assert/strict'
import {
  chmodSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { Accounts } from '../server/accounts.ts'
import { initialRanked } from '../server/season.ts'
import { defaults, MAX_BYTES, Profile, type Save } from '../src/meta/profile.ts'

const id = '0123456789abcdef01234567'
const other = 'a'.repeat(24)
const posix = { skip: process.platform === 'win32' }
const empty = { profile: null, revision: 0, updatedAt: 0 }
const save = (coins = 180): Save => ({
  ...new Profile().save,
  coins,
  owned: ['classic', 'mint', 'crown', 'shades', 'frame'],
  heroes: {
    frog: { ...defaults('frog'), skin: 'mint', head: 'crown', face: 'shades', back: 'frame', preset: 1 },
  },
})

function fixture(t: TestContext) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'accounts-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'data', 'accounts')
  return { root, dir, file: join(dir, id + '.json'), store: new Accounts(dir, () => 100) }
}

test('private snapshots preserve all slots, survive restart and isolate accounts and caller edits', async (t) => {
  const { dir, file, store } = fixture(t)
  assert.deepEqual(await store.read(id), empty)
  const profile = save()
  const pending = store.write(id, profile, 0, true)
  profile.owned.pop()
  const first = await pending
  const expected = {
    profile: save(480),
    revision: 1,
    updatedAt: 100,
    welcomeGranted: true,
    ranked: initialRanked(),
    online: { matches: 0, wins: 0 },
    career: freshCareer(100),
  }
  assert.deepEqual(first, expected)
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).profile, expected.profile)
  if (process.platform !== 'win32') {
    assert.equal(lstatSync(dir).mode & 0o777, 0o700)
    assert.equal(lstatSync(file).mode & 0o777, 0o600)
  }
  first.profile!.coins = 0
  const next = new Accounts(dir, () => 200)
  assert.deepEqual(await next.read(id), expected)
  assert.deepEqual(await next.read(other), empty)
  const second = await next.write(id, save(80), 1)
  assert.deepEqual(second, { ...expected, revision: 2, updatedAt: 200 })
  assert.deepEqual(await store.read(id), second)
  assert.deepEqual(readdirSync(dir), [id + '.json'])
})

test('concurrent writes across instances have one winner and return it on every conflict', async (t) => {
  const { dir, store } = fixture(t)
  const second = new Accounts(dir, () => 101)
  const writes = Array.from({ length: 8 }, (_, n) => (n % 2 ? store : second).write(id, save(n), 0))
  const [results, separate] = await Promise.all([Promise.all(writes), store.write(other, save(55), 0, true)])
  assert.deepEqual(separate, {
    profile: save(480),
    revision: 1,
    updatedAt: 100,
    welcomeGranted: true,
    ranked: initialRanked(),
    online: { matches: 0, wins: 0 },
    career: freshCareer(100),
  })
  const winner = await store.read(id)
  assert.equal(winner.revision, 1)
  assert.deepEqual(
    results.filter((r) => !r.conflict),
    [winner],
  )
  for (const result of results.filter((r) => r.conflict))
    assert.deepEqual(result, { ...winner, conflict: true })
  assert.deepEqual(await store.write(id, save(), 2), { ...winner, conflict: true })
  assert.equal((await second.write(id, save(), 1)).revision, 2)
})

test('invalid IDs, revisions and profiles cannot change a valid save', async (t) => {
  const { store } = fixture(t)
  const original = await store.write(id, save(), 0)
  for (const bad of ['', '../' + id, id + '\n', id.toUpperCase(), id.slice(1), 'g'.repeat(24)]) {
    await assert.rejects(store.read(bad))
    await assert.rejects(store.write(bad, save(), 0))
  }
  for (const bad of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
    await assert.rejects(store.write(id, save(), bad))
  for (const patch of [
    { extra: true },
    { coins: -1 },
    { owned: ['classic'] },
    { history: [{}] },
    { heroes: { frog: { ...defaults('frog'), extra: true } } },
    { heroes: { frog: { ...defaults('frog'), face: 'crown' } } },
  ])
    await assert.rejects(store.write(id, { ...save(), ...patch } as Save, 1))
  assert.deepEqual(await store.read(id), original)
})

test('corruption cannot become a new account or be overwritten, and a repaired record works', async (t) => {
  const { store, file } = fixture(t)
  await store.write(id, save(), 0)
  const raw = readFileSync(file, 'utf8')
  const first = JSON.parse(raw)
  for (const data of [
    '',
    raw.slice(0, -1),
    Buffer.from([0xff]),
    raw.padEnd(MAX_BYTES + 1),
    ...[
      { extra: true },
      { welcomeGranted: false },
      { ranked: { ...first.ranked, mmr: 5001 } },
      { ranked: { ...first.ranked, private: 'secret' } },
      { online: null },
      { online: { wins: 0 } },
      { online: { matches: 1, wins: 2 } },
      { online: { matches: -1, wins: 0 } },
      { online: { matches: 2, wins: 1.5 } },
      { online: { matches: Number.MAX_SAFE_INTEGER + 1, wins: 0 } },
      { online: { matches: 1, wins: 0, private: 'secret' } },
      { claims: [0] },
      { received: [-1] },
      { results: null },
      { profile: null },
      { profile: { ...save(), extra: true } },
      { revision: 0 },
      { revision: 1.5 },
      { revision: Number.MAX_SAFE_INTEGER + 1 },
      { updatedAt: -1 },
      { updatedAt: '100' },
    ].map((patch) => JSON.stringify({ ...first, ...patch })),
  ]) {
    writeFileSync(file, data)
    await assert.rejects(store.read(id))
    await assert.rejects(store.write(id, save(), 0))
    await assert.rejects(store.write(id, save(), 1))
    assert.deepEqual(readFileSync(file), Buffer.from(data))
  }
  writeFileSync(file, raw)
  assert.equal((await store.write(id, save(), 1)).revision, 2)
})

test('interrupted writes ignore orphan temps and never overwrite a replaced file', async (t) => {
  const { dir, file, store } = fixture(t)
  const original = await store.write(id, save(), 0)
  const temp = join(dir, '.interrupted.tmp')
  writeFileSync(temp, '{', { mode: 0o600 })
  const interrupted = new Accounts(dir, () => {
    renameSync(temp, file)
    return 101
  })
  assert.deepEqual(await interrupted.read(id), original)
  await assert.rejects(interrupted.write(id, save(90), 1))
  assert.deepEqual(readdirSync(dir), [id + '.json'])
  assert.equal(readFileSync(file, 'utf8'), '{')
})

test('refuse shared files and directories without changing permissions', posix, async (t) => {
  const { dir, file, store } = fixture(t)
  const original = await store.write(id, save(), 0)
  for (const [path, mode] of [
    [file, 0o600],
    [dir, 0o700],
  ] as const) {
    chmodSync(path, mode | 0o044)
    await assert.rejects(store.read(id))
    await assert.rejects(store.write(id, save(), 1))
    assert.equal(lstatSync(path).mode & 0o777, mode | 0o044)
    chmodSync(path, mode)
  }
  assert.deepEqual(await store.read(id), original)
})

test('a directory swapped for a symlink before the first commit receives no data', posix, async (t) => {
  const { root, dir } = fixture(t)
  const target = join(root, 'target')
  mkdirSync(target, { mode: 0o700 })
  const store = new Accounts(dir, () => {
    renameSync(dir, join(root, 'original'))
    symlinkSync(target, dir)
    return 100
  })
  await assert.rejects(store.write(id, save(), 0))
  assert.deepEqual(readdirSync(target), [])
})

test('links cannot redirect account reads, writes or directory creation', posix, async (t) => {
  const { root, dir, file, store } = fixture(t)
  const target = join(root, 'target')
  mkdirSync(target, { mode: 0o700 })
  const link = join(root, 'linked')
  symlinkSync(target, link)
  for (const path of [link, join(link, 'new')]) {
    const unsafe = new Accounts(path)
    await assert.rejects(unsafe.read(id))
    await assert.rejects(unsafe.write(id, save(), 0))
  }
  assert.deepEqual(readdirSync(target), [])
  await store.write(id, save(), 0)
  const outside = join(target, 'save')
  renameSync(file, outside)
  const before = readFileSync(outside)
  for (const source of [join(root, 'missing'), outside]) {
    symlinkSync(source, file)
    await assert.rejects(store.read(id))
    await assert.rejects(store.write(id, save(), 0))
    assert.ok(lstatSync(file).isSymbolicLink())
    rmSync(file)
  }
  linkSync(outside, file)
  await assert.rejects(store.read(id))
  await assert.rejects(store.write(id, save(), 1))
  assert.deepEqual(readdirSync(dir), [id + '.json'])
  assert.deepEqual(readFileSync(outside), before)
})
