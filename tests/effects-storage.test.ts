import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Mesh, Scene } from 'three'
import { Ink, gold } from '../src/view/effects/ink.ts'
import { projectileHead, status } from '../src/view/effects/live.ts'
import { unit } from '../src/sim/units.ts'
import { HERO_IDS, type Shot } from '../src/sim/types.ts'
import { primeAbilities } from '../src/view/effects/prepare.ts'

test('effect points last for one frame and use separate storage for simultaneous scenes', () => {
  const left = new Ink(new Scene())
  const right = new Ink(new Scene())
  left.begin(false)
  const a = left.at(10, 5)
  const b = left.radial(a, 0, 4)
  const c = left.lerp(a, b, 0.25)
  assert.deepEqual(
    [a, b, c],
    [
      { x: 10, z: 5 },
      { x: 14, z: 5 },
      { x: 11, z: 5 },
    ],
  )
  right.begin(true)
  assert.notEqual(a, right.at(4, 2))
  assert.equal(a.x, 10)
  left.end()
  left.begin(true)
  assert.equal(left.at(2, 4), a)
  assert.deepEqual(a, { x: 2, z: 4 })
  left.dispose()
  right.dispose()
})

test('one upload span per attribute covers the current draw after a large burst', () => {
  const scene = new Scene()
  const g = new Ink(scene)
  const mesh = scene.getObjectByName('Spellwork')
  assert.ok(mesh instanceof Mesh)
  const { geometry } = mesh
  const attrs = [geometry.getAttribute('position'), geometry.getAttribute('color'), geometry.index]
  const paint = (n: number) => {
    g.begin(false)
    for (let i = 0; i < n; i++) g.gem(g.at(i, 0), 0.32, 0.2, 0.12, gold, 1)
    g.end()
    assert.ok(mesh.visible)
    return attrs.map((a) => {
      assert.equal(a.updateRanges.length, 1)
      const [span] = a.updateRanges
      assert.equal(span.start, 0)
      assert.ok(span.count > 0)
      return span
    })
  }
  const spans = paint(60)
  const lengths = spans.map((r) => r.count)
  for (const attr of attrs) attr.clearUpdateRanges()
  paint(1).forEach((span, i) => {
    assert.equal(span, spans[i])
    assert.equal(span.count * 60, lengths[i])
  })
  assert.equal(geometry.drawRange.count, spans[2].count)
  g.begin(true)
  g.end()
  assert.equal(mesh.visible, false)
  assert.equal(geometry.drawRange.count, 0)
  g.dispose()
})

test('skipping bare actors preserves kit cues, channels, barriers and buff expiry', () => {
  const scene = new Scene()
  const g = new Ink(scene)
  const mesh = scene.getObjectByName('Spellwork')!
  const u = unit(1, 'hero', 0, { x: 8, z: 12 })
  const visible = (now = 10) => {
    g.begin(false)
    status(g, u, now)
    g.end()
    return mesh.visible
  }
  u.hero = 'frog'
  assert.equal(visible(), false)
  u.state.frogReady = 1
  assert.equal(visible(), true)
  u.state = { littleEcho: 11 }
  u.hero = 'little'
  assert.equal(visible(), true)
  assert.equal(visible(11), false)
  u.hero = 'veil'
  u.state = { veilAmbush: 1 }
  assert.equal(visible(), true)
  u.hero = 'sigma'
  u.state = { sigmaAt: 9, sigmaBeats: 2 }
  assert.equal(visible(), true)
  assert.equal(visible(11), false)
  u.state = {}
  u.recallUntil = 11
  assert.equal(visible(), true)
  assert.equal(visible(11), false)
  u.recallUntil = 0
  u.shield = 100
  u.shieldUntil = 11
  assert.equal(visible(), true)
  assert.equal(visible(11), false)
  u.shield = 0
  u.buffs.nectar = { until: 11, value: 2, source: u.id }
  assert.equal(visible(), true)
  assert.equal(visible(11), false)
  u.hp = 0
  assert.equal(visible(), false)
  u.hp = 500
  u.x = u.z = -1
  assert.equal(visible(), false)
  g.dispose()
})

test('a homing correction can reuse its own position without modifying the snapshot', () => {
  const shot: Shot = Object.freeze({
    id: 4,
    source: 1,
    target: 2,
    team: 0,
    tag: 'attack',
    x: 3,
    z: 3,
    speed: 10,
    end: Object.freeze({ x: 6, z: 7 }),
  })
  const current = { x: 4.2, z: 4.6 }
  for (const offset of [0.1, -0.1, 0.2, 1]) {
    const expected = projectileHead(shot, { ...current }, offset, 0.05)
    assert.equal(projectileHead(shot, current, offset, 0.05, current), current)
    assert.deepEqual(current, expected)
  }
  assert.deepEqual(current, shot.end)
  const still = { ...shot, end: { x: 3, z: 3 } }
  assert.deepEqual(projectileHead(still, current, 1, 0.05, current), still.end)
})

test('warming all kits yields between heroes without publishing a synthetic spell or replacing live buffers', () => {
  const scene = new Scene()
  const g = new Ink(scene)
  const mesh = scene.getObjectByName('Spellwork')
  assert.ok(mesh instanceof Mesh)
  const position = mesh.geometry.getAttribute('position')
  const version = position.version
  const kits = new Set(HERO_IDS)
  let count = 0
  for (const _ of primeAbilities(g, kits)) {
    assert.equal(mesh.geometry.drawRange.count, 0)
    assert.equal(mesh.geometry.getAttribute('position'), position)
    assert.equal(position.version, version)
    count++
  }
  assert.equal(count, kits.size + 1)
  g.begin(false)
  const scratch = g.at(1, 1)
  g.end()
  assert.equal(mesh.visible, false)
  g.begin(true)
  assert.equal(g.at(3, 5), scratch)
  g.dispose()
  assert.equal(scene.getObjectByName('Spellwork'), undefined)
})
