import assert from 'node:assert/strict'
import test from 'node:test'
import { dragLimit, outsideLimit, stickOrigin } from '../src/ui/control/touch-math.ts'
import { throwVector } from '../src/ui/control/input.ts'

const pad = { left: 64, top: 180, width: 100, height: 100 }
const safe = { left: 45, top: 150, width: 200, height: 150 }

test('floating centers on the thumb but respects the safe edges without sending initial motion', () => {
  for (const [press, visual] of [
    [{ x: 159, y: 211 }, { x: 159, y: 211 }],
    [{ x: 4, y: 317 }, { x: 95, y: 250 }],
    [{ x: 244, y: 157 }, { x: 195, y: 200 }],
  ]) {
    const joystick = stickOrigin('floating', press, pad, safe)
    assert.deepEqual(joystick.visual, visual)
    assert.deepEqual(joystick.center, press)
    assert.equal(joystick.radius, 33)
  }
})

test('fixed always uses the resting pad as movement origin', () => {
  const rest = { x: 114, y: 230 }
  for (const x of [4, 110, 237]) {
    const joystick = stickOrigin('fixed', { x, y: 228 }, pad, safe)
    assert.deepEqual(joystick.visual, rest)
    assert.deepEqual(joystick.center, rest)
  }
})

test('distance cancellation is reversible, radial, and leaves room for a full cast from the rim', () => {
  for (const width of [44, 55, 88, 120]) {
    const limit = dragLimit({ left: 350 - width / 2, top: 240 - width / 2, width, height: width })
    const { radius, reach } = limit
    assert.deepEqual(limit.center, { x: 350, y: 240 })
    assert.equal(outsideLimit(limit, { x: 350, y: 240 - radius }), false)
    assert.equal(outsideLimit(limit, { x: 350, y: 239 - radius }), true)
    assert.equal(outsideLimit(limit, { x: 350 + radius * 0.75, y: 240 - radius * 0.75 }), true)
    const start = { x: 350 - width / 2, y: 240 }
    const full = { x: start.x - reach - 1, y: 240 }
    assert.equal(outsideLimit(limit, full), false)
    const axis = throwVector(start, full, reach, 568, 320)!
    assert.ok(Math.abs(axis.x + 1) < 1e-12 && axis.y === 0)
  }
})
