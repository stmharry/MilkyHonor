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

for (const [hz, timed] of [[20, false], [10, false], [10, true]] as const) {
  test(`${hz} Hz ${timed ? 'timestamped TV ' : ''}motion at 60 fps under mobile jitter and ordered batches`, (t) => {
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
      while (packets[next].arrival <= now) {
        const { snapshot, arrival } = packets[next++]
        motion.capture(snapshot, localId, timed ? arrival * 1000 : undefined)
        if (timed) assert.equal(motion.delayMs, 180)
      }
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

test('20 Hz player motion sheds stable lag and rebuilds headroom through ordered bursts', (t) => {
  const spikes = [105, 130, 155, 175, 115, 140, 160, 180]
  let arrival = 0
  const packets: { arrival: number; snapshot: Frame }[] = []
  for (let tick = 0; tick <= 600; tick++) {
    const offset = tick - 240 // 12 s warmup, then one delayed callback every 600 ms.
    if (offset === 102) continue // One missing snapshot after the last batch.
    const spike = offset >= 0 && offset % 12 === 0 ? spikes[offset / 12] : undefined
    arrival = Math.max(arrival, tick * 50 + (spike ?? 8 + (tick % 5)))
    packets.push({ arrival, snapshot: frame(tick / 20, remote(tick / 4)) }) // 5 m/s
  }

  function run(timed: boolean, fps: number) {
    const motion = new RemoteMotion()
    let next = 0,
      prev = 0,
      lag = 0,
      coasts = 0,
      stalls = 0
    let gradual = false
    for (let draw = 1; draw <= 30 * fps; draw++) {
      const now = (draw * 1000) / fps
      while (packets[next].arrival <= now) {
        const { snapshot, arrival } = packets[next++]
        motion.capture(snapshot, 1, timed ? 50000 + arrival : undefined)
        const delay = motion.delayMs
        if (!timed || next === 1) assert.equal(delay, 100)
        assert(delay >= 75 && delay <= 150, `target ${delay} ms at tick ${snapshot.tick}`)
        if (timed && snapshot.tick < 160 && delay > 80 && delay < 100) gradual = true
        if (timed && snapshot.tick === 240) {
          assert(!motion.stable && delay >= 100, `first burst target ${delay} ms`)
          t.diagnostic(`first burst target ${delay.toFixed(1)} ms`)
        }
      }
      motion.advance(1 / fps)
      const latest = packets[next - 1].snapshot.units[0]
      const x = sample(motion, latest).x
      const step = x - prev
      assert(step >= 0 && step <= (1.08 * 5) / fps + 1e-9, `step ${step} at draw ${draw}`)
      assert(x <= latest.x + 0.4 + 1e-9, 'exceeded 80 ms lookahead')
      if (draw > fps) {
        // Only reaching the lookahead cap can shorten an otherwise steady stride.
        if (x < latest.x + 0.4 - 1e-9) assert(step >= (0.92 * 5) / fps - 1e-9, `slow step at draw ${draw}`)
        if (step === 0) stalls++
        else if (x > latest.x) coasts++
      }
      if (draw > 8 * fps && draw <= 12 * fps) {
        if (timed) assert(motion.stable && motion.delayMs <= 80)
        lag += (now - x * 200) / (4 * fps) // Mean displayed lag over the last 4 s before jitter.
      }
      prev = x
    }
    t.diagnostic(
      `${fps} fps ${timed ? 'adaptive' : 'fixed'}: ${lag.toFixed(1)} ms lag, ${coasts} coasting draws, ${stalls} held draws`,
    )
    if (timed) {
      assert(gradual, 'expected an intermediate target during warmup')
      assert(motion.stable && motion.delayMs <= 80, 'stable delay recovered after bursts and loss')
    }
    return { motion, lag, coasts, stalls }
  }

  for (const fps of [60, 120]) {
    const fixed = run(false, fps)
    const { motion, lag, coasts, stalls } = run(true, fps)
    const saved = fixed.lag - lag
    assert(saved >= 19 && saved <= 26, `saved ${saved} ms`)
    assert(fixed.stalls > 0 && coasts > 0 && coasts <= fixed.coasts && stalls <= fixed.stalls)

    const u = remote(150)
    motion.capture(frame(30), 1, 80010)
    assert(!motion.sample(u, { x: 0, z: 0 }))
    motion.capture(frame(30.05, u), 1, 80060)
    assert.equal(sample(motion, u).x, u.x)
    motion.reset()
    assert(!motion.sample(u, { x: 0, z: 0 }))
    assert(!motion.stable)
    motion.capture(frame(30.1, u), 1, 80110)
    assert.equal(motion.delayMs, 100)
    assert(!motion.stable)
  }
})

test('player headroom responds to skipped ticks and coasting even before another packet arrives', () => {
  function steady() {
    const motion = new RemoteMotion()
    for (let tick = 0; tick <= 100; tick++) {
      motion.capture(frame(tick / 20, remote(tick / 4)), 1, tick * 50)
      motion.advance(0.05)
    }
    assert(motion.stable && motion.delayMs <= 80)
    return motion
  }
  const skipped = steady()
  skipped.capture(frame(5.1, remote(25.5)), 1, 5100) // Exact cadence over two ticks, one missing.
  assert(!skipped.stable && skipped.delayMs >= 100)
  const delayed = steady()
  for (let i = 0; i < 6; i++) delayed.advance(1 / 60)
  assert(!delayed.stable && delayed.delayMs >= 100)
  delayed.advance(0.25)
  assert.equal(delayed.delayMs, 150)
  assert(Math.abs(sample(delayed, remote(25)).x - 25.4) < 1e-9)
  for (const at of [Number.NaN, 4900, 6000]) {
    const reset = steady()
    reset.capture(frame(5.05, remote(25.25)), 1, at)
    assert(!reset.stable)
    assert.equal(reset.delayMs, 100)
  }
})

test('sustained arrival jitter rebuilds the buffer even without a large individual spike', () => {
  const motion = new RemoteMotion()
  const deliver = (tick: number, extra = 0) =>
    motion.capture(frame(tick / 20, remote(tick / 4)), 1, tick * 50 + extra)
  for (let tick = 0; tick <= 60; tick++) deliver(tick)
  assert(motion.stable && motion.delayMs === 78)
  // Alternating 36 and 64 ms gaps. Each deviation is below the single-spike threshold.
  for (let tick = 61; tick <= 80; tick++) deliver(tick, (tick % 2) * 14)
  assert(!motion.stable && motion.delayMs >= 100)
  for (let i = 0; i < 50; i++) deliver(80)
  assert(!motion.stable, 'repeated baselines do not count toward stability')
  for (let tick = 81; tick <= 160; tick++) deliver(tick)
  assert(motion.stable && motion.delayMs === 78)
})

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

for (const hz of [20, 10]) {
  const localId = hz === 20 ? 1 : 0
  for (const speed of [12, 18, 25, 30]) {
    test(`${hz} Hz at ${speed} m/s interpolates a packet gap and coasts for at most 80 ms`, () => {
      const motion = new RemoteMotion()
      const u = remote(0)
      u.stats.speed = speed
      // Reuse the wire unit across a gap longer than four metres at every speed.
      for (const time of [0, 1 / hz, 1 / hz + 0.4]) {
        u.x = speed * time
        motion.capture(frame(time, u), localId, time * 1000)
      }
      motion.advance(0.4)
      const x = sample(motion, u).x
      assert(x > speed / hz && x < u.x)
      motion.advance(0.5)
      assert(Math.abs(sample(motion, u).x - (u.x + speed * 0.08)) < 1e-9)
      motion.advance(1)
      assert(Math.abs(sample(motion, u).x - (u.x + speed * 0.08)) < 1e-9)
    })
  }

  test(`${hz} Hz holds a dash even for a fast runner`, () => {
    const motion = new RemoteMotion()
    const u = remote(0)
    u.stats.speed = 25
    motion.capture(frame(0, u), localId, 0)
    u.x = 40 / hz
    motion.capture(frame(1 / hz, u), localId, 1000 / hz)
    motion.advance(0.5)
    assert.equal(sample(motion, u).x, u.x)
  })
}
