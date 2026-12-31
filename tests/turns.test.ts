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

test('a held stick, quantization noise and repeated releases stay silent across deadlines', () => {
  const { turns, sent } = stream()
  turns.input(heading(0), 1, 0)
  turns.input(heading(0.01), 2, 0.001)
  turns.input(heading(-0.01), 3, 1)
  turns.input({ move: { x: 0, z: 0 } }, 4, 1.001)
  turns.input({ move: { x: 0.02, z: 0 } }, 5, 5)
  turns.input({ move: { x: 0.0201, z: 0 } }, 6, 5.001)
  turns.input({ move: { x: 0, z: 0 } }, 7, 5.002)
  turns.flush(10)
  assert.deepEqual(sent, [1, 4, 6, 7])
  turns.reset()
  turns.input({ move: { x: 0, z: 0 } }, 8, 10)
  assert.deepEqual(sent, [1, 4, 6, 7, 8])
})

test('a duplicate drains a due nudge once, but a return before flush cancels it', () => {
  const { turns, sent } = stream()
  turns.input(heading(0), 1, 0)
  turns.input(heading(3), 2, 0.002)
  turns.input(heading(3), 3, 0.01)
  assert.deepEqual(sent, [1])
  turns.input(heading(3), 4, 0.022)
  assert.deepEqual(sent, [1, 2])
  turns.input(heading(5), 5, 0.023)
  turns.input(heading(3), 6, 0.024)
  turns.input({ sticker: 'gg' }, 7, 0.025)
  turns.input(heading(3), 8, 0.026)
  turns.flush(1)
  assert.deepEqual(sent, [1, 2, 7])
})

test('actions, mixed commands and click destinations leave the next flick intact', () => {
  const edges: Input[] = [
    { action: { type: 'attack' } },
    { action: { type: 'recall' } },
    { action: { type: 'stop' } },
    { ...heading(0), action: { type: 'push' } },
    { go: { x: 10, z: 15 } },
  ]
  for (const edge of edges) {
    const { turns, sent } = stream()
    turns.input(heading(0), 1, 0)
    turns.input(edge, 2, 0.001)
    turns.input(edge, 3, 0.002)
    turns.input(heading(0), 4, 0.003)
    turns.input({ move: { x: 0, z: 0 } }, 5, 0.004)
    turns.flush(1)
    assert.deepEqual(sent, [1, 2, 3, 4, 5])
  }
})

test('at normal speed only stable turns drain within one 60 Hz frame, keeping just the latest sample', () => {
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
  turns.setSpeed(10)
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
    [0, 11.5, 12],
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

test('crossing 12° within one quantized heading immediately drains the original sequence', () => {
  const { turns, sent } = stream()
  turns.input(heading(0), 1, 0)
  turns.input(heading(11.999), 2, 0.001)
  assert.deepEqual(sent, [1])
  turns.input(heading(12), 3, 0.002)
  assert.deepEqual(sent, [1, 2])
  turns.flush(1)
  assert.deepEqual(sent, [1, 2])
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

test('above 9 m/s either link coalesces small turns for 8 ms and drains within a 120 Hz frame', () => {
  for (const stable of [false, true]) {
    const { turns, sent } = stream()
    turns.setSpeed(9.001)
    turns.setStable(stable)
    turns.input(heading(0), 1, 0)
    turns.input(heading(2), 2, 0.002)
    turns.input(heading(4), 3, 0.0079)
    assert.deepEqual(sent, [1])
    turns.flush(0.008)
    assert.deepEqual(sent, [1, 3])
    turns.input(heading(6), 4, 0.009)
    turns.flush(0.008 + 1 / 120)
    assert.deepEqual(sent, [1, 3, 4])
  }
})

test('crossing 9 m/s keeps the pending sequence and measures either window from the last send', () => {
  for (const stable of [false, true]) {
    const { turns, sent } = stream()
    turns.setStable(stable)
    turns.setSpeed(9)
    turns.input(heading(0), 1, 0)
    turns.input(heading(2), 2, 0.001)
    turns.flush(0.01)
    assert.deepEqual(sent, [1])
    turns.setSpeed(10)
    turns.flush(0.01)
    assert.deepEqual(sent, [1, 2])
    turns.input(heading(4), 3, 0.012)
    turns.setSpeed(9)
    const deadline = 0.01 + (stable ? 0.016 : 0.022)
    turns.flush(deadline - 0.0001)
    assert.deepEqual(sent, [1, 2])
    turns.flush(deadline)
    assert.deepEqual(sent, [1, 2, 3])
  }
})

test('fast turns preserve wire deduplication, cast order, immediate right angles and release', () => {
  const { turns, sent } = stream()
  turns.setSpeed(12)
  turns.input(heading(0), 1, 0)
  turns.input(heading(0.01), 2, 0.001)
  turns.input(heading(2), 3, 0.002)
  turns.input({ action: { type: 'skill', slot: 0 } }, 4, 0.003)
  assert.deepEqual(sent, [1, 3, 4])
  turns.input(heading(0), 5, 0.004)
  turns.input(heading(90), 6, 0.005)
  turns.input({ move: { x: 0, z: 0 } }, 7, 0.006)
  assert.deepEqual(sent, [1, 3, 4, 5, 6, 7])
})
