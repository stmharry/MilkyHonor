import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrows, nextOption, rangeStep, spatialLinks, type FocusBox } from '../src/ui/control/spatial.ts'

const cell = (x: number, y: number, w = 44, h = 44, adjust = false) => ({ x, y, w, h, adjust })

function connected(boxes: FocusBox[]) {
  const links = spatialLinks(boxes)
  assert.equal(links.length, boxes.length)
  for (const [i, box] of boxes.entries()) {
    if (box.adjust) {
      assert.equal(links[i].left, i)
      assert.equal(links[i].right, i)
    }
    const reachable = new Set([i])
    for (const at of reachable) for (const key of arrows) reachable.add(links[at][key])
    assert.equal(reachable.size, boxes.length, 'trapped at ' + i)
  }
}

test('directional focus follows the row or column, then wraps to the opposite edge', () => {
  const grid = [0, 60, 120].flatMap((y) => [0, 60, 120].map((x) => cell(x, y)))
  const links = spatialLinks(grid)
  assert.deepEqual(links[4], { up: 1, down: 7, left: 3, right: 5 })
  assert.deepEqual(links[0], { up: 6, down: 3, left: 2, right: 1 })
  assert.deepEqual(links[8], { up: 5, down: 2, left: 7, right: 6 })
  connected(grid)
})

test('allow a wide CTA, minor vertical header offsets and a staggered utility row', () => {
  const grid = [cell(0, 0), cell(90, 2), cell(180, 1), cell(88, 64, 220), cell(10, 145), cell(171, 149)]
  const links = spatialLinks(grid)
  assert.equal(links[1].right, 2)
  assert.equal(links[2].down, 3)
  assert.equal(links[0].down, 3)
  assert.equal(links[3].up, 1)
  assert.equal(links[4].up, 3)
  assert.equal(links[5].up, 3)
  connected(grid)
})

test('a scoreboard header uses horizontal moves and leaves vertical directions for scrolling', () => {
  const links = spatialLinks([cell(22, 21), cell(66, 22), cell(756, 21)])
  assert.equal(links[2].up, 2)
  assert.equal(links[2].down, 2)
  assert.equal(links[2].left, 1)
  assert.equal(links[2].right, 0)
})

test('a row of side-by-side selectors remains accessible using only vertical moves', () => {
  const row = [0, 1, 2, 3, 4, 5].map((i) => cell(185 * i, 120, 130, 48, true))
  connected(row)
  connected([cell(0, 50), ...row, cell(460, 190, 800)])
  connected([cell(10, 20)])
  connected([])
})

test('every cursor can reach every enabled control across mixed sizes and irregular gaps', () => {
  let seed = 4007
  const generate = (max: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed / 2 ** 32) * max)
  }
  for (let sample = 0; sample < 160; ++sample) {
    const boxes = Array.from({ length: 1 + generate(47) }, () =>
      cell(
        generate(12) * 80 - 160,
        generate(9) * 58 - 280,
        40 + generate(180),
        38 + generate(42),
        generate(3) === 0,
      ),
    )
    connected(boxes)
  }
  connected(Array.from({ length: 18 }, () => cell(55, 50, 44, 44, true)))
})

test('selects skip disabled and hidden options in either direction, including no selection', () => {
  const enabled = [false, true, false, true, false]
  assert.equal(nextOption(enabled, 1, 1), 3)
  assert.equal(nextOption(enabled, 3, 1), 1)
  assert.equal(nextOption(enabled, 1, -1), 3)
  assert.equal(nextOption(enabled, 3, -1), 1)
  assert.equal(nextOption(enabled, -1, -1), 3)
  assert.equal(nextOption(enabled, -1, 1), 1)
  assert.equal(nextOption([false, false], 0, -1), 0)
  assert.equal(nextOption([], -1, 1), -1)
  assert.equal(nextOption([], -1, -1), -1)
  assert.equal(nextOption([false, false], -1, -1), -1)
})

test('slider steps are bounded, respect native steps and avoid accumulated fractional error', () => {
  assert.equal(rangeStep(0, 100, 1, 44, 1), 49)
  assert.equal(rangeStep(0, 100, 1, 2, -1), 0)
  assert.equal(rangeStep(0, 100, 1, 99, 1), 100)
  assert.equal(rangeStep(0, 100, 10, 80, 1), 90)
  assert.equal(rangeStep(2, 10, 3, 8, 1), 8)
  assert.equal(rangeStep(-1, 1, 0.1, 0.2, 1), 0.3)
  assert.equal(rangeStep(0, 1, NaN, 0.4, -1), 0.35)
  assert.equal(rangeStep(20, 20, 1, 20, 1), 20)
})
