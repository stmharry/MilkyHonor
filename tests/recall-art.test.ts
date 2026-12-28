import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { Mesh, Scene } from 'three'
import type { Recall } from '../src/sim/types.ts'
import { Ink } from '../src/view/effects/ink.ts'
import { recallBurst, recallChannel } from '../src/view/effects/recalls.ts'

const custom = ['starGate', 'goldenLotus', 'neonVortex', 'seasonGlory'] as const
const origin = Object.freeze({ x: 18, z: -12 })

function renderer(t: TestContext) {
  const scene = new Scene()
  const g = new Ink(scene)
  t.after(() => g.dispose())
  const mesh = scene.getObjectByName('Spellwork')
  assert.ok(mesh instanceof Mesh)
  const geo = mesh.geometry
  const pos = geo.getAttribute('position')
  const color = geo.getAttribute('color')
  return (id: Recall, low: boolean, phase: number, now?: number) => {
    g.begin(low)
    if (now === undefined) recallBurst(g, origin, id, phase)
    else recallChannel(g, origin, id, phase, now)
    g.end()
    assert.equal(scene.children.length, 1)
    assert.equal(geo.getAttribute('position'), pos)
    const indices = geo.getIndex()!.array.subarray(0, geo.drawRange.count)
    const n = indices.length ? Math.max(...indices) + 1 : 0
    return Array.from({ length: n }, (_, i) => {
      const x = pos.getX(i) - origin.x,
        y = pos.getY(i),
        z = pos.getZ(i) - origin.z
      const r = Math.hypot(x, z)
      const alpha = color.getW(i)
      assert.ok(Number.isFinite(r + y + color.getX(i) + color.getY(i) + color.getZ(i)))
      assert.ok(alpha >= 0 && alpha <= 1)
      if (id !== 'classic') assert.ok(y >= 0 && y < 2.5 && r < 1.65, id)
      return { x, y, z, r, alpha }
    })
  }
}

for (const low of [false, true]) {
  const quality = low ? 'low' : 'full'
  test(`recall seals count down, contract and disappear (${quality})`, (t) => {
    const draw = renderer(t)
    for (const id of ['classic', ...custom] as const) {
      const early = draw(id, low, 0.25, 5)
      const late = draw(id, low, 0.75, 5)
      const lift = draw(id, low, 0.97, 5)
      const height = Math.fround(id === 'classic' ? 0.09 : 0.095)
      const arc = early.filter((v) => v.y === height)
      assert.ok(arc.length > late.filter((v) => v.y === height).length, id)
      assert.ok(arc[0].z < 0 && arc.at(-1)!.x < 0, id)
      const closing = lift.filter((v) => v.y === height)
      assert.ok(closing.length && closing.every((v) => v.r < arc[0].r), id)
      assert.ok(
        lift.every((v) => v.alpha < 0.5),
        id,
      )
      assert.equal(draw(id, low, 1, 5).length, 0)
      assert.equal(draw(id, low, 1).length, 0)
    }
  })

  test(`custom channels and arrivals have distinct moving silhouettes (${quality})`, (t) => {
    const draw = renderer(t)
    const channels = [],
      bursts = []
    for (const id of custom) {
      const channel = draw(id, low, 0.5, 10)
      const burst = draw(id, low, 0.33)
      assert.ok(
        channel.some((v) => v.y > 1.4 && v.alpha > 0.2),
        id,
      )
      assert.ok(
        burst.some((v) => v.y > 1 && v.alpha > 0.2),
        id,
      )
      assert.notDeepEqual(draw(id, low, 0.5, 10.2), channel)
      assert.notDeepEqual(draw(id, low, 0.52), burst)
      assert.deepEqual(draw(id, low, 0.5, 10), channel)
      assert.deepEqual(draw(id, low, 0.33), burst)
      for (const other of channels) assert.notDeepEqual(channel, other)
      for (const other of bursts) assert.notDeepEqual(burst, other)
      channels.push(channel)
      bursts.push(burst)
    }
  })
}

test('low quality reduces recall geometry throughout the channel and arrival', (t) => {
  const draw = renderer(t)
  for (const id of custom) {
    for (const phase of [0.01, 0.2, 0.6, 0.95]) {
      for (const now of [undefined, 8.5]) {
        const full = draw(id, false, phase, now)
        const low = draw(id, true, phase, now)
        assert.ok(low.length && low.length < full.length && full.length < 640, id)
      }
    }
  }
})
