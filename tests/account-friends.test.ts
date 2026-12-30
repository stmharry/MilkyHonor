import assert from 'node:assert/strict'
import {
  chmodSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { Accounts } from '../server/accounts.ts'
import { RecentTeams } from '../server/friends.ts'
import { Game } from '../src/sim/game.ts'

const owner = 'a'.repeat(24)
const teammate = 'b'.repeat(24)
const other = 'c'.repeat(24)

async function fixture(t: TestContext) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'friends-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'accounts')
  const store = new Accounts(dir)
  await store.claimHandle(owner, 'Green')
  await store.claimHandle(teammate, 'Blue')
  const file = join(dir, 'friends', owner + '.json')
  // Force a cold handle index, independent of the process-wide directory cache.
  function reopen() {
    const next = join(root, 'restored')
    renameSync(dir, next)
    return new Accounts(next)
  }
  return { store, dir, file, reopen }
}

test('the host suggests only eligible allies and expires access without extending it on repeated settlement', async (t) => {
  const { store } = await fixture(t)
  await store.claimHandle(other, 'Red')
  const bot = 'd'.repeat(24)
  await store.claimHandle(bot, 'Orange')
  let now = 5000
  const recent = new RecentTeams(() => now)
  const frame = new Game({ mode: 'classic', players: [], seed: 2 }).view(0)
  const [me, ally, reserve] = frame.roster.filter((u) => u.team === 0)
  const enemy = frame.roster.find((u) => u.team === 1)!
  me.bot = ally.bot = enemy.bot = false
  reserve.bot = true
  const seats = new Map([[me.id, owner], [ally.id, teammate], [enemy.id, other], [reserve.id, bot]])
  recent.record('round', frame, seats)
  assert.deepEqual(await recent.suggestions(store, owner, 'round'), [])
  frame.winner = 0
  recent.record('round', frame, seats)
  const list = [{ seat: ally.id, name: 'Blue' }]
  assert.deepEqual(await recent.suggestions(store, owner, 'round'), list)
  for (const invalid of [me.id, enemy.id, reserve.id, 123456])
    assert.equal(await recent.add(store, owner, 'round', invalid), false)
  for (const outsider of [other, bot, 'e'.repeat(24)]) {
    assert.deepEqual(await recent.suggestions(store, outsider, 'round'), [])
    assert.equal(await recent.add(store, outsider, 'round', ally.id), false)
  }
  now += 30 * 60_000 - 1
  recent.record('round', frame, seats)
  assert.deepEqual(await recent.suggestions(store, owner, 'round'), list)
  now++
  assert.deepEqual(await recent.suggestions(store, owner, 'round'), [])
  assert.equal(await recent.add(store, owner, 'round', ally.id), false)
})

test('friends are private and one-way, with no account or revision changes', async (t) => {
  const { store, dir, file } = await fixture(t)
  const snapshot = await store.read(owner)
  const records = () => [owner, teammate].map((id) => readFileSync(join(dir, id + '.json')))
  const before = records()
  const version = store.handleVersion
  assert.deepEqual(await store.friends(owner), [])
  assert.equal(await store.setFriend(owner, teammate, true), true)
  assert.equal(await store.setFriend(owner, teammate, true), true)
  const ids = await store.friends(owner)
  assert.deepEqual(ids, [teammate])
  ids.length = 0
  assert.deepEqual(await store.friends(owner), [teammate])
  assert.deepEqual(await store.friends(teammate), [])
  assert.deepEqual(readdirSync(join(dir, 'friends')), [owner + '.json'])
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), [teammate])
  if (process.platform !== 'win32') {
    assert.equal(lstatSync(join(dir, 'friends')).mode & 0o777, 0o700)
    assert.equal(lstatSync(file).mode & 0o777, 0o600)
  }
  assert.deepEqual(await store.read(owner), snapshot)
  assert.deepEqual(records(), before)
  assert.equal(store.handleVersion, version)
})

test('stable friends survive renames, handle reuse and restart, and removal is idempotent', async (t) => {
  const { store, reopen } = await fixture(t)
  await store.setFriend(owner, teammate, true)
  await store.claimHandle(teammate, 'Mint')
  await store.claimHandle(other, 'Blue')
  const restored = reopen()
  assert.deepEqual(await restored.friends(owner), [teammate])
  assert.equal(restored.handleFor(teammate), 'Mint')
  assert.equal(await restored.setFriend(owner, teammate, false), true)
  assert.equal(await restored.setFriend(owner, teammate, false), true)
  assert.deepEqual(await restored.friends(owner), [])
})

test('invalid IDs, self and missing or unclaimed targets cannot be added', async (t) => {
  const { store, dir, reopen } = await fixture(t)
  for (const bad of ['', '../' + owner, owner.slice(1), owner.toUpperCase(), 'g'.repeat(24), owner + '\n']) {
    await assert.rejects(store.friends(bad))
    assert.equal(await store.setFriend(bad, teammate, true), false)
    assert.equal(await store.setFriend(owner, bad, true), false)
    assert.equal(await store.setFriend(owner, bad, false), false)
  }
  assert.equal(await store.setFriend(owner, owner, true), false)
  assert.equal(await store.setFriend(owner, owner, false), false)
  assert.equal(await store.setFriend(owner, other, true), false)
  await store.setActive(other, '1234')
  assert.equal(await store.setFriend(owner, other, true), false)
  assert.deepEqual(await store.friends(owner), [])
  await store.setFriend(owner, teammate, true)
  rmSync(join(dir, teammate + '.json'))
  const restored = reopen()
  assert.equal(await restored.setFriend(owner, teammate, true), false)
  assert.equal(await restored.setFriend(owner, teammate, false), true)
  assert.deepEqual(await restored.friends(owner), [])
})

test('concurrent changes across instances serialize and enforce the 100-friend limit', async (t) => {
  const { store, dir } = await fixture(t)
  const second = new Accounts(dir)
  const ids = Array.from({ length: 100 }, (_, i) => i.toString(16).padStart(24, '0'))
  for (const [i, id] of ids.entries()) await store.claimHandle(id, 'Player' + i)
  const added = await Promise.all(ids.map((id, i) => (i % 2 ? store : second).setFriend(owner, id, true)))
  assert.ok(added.every(Boolean))
  assert.deepEqual(await second.friends(owner), ids)
  assert.equal(await store.setFriend(owner, ids[0], true), true)
  assert.equal(await store.setFriend(owner, teammate, true), false)
  assert.deepEqual(
    await Promise.all([
      store.setFriend(owner, ids[0], false),
      second.setFriend(owner, teammate, true),
      store.friends(owner),
    ]),
    [true, true, [...ids.slice(1), teammate]],
  )
})

test('invalid or unsafe lists fail closed without damaging the list or the account', async (t) => {
  const { store, file } = await fixture(t)
  const snapshot = await store.read(owner)
  await store.setFriend(owner, teammate, true)
  const tooMany = Array.from({ length: 101 }, (_, i) => i.toString(16).padStart(24, '0'))
  for (const raw of [
    '{',
    'null',
    '{}',
    '[0]',
    '["bad"]',
    '[]'.padEnd(4097),
    JSON.stringify([owner]),
    JSON.stringify([teammate, teammate]),
    JSON.stringify(tooMany),
  ]) {
    writeFileSync(file, raw)
    await assert.rejects(store.friends(owner))
    await assert.rejects(store.setFriend(owner, teammate, true))
    assert.equal(readFileSync(file, 'utf8'), raw)
  }
  writeFileSync(file, '[]')
  if (process.platform !== 'win32') {
    chmodSync(file, 0o644)
    await assert.rejects(store.friends(owner))
    await assert.rejects(store.setFriend(owner, teammate, true))
    chmodSync(file, 0o600)
  }
  assert.deepEqual(await store.friends(owner), [])
  assert.deepEqual(await store.read(owner), snapshot)
})
