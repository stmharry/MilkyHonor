import assert from 'node:assert/strict'
import test from 'node:test'
import { generateRoomCode, roomCodeLength } from '../server/room-code.ts'

test('room code length accepts only exact configuration strings', () => {
  assert.equal(roomCodeLength('4'), 4)
  assert.equal(roomCodeLength('5'), 5)
  assert.equal(roomCodeLength('6'), 6)
  for (const value of [undefined, null, 5, 6, ['5'], '05', ' 5', '6 ', '6.0', '7'])
    assert.equal(roomCodeLength(value), 4)
})

test('default and four-digit rooms stay numeric while longer codes use uppercase letters and digits', () => {
  for (let i = 0; i < 64; i++) {
    assert.match(generateRoomCode(), /^\d{4}$/)
    assert.match(generateRoomCode(4), /^\d{4}$/)
    assert.match(generateRoomCode(5), /^[A-Z0-9]{5}$/)
    assert.match(generateRoomCode(6), /^[A-Z0-9]{6}$/)
  }
})
