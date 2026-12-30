import assert from 'node:assert/strict'
import test from 'node:test'
import { FramePacer } from '../src/view/frame-pacer.ts'
import { RenderBudget } from '../src/view/quality.ts'
import { Surface } from '../src/view/surface.ts'

test('presentation follows the cap across fractional, matching and faster refresh rates', () => {
  for (const cap of [30, 60] as const) {
    for (const hz of [30, 59.94, 60, 75, 90, 119.88, 120, 144]) {
      const pacer = new FramePacer()
      const budget = new RenderBudget()
      const label = `${cap} FPS at ${hz} Hz`
      const steps = Math.round(hz) * 60
      const stride = Math.max(1, Math.round(hz) / cap)
      let previous = 0
      let lastTime = 0
      let count = 0
      for (let i = 0; i < steps; i++) {
        const time = (i * 1000) / hz + 0.7 * Math.sin(i)
        if (!pacer.present(time, cap)) continue
        if (count) {
          const gap = i - previous
          assert(gap === Math.floor(stride) || gap === Math.ceil(stride), `${label} gap ${gap}`)
          budget.sample((time - lastTime) / 1000, 5, cap)
        }
        previous = i
        lastTime = time
        count++
      }
      assert.equal(count, Math.min(steps, cap * 60), label)
      assert.equal(budget.tier, hz === 30 && cap === 60 ? 1 : 0, label)
    }
  }
})

test('a stall drops missed frames and starts a new cadence immediately', () => {
  for (const cap of [30, 60] as const) {
    const pacer = new FramePacer()
    const period = 1000 / cap
    assert(pacer.present(0, cap))
    assert(!pacer.present(period / 2, cap))
    assert(pacer.present(987, cap))
    assert(!pacer.present(987 + period / 2, cap))
    assert(pacer.present(987 + period, cap))
  }
})

test('cap changes and a foreground reset present on the first callback', () => {
  const pacer = new FramePacer()
  assert(pacer.present(100, 30))
  assert(!pacer.present(108, 30))
  assert(pacer.present(116, 60))
  assert(pacer.present(124, 30))
  assert(!pacer.present(132, 30))
  pacer.reset()
  assert(pacer.present(140, 30))
  assert(!pacer.present(140, 30))
  assert(!pacer.present(NaN, 30))
  assert(pacer.present(173, 30))
})

test('Auto keeps full quality for intentional 30 FPS and starts a fresh window on cap changes', () => {
  const surface: Surface = Object.assign(Object.create(Surface.prototype), { size() {} })
  surface.quality('auto')
  for (let i = 0; i < 600; i++) surface.sample(1 / 30, 19, 30)
  assert.equal(surface.tier, 0)
  for (let i = 0; i < 90; i++) surface.sample(1 / 30, 5, 60)
  assert.equal(surface.tier, 1)
  for (let i = 0; i < 360; i++) surface.sample(1 / 30, 19, 30)
  assert.equal(surface.tier, 0)
})

test('Auto still sheds resolution and shadows for sustained slow draws and repeated stalls at 30 FPS', () => {
  const budget = new RenderBudget()
  budget.sample(1, 4, 30)
  for (let i = 0; i < 90; i++) budget.sample(1 / 30, 4, 30)
  assert.equal(budget.tier, 0)
  for (let i = 0; i < 60; i++) budget.sample(1 / 20, 4, 30)
  assert.equal(budget.tier, 1)
  for (let i = 0; i < 3; i++) budget.sample(0.6, 4, 30)
  assert.equal(budget.tier, 2)
})
