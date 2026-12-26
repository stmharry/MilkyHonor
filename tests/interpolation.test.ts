import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RemoteMotion } from '../src/net/interpolation.ts'
import type { Frame, Unit } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'

function remote(x: number, z = 5): Unit {
  const u = unit(2, 'hero', 1, { x: 0, z: 5 })
  return { ...u, hero: 'frog', x, z, moving: true }
}

function frame(time: number, ...units: Unit[]): Frame {
  return {
    mode: 'duel',
    time,
    tick: Math.round(time * 20),
    units,
    roster: units,
    winner: null,
    shots: [],
    zones: [],
    walls: [],
    events: [],
    kills: [0, 0],
    vanguard: [0, 0],
    tyrant: [0, 0],
    runes: [],
  }
}

function sample(motion: RemoteMotion, u: Unit) {
  const out = { x: NaN, y: 17, z: NaN }
  assert(motion.sample(u, out))
  assert.equal(out.y, 17)
  return { x: out.x, z: out.z }
}

const quantize = (x: number) => Math.round(100 * x) / 100

test('a short Flash snaps once using the cast event even when the enemy timer is private', () => {
  const motion = new RemoteMotion()
  motion.capture(frame(0, remote(12)), 1)
  const after = remote(11)
  const flash = frame(0.05, after)
  flash.events.push({ id: 7, time: 0, type: 'spell', tag: 'flash', source: after.id, target: 0, x: 12, z: 5, team: 1 })
  motion.capture(flash, 1)
  assert.equal(sample(motion, after).x, 11)
  const moving = remote(11.2)
  const stride = frame(0.1, moving)
  stride.events = flash.events
  motion.capture(stride, 1)
  motion.advance(0.07)
  assert.ok(sample(motion, moving).x < 11.2, 'old Flash did not break the next stride')
})

for (const hz of [20, 10]) {
  test(`${hz} Hz motion at 60 fps under mobile jitter and ordered batches`, (t) => {
    const motion = new RemoteMotion()
    const localId = hz === 20 ? 1 : 0
    const vx = 4.11,
      vz = -2.83
    const speed = Math.hypot(vx, vz)
    // Model ordered socket delivery. Faster packets queue behind the delayed one.
    let arrival = 0
    const packets = Array.from({ length: 21 * hz }, (_, i) => {
      const time = i / hz
      const spike = [60, 90, 110, 130][Math.floor(i / 11) % 4]
      const delay = i % 11 === 5 ? spike : 10 + ((i * 5) % 7) - 3
      arrival = Math.max(arrival, time + delay / 1000)
      const u = remote(quantize(1 + vx * time), quantize(70 + vz * time))
      return { arrival, snapshot: frame(time, u) }
    })
    let next = 0,
      batches = 0
    let min = Infinity,
      max = 0,
      sum = 0,
      lag = 0,
      count = 0
    let prev = { x: 1, z: 70 }
    for (let draw = 1; draw <= 1200; draw++) {
      const now = draw / 60
      const start = next
      while (packets[next].arrival <= now) motion.capture(packets[next++].snapshot, localId)
      if (next - start > 1) batches++
      motion.advance(1 / 60)
      const p = sample(motion, packets[next - 1].snapshot.units[0])
      assert(p.x >= prev.x && p.z <= prev.z, `backward step at draw ${draw}`)
      const step = Math.hypot(p.x - prev.x, p.z - prev.z)
      assert(step <= (1.15 * speed) / 60, `jump at draw ${draw}: ${step}`)
      if (draw > 60) {
        min = Math.min(min, step)
        max = Math.max(max, step)
        sum += step
        lag += now - (p.x - 1) / vx
        count++
      }
      prev = p
    }
    assert(batches >= 5)
    const meanSpeed = (60 * sum) / count
    const delay = lag / count
    t.diagnostic(
      `${batches} batches, ${min.toFixed(4)}–${max.toFixed(4)} m/frame, ${meanSpeed.toFixed(4)} m/s, mean lag ${(delay * 1000).toFixed(1)} ms`,
    )
    assert(min > (0.85 * speed) / 60)
    assert(Math.abs(meanSpeed / speed - 1) < 0.005)
    assert(delay * hz > 1.5 && delay * hz < 2.3)
  })
}

test('a coalesced turn keeps the intermediate waypoint and leaves inputs untouched', () => {
  const motion = new RemoteMotion()
  const me = { ...remote(0), id: 1 }
  const u = remote(1)
  const f = frame(0, me, u)
  motion.capture(f, 1)
  u.x = 1.25
  f.time = 0.05
  motion.capture(f, 1)
  u.z = 5.25
  f.time = 0.1
  const before = structuredClone(f)
  motion.capture(f, 1)
  motion.advance(0.12)
  const first = sample(motion, u)
  assert(first.x > 1 && first.x < 1.25)
  assert.equal(first.z, 5)
  motion.advance(0.04)
  const second = sample(motion, u)
  assert.equal(second.x, 1.25)
  assert(second.z > 5 && second.z < 5.25)
  const out = { x: -1, z: -1 }
  assert(!motion.sample(me, out))
  assert.deepEqual(out, { x: -1, z: -1 })
  assert.deepEqual(f, before)
})

test('fog and death remove a track even if the unit returns before the next draw', () => {
  const motion = new RemoteMotion()
  const u = remote(1)
  motion.capture(frame(0, u), 1)
  assert.deepEqual(sample(motion, u), { x: 1, z: 5 })
  const hidden = frame(0.05)
  hidden.roster = [remote(-1, -1)]
  motion.capture(hidden, 1)
  assert(!motion.sample(u, { x: 0, z: 0 }))
  motion.capture(frame(0.1, remote(2)), 1)
  assert.equal(sample(motion, remote(2)).x, 2)
  motion.capture(frame(0.15, { ...u, hp: 0 }), 1)
  assert(!motion.sample(u, { x: 0, z: 0 }))
  motion.capture(frame(0.2, u), 1)
  assert.equal(sample(motion, u).x, 1)
})

test('replacement, blink, time gap, rewind and explicit reset discard stale motion', () => {
  const motion = new RemoteMotion()
  let u = remote(1)
  motion.capture(frame(2, u), 1)
  for (const [time, replacement] of [
    [2.05, { ...remote(2), hero: 'cat' }],
    [2.1, { ...remote(3), hero: 'cat', kind: 'clone' }],
    [2.15, { ...remote(4), hero: 'cat', kind: 'clone', team: 0 }],
  ] as const) {
    motion.capture(frame(time, replacement), 1)
    assert(!motion.sample(u, { x: 0, z: 0 }))
    assert.equal(sample(motion, replacement).x, replacement.x)
    u = replacement
  }
  for (const [time, x, z] of [
    [2.2, 7, 8],
    [3, 8, 8],
    [0, 9, 8],
  ]) {
    u = { ...u, x, z }
    motion.capture(frame(time, u), 1)
    assert.deepEqual(sample(motion, u), { x, z })
  }
  motion.reset()
  assert(!motion.sample(u, { x: 0, z: 0 }))
})

test('stalls freeze bounded extrapolation and never extend dashes or stopped units', () => {
  for (const [distance, moving] of [
    [0.25, true],
    [2, true],
    [0.25, false],
  ] as const) {
    const motion = new RemoteMotion()
    const u = { ...remote(1 + distance), moving }
    motion.capture(frame(0, remote(1)), 1)
    motion.capture(frame(0.05, u), 1)
    motion.advance(0.3)
    const held = sample(motion, u)
    if (moving && distance === 0.25) assert(held.x > u.x && held.x <= u.x + 0.4)
    else assert.equal(held.x, u.x)
    motion.advance(5)
    assert.deepEqual(sample(motion, u), held)
    const fresh = remote(4)
    motion.capture(frame(0.1, fresh), 1)
    assert.equal(sample(motion, fresh).x, fresh.x)
  }
})

test('retained history is bounded by visible actors even during a long batch', () => {
  const motion = new RemoteMotion()
  for (let i = 0; i < 2000; i++) {
    motion.capture(frame(i / 20, remote(1), { ...remote(3), id: i + 3 }), 1)
  }
  const tracks = motion['tracks']
  assert.equal(tracks.size, 2)
  assert.equal(tracks.get(2)?.points.length, 8)
  assert.equal(tracks.get(2002)?.points.length, 1)
  motion.reset()
  assert.equal(motion['tracks'].size, 0)
})

test('duplicate timestamps replace their point and the terminal snapshot stays authoritative', () => {
  const motion = new RemoteMotion()
  motion.capture(frame(1, remote(1)), 1)
  motion.capture(frame(1.05, remote(1.3)), 1)
  const u = remote(1.25)
  motion.capture(frame(1.05, u), 1)
  motion.advance(0.2)
  const estimate = sample(motion, u)
  assert(estimate.x > u.x && estimate.x <= u.x + 0.4)
  const end = remote(1.5)
  motion.capture({ ...frame(1.1, end), winner: 0 }, 1)
  assert.equal(sample(motion, end).x, end.x)
  motion.advance(10)
  assert.equal(sample(motion, end).x, end.x)
})
