import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { emailDigest } from '../../server/google.ts'
import { D1Sessions, readSessionIdentity } from '../sessions.ts'

const user = { id: 'a'.repeat(24), name: 'Player', picture: '' }
const digest = emailDigest('key', ' Player@EXAMPLE.TEST ')

test('email digest normalizes case and whitespace under a dedicated domain', () => {
  assert.equal(digest, createHmac('sha256', 'key').update('milky-honor:email:v1\0player@example.test').digest('hex'))
  assert.notEqual(digest, emailDigest('other', 'player@example.test'))
})

test('stored identities reject malformed private fields, extra fields and unsafe profiles', () => {
  for (const data of ['{', 'null', '[]', '{}']) assert.equal(readSessionIdentity(data), undefined)
  for (const patch of [
    { emailDigest: null }, { emailDigest: 'f'.repeat(63) }, { emailDigest: 'A'.repeat(64) },
    { emailDigest: digest, extra: true }, { id: '' }, { name: 'player@example.test' },
    { picture: 'https://lh3.googleusercontent.com/player%40example.test' },
  ]) assert.equal(readSessionIdentity(JSON.stringify({ ...user, ...patch })), undefined)
})

test('legacy and private identities share one socket query and public lookup strips the digest', async t => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(`CREATE TABLE sessions (key, expires, data);
    CREATE TABLE accounts (id, data, revision);
    CREATE TABLE handles (account_id, key, name);`)
  let reads = 0
  const sessions = new D1Sessions({
    prepare(sql) {
      const statement = db.prepare(sql)
      return { bind: (...args) => ({
        run: () => statement.run(...args),
        first() {
          reads++
          return statement.get(...args)
        },
      }) }
    },
    batch: statements => statements.map(statement => statement.run()),
  }, 'key')
  await assert.rejects(sessions.issue({ ...user, extra: true }), /Invalid session identity/)
  for (const fields of [{}, { emailDigest: digest }]) {
    const token = await sessions.issue({ ...user, ...fields })
    assert.deepEqual(await sessions.lookup(token), user)
    reads = 0
    const session = await sessions.inspectSocket(token)
    assert.equal(reads, 1)
    assert.deepEqual(session.user, user)
    assert.equal(session.emailDigest, fields.emailDigest)
    assert.deepEqual(JSON.parse(session.row.identity), { ...user, ...fields })
    assert.deepEqual(readSessionIdentity(session.row.identity), { user, ...fields })
  }
})
