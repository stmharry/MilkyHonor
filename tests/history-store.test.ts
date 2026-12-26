import assert from 'node:assert/strict'
import {
  chmodSync,
  existsSync,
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
  truncateSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { MatchHistory } from '../server/history.ts'
import type { SavedMatch, SavedPlayer } from '../src/broadcast/history.ts'

function fixture(t: TestContext) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'history-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'data', 'milky-honor')
  const file = join(dir, 'matches.json')
  const seed = (content: string) => {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    writeFileSync(file, content)
  }
  return { root, dir, file, seed }
}

function match(n: number): SavedMatch {
  const player: SavedPlayer = {
    name: 'Alice',
    hero: 'frog',
    team: 0,
    human: true,
    medal: 'MVP',
    kills: 0,
    deaths: 0,
    assists: 0,
    damage: 0,
    taken: 0,
    healed: 0,
    earned: 500,
    towers: 0,
    items: [null, null, null, null, null, null],
  }
  return {
    id: n.toString(16).padStart(32, '0'),
    endedAt: 1_700_000_000_000 + n,
    mode: 'duel',
    seconds: 60,
    winner: 0,
    kills: { blue: 0, red: 0 },
    players: [player, { ...player, name: 'Bob', hero: 'dog', human: false, team: 1, medal: 'SVP' }],
    gold: [{ time: 60, blue: 500, red: 500, lead: 0 }],
    milestones: [],
    moments: [
      {
        id: 1, time: 60, team: 0, kind: 'end', actor: null, victim: null,
        first: false, ace: false, steal: false, multi: 0,
      },
    ],
  }
}

test('memory-only history deduplicates IDs, sorts by finish and keeps only the newest 200', async () => {
  const store = new MatchHistory(null)
  for (let i = 205; i > 0; --i) store.add(match(i))
  store.add(match(205))
  assert.deepEqual(store.matches.map((m) => m.id), Array.from({ length: 200 }, (_, i) => match(205 - i).id))
  await store.flush()
  assert.equal(new MatchHistory(null).matches.length, 0)
})

test('a restored application history directory is made private without changing its parents', { skip: process.platform === 'win32' }, async t => {
  const { root } = fixture(t)
  const home = process.env.HOME
  t.after(() => {
    if (home === undefined) delete process.env.HOME
    else process.env.HOME = home
  })
  process.env.HOME = root
  const parent = join(root, '.local', 'share')
  const dir = join(parent, 'milky-honor')
  mkdirSync(dir, { recursive: true })
  chmodSync(parent, 0o755)
  chmodSync(dir, 0o775)
  const store = new MatchHistory()
  assert.equal(lstatSync(dir).mode & 0o777, 0o700)
  chmodSync(dir, 0o755)
  store.add(match(1))
  await store.flush()
  assert.equal(lstatSync(dir).mode & 0o777, 0o700)
  assert.equal(lstatSync(join(dir, 'matches.json')).mode & 0o777, 0o600)
  chmodSync(dir, 0o755)
  assert.deepEqual(new MatchHistory().matches, [match(1)])
  assert.equal(lstatSync(dir).mode & 0o777, 0o700)
  assert.equal(lstatSync(parent).mode & 0o777, 0o755)
})

test('a shared custom directory gets actionable guidance and stays untouched', { skip: process.platform === 'win32' }, async t => {
  const { root, dir, file } = fixture(t)
  mkdirSync(dir, { recursive: true })
  chmodSync(dir, 0o755)
  const messages: string[] = []
  t.mock.method(console, 'warn', (message: string) => messages.push(message))
  const store = new MatchHistory(file)
  store.add(match(1))
  await assert.rejects(store.flush())
  assert.equal(lstatSync(dir).mode & 0o777, 0o755)
  assert.equal(existsSync(file), false)
  assert.equal(messages.length, 2)
  assert(messages.every(m => m.includes('0700') && !m.includes(root)))
})

test('private atomic snapshots survive restart, including additions during flush', async (t) => {
  const { root, dir, file } = fixture(t)
  const store = new MatchHistory(file)
  await store.flush()
  assert.ok(!existsSync(dir))
  const first = match(1)
  store.add(first)
  first.players[0].name = 'Changed'
  assert.deepEqual(store.matches, [match(1)])
  await store.flush()
  const original = lstatSync(file)
  store.add(match(2))
  await store.flush()
  if (process.platform !== 'win32') assert.notEqual(lstatSync(file).ino, original.ino)
  store.add(match(3))
  const pending = store.flush()
  await Promise.resolve()
  for (let i = 4; i <= 30; ++i) store.add(match(i))
  await pending
  const matches = Array.from({ length: 30 }, (_, i) => match(30 - i))
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { version: 1, matches })
  assert.deepEqual(readdirSync(dir), ['matches.json'])
  assert.deepEqual(new MatchHistory(file).matches, matches)
  if (process.platform !== 'win32') {
    assert.equal(lstatSync(join(root, 'data')).mode & 0o777, 0o700)
    assert.equal(lstatSync(dir).mode & 0o777, 0o700)
    assert.equal(lstatSync(file).mode & 0o777, 0o600)
  }
})

test('invalid snapshots never enter memory or trigger persistence', async (t) => {
  const { file } = fixture(t)
  const store = new MatchHistory(file)
  for (const id of ['a'.repeat(31), 'A'.repeat(32), 'a'.repeat(33), '../matches.json'])
    store.add({ ...match(1), id })
  const extra = { ...match(2), room: 'private' }
  store.add(extra)
  const nested = match(3)
  Object.assign(nested.players[0], { token: 'private' })
  store.add(nested)
  await store.flush()
  assert.equal(store.matches.length, 0)
  assert.ok(!existsSync(file))
})

test('restart sorts and bounds valid records, salvages rows and preserves the mixed original', async (t) => {
  const { dir, file, seed } = fixture(t)
  const matches = Array.from({ length: 205 }, (_, i) => match(i + 1))
  const bad = match(400)
  Object.assign(bad.players[1], { plan: [] })
  const raw = JSON.stringify({ version: 1, matches: [null, bad, match(205), ...matches] })
  seed(raw)
  const store = new MatchHistory(file)
  assert.deepEqual(store.matches, matches.reverse().slice(0, 200))
  store.add(match(206))
  await store.flush()
  store.add(match(207))
  await store.flush()
  const backups = readdirSync(dir).filter((name) => name.startsWith('matches.json.corrupt-'))
  assert.equal(backups.length, 1)
  const backup = join(dir, backups[0])
  assert.equal(readFileSync(backup, 'utf8'), raw)
  if (process.platform !== 'win32') assert.equal(lstatSync(backup).mode & 0o777, 0o600)
  assert.deepEqual(new MatchHistory(file).matches, [match(207), match(206), ...matches.slice(0, 198)])
})

for (const [kind, content] of [
  ['truncated JSON', '{"version":1,"matches":['],
  ['unknown version', JSON.stringify({ version: 2, matches: [match(1)] })],
  ['unexpected envelope field', JSON.stringify({ version: 1, matches: [match(1)], room: 'private' })],
]) {
  test(kind + ' stays intact through startup and recovery', async (t) => {
    const { dir, file, seed } = fixture(t)
    seed(content)
    const store = new MatchHistory(file)
    assert.equal(store.matches.length, 0)
    await store.flush()
    assert.equal(readFileSync(file, 'utf8'), content)
    store.add(match(2))
    await store.flush()
    const backup = readdirSync(dir).find((name) => name.startsWith('matches.json.corrupt-'))
    assert.ok(backup)
    assert.equal(readFileSync(join(dir, backup), 'utf8'), content)
    assert.deepEqual(new MatchHistory(file).matches, [match(2)])
  })
}

test('oversized input is set aside without reading its contents', async (t) => {
  const { dir, file, seed } = fixture(t)
  seed('')
  const size = 64 * 1024 * 1024
  truncateSync(file, size)
  const store = new MatchHistory(file)
  assert.equal(store.matches.length, 0)
  store.add(match(1))
  await store.flush()
  const backup = readdirSync(dir).find((name) => name.startsWith('matches.json.corrupt-'))
  assert.ok(backup)
  assert.equal(lstatSync(join(dir, backup)).size, size)
  assert.deepEqual(new MatchHistory(file).matches, [match(1)])
})

test('an unavailable directory retains pending matches and flush retries after repair', async (t) => {
  const { root, file } = fixture(t)
  const obstruction = join(root, 'data')
  writeFileSync(obstruction, 'keep')
  const store = new MatchHistory(file)
  store.add(match(1))
  await assert.rejects(store.flush(), { message: 'Match history could not be saved' })
  assert.deepEqual(store.matches, [match(1)])
  assert.equal(readFileSync(obstruction, 'utf8'), 'keep')
  rmSync(obstruction)
  await store.flush()
  assert.deepEqual(new MatchHistory(file).matches, [match(1)])
})

test('background failures warn without exposing paths or players and recover on add', async (t) => {
  const { root, file } = fixture(t)
  const store = new MatchHistory(file)
  const obstruction = join(root, 'data')
  writeFileSync(obstruction, 'keep')
  const warning = new Promise<unknown[]>((resolve) => {
    t.mock.method(console, 'warn', (...args: unknown[]) => resolve(args))
  })
  store.add(match(1))
  assert.deepEqual(await warning, ['Match history could not be saved'])
  rmSync(obstruction)
  store.add(match(2))
  await store.flush()
  assert.deepEqual(new MatchHistory(file).matches, [match(2), match(1)])
})

test('an external replacement is never overwritten and failed commits clean up', async (t) => {
  const { dir, file, seed } = fixture(t)
  seed(JSON.stringify({ version: 1, matches: [match(1)] }))
  const store = new MatchHistory(file)
  writeFileSync(join(dir, 'replacement'), 'keep')
  renameSync(join(dir, 'replacement'), file)
  store.add(match(2))
  await assert.rejects(store.flush())
  assert.deepEqual(readdirSync(dir), ['matches.json'])
  assert.equal(readFileSync(file, 'utf8'), 'keep')
  assert.deepEqual(store.matches, [match(2), match(1)])
})

test('linked files and directories cannot redirect history', { skip: process.platform === 'win32' }, async (t) => {
  const { root, dir, file, seed } = fixture(t)
  const raw = JSON.stringify({ version: 1, matches: [match(1)] })
  seed(raw)
  const linked = join(root, 'linked')
  symlinkSync(dir, linked)
  symlinkSync(file, join(root, 'soft'))
  linkSync(file, join(root, 'hard'))
  for (const path of [join(root, 'soft'), join(root, 'hard'), join(linked, 'new', 'matches.json')]) {
    const store = new MatchHistory(path)
    assert.equal(store.matches.length, 0)
    store.add(match(2))
    await assert.rejects(store.flush())
  }
  assert.deepEqual(readdirSync(dir), ['matches.json'])
  assert.equal(readFileSync(file, 'utf8'), raw)
  assert.ok(lstatSync(join(root, 'soft')).isSymbolicLink())
  assert.equal(lstatSync(file).nlink, 2)
})
