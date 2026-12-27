import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { Mesh, Scene } from 'three'
import type { ActionCue, Feedback } from '../src/net/feedback.ts'
import { openingGate } from '../src/sim/rules.ts'
import type { Frame, GameEvent, Shot } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { battlePose } from '../src/view/battle.ts'
import { Effects } from '../src/view/effects.ts'
import { Sfx } from '../src/view/sfx.ts'

function fixture() {
  const me = unit(1, 'hero', 0, { x: 0, z: 0 })
  me.hero = 'frog'
  const time = openingGate('duel') + 2
  const frame: Frame = {
    mode: 'duel',
    time,
    tick: time * 20,
    winner: null,
    units: [me],
    roster: [me],
    events: [],
    shots: [],
    zones: [],
    walls: [],
    runes: [],
    kills: [0, 0],
    vanguard: [0, 0],
    tyrant: [0, 0],
  }
  const cues: ActionCue[] = []
  const hiddenEvents = new Set<number>(),
    quietShots = new Set<number>()
  const feedback: Feedback = { cues, hiddenEvents, quietShots }
  function press(type: GameEvent['type'], fields?: Partial<GameEvent>, ranged?: boolean) {
    const seq = cues.length + 1
    const event: GameEvent = {
      type,
      id: -seq,
      time: frame.time,
      source: me.id,
      team: me.team,
      target: 0,
      x: me.x,
      z: me.z,
      ...fields,
    }
    cues.push({ event, seq, age: 0, ranged })
    return event
  }
  return { me, frame, cues, press, feedback, hiddenEvents, quietShots }
}

const to = { x: 6, z: 0 }
const shot: Shot = { id: 6, source: 1, target: 2, team: 0, x: 1, z: 0, tag: 'attack', speed: 21, end: to }

test('each press draws immediately, advances between ticks and survives confirmation exactly once', (t) => {
  const scene = new Scene()
  const effects = new Effects(scene)
  t.after(() => effects.dispose())
  const mesh = scene.getObjectByName('Spellwork')
  assert.ok(mesh instanceof Mesh)
  const inputs: [GameEvent['type'], Partial<GameEvent>?, boolean?][] = [
    ['attack', { to }, false],
    ['attack', { to }, true],
    ['cast', { slot: 1 }],
    ['spell', { tag: 'restore' }],
    ['spell', { tag: 'flash', to }],
    ['recall'],
    ['effect', { tag: 'item-sky' }],
    ['buy', { amount: 1 }],
    ['buy', { amount: -1 }],
  ]
  for (const input of inputs) {
    const { frame, me, feedback, press, cues, hiddenEvents } = fixture()
    const draw = (dt = 0): number => {
      effects.update(frame, me, dt, false, feedback)
      return mesh.geometry.drawRange.count
    }
    assert.equal(draw(), 0)
    const event = press(...input)
    assert.ok(draw() > 0, event.tag ?? event.type)
    const position = mesh.geometry.getAttribute('position')
    const initial = position.array.slice(0, 24)
    cues[0].age = 0.09
    const count = draw()
    assert.notDeepEqual(position.array.slice(0, 24), initial)
    frame.tick++
    frame.time += 0.05
    frame.events.push({ ...event, time: frame.time, id: 7 })
    hiddenEvents.add(7)
    assert.equal(draw(0.05), count)
    cues.length = 0
    assert.equal(draw(), 0)
    hiddenEvents.clear()
    assert.ok(draw() > 0)
    assert.equal(frame.shots.length, 0)
    assert.equal(frame.events.length, 1)
  }
})

test('quiet launches keep the real projectile and hit, and the finale drains local cues', (t) => {
  const { frame, me, feedback, press, quietShots } = fixture()
  const scene = new Scene()
  const effects = new Effects(scene)
  t.after(() => effects.dispose())
  const mesh = scene.getObjectByName('Spellwork')
  assert.ok(mesh instanceof Mesh)
  const draw = (): number => {
    effects.update(frame, me, 0, true, feedback)
    return mesh.geometry.drawRange.count
  }
  const attack = press('attack', { to }, true)
  const launch = draw()
  quietShots.add(shot.id)
  frame.shots.push(shot)
  assert.ok(draw() > launch)
  frame.shots = []
  frame.events.push({ ...attack, type: 'hit', id: 8 })
  assert.ok(draw() > launch)
  frame.events = []
  frame.winner = 0
  assert.equal(draw(), 0)
})

function audio(t: TestContext) {
  const sfx = new Sfx()
  const played: number[] = []
  const ctx = {
    state: 'running',
    currentTime: 1,
    sampleRate: 48000,
    createGain: () => ({ gain: { setTargetAtTime() {} }, connect() {}, disconnect() {} }),
    createBuffer: (_channels: number, length: number, rate: number) => ({
      duration: length / rate,
      getChannelData: () => new Float32Array(length),
    }),
    createBufferSource: () => ({
      playbackRate: { value: 1 },
      buffer: { duration: 0 },
      connect() {},
      disconnect() {},
      stop() {},
      start() {
        if (this.buffer.duration > 0.001) played.push(Math.round(this.buffer.duration * 1000))
      },
    }),
    async close() {},
  }
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext')
  Object.defineProperty(globalThis, 'AudioContext', {
    configurable: true,
    value: function () {
      return ctx
    },
  })
  t.after(() => {
    sfx.dispose()
    if (prior) Object.defineProperty(globalThis, 'AudioContext', prior)
    else Reflect.deleteProperty(globalThis, 'AudioContext')
  })
  return { ctx, sfx, played }
}

test('same-tick audio plays once per press, skips matched launches and preserves impacts', (t) => {
  const { ctx, sfx, played } = audio(t)
  const { me, frame, feedback, press, cues, hiddenEvents, quietShots } = fixture()
  sfx.unlock()
  const paint = () => {
    ctx.currentTime += 0.1 // exceed the sound mixer debounce on every paint
    sfx.update(frame, me, feedback)
  }
  paint()
  press('attack', { to }, true)
  paint()
  paint()
  assert.deepEqual(played, [190])
  press('cast', { slot: 2 })
  press('buy')
  press('spell', { tag: 'restore' })
  press('spell', { tag: 'flash' })
  press('effect', { tag: 'item-sky' })
  press('recall')
  paint()
  assert.deepEqual(played, [190, 200, 420, 390, 360, 230, 290, 560])
  frame.tick++
  for (const { event, seq } of cues) {
    hiddenEvents.add(seq)
    frame.events.push({ ...event, id: seq })
  }
  quietShots.add(shot.id)
  frame.shots.push(shot)
  paint()
  assert.deepEqual(played, [190, 200, 420, 390, 360, 230, 290, 560])
  hiddenEvents.clear()
  quietShots.clear()
  frame.tick++
  const count = played.length
  for (const type of ['hit', 'kill', 'effect'] as const)
    frame.events.push({ ...cues[0].event, type, tag: 'frog-impact', id: frame.events.length + 1 })
  paint()
  // The mock never retires a voice. The tenth main contact consumes the
  // decorative budget, but the player still hears the confirmed impact.
  assert.deepEqual(played.slice(count), [390, 280, 95])
  frame.shots.push({ ...shot, source: 2, target: me.id, id: 12 })
  paint()
  assert.equal(played.length, count + 4)
  paint()
  assert.equal(played.length, count + 4)
})

test('unlocking, resuming and unmuting never replay earlier cues and a new match can reuse IDs', (t) => {
  const { ctx, sfx, played } = audio(t)
  const { frame, me, feedback, press } = fixture()
  const paint = () => sfx.update(frame, me, feedback)
  press('buy')
  paint()
  sfx.unlock()
  sfx.setVolume(0)
  press('recall')
  paint()
  sfx.setVolume(1)
  ctx.state = 'suspended'
  press('attack', { to }, false)
  paint()
  ctx.state = 'running'
  paint()
  assert.deepEqual(played, [])
  press('attack', { to }, false)
  paint()
  assert.deepEqual(played, [190])
  const next = fixture()
  next.frame.tick = 0
  next.frame.time = 0
  next.press('buy')
  sfx.update(next.frame, next.me, next.feedback)
  assert.deepEqual(played, [190, 390])
})

test('a local buy arriving on the same tick without prediction also plays once', (t) => {
  const { ctx, sfx, played } = audio(t)
  const { frame, me, press } = fixture()
  sfx.unlock()
  sfx.update(frame, me)
  frame.events.push({ ...press('buy'), id: 1 })
  sfx.update(frame, me)
  ctx.currentTime += 0.1
  sfx.update(frame, me)
  assert.deepEqual(played, [390])
})

test('local swing and leap start at press and keep advancing through confirmation', () => {
  const { me, frame } = fixture()
  me.lastSlot = 2
  for (const key of ['attackAge', 'castAge'] as const) {
    const field = key === 'attackAge' ? 'swing' : 'air'
    const sample = (age: number) => battlePose(me, frame, 0, { [key]: age })[field]!
    assert.equal(battlePose(me, frame, 0)[field], 0)
    const start = sample(0),
      next = sample(0.016)
    assert.ok(start > 0 && next > start)
    frame.time += 0.05
    me[key === 'attackAge' ? 'lastAttackAt' : 'lastCastAt'] = frame.time
    assert.equal(sample(0.016), next)
    assert.ok(sample(0.032) > next)
  }
})

test('a fresh cast takes over an older swing without affecting remote poses', () => {
  const { me, frame } = fixture()
  me.hero = 'powder'
  me.lastAttackAt = frame.time - 0.15
  const local = battlePose(me, frame, 0, { attackAge: 0.15, castAge: 0 })
  const remote = battlePose(me, frame, 0)
  assert.ok(local.swing! > 0 && local.swing! < remote.swing!)
  assert.equal(local.swing, battlePose(me, frame, 0, { castAge: 0 }).swing)
})
