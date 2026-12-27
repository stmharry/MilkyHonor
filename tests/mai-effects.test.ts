import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { Mesh, Scene } from 'three'
import type { GameEvent, Unit, Zone } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { drawEvent } from '../src/view/effects/bursts.ts'
import { Ink, red } from '../src/view/effects/ink.ts'
import { status, zone } from '../src/view/effects/live.ts'

const at = { x: 18, z: 10, team: 0, id: 9, source: 3 } as const
function effect(tag: string, radius: number, time = 12): GameEvent {
  return { ...at, type: 'effect', target: 0, tag, radius, time }
}

// Replay a single public cue through the live indexed mesh. No match, camera,
// random generator or renderer clock is needed to reconstruct the geometry.
function renderer(t: TestContext, low: boolean) {
  const scene = new Scene()
  const g = new Ink(scene)
  t.after(() => g.dispose())
  const mesh = scene.getObjectByName('Spellwork')
  assert.ok(mesh instanceof Mesh)
  const geo = mesh.geometry
  const units = new Map<number, Unit>()
  return (cue: GameEvent | Zone | Unit, age: number, team: 0 | 1 = 1) => {
    g.begin(low)
    if ('buffs' in cue) status(g, cue, age)
    else if ('start' in cue) zone(g, cue, team, cue.start + age)
    else drawEvent(g, cue, age, units, team)
    g.end()
    const indices = geo.index!.array.subarray(0, geo.drawRange.count)
    const count = indices.length ? Math.max(...indices) + 1 : 0
    assert.ok(count < (low ? 750 : 1300), count + ' vertices')
    const p = geo.getAttribute('position')
    const c = geo.getAttribute('color')
    return Array.from({ length: count }, (_, i) => {
      const x = p.getX(i) - at.x,
        z = p.getZ(i) - at.z,
        y = p.getY(i)
      const alpha = c.getW(i)
      assert.ok(Number.isFinite(x + y + z) && alpha >= 0 && alpha <= 1)
      const warning = c.getX(i) === Math.fround(red.r) && c.getY(i) === Math.fround(red.g)
      return { x, z, y, r: Math.hypot(x, z), alpha, warning }
    })
  }
}

for (const low of [true, false]) {
  const tier = low ? 'low' : 'full'
  test(`three cuts, falling stuffing and redacted origins (${tier})`, (t) => {
    const draw = renderer(t, low)
    const bite = effect('mai-bite', 1.45)
    const to = { x: at.x + 4.8, z: at.z }
    const cuts = [12.15, 12.3, 12.45].map((time) => draw({ ...bite, time, to }, 0.05))
    assert.ok(cuts.every((c) => c.length > 0))
    assert.equal(draw(bite, 0.05).length, 0)
    assert.ok(cuts[0].some((v) => v.warning && v.x < -1.4))
    assert.ok(cuts[0].some((v) => v.warning && v.x > 6.2))
    assert.ok(!draw({ ...bite, to }, 0.05, 0).some((v) => v.warning))
    assert.notDeepEqual(cuts[0], cuts[1])
    assert.notDeepEqual(cuts[1], cuts[2])
    assert.notDeepEqual(cuts[0], cuts[2])
    const rip = effect('mai-rip', 2.2)
    const fluff = draw(rip, 0.3)
    assert.ok(fluff.length > draw(effect('mai-cotton', 1.4), 0.3).length)
    assert.ok(fluff.some((v) => v.y > 1.6))
    const falling = draw(rip, 1)
    assert.ok(falling.length && falling.every((v) => v.y < 1 && v.r > 1))
    assert.deepEqual(draw(rip, 0.3), fluff)
    assert.equal(draw(rip, 1.12).length, 0)
    assert.equal(draw({ ...rip, x: -1, z: -1 }, 0.3).length, 0)
  })

  test(`the landing clears before the timed stink zone (${tier})`, (t) => {
    const draw = renderer(t, low)
    for (const r of [3.1, 3.8]) {
      const z = { ...at, tag: 'mai-stink', r, start: 7, until: 9.4 }
      const landing = effect(z.tag, r)
      assert.ok(draw(landing, 0.15).length)
      assert.equal(draw(landing, 0.4).length, 0)
      assert.equal(draw(z, -0.1).length, 0)
      const live = draw(z, 1)
      assert.ok(live.some((v) => v.y > 1.4))
      assert.ok(live.some((v) => v.warning && Math.abs(v.r - r) < 1e-5))
      assert.ok(live.every((v) => v.r < r + 1e-5))
      assert.ok(!draw(z, 1, 0).some((v) => v.warning))
      assert.notDeepEqual(draw(z, 1.1), live)
      assert.deepEqual(draw(z, 1), live)
      assert.ok(draw(z, 2.38).every((v) => v.alpha < 0.09))
      assert.equal(draw(z, 2.4).length, 0)
    }
  })

  test(`water pulses expire between beats and the finale leaves rising bubbles (${tier})`, (t) => {
    const draw = renderer(t, low)
    const spray = effect('mai-spray', 5.2)
    const splash = effect('mai-splash', 5.2)
    for (const cue of [spray, splash]) {
      const pulse = draw(cue, 0.12)
      assert.ok(pulse.some((v) => v.warning && Math.abs(v.r - 5.2) < 1e-5))
      assert.ok(!draw(cue, 0.12, 0).some((v) => v.warning))
      assert.ok(pulse.some((v) => v.y > 1))
      assert.deepEqual(draw(cue, 0.12), pulse)
    }
    assert.equal(draw(spray, 0.35).length, 0)
    assert.ok(draw(splash, 0.86).some((v) => v.y > 1.7))
    assert.equal(draw(splash, 1).length, 0)
  })

  test(`fear follows the visible victim only until expiry (${tier})`, (t) => {
    const draw = renderer(t, low)
    const victim = unit(at.id, 'hero', at.team, at)
    victim.hero = 'frog'
    victim.buffs.fear = { source: 99, value: 1, until: 2 }
    const dizzy = draw(victim, 1)
    assert.ok(dizzy.length && dizzy.every((v) => v.y > 1.8))
    assert.notDeepEqual(draw(victim, 1.1), dizzy)
    assert.equal(draw({ ...victim, x: -1, z: -1 }, 1).length, 0)
    assert.equal(draw({ ...victim, hp: 0 }, 1).length, 0)
    assert.equal(draw(victim, 2).length, 0)
  })
}
