import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { copyFileSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { Accounts } from '../server/accounts.ts'
import { Sessions } from '../server/sessions.ts'
import { handleKey, parseHandle } from '../src/handle.ts'
import type { Outcome } from '../src/progression.ts'

const id = 'a'.repeat(24)
const other = 'b'.repeat(24)
const third = 'c'.repeat(24)
const available = { valid: true, available: true }
const taken = { valid: true, available: false, reason: 'taken' }
const now = () => 1_800_000_000_000
const win = (name: string): Outcome => ({
  id: randomUUID(),
  name,
  hero: 'frog',
  ranked: true,
  won: true,
  medal: '',
  afk: false,
  underdog: false,
  opponentMmr: 1000,
})

function directory(t: TestContext) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'handles-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('handle checks and claims enforce 1–14 visible code points without truncating or coercing', async (t) => {
  const store = new Accounts(directory(t), now)
  await store.ready()
  const max = '🐸'.repeat(14)
  for (const value of [
    undefined,
    null,
    123,
    false,
    ['Green'],
    { name: 'Green' },
    '',
    '   ',
    max + 'a',
    'a\0b',
    'a\nb',
    'a\u2028b',
    'a\u202eb',
    'a\u200bb',
    '\u200b',
    '\ud800',
    'a@b',
    'a＠b',
    'a﹫b',
  ]) {
    assert.equal(parseHandle(value), '', JSON.stringify(value))
    assert.deepEqual(await store.checkHandle(id, value), {
      valid: false,
      available: false,
      reason: 'invalid',
    })
    assert.deepEqual(await store.claimHandle(id, value), { error: 'invalid' })
  }
  for (const name of ['🐸', max]) {
    assert.equal(parseHandle(' ' + name + ' '), name)
    assert.deepEqual(await store.checkHandle(id, name), available)
  }
  assert.equal(store.handleFor(id), undefined)
  assert.equal((await store.read(id)).profile, null)
  assert.deepEqual(await store.claimHandle(id, ' ' + max + ' '), { handle: max })
  assert.equal((await store.read(id)).handle, max)
})

test('concurrent equivalent claims across accounts and instances have exactly one owner', async (t) => {
  const dir = directory(t)
  const first = new Accounts(dir, now)
  const second = new Accounts(dir, now)
  await Promise.all([first.ready(), second.ready()])
  const requests = [
    { store: first, user: id, name: ' Green ' },
    { store: first, user: other, name: 'green' },
    { store: second, user: third, name: 'ＧＲＥＥＮ' },
  ]
  for (const { store, user, name } of requests) {
    assert.equal(handleKey(name), 'green')
    assert.deepEqual(await store.checkHandle(user, name), available)
  }
  const results = await Promise.all(requests.map(({ store, user, name }) => store.claimHandle(user, name)))
  assert.equal(results.filter((result) => 'handle' in result).length, 1)
  for (const [i, { user, name }] of requests.entries()) {
    const won = 'handle' in results[i]
    const handle = won ? name.trim() : undefined
    assert.deepEqual(results[i], won ? { handle } : { error: 'taken' })
    for (const store of [first, second]) {
      assert.equal(store.handleFor(user), handle)
      assert.deepEqual(await store.checkHandle(user, 'GREEN'), won ? available : taken)
    }
    assert.equal((await second.read(user)).handle, handle)
  }
})

test('renames retain ownership on failure and release the old key only after success', async (t) => {
  const dir = directory(t)
  const store = new Accounts(dir, now)
  await store.ready()
  assert.deepEqual(await store.claimHandle(id, ' Green  '), { handle: 'Green' })
  assert.deepEqual(await store.claimHandle(other, 'Blue'), { handle: 'Blue' })
  const first = await store.read(id)
  assert.equal(first.welcomeGranted, true)
  assert.equal(first.profile?.coins, 480)
  assert.deepEqual(await store.claimHandle(id, 'bLue'), { error: 'taken' })
  assert.deepEqual(await store.claimHandle(id, 'bad@name'), { error: 'invalid' })
  assert.deepEqual(await store.read(id), first)

  const file = join(dir, id + '.json')
  const bytes = readFileSync(file)
  writeFileSync(file, '{')
  await assert.rejects(store.claimHandle(id, 'Mint'))
  writeFileSync(file, bytes)
  assert.equal(store.handleFor(id), 'Green')
  assert.deepEqual(await store.checkHandle(other, 'Mint'), available)
  assert.deepEqual(await store.claimHandle(other, 'green'), { error: 'taken' })
  assert.deepEqual(await store.claimHandle(id, 'GREEN'), { handle: 'GREEN' })
  assert.deepEqual(await store.checkHandle(other, 'Green'), taken)
  assert.deepEqual(await store.claimHandle(id, 'Mint'), { handle: 'Mint' })
  assert.deepEqual(await store.claimHandle(other, 'green'), { handle: 'green' })
  assert.deepEqual(await store.checkHandle(id, 'blue'), available)
  assert.equal((await store.read(id)).profile?.coins, 480)
})

test('startup restores explicit claims from account files and leaves game and provider names free', async (t) => {
  const source = directory(t)
  const store = new Accounts(source, now)
  await store.ready()
  await store.settle(id, win('GameName'))
  assert.deepEqual(await store.claimHandle(other, 'Ｇreen'), { handle: 'Ｇreen' })

  // A different directory forces startup to rebuild ownership without the live registry.
  const dir = directory(t)
  for (const user of [id, other]) {
    const file = user + '.json'
    copyFileSync(join(source, file), join(dir, file))
  }
  const sessions = new Sessions(dir, randomUUID(), now)
  await sessions.issue({ id, name: 'ProviderName', picture: '' })
  const restored = new Accounts(dir, now)
  await restored.ready()
  assert.equal(restored.handleFor(other), 'Ｇreen')
  assert.equal(restored.handleFor(id), undefined)
  assert.equal((await restored.read(id)).handle, undefined)
  assert.deepEqual(await restored.claimHandle(id, 'green'), { error: 'taken' })
  assert.deepEqual(await restored.claimHandle(third, 'GameName'), { handle: 'GameName' })
  assert.deepEqual(await restored.claimHandle(other, 'ProviderName'), { handle: 'ProviderName' })
  assert.equal(store.handleFor(other), 'Ｇreen')
})

test('cached standings reflect claims and renames immediately despite stale saves and match names', async (t) => {
  const store = new Accounts(directory(t), now)
  await store.ready()
  const before = await store.settle(id, win('Guest'))
  assert.ok(before.profile)
  const board = async (name: string) => {
    const { me, top } = await store.leaderboard(id)
    assert.equal(me?.name, name)
    assert.equal(top[0]?.name, name)
  }
  await board('Guest')
  assert.deepEqual(await store.claimHandle(id, 'Green'), { handle: 'Green' })
  await board('Green')
  assert.deepEqual(await store.claimHandle(id, 'Mint'), { handle: 'Mint' })
  await board('Mint')
  const stale = await store.write(id, before.profile, before.revision)
  assert.equal(stale.handle, 'Mint')
  const saved = await store.write(id, before.profile, stale.revision)
  assert.ok(!saved.conflict)
  assert.equal(saved.handle, 'Mint')
  const settled = await store.settle(id, win('Green'))
  assert.equal(settled.handle, 'Mint')
  assert.equal(settled.profile?.coins, 480 + 2 * 100 + 80)
  assert.equal((await store.read(id)).handle, 'Mint')
  await board('Mint')
})
