import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import * as T from 'three'
import { arenas } from '../src/sim/maps.ts'
import type { Frame } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { Effects } from '../src/view/effects.ts'
import { Battle } from '../src/view/battle.ts'
import { Puppets } from '../src/view/puppets.ts'
import { UploadStage } from '../src/view/upload.ts'

function fixture(t: TestContext) {
  const scene = new T.Scene()
  const context = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => ({ getContext: () => context }) },
  })
  const actors = new Puppets(scene)
  Reflect.deleteProperty(globalThis, 'document')
  const passes: string[] = []
  const inert = { dispose() {} }
  const pass = (name: string) => ({ ...inert, warm: () => passes.push(name) })
  const leaveBattle = t.mock.fn()
  // Run the actual upload generator and rigs without a WebGL surface or HUD.
  const battle: Battle = Object.assign(Object.create(Battle.prototype), {
    surface: { leaveBattle },
    scene,
    actors,
    arena: arenas.aram,
    compactModel: true,
    hats: pass('hats'),
    towers: pass('towers'),
    effects: new Effects(scene),
    finales: new Map(),
    terrain: inert,
    shadows: { prepare: () => Promise.resolve(scene) },
    createLandscape: () => ({ warm() {} }),
    overlay: pass('overlay'),
    sun: { shadow: inert },
    labels: [],
    labelPool: [],
  })
  t.after(() => {
    battle.dispose()
    assert.equal(leaveBattle.mock.callCount(), 1)
  })
  const draws = t.mock.method(UploadStage.prototype, 'draw', () => {})
  const releases = t.mock.method(UploadStage.prototype, 'dispose')
  const a = unit(1, 'hero', 0, { x: 0, z: 0 })
  const b = unit(2, 'hero', 1, { x: 0, z: 0 })
  a.hero = 'tea'
  a.back = 'frame'
  b.hero = 'little'
  const frame = { roster: [a, b] } as Frame
  const events: [number, number, number][] = []
  const report = (fraction: number, done: number, total: number) => events.push([fraction, done, total])
  return { battle, frame, draws, releases, passes, events, report }
}

test('prepare reports each rig, prototype batch and final pass even within a single frame', async (t) => {
  const { battle, frame, draws, releases, passes, events, report } = fixture(t)
  t.mock.method(performance, 'now', () => 0)
  const warmed: number[] = []
  await battle.prepare(frame, (fraction, done, total) => {
    report(fraction, done, total)
    warmed.push(passes.length)
    if (events.length <= 3) assert.equal(draws.mock.callCount(), done)
    if (fraction === 1) assert.equal(releases.mock.callCount(), 1)
  })
  assert.deepEqual(events[0], [0, 0, 2])
  assert.deepEqual(events.at(-1), [1, 2, 2])
  assert.deepEqual(passes, ['hats', 'towers', 'overlay'])
  assert.deepEqual(warmed.slice(-10), [0, 1, 2, 3, 3, 3, 3, 3, 3, 3])
  assert.equal(battle['finales'].size, 2)
  assert.equal(draws.mock.calls.at(-1)?.arguments[0].name, 'Spellwork')
  // The last nine steps include both crystals, shared VFX, both kits and the final upload.
  assert.equal(events.length, 1 + 2 + 4 + 1 + 5 + arenas.aram.camps.length + arenas.aram.structures.length + 9)
  for (let i = 1; i < events.length; i++) {
    const [fraction, done, total] = events[i]
    assert.ok(fraction > events[i - 1][0])
    assert.equal(done, Math.min(i, 2))
    assert.equal(total, 2)
  }
  const uploads = draws.mock.callCount()
  events.length = 0
  await battle.prepare(frame, report)
  assert.deepEqual(events, [[0, 0, 2], [1, 2, 2]])
  assert.equal(draws.mock.callCount(), uploads)
  assert.equal(releases.mock.callCount(), 1)
})

test('prepare catches up to an existing batch and disposal stops progress without claiming success', async (t) => {
  const { battle, frame, draws, releases, events, report } = fixture(t)
  let now = 0
  t.mock.method(performance, 'now', () => (now += 6))
  battle.advanceUpload(frame.roster)
  assert.equal(draws.mock.callCount(), 1)
  let resume!: FrameRequestCallback
  Object.defineProperty(globalThis, 'requestAnimationFrame', {
    configurable: true,
    value: (callback: FrameRequestCallback) => { resume = callback },
  })
  t.after(() => { Reflect.deleteProperty(globalThis, 'requestAnimationFrame') })
  const pending = battle.prepare(frame, report)
  assert.deepEqual(events.map(([, done]) => done), [0, 1, 2])
  battle.dispose()
  resume(now)
  await pending
  assert.equal(events.length, 3)
  assert.ok(events[1][0] > 0 && events[1][0] < events[2][0] && events[2][0] < 1)
  assert.equal(draws.mock.callCount(), 2)
  assert.equal(releases.mock.callCount(), 1)
})
