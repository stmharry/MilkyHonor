import assert from 'node:assert/strict'
import { test } from 'node:test'
import { database } from '../db.ts'

test('only the exact string 1 enables sessions', () => {
  const DB = { withSession: () => assert.fail('unexpected session') }
  for (const flag of [undefined, '', '0', 'true', ' 1', '1 ', 1, true])
    assert.equal(database({ DB, D1_READ_REPLICAS: flag }), DB)
})

test('each operation starts an independent first-primary session', () => {
  const calls = []
  const DB = {
    withSession(constraint) {
      calls.push(constraint)
      return { prepare() {}, batch() {} }
    },
  }
  const env = { DB, D1_READ_REPLICAS: '1' }
  const first = database(env)
  const second = database(env)
  assert.notEqual(first, second)
  assert.deepEqual(calls, ['first-primary', 'first-primary'])
})

test('a batch and subsequent read use the same session for read-your-writes', async () => {
  let sessions = 0
  const DB = {
    withSession() {
      sessions++
      let value = 0
      return {
        prepare: () => ({ first: async () => value, run: async () => ++value }),
        batch: async (statements) => Promise.all(statements.map((statement) => statement.run())),
      }
    },
  }
  const db = database({ DB, D1_READ_REPLICAS: '1' })
  await db.batch([db.prepare('UPDATE counter SET value = value + 1')])
  assert.equal(await db.prepare('SELECT value FROM counter').first('value'), 1)
  assert.equal(sessions, 1)
})
