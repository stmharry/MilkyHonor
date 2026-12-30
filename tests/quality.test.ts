import assert from 'node:assert/strict'
import test from 'node:test'
import { sceneRatio, shadowSize, densePhone, RenderBudget, overlayRatio } from '../src/view/quality.ts'
import { DirectionalLight, Vector3 } from 'three'
import { aimSun } from '../src/view/sunlight.ts'

test('phone galleries stay at native density within gallery budgets', () => {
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
  }
  assert.equal(sceneRatio(1440, 900, 2, 0, false), 2)
  assert.equal(sceneRatio(1920, 1080, 2, 0, true), 2)
  assert(sceneRatio(3840, 2160, 2, 0, false) < 1)
  assert.deepEqual([shadowSize(0), shadowSize(1), shadowSize(2), shadowSize(0, true)], [1024, 768, 0, 2048])
})

test('battle scene, ink and shadows scale together across quality settings', () => {
  for (const [w, h, dpr, phone] of [
    [874, 402, 3, true],
    [568, 320, 3, true],
    [393, 852, 3, true],
    [1024, 443, 3, true],
    [852, 393, 3, true],
    [932, 430, 3, true],
    [1100, 500, 3, true], // Detail reaches the pixel limit before 2.25×.
    [1440, 900, 2, false],
    [1920, 1080, 1, false],
    [1920, 1080, 2, false],
    [3840, 2160, 2, false], // Even Detail can have a sub-native scene or overlay.
  ] as const) {
    const label = `${w}×${h} @${dpr}`
    assert.equal(densePhone(w, h, dpr), phone, label)
    const cap = (pixels: number) => Math.sqrt(pixels / (w * h))
    let previous = [Infinity, Infinity, Infinity]
    // Low Auto and Battery share tier 2 and the same inputs to all three functions.
    for (const [tier, detail, expectedScene, inkCap, shadow] of [
      [
        0,
        true,
        phone ? Math.min(2.25, cap(2_250_000)) : Math.min(dpr, 3, cap(8_400_000)),
        Math.min(2, cap(6_300_000)),
        phone ? 1536 : 2048,
      ],
      [0, false, Math.min(dpr, 2, cap(3_600_000)), 1.75, 1024],
      [1, false, Math.min(dpr, 1.5, cap(2_100_000)), 1.5, 768],
      [2, false, Math.min(dpr, 1.125, cap(1_000_000)), 1.125, 0],
    ] as const) {
      const scene = sceneRatio(w, h, dpr, tier, detail, true)
      const ink = overlayRatio(w, h, dpr, tier, detail)
      const actual = [scene, ink, shadowSize(tier, detail, phone)]
      assert(ink <= scene, label + ' field-ink ' + ink + ' exceeds scene ' + scene + ' at tier ' + tier)
      assert.deepEqual(actual, [expectedScene, Math.min(inkCap, expectedScene), shadow], label)
      assert(actual.every((value, i) => value <= previous[i]), label)
      if (phone && !detail && tier === 0) assert(scene < previous[0], label)
      previous = actual
    }
  }
})

test('Detail stays above Auto on dense phones and preserves desktop and tablet budgets', () => {
  for (const [w, h] of [[874, 402], [402, 874], [1100, 500]]) {
    assert(densePhone(w, h, 3))
    assert(!densePhone(w, h, 2))
    const d = sceneRatio(w, h, 3, 0, true, true)
    assert(d > 2 && d <= 2.25)
    assert(Math.floor(d * w) * Math.floor(d * h) <= 2_250_000)
    assert.equal(sceneRatio(w, h, 2.1, 0, true, true), Math.min(d, 2.1))
    assert.equal(sceneRatio(w, h, 2, 0, true, true), 2)
  }
  assert.equal(sceneRatio(1024, 768, 3, 0, true, true), 3)
  assert.equal(sceneRatio(1920, 1080, 2, 0, true, true), 2)
  assert.equal(sceneRatio(1440, 900, 3, 0, true, true), Math.sqrt(8_400_000 / (1440 * 900)))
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
    for (const tier of [0, 1] as const)
      for (const x of [0, 3.719, 75.21]) {
        aimSun(sun, x, 73.124, w, h, tier)
        sun.updateMatrixWorld()
        sun.target.updateMatrixWorld()
        sun.shadow.updateMatrices(sun)
        projected
          .copy(origin)
          .project(camera)
          .multiplyScalar(shadowSize(tier) / 2)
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

test('sustained GPU pressure sheds fill in the low fifties while retaining shadows', () => {
  const q = new RenderBudget()
  run(q, 55, 10, 3.5)
  assert.equal(q.tier, 0)
  run(q, 51, 1, 3.5)
  assert.equal(q.tier, 0)
  run(q, 53, 3, 3.5)
  assert.equal(q.tier, 1)
  run(q, 51, 12, 3.5)
  run(q, 56, 20, 3.5)
  assert.equal(q.tier, 1)
  run(q, 60, 12, 3.5)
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

test('field ink respects fractional DPR and follows the scene below one CSS pixel', () => {
  assert.equal(overlayRatio(402, 874, 3, 2, false), 1.125)
  assert.equal(overlayRatio(874, 402, 1.25, 0, false), 1.25)
  for (const tier of [0, 1, 2] as const) {
    for (const width of [874, 1512, 1920, 3840]) {
      const scene = sceneRatio(width, 982, 3, tier, false, true)
      assert.equal(overlayRatio(width, 982, 3, tier, false), Math.min(1.75, scene))
    }
  }
})
