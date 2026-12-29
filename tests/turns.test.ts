import assert from 'node:assert/strict'
import test from 'node:test'
import { TurnStream } from '../src/net/turns.ts'
import type { Input } from '../src/sim/types.ts'

function heading(degrees: number) {
  const angle = (degrees * Math.PI) / 180
  return { move: { x: Math.cos(angle), z: Math.sin(angle) } }
}

function stream() {
  const sent: number[] = []
  const turns = new TurnStream((_, seq) => sent.push(seq))
  return { turns, sent }
}

test('only stable turns drain within one 60 Hz frame, keeping just the latest sample', () => {
  for (const stable of [false, true]) {
    const { turns, sent } = stream()
    if (stable) turns.setStable(true)
    turns.input(heading(0), 1, 0)
    turns.input(heading(2), 2, 0.004)
    turns.input(heading(5), 3, 0.01)
    turns.flush(1 / 60)
    assert.deepEqual(sent, stable ? [1, 3] : [1])
    turns.flush(0.022)
    turns.flush(1)
    assert.deepEqual(sent, [1, 3])
  }
})

test('switching stability applies the new deadline from the last send, including a trailing send', () => {
  const { turns, sent } = stream()
  turns.input(heading(0), 1, 1)
  turns.input(heading(1), 2, 1.01)
  turns.setStable(true)
  turns.flush(1.0159)
  assert.deepEqual(sent, [1])
  turns.setStable(true)
  turns.flush(1.016)
  assert.deepEqual(sent, [1, 2])

  turns.input(heading(2), 3, 1.02)
  turns.setStable(false)
  turns.flush(1.0379)
  assert.deepEqual(sent, [1, 2])
  turns.flush(1.038)
  assert.deepEqual(sent, [1, 2, 3])
})

test('an input at the new deadline supersedes a pending turn without a second send', () => {
  const { turns, sent } = stream()
  turns.input(heading(0), 1, 0)
  turns.input(heading(1), 2, 0.008)
  turns.setStable(true)
  turns.input(heading(2), 3, 0.016)
  assert.deepEqual(sent, [1, 3])
  turns.flush(1)
  assert.deepEqual(sent, [1, 3])
})

test('reset discards pending movement and restores the 22 ms window', () => {
  const { turns, sent } = stream()
  turns.setStable(true)
  turns.input(heading(0), 1, 1)
  turns.input(heading(1), 2, 1.005)
  turns.reset()
  turns.flush(2)
  turns.input(heading(2), 3, 0)
  turns.input(heading(3), 4, 0.001)
  turns.flush(0.0219)
  assert.deepEqual(sent, [1, 3])
  turns.flush(0.022)
  assert.deepEqual(sent, [1, 3, 4])
})

test('the angle is measured from the last sent heading, including exact 12° and wraparound', () => {
  for (const [from, small, sharp] of [
    [0, 11.999, 12],
    [12, 17, 24],
    [179, -179, -169],
    [-179, 179, 169],
    [0, -1, -13],
    [0, 1, 180],
  ]) {
    const { turns, sent } = stream()
    turns.input(heading(from), 1, 0)
    turns.input(heading(small), 2, 0.001)
    assert.deepEqual(sent, [1])
    turns.input(heading(sharp), 3, 0.002)
    assert.deepEqual(sent, [1, 3])
    turns.flush(1)
    assert.deepEqual(sent, [1, 3])
  }
})

test('signals and casts drain the latest heading before their own sequence', () => {
  const { turns, sent } = stream()
  turns.input(heading(0), 1, 0)
  turns.input(heading(1), 2, 0.001)
  turns.input(heading(2), 3, 0.002)
  turns.input({ signal: { id: 'gather' } }, 4, 0.003)
  assert.deepEqual(sent, [1, 3, 4])
  turns.input(heading(3), 5, 0.004)
  turns.input({ action: { type: 'skill', slot: 0 } }, 6, 0.005)
  assert.deepEqual(sent, [1, 3, 4, 5, 6])
  turns.flush(1)
  assert.deepEqual(sent, [1, 3, 4, 5, 6])
})

test('releases, replacement orders and mixed commands immediately supersede held movement', () => {
  const commands: Input[] = [
    { move: { x: 0, z: 0 } },
    { action: { type: 'stop' } },
    { action: { type: 'recall' } },
    { go: { x: 8, z: 2 } },
    { ...heading(2), action: { type: 'skill', slot: 0 } },
    { ...heading(2), signal: { id: 'gather' } },
    { ...heading(2), go: { x: 8, z: 2 } },
  ]
  for (const cmd of commands) {
    const { turns, sent } = stream()
    turns.setStable(true)
    turns.input(heading(0), 1, 0)
    turns.input(heading(1), 2, 0.001)
    turns.input(cmd, 3, 0.002)
    assert.deepEqual(sent, [1, 3])
    turns.flush(1)
    assert.deepEqual(sent, [1, 3])
  }
})
