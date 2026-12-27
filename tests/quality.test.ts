import assert from 'node:assert/strict'
import test from 'node:test'
import { compactCrowd, RenderBudget, overlayRatio } from '../src/view/quality.ts'

test('crowd detail tracks actual render pixels per metre and preserves the Detail setting', () => {
  const phone = 393 / 17.5
  assert.equal(compactCrowd(0, false, phone), true)
  assert.equal(compactCrowd(0, false, phone * 2), false)
  assert.equal(compactCrowd(1, false, phone * 1.5), true)
  assert.equal(compactCrowd(0, true, phone), false)
  assert.equal(compactCrowd(0, false, 900 / 17.5), false)
  assert.equal(compactCrowd(0, false, 720 / 30), true)
})

function run(q: RenderBudget, fps: number, seconds: number, workMs = 5) {
  for (let i = 0; i < fps * seconds; i++) q.sample(1 / fps, workMs)
}

test('auto steps down resolution before shadows and recovers gradually', () => {
  const q = new RenderBudget()
  for (let i = 0; i < 300; i++) q.sample(i % 30 ? 1 / 60 : 1, 4)
  assert.equal(q.tier, 0)
  run(q, 45, 3)
  assert.equal(q.tier, 1)
  run(q, 50, 15)
  assert.equal(q.tier, 1)
  run(q, 38, 4)
  assert.equal(q.tier, 2)
  run(q, 60, 11)
  assert.equal(q.tier, 1)
  run(q, 60, 12)
  assert.equal(q.tier, 0)
})

test('a stable idle 30 Hz display keeps shadows, a busy 30 Hz renderer releases them', () => {
  const q = new RenderBudget()
  run(q, 30, 60)
  assert.equal(q.tier, 1)
  run(q, 30, 4, 19)
  assert.equal(q.tier, 2)
})

test('failed attempts to restore shadows back off instead of flipping every twelve seconds', () => {
  const q = new RenderBudget()
  run(q, 22, 6)
  assert.equal(q.tier, 2)
  let flips = 0
  for (let sec = 0; sec < 60; sec++) {
    const before: number = q.tier
    run(q, q.tier === 2 ? 60 : 35, 1)
    if (before !== q.tier) flips++
  }
  assert.equal(flips, 4)
})

test('fog and labels keep phone DPR, constrain Retina backing area and retain CSS pixel legibility', () => {
  assert.equal(overlayRatio(852, 393, 3, false, false), 2)
  assert.equal(overlayRatio(393, 852, 3, true, false), 1.25)
  assert.equal(overlayRatio(3840, 2160, 1, false, false), 1)
  for (const [width, height] of [
    [1194, 834],
    [1512, 982],
  ]) {
    const ratio = overlayRatio(width, height, 2, false, false)
    assert(Math.abs(width * height * ratio ** 2 - 2550000) < 1)
    assert(overlayRatio(width, height, 2, false, true) > ratio)
  }
})
