import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Mesh, Scene } from 'three'
import { unit } from '../src/sim/units.ts'
import type { Frame, Shot, Unit } from '../src/sim/types.ts'
import { Effects } from '../src/view/effects.ts'
import { EffectsClock } from '../src/view/effects/clock.ts'
import { projectileHead } from '../src/view/effects/live.ts'

const sample = (tick: number) => ({ mode: 'duel' as const, tick, time: tick / 20 })
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`)

test('20 Hz local/player and 10 Hz spectator samples advance continuously at render rate', () => {
  for (const stride of [1, 2]) {
    const clock = new EffectsClock()
    for (let i = 0; i < 180; i++) {
      const tick = Math.floor(i / (3 * stride)) * stride
      close(clock.update(sample(tick), 1 / 60), i / 60)
    }
  }
})

test('125 ms gap, late packet and catch-up batch converge without a rewind or a jump', () => {
  const clock = new EffectsClock()
  const dt = 1 / 120
  let now = clock.update(sample(20), 0)
  for (let i = 1; i <= 120; i++) {
    const tick = i < 15 ? 20 : i === 15 ? 21 : 20 + Math.floor(i / 6)
    const next = clock.update(sample(tick), dt)
    assert.ok(next - now > 0.64 * dt && next - now < 1.36 * dt)
    if (i === 14) close(next, 1 + i * dt)
    now = next
  }
  assert.ok(Math.abs(now - 2) < 0.0001, 'converged within 0.1 ms')
})

test('a pause holds, a stalled packet stops at 150 ms, and seeks rebase immediately', () => {
  const clock = new EffectsClock()
  clock.update(sample(80), 0.1)
  close(clock.update(sample(80), 0.07), 4.07)
  for (const dt of [0, -1, NaN, Infinity]) close(clock.update(sample(80), dt), 4.07)
  for (let i = 0; i < 60; i++) close(clock.update(sample(80), 0.1), 4.15)
  const resumed = clock.update(sample(81), 0.01)
  assert.ok(resumed > 4.15 && resumed < 4.16)
  close(clock.update(sample(200), 0.01), 10)
  close(clock.update(sample(0), 0.01), 0)
  close(clock.update({ ...sample(1), mode: 'classic' }, 0.01), 0.05)
  // Spectator finale has a moving time but a fixed tick.
  for (let i = 1; i <= 30; i++) {
    const time = 0.05 + i / 60
    close(clock.update({ ...sample(1), mode: 'classic', time }, 1 / 60), time)
  }
})

function fixture() {
  const scene = new Scene()
  const effects = new Effects(scene)
  const mesh = scene.getObjectByName('Spellwork')
  assert.ok(mesh instanceof Mesh)
  const frame: Frame = {
    ...sample(0), winner: null, units: [], roster: [], shots: [], zones: [], walls: [], events: [],
    kills: [0, 0], runes: [], vanguard: [0, 0], tyrant: [0, 0],
  }
  const draw = (tick: number, dt: number, id = 1) => {
    Object.assign(frame, sample(tick))
    effects.update(frame, { id, team: 0 } as Unit, dt, false)
  }
  // Both leading vertices of the first ribbon straddle the projectile head.
  const head = () => {
    const p = mesh.geometry.getAttribute('position')
    return (p.getX(2) + p.getX(3)) / 2
  }
  return { scene, effects, mesh, frame, draw, head }
}

const shot = (x: number): Shot => ({
  id: 3, team: 0, source: 1, target: 2, tag: 'attack', x, z: 0, speed: 10, end: { x: 10, z: 0 },
})

test('changing team vision drops the old projectile source even when unit order changes', () => {
  const { effects, frame, mesh, draw } = fixture()
  const tower = unit(1, 'tower', 0, { x: 0, z: 0 })
  const minion = unit(2, 'melee', 1, { x: 10, z: 0 })
  frame.units.push(tower, minion)
  frame.shots = [shot(0)]
  const height = () => mesh.geometry.getAttribute('position').getY(0)
  draw(0, 0)
  close(height(), 2.7)
  frame.units.reverse()
  draw(1, 0.05)
  close(height(), 2.7)
  frame.units.pop()
  draw(2, 0.05)
  close(height(), 0.72)
  frame.units.push(tower)
  draw(3, 0.05)
  close(height(), 2.7)
  effects.dispose()
})

test('projectiles keep moving across camera changes, late updates and early batches', () => {
  const { effects, frame, draw, head } = fixture()
  frame.shots = [Object.freeze(shot(0))]
  draw(0, 0)
  draw(0, 0.08)
  close(head(), 0.8)
  draw(0, 0.04, 8)
  close(head(), 1.2)
  frame.shots = [shot(0.5)]
  draw(1, 0.01)
  assert.ok(head() > 1.2 && head() < 1.31)
  const before = head()
  frame.shots = [shot(2)]
  draw(4, 0.01)
  assert.ok(head() > before && head() < before + 0.14)
  const held = head()
  draw(4, 0)
  close(head(), held)
  draw(4, 0.1)
  assert.ok(head() > 2 && head() < 2.8)
  effects.dispose()
})

test('a corrected homing shot stays ahead along its new heading and stops at the endpoint', () => {
  const s = { ...shot(1), end: { x: 4, z: 4 } }
  const prior = { x: 1.6, z: 0.8 }
  const head = projectileHead(s, prior, 0.05, 0.01)
  close(head.x, prior.x)
  close(head.z, prior.z)
  assert.deepEqual(projectileHead(s, { x: 7, z: 8 }, 0.05, 0.01), s.end)
})

test('shot endpoints, fog, removal, reset and disposal never leave stale geometry', () => {
  const { scene, effects, frame, mesh, draw, head } = fixture()
  frame.shots = [shot(9.5)]
  draw(10, 0)
  draw(10, 0.125)
  close(head(), 10)
  frame.shots = [{ ...shot(3), target: 0, end: { x: 3, z: 0 } }]
  draw(10, 0)
  close(head(), 3)
  frame.shots = []
  draw(11, 0.01)
  assert.equal(mesh.visible, false)
  frame.shots = [shot(0)]
  draw(12, 0.01)
  assert.ok(head() < 1)
  draw(0, 0.01)
  close(head(), 0)
  effects.dispose()
  assert.equal(scene.children.length, 0)
})

test('expired transient geometry cannot reappear when the next snapshot is late', () => {
  const { effects, frame, mesh, draw } = fixture()
  frame.events = [{ id: 1, time: 0, type: 'cast', source: 1, target: 2, team: 0, x: 0, z: 0 }]
  draw(2, 0)
  assert.equal(mesh.visible, true)
  draw(2, 0.125)
  assert.equal(mesh.visible, false)
  draw(3, 0.01)
  assert.equal(mesh.visible, false)
  effects.dispose()
})
