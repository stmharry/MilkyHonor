import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isUpdate, readBuild, reloadKey, reserveReload, updateAction } from '../src/build.ts'

const here = { version: '1.4.9', fingerprint: 'a'.repeat(20) }
const next = { version: '1.4.10', fingerprint: 'b'.repeat(20) }
const patch = { version: here.version, fingerprint: 'c'.repeat(20) }

test('release checks reject invalid manifests, downgrades and identical builds', () => {
  for (const value of [
    null,
    {},
    '<html>',
    { ...here, version: 'latest' },
    { ...here, version: 7 },
    { ...here, fingerprint: '0'.repeat(19) },
    { ...here, fingerprint: '../../another-server' },
  ])
    assert.equal(readBuild(value), undefined)
  assert.deepEqual(readBuild({ ...here, revision: 'another-commit', assets: [] }), here)
  assert.equal(isUpdate(here, here), false)
  assert.equal(isUpdate(next, here), false)
  assert.equal(isUpdate(here, next), true)
  assert.equal(isUpdate(here, patch), true)
})

test('a room version error alone can never select a target or authorize navigation', () => {
  for (const response of [undefined, here, { ...next, version: '1.3.9' }]) {
    for (const worker of [undefined, next, here, 'no-worker'] as const) {
      assert.equal(updateAction(here, response, worker, false, true), 'mismatch')
      assert.equal(updateAction(here, response, worker, false, false), 'none')
      assert.equal(updateAction(here, response, worker, true, true), 'none')
    }
  }
})

test('HTTP can update directly, while a worker must confirm the exact origin build first', () => {
  for (const release of [patch, next]) {
    for (const rejected of [false, true]) {
      for (const worker of [undefined, here, { ...release, fingerprint: here.fingerprint }]) {
        assert.equal(updateAction(here, release, worker, false, rejected), 'install')
      }
      for (const worker of [release, 'no-worker'] as const) {
        assert.equal(updateAction(here, release, worker, true, rejected), 'queued')
        assert.equal(updateAction(here, release, worker, false, rejected), 'reload')
      }
    }
  }
})

test('a tab remembers every attempted target for a minute, even across alternating CDN responses', () => {
  const records = new Map<string, string>()
  const store = {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => {
      records.set(key, value)
    },
  }
  assert(reserveReload(next, store, 1000))
  assert(!reserveReload(next, store, 1001))
  assert(reserveReload(patch, store, 2000))
  assert(!reserveReload(next, store, 60999))
  assert(reserveReload(next, store, 61000))
  assert(!reserveReload(patch, store, 61001))
  assert.equal(records.size, 1)
  assert(records.has(reloadKey))
})

test('blocked, corrupt or silently ignored storage requires explicit user action', () => {
  const blocked = () => {
    throw Error('disabled')
  }
  const skip = () => {}
  for (const store of [
    { getItem: blocked, setItem: skip },
    { getItem: () => null, setItem: blocked },
    { getItem: () => null, setItem: skip },
    { getItem: () => '{', setItem: skip },
  ])
    assert(!reserveReload(next, store, 10))
})
