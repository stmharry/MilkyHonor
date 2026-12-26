import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { Mesh, Scene } from 'three'
import { openingGate } from '../src/sim/rules.ts'
import { Game } from '../src/sim/game.ts'
import { dist, pos } from '../src/sim/math.ts'
import type { GameEvent, Slot, Zone } from '../src/sim/types.ts'
import { drawEvent } from '../src/view/effects/bursts.ts'
import { Ink, red } from '../src/view/effects/ink.ts'
import { zone } from '../src/view/effects/live.ts'

function cast(slot: Slot) {
  const game = new Game({
    mode: 'duel',
    seed: 21,
    players: [
      { hero: 'soy', team: 0, name: 'Brewer', spell: 'flash', lane: 'mid' },
      { hero: 'fish', team: 1, name: 'Target', spell: 'flash', lane: 'mid' },
    ],
  })
  const start = openingGate(game.world.mode)
  while (game.world.time < start) game.step()
  const [self, foe] = game.world.roster
  Object.assign(self, { x: 25, z: 15 })
  Object.assign(foe, { x: 29, z: 15 })
  game.input(self.id, { action: { type: 'skill', slot, aim: pos(foe) } })
  const advance = (time: number) => {
    game.world.time = start + time
    game.combat.advance()
  }
  function event(tag: string, type: GameEvent['type'] = 'effect') {
    const e = game.world.events.find(e => e.tag === tag && e.type === type)
    assert.ok(e, tag)
    return e
  }
  return { advance, event, world: game.world }
}

// Exercise the same dispatch and indexed geometry as the live renderer.
function renderer(t: TestContext, low: boolean) {
  const scene = new Scene()
  const g = new Ink(scene)
  t.after(() => g.dispose())
  const mesh = scene.getObjectByName('Spellwork')
  assert.ok(mesh instanceof Mesh)
  const geo = mesh.geometry
  return (effect: GameEvent | Zone, age: number, team: 0 | 1 = 1) => {
    g.begin(low)
    if ('start' in effect) zone(g, effect, team, effect.start + age)
    else drawEvent(g, effect, age, new Map(), team)
    g.end()
    const indices = geo.getIndex()!.array.subarray(0, geo.drawRange.count)
    const count = indices.length ? Math.max(...indices) + 1 : 0
    assert.ok(count < (low ? 750 : 1300), effect.tag + ' vertices ' + count)
    const p = geo.getAttribute('position'), c = geo.getAttribute('color')
    return Array.from({ length: count }, (_, i) => {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), alpha = c.getW(i)
      assert.ok(Number.isFinite(x + y + z) && alpha >= 0 && alpha <= 1)
      const warning = c.getX(i) === Math.fround(red.r) && c.getY(i) === Math.fround(red.g)
      return { x, y, z, alpha, warning }
    })
  }
}

for (const low of [true, false]) {
  const quality = low ? 'low' : 'full'
  test(`vial telegraphs until impact, then shatters and fades (${quality})`, t => {
    const { advance, event } = cast(0)
    const draw = renderer(t, low)
    const vial = event('soy-vial')
    advance(0.34)
    assert.ok(draw(vial, 0.34).length)
    advance(0.35)
    const splash = event('soy-splash')
    assert.equal(splash.time, vial.time + 0.35)
    assert.deepEqual(vial.to, pos(splash))
    const flight = draw(vial, 0.175)
    assert.ok(flight.some(v => v.y > 3 && v.x < splash.x))
    assert.ok(flight.some(v => v.warning && Math.abs(dist(v, splash) - splash.radius!) < 1e-4))
    assert.ok(!draw(vial, 0.175, 0).some(v => v.warning))
    assert.equal(draw({ ...vial, to: undefined }, 0.1).length, 0)
    assert.equal(draw(vial, 0.35).length, 0)
    assert.ok(draw(splash, 0.18).some(v => v.y > 1))
    const puddle = draw(splash, 0.95)
    assert.ok(puddle.length && puddle.every(v => v.y < 0.2 && v.alpha < 0.2))
    assert.ok(Math.abs(Math.max(...puddle.map(v => dist(v, splash))) - splash.radius!) < 1e-4)
    assert.equal(draw(splash, 1.2).length, 0)
  })

  test(`slide warns along the full capsule, then leaves a short wake (${quality})`, t => {
    const { advance, event } = cast(1)
    const draw = renderer(t, low)
    const slide = event('soy-slide')
    assert.ok(!draw(slide, 0.125, 0).some(v => v.warning))
    advance(0.25)
    assert.equal(event('soy-slide', 'hit').time - slide.time, 0.25)
    const halfway = draw(slide, 0.125)
    assert.ok(halfway.some(v => v.warning && v.x > slide.to!.x))
    assert.ok(halfway.some(v => v.warning && Math.abs(v.z - slide.z - slide.radius!) < 1e-4))
    assert.ok(halfway.filter(v => !v.warning).every(v => v.x <= 27 + slide.radius! + 1e-4))
    assert.equal(draw({ ...slide, to: undefined }, 0.1).length, 0)
    const wake = draw(slide, 0.35)
    assert.ok(wake.some(v => v.y > 1))
    assert.ok(wake.every(v => !v.warning))
    assert.equal(draw(slide, 0.68).length, 0)
  })

  test(`cauldron and third-dose fog animate within their zone lifetimes (${quality})`, t => {
    const { world, advance, event } = cast(2)
    const draw = renderer(t, low)
    advance(0.5)
    advance(1)
    const { zones } = world
    assert.deepEqual(zones.map(z => z.tag), ['soy-cauldron', 'soy-fog'])
    for (const z of zones) {
      const duration = z.until - z.start
      assert.equal(z.until, z.start + (z.tag === 'soy-cauldron' ? 4 : 1.8))
      assert.equal(draw(z, -0.01).length, 0)
      const active = draw(z, 0.3)
      assert.ok(active.some(v => v.y > 1))
      assert.ok(active.some(v => v.warning && Math.abs(dist(v, z) - z.r) < 1e-4))
      assert.ok(!draw(z, 0.3, 0).some(v => v.warning))
      assert.notDeepEqual(draw(z, 0.4), active)
      assert.deepEqual(draw(z, 0.3), active)
      const fading = draw(z, duration - 0.03)
      assert.ok(fading.length && fading.every(v => v.alpha < 0.13))
      assert.equal(draw(z, duration).length, 0)
      assert.ok(draw(event(z.tag, 'hit'), 0.05).length <= 20)
    }
  })
}
