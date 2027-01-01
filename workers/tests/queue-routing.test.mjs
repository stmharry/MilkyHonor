import assert from 'node:assert/strict'
import test from 'node:test'
import { queueShard, queueStub, roomHint } from '../queue-routing.ts'

const regions = ['wnam', 'enam', 'weur', 'eeur', 'apac', 'oc', 'sam', 'afr', 'me']

test('only explicit regional mode with a known hint leaves the global queue', () => {
  assert.equal(queueShard(), 'global')
  for (const mode of [undefined, null, 'global', 'unknown', 'Regional', true, ['regional']])
    assert.equal(queueShard(mode, 'apac'), 'global')
  for (const hint of [undefined, null, '', 'unknown', 'APAC', 'constructor', '__proto__', 1, ['oc'], {}])
    assert.equal(queueShard('regional', hint), 'global')
  for (const region of regions) assert.equal(queueShard('regional', region), region)
})

test('queue lookup passes placement options only for regional shards', () => {
  const calls = []
  const stub = {}
  const namespace = {
    getByName(...args) {
      calls.push(args)
      return stub
    },
  }
  assert.equal(queueStub(namespace, 'global'), stub)
  for (const region of regions) assert.equal(queueStub(namespace, region), stub)
  assert.deepEqual(calls, [['global'], ...regions.map((region) => [region, { locationHint: region }])])
})

test('global rooms use the most common known hint and break ties alphabetically', () => {
  assert.equal(roomHint('global', []), undefined)
  assert.equal(roomHint('global', [undefined]), undefined)
  assert.equal(roomHint('global', ['apac', 'weur', undefined, 'weur']), 'weur')
  assert.equal(roomHint('global', ['weur', 'apac']), 'apac')
  assert.equal(roomHint('global', ['apac', 'weur']), 'apac')
})

test('regional rooms stay on their shard regardless of seat hints', () => {
  for (const region of regions) {
    assert.equal(roomHint(region, []), region)
    assert.equal(roomHint(region, ['me', 'me', 'oc']), region)
  }
})
