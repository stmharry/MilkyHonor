import assert from 'node:assert/strict'
import test from 'node:test'
import { PracticeMeter } from '../src/sim/practice-meter.ts'

function reading({ dps, total, last, type }: PracticeMeter) {
  return { dps, total, last, type }
}
const empty = { dps: 0, total: 0, last: 0, type: 'physical' }

test('same-tick bursts expire together before new damage reuses the slot', () => {
  const meter = new PracticeMeter()
  meter.hit(0, 70, 'physical')
  meter.hit(0, 30, 'magic')
  assert.equal(meter.advance(0), false)
  assert.deepEqual(reading(meter), { dps: 100, total: 100, last: 30, type: 'magic' })
  meter.hit(1, 15, 'true')
  for (let tick = 1; tick <= 19; tick++) {
    assert.equal(meter.advance(tick), false)
    assert.equal(meter.dps, 115)
  }
  meter.hit(20, 7, 'magic')
  meter.hit(20, 3, 'true')
  assert.equal(meter.advance(20), false)
  assert.deepEqual(reading(meter), { dps: 25, total: 125, last: 3, type: 'true' })
  meter.advance(21)
  assert.equal(meter.dps, 10)
  meter.advance(40)
  assert.deepEqual(reading(meter), { dps: 0, total: 125, last: 3, type: 'true' })
})

test('idle reset fires once at 60 ticks from the most recent hit', () => {
  const meter = new PracticeMeter()
  assert.deepEqual(reading(meter), empty)
  assert.equal(meter.advance(100), false)
  meter.hit(100, 12, 'magic')
  meter.hit(159, 8, 'true')
  for (let tick = 159; tick < 219; tick++) {
    assert.equal(meter.advance(tick), false)
    assert.deepEqual(reading(meter), { dps: tick < 179 ? 8 : 0, total: 20, last: 8, type: 'true' })
  }
  assert.equal(meter.advance(219), true)
  assert.deepEqual(reading(meter), empty)
  assert.equal(meter.advance(219), false)
  assert.equal(meter.advance(220), false)
})

test('a hit at or beyond the idle boundary starts a fresh combo before advance', () => {
  const meter = new PracticeMeter()
  meter.hit(0, 42, 'physical')
  for (const tick of [60, 125]) {
    meter.hit(tick, 10, 'magic')
    assert.equal(meter.advance(tick), false)
    assert.deepEqual(reading(meter), { dps: 10, total: 10, last: 10, type: 'magic' })
  }
})

test('manual clear removes pending damage and the idle timer', () => {
  const meter = new PracticeMeter()
  meter.hit(7, 50, 'true')
  meter.clear()
  assert.deepEqual(reading(meter), empty)
  assert.equal(meter.advance(67), false)
  meter.hit(0, 20, 'physical')
  meter.advance(7)
  assert.deepEqual(reading(meter), { dps: 20, total: 20, last: 20, type: 'physical' })
})
