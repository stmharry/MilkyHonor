import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Mesh, Scene } from 'three'
import { arenas } from '../src/sim/maps.ts'
import { dist } from '../src/sim/math.ts'
import { FOUNTAIN_RADIUS, openingGate } from '../src/sim/rules.ts'
import type { Frame, Mode } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { Effects } from '../src/view/effects.ts'
import { Sfx } from '../src/view/sfx.ts'

function fixture(mode: Mode) {
  const me = unit(1, 'hero', 0, arenas[mode].bases[0])
  const frame: Frame = {
    mode,
    time: 0,
    tick: 0,
    winner: null,
    units: [me],
    roster: [me],
    shots: [],
    zones: [],
    walls: [],
    runes: [],
    events: [],
    kills: [0, 0],
    vanguard: [0, 0],
    tyrant: [0, 0],
  }
  const at = (time: number) => ({ ...frame, time, tick: Math.round(time * 20) })
  return { at, me }
}

for (const mode of ['duel', 'classic', 'aram'] as const) {
  const open = openingGate(mode)
  test(`${mode} gates hold both fountains through a late snapshot, expand and clear the batch`, () => {
    const scene = new Scene()
    const effects = new Effects(scene)
    const mesh = scene.getObjectByName('Spellwork')
    assert.ok(mesh instanceof Mesh)
    const geo = mesh.geometry
    const { at, me } = fixture(mode)
    const draw = (time: number, dt: number, low: boolean) => {
      effects.update(at(time), me, dt, low)
      const indices = geo.getIndex()!.array.subarray(0, geo.drawRange.count)
      const p = geo.getAttribute('position')
      return Array.from(new Set(indices), (i) => ({ x: p.getX(i), y: p.getY(i), z: p.getZ(i) }))
    }
    const full = draw(0, 0, false)
    assert.ok(draw(0, 0, true).length < full.length)
    for (const low of [false, true]) {
      draw(open - 0.05, 0, low)
      const held = draw(open - 0.05, 0.15, low)
      const pulse = draw(open + 0.2, 0.1, low)
      for (const base of arenas[mode].bases) {
        assert.ok(held.some((v) => Math.abs(dist(v, base) - FOUNTAIN_RADIUS) < 1e-4 && v.y > 1))
        assert.ok(pulse.some((v) => dist(v, base) > FOUNTAIN_RADIUS + 1 && dist(v, base) < 7))
      }
      assert.equal(draw(open + 0.6, 0.4, low).length, 0)
      assert.equal(mesh.visible, false)
      assert.equal(scene.children.length, 1)
      assert.equal(mesh.geometry, geo)
    }
    effects.dispose()
    assert.equal(scene.children.length, 0)
  })

  test(`${mode} has one quiet tick per second and one launch despite repeated paints and rewinds`, () => {
    const { sfx, played, paint } = audio(mode)
    for (let tick = 0; tick <= 20 * open + 1; tick++) {
      paint(tick / 20)
      paint(tick / 20)
    }
    paint(0)
    paint(open - 0.05)
    paint(open)
    assert.deepEqual(played, [...Array(open).fill('tick'), 'gather'])
    const next = fixture(mode)
    sfx.update(next.at(0), next.me)
    assert.equal(played.at(-1), 'tick')
  })
}

function audio(mode: Mode) {
  const { at, me } = fixture(mode)
  const sfx = new Sfx()
  const played: string[] = []
  // Observe requests before mixer debounce, as duplicate requests can be masked.
  Object.assign(sfx, {
    context: { state: 'running' },
    preload() {},
    mix: { play: (cue: string) => played.push(cue), reset() {}, mute() {}, interrupt() {} },
  })
  return { sfx, played, paint: (time: number) => sfx.update(at(time), me) }
}

test('a Draw notice uses the short marker bell and respects mute', () => {
  const { sfx, played } = audio('aram')
  sfx.play('draw')
  sfx.setVolume(0)
  sfx.play('draw')
  sfx.setVolume(1)
  assert.deepEqual(played, ['marker'])
})

test('mid-count joins, packet gaps and muted countdowns never queue stale cues', () => {
  const { sfx, paint, played } = audio('classic')
  paint(1)
  paint(1.95)
  paint(1.2)
  paint(2.05)
  paint(3)
  paint(3.05)
  assert.deepEqual(played, [])
  const next = fixture('duel')
  sfx.setVolume(0)
  for (let tick = 0; tick <= 20 * openingGate('duel'); tick++) sfx.update(next.at(tick / 20), next.me)
  sfx.setVolume(1)
  sfx.update(next.at(openingGate('duel')), next.me)
  sfx.update(next.at(openingGate('duel') + 0.05), next.me)
  assert.deepEqual(played, [])
})
