import assert from 'node:assert/strict'
import test from 'node:test'
import { sceneRatio, shadowSize, RenderBudget, overlayRatio } from '../src/view/quality.ts'
import { DirectionalLight, Vector3 } from 'three'
import { aimSun } from '../src/view/sunlight.ts'

test('full phone density at flagship quality, independent of CSS layout', () => {
  for (const [w, h] of [
    [568, 320],
    [852, 393],
    [393, 852],
    [932, 430],
    [1024, 443],
  ]) {
    assert.equal(sceneRatio(w, h, 3, 0, true), 3)
    assert.equal(sceneRatio(w, h, 3, 0, false), 3)
    assert.equal(sceneRatio(w, h, 4, 0, false), 3)
    assert.equal(sceneRatio(w, h, 1, 0, false), 1)
    assert.equal(sceneRatio(w, h, 3, 1, false), 2)
    assert.equal(sceneRatio(w, h, 3, 2, false), 1.125)
    assert.equal(sceneRatio(w, h, 3, 0, false, true), 2)
    assert.equal(sceneRatio(w, h, 3, 1, false, true), 1.5)
    assert.equal(sceneRatio(w, h, 3, 2, false, true), 1.125)
    assert.equal(sceneRatio(w, h, 3, 0, true, true), 3)
  }
  assert.equal(sceneRatio(1440, 900, 2, 0, false), 2)
  assert.equal(sceneRatio(1920, 1080, 2, 0, true), 2)
  assert(sceneRatio(3840, 2160, 2, 0, false) < 1)
  assert.equal(sceneRatio(1440, 900, 2, 0, false, true), Math.sqrt(3_600_000 / (1440 * 900)))
  assert.deepEqual([shadowSize(0), shadowSize(1), shadowSize(2), shadowSize(0, true)], [1024, 1024, 0, 2048])
})

test('light-space snapping keeps fixed points stable and covers the corners of a wide spectator camera', () => {
  const sun = new DirectionalLight()
  const camera = sun.shadow.camera
  const origin = new Vector3(0, 0, 0)
  const projected = new Vector3()
  for (const [w, h] of [
    [19, 11.4],
    [42, 25],
    [64, 19],
    [12, 19],
  ]) {
    for (const x of [0, 3.719, 75.21]) {
      aimSun(sun, x, 73.124, w, h, 0)
      sun.updateMatrixWorld()
      sun.target.updateMatrixWorld()
      sun.shadow.updateMatrices(sun)
      projected
        .copy(origin)
        .project(camera)
        .multiplyScalar(shadowSize(0) / 2)
      for (const v of [projected.x, projected.y]) assert(Math.abs(v - Math.round(v)) < 1e-7)
      for (const dx of [-w, w])
        for (const dz of [-h, h]) {
          projected.set(x + dx, 0, 73.124 + dz).project(camera)
          assert(projected.toArray().every((value) => Math.abs(value) < 1))
        }
    }
  }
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

test('sustained slow presentation lowers Auto even when the CPU only spends 6 ms drawing', () => {
  const q = new RenderBudget()
  for (const pause of [5, 1, Infinity, NaN]) q.sample(pause, 6)
  assert.equal(q.tier, 0)
  run(q, 60, 2)
  for (const t of [0.967, 1.15, 0.85]) q.sample(t, 6)
  assert.equal(q.tier, 1)
  for (const t of [0.9, 1 / 60, 0.9, 1 / 60, 0.9, 0.9]) q.sample(t, 6)
  assert.equal(q.tier, 2)
  run(q, 60, 24)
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
  assert.equal(overlayRatio(852, 393, 3, false, false), 3)
  assert.equal(overlayRatio(393, 852, 3, true, false), 1.25)
  assert.equal(overlayRatio(3840, 2160, 1, false, false), 1)
  for (const [width, height] of [
    [1194, 834],
    [1512, 982],
  ]) {
    const ratio = overlayRatio(width, height, 3, false, false)
    assert(Math.abs(width * height * ratio ** 2 - 4200000) < 1)
    assert(overlayRatio(width, height, 3, false, true) > ratio)
  }
})
