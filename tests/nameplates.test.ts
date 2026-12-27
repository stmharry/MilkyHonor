import assert from 'node:assert/strict'
import test from 'node:test'
import { fitPlate, type Plate } from '../src/view/nameplates.ts'

test('a small minion bar yields to the name, not just the hero health meter', () => {
  const hero = { x: 250, y: 96, w: 124, h: 34 }
  const shelf = [hero]
  const bar = { x: 280, y: 76, w: 34, h: 17 }
  assert.equal(fitPlate(bar, shelf, 1, 844, 0, 8), false)
  bar.y = 61
  assert.equal(fitPlate(bar, shelf, 1, 844, 0, 8), true)
  bar.y = 113
  assert.equal(fitPlate(bar, shelf, 1, 844, 0, 8), true)
})

test('the closest horizontal space clears the full hat count on either edge', () => {
  for (const edge of [0, 728]) {
    const direct = edge ? -1 : 1
    const plate = { x: edge + 118 * direct, y: 120, w: 124, h: 34 }
    const shelf = [{ ...plate, x: edge }]
    assert.equal(fitPlate(plate, shelf, 1, 852, 91, 18), true)
    assert.equal(plate.x, edge + 125 * direct)
    assert.equal(plate.y, 120)
    assert.ok(plate.x >= 0 && plate.x + plate.w <= 852)
  }
})

test('crowds keep the self plate fixed, skip an impossible placement and reuse empty slots', () => {
  const first = { x: 361, y: 130, w: 124, h: 34 }
  const plates: Plate[] = []
  for (let i = 0; i < 4; i++) {
    const next = { ...first }
    assert.ok(fitPlate(next, plates, i, 844, 90, 18))
    assert.equal(next.y, first.y - i * 35)
    plates.push(next)
  }
  assert.equal(fitPlate({ ...first }, plates, 4, 844, 90, 18), false)
  const again = { ...first }
  assert.ok(fitPlate(again, plates, 0, 844, 90, 18))
  assert.deepEqual(again, first)
  assert.deepEqual(plates[0], first)
})
