import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { Mesh, Scene, type Color } from 'three'
import { RECALL_SECONDS } from '../src/sim/rules.ts'
import { RECALLS, SIGNATURES, type Frame, type GameEvent } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { Effects } from '../src/view/effects.ts'
import { drawEvent } from '../src/view/effects/bursts.ts'
import { ice, ink, Ink, red, white } from '../src/view/effects/ink.ts'
import { projectile, status, zone } from '../src/view/effects/live.ts'
import { recallBurst, recallChannel } from '../src/view/effects/recalls.ts'
import { paints, signaturePaints, signaturePulse, style } from '../src/view/effects/style.ts'

const p = { x: 12, z: 10 }
const q = { x: 16, z: 10 }
const cue: GameEvent = { ...p, id: 3, type: 'effect', team: 0, source: 1, target: 2, time: 5, radius: 2 }
const strokes = {
  frog: ['chin', 'jab', 'roll', 'impact'],
  dog: ['bite', 'scent', 'pounce', 'deliver'],
  sigma: ['beat', 'cross', 'step', 'rewind'],
  mai: ['cotton', 'bite', 'rip', 'stink', 'spray', 'splash'],
  cat: ['backstab', 'shadow', 'pounce', 'finish'],
  veil: ['tear', 'dart', 'warning', 'whip', 'fade', 'execute'],
} satisfies Record<keyof typeof SIGNATURES, string[]>
const lines = new Set([
  'frog-jab', 'frog-roll', 'dog-pounce', 'sigma-cross', 'sigma-step', 'mai-bite',
  'cat-backstab', 'cat-shadow', 'cat-finish', 'veil-tear', 'veil-dart', 'veil-warning', 'veil-whip', 'veil-execute',
])

function colors(scene: Scene) {
  const mesh = scene.getObjectByName('Spellwork')
  assert.ok(mesh instanceof Mesh)
  const geo = mesh.geometry
  const c = geo.getAttribute('color')
  return (color: Color) => {
    for (let j = 0; j < geo.drawRange.count; j++) {
      const i = geo.index!.getX(j)
      if (
        c.getW(i) > 0 &&
        c.getX(i) === Math.fround(color.r) &&
        c.getY(i) === Math.fround(color.g) &&
        c.getZ(i) === Math.fround(color.b)
      )
        return true
    }
    return false
  }
}

function painter(t: TestContext, low: boolean) {
  const scene = new Scene()
  const g = new Ink(scene)
  t.after(() => g.dispose())
  const has = colors(scene)
  return (stroke: (g: Ink) => void, ...expected: Color[]) => {
    g.begin(low)
    stroke(g)
    g.end()
    for (const color of expected) assert.ok(has(color), color.getHexString())
    return has
  }
}

for (const low of [false, true]) {
  test('signature passives, casts, contacts and shots use the equipped hero palette, low=' + low, (t) => {
    const draw = painter(t, low)
    const from = unit(1, 'hero', 0, p)
    const units = new Map([[from.id, from]])
    for (const hero of Object.keys(strokes) as (keyof typeof strokes)[]) {
      from.hero = hero
      const id = SIGNATURES[hero]
      from.signature = id
      const s = signaturePaints[id]
      assert.ok(!s.base.equals(paints[hero].base) && !s.accent.equals(paints[hero].accent))
      assert.equal(style(hero, 0, hero, id), s)
      assert.equal(style(hero, 1, 'little', id), paints[hero])
      assert.equal(style(hero, 1, undefined, id), paints[hero])
      for (const slot of [0, 1, 2] as const)
        draw((g) => drawEvent(g, { ...cue, type: 'cast', tag: hero, slot }, 0.06, units, 1), s.base, s.accent)
      for (const suffix of strokes[hero]) {
        const tag = hero + '-' + suffix
        const to = lines.has(tag) ? q : undefined
        draw((g) => drawEvent(g, { ...cue, tag, to }, 0.06, units, 1), s.base, s.accent)
      }
      draw((g) => drawEvent(g, { ...cue, type: 'hit', tag: hero, crit: true }, 0.06, units, 1), s.accent)
      draw((g) => projectile(g, { ...cue, tag: 'basic', speed: 15, end: q }, from, p, 0.3), s.base, s.accent)
      draw((g) => signaturePulse(g, p, id, 0.45), ink, s.base, s.accent)
      assert.ok(!draw((g) => signaturePulse(g, p, id, 1))(s.base))
    }
  })

  test('signature zones preserve team edges, countdown and expiry, low=' + low, (t) => {
    const draw = painter(t, low)
    const from = unit(1, 'hero', 0, p)
    for (const [hero, tag] of [
      ['frog', 'frog-skyfall'],
      ['sigma', 'sigma-clock'],
      ['mai', 'mai-stink'],
    ] as const) {
      from.hero = hero
      from.signature = SIGNATURES[hero]
      const s = signaturePaints[from.signature]
      const z = { ...cue, tag, start: 5, until: 6, r: 3 }
      const timing = hero === 'mai' ? [white] : [ink, white]
      draw((g) => zone(g, z, 1, 5.4, from), s.base, s.accent, red, ...timing)
      assert.ok(!draw((g) => zone(g, z, 0, 5.4, from), s.base, s.accent, ice, ...timing)(red))
      assert.ok(!draw((g) => zone(g, z, 1, 6, from))(red))
      assert.ok(!draw((g) => zone(g, z, 1, 5.4), red)(s.base))
    }
  })
}

test('a lost source drops its signature from live shots, debuffs and contacts, even in a mirror duel', (t) => {
  const scene = new Scene()
  const effects = new Effects(scene)
  t.after(() => effects.dispose())
  const has = colors(scene)
  const me = unit(2, 'hero', 1, q)
  const from = unit(1, 'hero', 0, p)
  from.hero = 'cat'
  me.hero = 'cat'
  from.signature = SIGNATURES.cat
  const s = signaturePaints[from.signature]
  const frame: Frame = {
    mode: 'duel',
    time: 5.06,
    tick: 101,
    winner: null,
    units: [me, from],
    roster: [me, from],
    walls: [],
    zones: [],
    runes: [],
    kills: [0, 0],
    vanguard: [0, 0],
    tyrant: [0, 0],
    events: [{ ...cue, ...q, type: 'hit', tag: 'cat-shadow' }],
    shots: [{ ...cue, tag: 'cat', speed: 12, end: q }],
  }
  me.buffs.shred = { source: from.id, until: 6, value: 1 }
  painter(t, false)((g) => status(g, me, frame.time, new Map([[from.id, from]])), s.base)
  effects.update(frame, me, 0, false)
  assert.ok(has(s.base) && has(s.accent))
  frame.units = [me]
  frame.roster[1] = { ...from, x: -1, z: -1 }
  effects.update(frame, me, 0, false)
  assert.ok(has(paints.cat.base) && has(paints.cat.accent))
  assert.ok(!has(s.base) && !has(s.accent))
})

test('the live timer and completed return use the chosen seal independently of the skin', (t) => {
  const scene = new Scene()
  const g = new Ink(scene)
  t.after(() => g.dispose())
  const mesh = scene.getObjectByName('Spellwork')
  assert.ok(mesh instanceof Mesh)
  const geo = mesh.geometry
  const u = unit(1, 'hero', 0, p)
  u.hero = 'dog'
  u.signature = SIGNATURES.dog
  const units = new Map([[u.id, u]])
  const arrival = { ...cue, type: 'respawn', tag: 'return', target: u.id } as const
  function vertices(draw: () => void) {
    g.begin(false)
    draw()
    g.end()
    const count = geo.drawRange.count
    if (!count) return []
    const n = 1 + Math.max(...geo.index!.array.subarray(0, count))
    return [
      geo.getAttribute('position').array.slice(0, n * 3),
      geo.getAttribute('color').array.slice(0, n * 4),
    ]
  }
  for (const id of [undefined, ...RECALLS]) {
    u.recall = id
    u.recallUntil = 5 + RECALL_SECONDS * 0.5
    assert.deepEqual(
      vertices(() => status(g, u, 5)),
      vertices(() => recallChannel(g, p, id ?? 'classic', 0.5, 5)),
    )
    u.recallUntil = 0
    assert.deepEqual(
      vertices(() => status(g, u, 5)),
      [],
    )
    assert.deepEqual(
      vertices(() => drawEvent(g, arrival, 0.17, units, 0)),
      vertices(() => recallBurst(g, p, id ?? 'classic', 0.25)),
    )
    assert.deepEqual(
      vertices(() => drawEvent(g, arrival, 0.68, units, 0)),
      [],
    )
  }
})
