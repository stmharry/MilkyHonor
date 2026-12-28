import assert from 'node:assert/strict'
import { createHmac, randomBytes } from 'node:crypto'
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { Sessions } from '../server/sessions.ts'

const user = { id: 'ab'.repeat(12), name: 'Alice', picture: 'https://lh3.googleusercontent.com/a/avatar' }
const month = 30 * 24 * 60 * 60_000
const windows = process.platform === 'win32'

function fixture(t: TestContext) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'sessions-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'accounts')
  const store = join(dir, 'sessions')
  const file = join(store, 'sessions.bin')
  const secret = randomBytes(32).toString('hex')
  const clock = { time: 1_700_000_000_000 }
  const start = () => new Sessions(dir, secret, () => clock.time)
  return { root, dir, store, file, secret, clock, start }
}

test('session credentials are opaque, distinct and fixed to 30 days across restarts', async (t) => {
  const { dir, store, file, secret, clock, start } = fixture(t)
  const sessions = start()
  const profile = { ...user, email: 'private@example.test', sub: 'private-sub' }
  const first = sessions.issue(profile)
  profile.name = 'Changed'
  const token = await first
  assert.deepEqual(sessions.lookup(token), user)
  sessions.lookup(token)!.id = 'bad'
  assert.deepEqual(sessions.lookup(token), user)
  clock.time++
  const other = await sessions.issue(user)
  assert.notEqual(token, other)
  assert.match(token, /^[\w-]{43}\.[\w-]{43}$/)
  const bytes = readFileSync(file)
  for (const sensitive of [token, other, ...token.split('.'), secret, profile.email, profile.sub])
    assert(!bytes.includes(sensitive))
  assert.deepEqual(readdirSync(store), ['sessions.bin'])
  if (!windows) {
    for (const path of [dir, store]) assert.equal(lstatSync(path).mode & 0o777, 0o700)
    assert.equal(lstatSync(file).mode & 0o777, 0o600)
  }
  clock.time += month - 2
  const restarted = start()
  assert.deepEqual(restarted.lookup(token), user)
  clock.time++
  assert.equal(restarted.lookup(token), undefined)
  assert.deepEqual(restarted.lookup(other), user)
  clock.time++
  assert.equal(start().lookup(other), undefined)
  await restarted.issue({ ...user, name: 'Bob' })
  assert(!readFileSync(file).includes(user.name))
})

test('invalid credentials cannot access or revoke sessions, and a changed secret invalidates them', async (t) => {
  const { dir, clock, start } = fixture(t)
  const sessions = start()
  const token = await sessions.issue(user)
  const second = await sessions.issue(user)
  for (const bad of [
    '',
    'a'.repeat(2000),
    token.slice(1),
    token + '=',
    token.slice(0, 44) + second.slice(44),
  ]) {
    assert.equal(sessions.lookup(bad), undefined)
    await sessions.revoke(bad)
  }
  assert.equal(sessions.lookup(undefined), undefined)
  assert.deepEqual(sessions.lookup(token), user)
  const rotated = new Sessions(dir, randomBytes(32).toString('hex'), () => clock.time)
  assert.equal(rotated.lookup(token), undefined)
  assert.throws(() => new Sessions(dir, ''))
})

test('overlapping issues and repeated revocations persist together without revoking other devices', async (t) => {
  const { start } = fixture(t)
  const sessions = start()
  const other = start()
  const [a, b, c] = await Promise.all([sessions.issue(user), other.issue(user), sessions.issue(user)])
  const [d] = await Promise.all([
    sessions.issue(user),
    sessions.revoke(a),
    other.revoke(b),
    sessions.revoke(a),
  ])
  for (const store of [sessions, other, start()]) {
    assert.equal(store.lookup(a), undefined)
    assert.equal(store.lookup(b), undefined)
    assert.deepEqual(store.lookup(c), user)
    assert.deepEqual(store.lookup(d), user)
  }
})

test('a modified, truncated or oversized snapshot cannot authenticate a user', async (t) => {
  const { file, start } = fixture(t)
  const token = await start().issue(user)
  const bytes = readFileSync(file)
  bytes.write('Smith', bytes.indexOf(user.name))
  writeFileSync(file, bytes)
  assert.equal(start().lookup(token), undefined)
  truncateSync(file, 15)
  assert.equal(start().lookup(token), undefined)
  truncateSync(file, 9 * 1024 * 1024)
  assert.equal(start().lookup(token), undefined)
})

test('unsafe storage cannot supply a session or redirect private writes', { skip: windows }, async (t) => {
  const { root, store, file, start } = fixture(t)
  const sessions = start()
  const token = await sessions.issue(user)
  chmodSync(file, 0o644)
  assert.equal(start().lookup(token), undefined)
  chmodSync(file, 0o600)
  chmodSync(store, 0o755)
  assert.equal(start().lookup(token), undefined)
  await assert.rejects(sessions.issue(user))
  rmSync(store, { recursive: true })
  const other = join(root, 'other')
  mkdirSync(other, { mode: 0o700 })
  symlinkSync(other, store)
  await assert.rejects(start().issue(user))
  assert.deepEqual(readdirSync(other), [])
})

test('session issuance validates the public identity and avatar allowlist', async (t) => {
  const { start } = fixture(t)
  const sessions = start()
  for (const picture of [
    'https://lh3.googleusercontent.com.invalid/avatar',
    'http://lh3.googleusercontent.com/avatar',
    'https://foo@lh3.googleusercontent.com/a',
    'https://lh3.googleusercontent.com:443/a',
    'https://lh3.googleusercontent.com/a#fragment',
  ])
    await assert.rejects(sessions.issue({ ...user, picture }))
  await assert.rejects(sessions.issue({ ...user, id: 'not-an-account' }))
  await assert.rejects(sessions.issue({ ...user, name: 'a'.repeat(81) }))
  const valid = { ...user, name: '🌙'.repeat(80), picture: '' }
  assert.deepEqual(sessions.lookup(await sessions.issue(valid)), valid)
})

test('failed logout persistence rejects, denies the token in memory and allows a retry', async (t) => {
  const { store, start } = fixture(t)
  const sessions = start()
  const token = await sessions.issue(user)
  const obstruction = join(store, '.sessions.tmp')
  mkdirSync(obstruction)
  await assert.rejects(sessions.revoke(token))
  assert.equal(sessions.lookup(token), undefined)
  rmSync(obstruction, { recursive: true })
  await sessions.revoke(token)
  assert.equal(start().lookup(token), undefined)
})

test('a full store retires the oldest session without growing the snapshot', async (t) => {
  const { file, secret, start } = fixture(t)
  const oldest = await start().issue(user)
  // Seed a signed, full snapshot without issuing thousands of disk writes.
  const [first] = JSON.parse(readFileSync(file).subarray(32).toString())
  const rows = [first]
  for (let i = 1; i < 4096; i++) rows.push({ ...first, key: i.toString(16).padStart(64, '0') })
  const body = Buffer.from(JSON.stringify(rows))
  const tag = createHmac('sha256', secret).update('session-v1:store:').update(body).digest()
  writeFileSync(file, Buffer.concat([tag, body]))
  const sessions = start()
  assert.deepEqual(sessions.lookup(oldest), user)
  const latest = await sessions.issue(user)
  const restarted = start()
  assert.equal(restarted.lookup(oldest), undefined)
  assert.deepEqual(restarted.lookup(latest), user)
  assert.equal(JSON.parse(readFileSync(file).subarray(32).toString()).length, 4096)
})
