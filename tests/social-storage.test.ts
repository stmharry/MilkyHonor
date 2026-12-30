import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { Accounts } from '../server/accounts.ts'
import { prices } from '../src/meta/cosmetics.ts'
import type { SocialAction } from '../src/social.ts'

const [a, b, c] = ['a', 'b', 'c'].map((s) => s.repeat(24))
async function get(store: Accounts, owner: string, action?: SocialAction) {
  const reply = await store.social(owner, action)
  assert.ok(reply.ok, JSON.stringify(reply))
  return reply.state
}

async function fixture(t: TestContext) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'social-files-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'accounts')
  const original = new Accounts(dir)
  for (const [id, name] of [
    [a, 'Mint'],
    [b, 'Cloud'],
    [c, 'Lotus'],
  ])
    await original.claimHandle(id, name)
  const file = (id: string) => join(dir, 'friends', id + '.json')
  mkdirSync(join(dir, 'friends'), { mode: 0o700, recursive: true })
  const seed = (id: string, list: string[]) => writeFileSync(file(id), JSON.stringify(list), { mode: 0o600 })
  function restart() {
    const path = join(root, randomUUID())
    renameSync(dir, path)
    return { store: new Accounts(path), path }
  }
  return { original, dir, seed, restart }
}

test('reciprocal and one-sided legacy lists migrate without rewriting, even with a retired ID and a renamed handle', async (t) => {
  const { seed, restart } = await fixture(t)
  const gone = 'd'.repeat(24)
  seed(a, [b, c, gone])
  seed(b, [a])
  const { store, path } = restart()
  const mint = await get(store, a)
  assert.deepEqual(
    mint.friends.map((f) => f.name),
    ['Cloud'],
  )
  assert.deepEqual(mint.outgoing, ['Lotus'])
  assert.deepEqual((await get(store, c)).incoming, ['Mint'])
  assert.deepEqual((await get(store, c)).friends, [])
  assert.deepEqual(await store.friends(a), [b, c, gone])
  assert.equal(readFileSync(join(path, 'friends', a + '.json'), 'utf8'), JSON.stringify([b, c, gone]))
  await store.claimHandle(a, '薄荷')
  await store.claimHandle(b, 'Mint')
  assert.deepEqual((await get(store, c)).incoming, ['薄荷'])
  assert.deepEqual(
    (await get(store, c, { kind: 'accept', name: '薄荷' })).friends.map((f) => f.name),
    ['薄荷'],
  )
  assert.deepEqual(
    (await get(store, a, { kind: 'remove', name: 'mInT' })).friends.map((f) => f.name),
    ['Lotus'],
  )
  assert.deepEqual(await store.friends(a), [c, gone])
  assert.deepEqual(await store.friends(b), [])
  assert.deepEqual((await get(store, b)).friends, [])
  for (const id of [a, b, c, gone]) assert(!JSON.stringify(mint).includes(id))
})

test('an exact name matches case-insensitively, requests cross safely and unilateral cancellation cannot unfriend', async (t) => {
  const { original, dir } = await fixture(t)
  const second = new Accounts(dir)
  assert.deepEqual(await original.social(a, { kind: 'request', name: 'Clo' }), {
    ok: false,
    error: 'not_found',
  })
  await Promise.all([
    get(original, a, { kind: 'request', name: 'clOud' }),
    get(second, b, { kind: 'request', name: 'MINT' }),
  ])
  for (const kind of ['cancel', 'decline', 'request'] as const)
    assert.equal((await original.social(a, { kind, name: 'Cloud' })).ok, false)
  assert.deepEqual(
    (await get(second, b)).friends.map((f) => f.name),
    ['Mint'],
  )
  assert.deepEqual(await original.social(a, { kind: 'request', name: 'Cloud' }), {
    ok: false,
    error: 'already_friends',
  })
  assert.deepEqual((await get(second, c)).friends, [])
  assert.deepEqual(await second.social(c, { kind: 'owned', name: 'Mint' }), {
    ok: false,
    error: 'not_friends',
  })
})

test('a legacy player at the outgoing limit keeps every request and can free a slot', async (t) => {
  const { seed, restart } = await fixture(t)
  seed(a, [c, ...Array.from({ length: 99 }, (_, i) => i.toString(16).padStart(24, '0'))])
  const { store } = restart()
  assert.deepEqual(await store.social(a, { kind: 'request', name: 'Cloud' }), {
    ok: false,
    error: 'limit_reached',
  })
  assert.equal((await store.friends(a)).length, 100)
  await get(store, a, { kind: 'cancel', name: 'Lotus' })
  assert.deepEqual((await get(store, a, { kind: 'request', name: 'Cloud' })).outgoing, ['Cloud'])
})

test('restarting between wallet renames rolls the paid gift forward once, before an ordinary wallet read', async (t) => {
  const { original, dir, restart } = await fixture(t)
  await get(original, a, { kind: 'request', name: 'Cloud' })
  await get(original, b, { kind: 'accept', name: 'Mint' })
  const old = (id: string) => readFileSync(join(dir, id + '.json'))
  const before = [old(a), old(b)]
  const balance = (await original.read(a)).profile!.coins
  const gift = { kind: 'gift', name: 'Cloud', item: 'mint' } as const
  const { sent } = await get(original, a, gift)
  const marker = join(dir, '.social-' + randomUUID() + '.json')
  const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
  // Model an interruption just after installing the payer. Every other
  // staged byte comes from the real transaction above.
  const entries = [a, b, 'gifts/' + a, 'gifts/' + b].map((id, i) => {
    const path = id + '.json'
    const file = join(dir, path)
    const after = hash(readFileSync(file))
    if (i !== 0) {
      renameSync(file, marker + '.' + i + '.tmp')
      if (before[i]) writeFileSync(file, before[i], { mode: 0o600 })
    }
    return { path, after, before: before[i] ? hash(before[i]) : null }
  })
  writeFileSync(marker, JSON.stringify(entries), { mode: 0o600 })
  const { store, path } = restart()
  const [payer, recipient] = await Promise.all([store.read(a), new Accounts(path).read(b)])
  assert.equal(payer.profile!.coins, balance - prices.mint)
  assert(recipient.profile!.owned.includes('mint'))
  assert.deepEqual((await get(store, a)).sent, sent)
  assert.equal((await get(store, b)).received[0].id, sent[0].id)
  assert.deepEqual(await store.social(a, gift), { ok: false, error: 'owned' })
  assert.equal((await store.read(a)).profile!.coins, balance - prices.mint)
  assert(!readdirSync(path).some((f) => f.startsWith('.social-')))
})

test('a damaged transaction or mailbox fails closed without rewriting either account', async (t) => {
  const { dir, original, restart } = await fixture(t)
  await get(original, a, { kind: 'request', name: 'Cloud' })
  await get(original, b, { kind: 'accept', name: 'Mint' })
  const file = join(dir, 'gifts', b + '.json')
  writeFileSync(file, '{}', { mode: 0o600 })
  const before = await original.read(a)
  await assert.rejects(original.social(a, { kind: 'gift', name: 'Cloud', item: 'mint' }))
  assert.deepEqual(await original.read(a), before)
  assert.equal(readFileSync(file, 'utf8'), '{}')
  if (process.platform !== 'win32') {
    chmodSync(file, 0o644)
    await assert.rejects(original.social(b))
  }
  const marker = '.social-' + randomUUID() + '.json'
  const source = readFileSync(join(dir, a + '.json'))
  writeFileSync(
    join(dir, marker),
    JSON.stringify([{ path: a + '.json', after: 'a'.repeat(64), before: null }]),
    { mode: 0o600 },
  )
  const { store, path } = restart()
  await assert.rejects(store.read(b))
  await assert.rejects(store.read(a))
  assert.deepEqual(readFileSync(join(path, a + '.json')), source)
  assert(existsSync(join(path, marker)))
})
