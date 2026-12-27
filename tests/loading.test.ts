import assert from 'node:assert/strict'
import test from 'node:test'
import { loadingProgress } from '../src/loading.ts'
import { MODES } from '../src/sim/types.ts'

test('match loading maps real work into monotonic stages and never completes while waiting', () => {
  for (const mode of MODES) {
    const points: number[] = []
    const labels: string[] = []
    const bar = loadingProgress(mode, 'en', (percent, label) => {
      points.push(percent)
      labels.push(label)
    })
    bar.modulesReady()
    bar.fontsReady()
    bar.terrainReady()
    bar.warm(0, 0, 10)
    bar.warm(0.7, 4, 10)
    assert.match(labels.at(-1)!, /Warming heroes & shaders \(4\/10\)/)
    bar.warm(0.2, 2, 10)
    bar.warm(NaN, 5, 10)
    bar.warm(1, 10, 10)
    bar.waiting()
    bar.fontsReady()
    assert.equal(points.at(-1), 95)
    bar.finish()
    bar.warm(1, 10, 10)
    assert.deepEqual(points, [0, 10, 15, 26, 30, 68, 85, 95, 100])
  }
})

test('home, lobby, spectator, draft and panel each start over and skip battle-only work', () => {
  const points: number[] = []
  for (const route of ['home', 'lobby', 'broadcast', 'draft', 'panel'] as const) {
    const progress = loadingProgress(route, 'tw', (percent) => points.push(percent))
    assert.equal(progress.battle, false)
    progress.modulesReady()
    progress.fontsReady()
    progress.mounted()
    progress.finish()
    assert.deepEqual(points.slice(-5), [0, 40, 55, 85, 100])
  }
})
