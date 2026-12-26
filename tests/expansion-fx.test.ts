import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { Mesh, Scene } from 'three'
import type { GameEvent, Status, Unit, Vec } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { drawEvent } from '../src/view/effects/bursts.ts'
import { Ink, red } from '../src/view/effects/ink.ts'
import { status } from '../src/view/effects/live.ts'

const center = { x: 12, z: 8 }
const target = { x: 18, z: 8 }
function effect(id: string, radius = 0.65, to?: Vec): GameEvent {
  return {
    ...center, id: 7, type: 'effect', team: 0, source: 1, target: 0, time: 5, tag: 'item-' + id, radius, to,
  }
}

function renderer(t: TestContext, low: boolean) {
  const scene = new Scene()
  const g = new Ink(scene)
  t.after(() => g.dispose())
  const mesh = scene.getObjectByName('Spellwork')
  assert.ok(mesh instanceof Mesh)
  const geo = mesh.geometry
  return (event: GameEvent | Unit, time: number, team: 0 | 1 = 0) => {
    g.begin(low)
    if ('buffs' in event) status(g, event, time)
    else drawEvent(g, event, time, new Map(), team)
    g.end()
    const indices = geo.getIndex()!.array.subarray(0, geo.drawRange.count)
    const count = indices.length ? Math.max(...indices) + 1 : 0
    const p = geo.getAttribute('position'), c = geo.getAttribute('color')
    return Array.from({ length: count }, (_, i) => {
      const x = p.getX(i) - center.x, z = p.getZ(i) - center.z, y = p.getY(i)
      const alpha = c.getW(i)
      assert.ok(Number.isFinite(x + y + z) && alpha >= 0 && alpha <= 1)
      const hostile = c.getX(i) === Math.fround(red.r) && c.getY(i) === Math.fround(red.g)
      return { x, y, z, r: Math.hypot(x, z), alpha, hostile }
    })
  }
}

for (const low of [true, false]) {
  const quality = low ? 'low' : 'full'
  test(`equipment pulses show the exact effect radius and fade (${quality})`, t => {
    const draw = renderer(t, low)
    for (const [id, r] of [['spring', 8], ['mirror_eye', 10], ['frostgrip', 2.8], ['runeblade', 2.5], ['leechplate', 3.2]] as const) {
      const e = effect(id, r)
      for (const time of [0, 0.15, 0.3]) {
        const vertices = draw(e, time, 1)
        assert.ok(vertices.length && vertices.length < (low ? 250 : 390), id)
        assert.ok(Math.abs(Math.max(...vertices.map(v => v.r)) - r) < 1e-4, id)
        assert.equal(vertices.some(v => v.hostile), id !== 'spring')
        assert.ok(!draw(e, time).some(v => v.hostile))
      }
      assert.equal(draw(e, 0.8).length, 0)
      assert.ok(draw({ ...e, type: 'hit' }, 0.05).length <= 20)
    }
    const eye = effect('mirror_eye', 10)
    const pupil = (age: number) => draw(eye, age).filter(v => v.y > 2.2 && v.r < 1)
    assert.ok(pupil(0.1).some(v => v.x < -0.6))
    assert.ok(pupil(0.36).some(v => v.x > 0.6))
  })

  test(`item links respect redaction and Dawnlight can shield the wearer alone (${quality})`, t => {
    const draw = renderer(t, low)
    for (const id of ['lich', 'goldblade', 'dawnlight']) {
      const e = effect(id, 0.3, target)
      assert.ok(draw(e, 0.1).some(v => v.x >= 5.9), id)
      const hidden = draw({ ...e, to: undefined }, 0.1)
      assert.equal(hidden.length > 0, id === 'dawnlight')
      assert.ok(hidden.every(v => v.r < 1.2))
      assert.equal(draw(e, 0.5).length, 0)
    }
  })

  test(`short equipment motifs animate deterministically and stay compact (${quality})`, t => {
    const draw = renderer(t, low)
    for (const id of [
      'sunbow', 'bloodrage', 'shadow', 'punish', 'venom', 'frostspear',
      'twilight', 'blazing', 'fiery', 'longnight', 'chalice',
      'drinker', 'siphon', 'fang', 'cauldron', 'nectar', 'vampblade',
    ]) {
      const e = effect(id)
      const start = draw(e, 0)
      assert.ok(start.length && start.length < (low ? 95 : 145), id)
      assert.notDeepEqual(draw(e, 0.13), start, id)
      assert.deepEqual(draw(e, 0), start, id)
      assert.equal(draw(e, 0.6).length, 0, id)
    }
    assert.ok(draw(effect('chalice'), 0.1).length <= 8)
    assert.deepEqual(draw({ ...effect('chalice'), type: 'heal', amount: 30 }, 0.1), draw(effect('chalice'), 0.1))
    assert.ok(draw(effect('sunbow'), 0.15).some(v => v.y > 2))
    assert.ok(draw(effect('sky'), 0.1).length, 'existing item fallback')
  })

  test(`equipment marks expire with buffs and keep auras local (${quality})`, t => {
    const draw = renderer(t, low)
    const u = unit(1, 'hero', 0, center)
    u.hero = 'fish'
    u.moving = true
    const keys: Status[] = ['grievous', 'shadow', 'fiery', 'bloodrage', 'sprint', 'twilight', 'polar', 'banner', 'sunbow', 'fang', 'nectar']
    for (const key of keys) {
      u.buffs = { [key]: { value: 1, until: 10, source: 1 } }
      const active = draw(u, 9.5)
      assert.ok(active.length > 0, key)
      assert.equal(draw(u, 10).length, 0, key)
      if (key === 'polar' || key === 'banner') {
        assert.ok(active.length <= 6 && active.every(v => v.r < 1.3))
      }
      if (key === 'sprint') {
        u.moving = false
        assert.equal(draw(u, 9.5).length, 0)
        u.moving = true
      }
    }
    for (const key of keys) u.buffs[key] = { value: 1, until: 10, source: 1 }
    assert.ok(draw(u, 9.5).length < 180)
    u.hp = 0
    assert.equal(draw(u, 9.5).length, 0)
  })

  test(`Sunbow follows range and shield buffs reuse the live shield (${quality})`, t => {
    const draw = renderer(t, low)
    const u = unit(1, 'hero', 0, center)
    u.hero = 'fish'
    const buff = { until: 10, value: 1.8, source: 1 }
    u.buffs.sunbow = buff
    u.stats.range = 8.8
    u.dir = { x: 0, z: -1 }
    const reach = draw(u, 6).filter(v => v.r > 2)
    assert.ok(reach.length && reach.every(v => v.z < -8))
    assert.ok(Math.abs(Math.max(...reach.map(v => v.r)) - u.stats.range) < 1e-4)
    u.buffs = {}
    u.shield = 100
    u.shieldUntil = 9
    const base = draw(u, 6).length
    for (const key of ['bloodrage', 'fiery'] as const) {
      u.buffs = { [key]: buff }
      const withoutShield = draw(u, 9)
      assert.ok(withoutShield.length && withoutShield.length <= 12)
      assert.equal(draw(u, 6).length, base + withoutShield.length)
    }
  })
}
