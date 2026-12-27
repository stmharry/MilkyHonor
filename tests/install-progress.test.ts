import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readInstallProgress } from '../src/install-progress.ts'

const target = { version: '2.5.5', fingerprint: 'b'.repeat(20) }
const milestone = { type: 'offline-progress', ...target, done: 2, total: 3 }

test('progress follows one build and installer, including first and last milestones', () => {
  const start = readInstallProgress({ ...milestone, done: 0 }, target)
  assert.equal(start?.percent, 0)
  const partial = readInstallProgress(milestone, target, start)
  assert.equal(partial?.percent, 66)
  for (const change of [
    { version: '2.5.4', done: 3 },
    { fingerprint: 'c'.repeat(20), done: 3 },
    { done: 3, total: 4 },
    { done: 2 },
    { done: 1 },
  ])
    assert.equal(readInstallProgress({ ...milestone, ...change }, target, partial), undefined)
  assert.equal(readInstallProgress({ ...milestone, done: 3 }, target, partial)?.percent, 100)
  // A retry has no previous count and may first be observed partway through.
  assert.equal(readInstallProgress({ ...milestone, done: 1 }, target)?.percent, 33)
})

test('invalid counts cannot start progress or report an early completion', () => {
  for (const invalid of [undefined, null, '3', NaN, Infinity, -1, 2.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(readInstallProgress({ ...milestone, done: invalid }, target), undefined)
    assert.equal(readInstallProgress({ ...milestone, total: invalid }, target), undefined)
  }
  assert.equal(readInstallProgress({ ...milestone, done: 0, total: 0 }, target), undefined)
  assert.equal(readInstallProgress({ ...milestone, done: 4 }, target), undefined)
  const total = Number.MAX_SAFE_INTEGER
  assert.equal(readInstallProgress({ ...milestone, total, done: total - 1 }, target)?.percent, 99)
})
