import assert from 'node:assert/strict'
import test from 'node:test'
import { OnlineSession } from '../src/net/session.ts'
import { Game, STEP } from '../src/sim/game.ts'
import { dist, dot, pos, sub } from '../src/sim/math.ts'
import { openingGate } from '../src/sim/rules.ts'
import type { Frame, Input } from '../src/sim/types.ts'

const east = { x: 1, z: 0 }
const south = { x: 0, z: 1 }

function checkRun(speed: number, rtt: number, juke: boolean) {
  const game = new Game({
    mode: 'duel',
    players: [
      { team: 0, name: 'Runner', lane: 'mid', hero: 'frog', spell: 'flash' },
      { team: 1, name: 'Idle', lane: 'mid', hero: 'fish', spell: 'heal' },
    ],
  })
  const hero = game.world.roster[0]
  game.world.time = openingGate('duel')
  game.world.tick = game.world.time / STEP
  const queuedTick = game.world.tick + 10
  Object.assign(hero, { x: 8, z: 12 })
  hero.stats.speed = speed
  const snapshot = () => structuredClone(game.view(0))
  const up: { at: number; seq: number; input: Input }[] = []
  const down: { at: number; ack: number; frame: Frame }[] = []
  const delay = rtt / 2
  // The initial frame was sent at zero. The host keeps ticking on both legs.
  let now = delay,
    next = 50,
    ack = 0
  const seat = new OnlineSession(
    hero.id,
    snapshot(),
    (input, seq) => {
      seat.inputSent(seq, now)
      up.push({ at: now + delay + (seq * 7) % 16, seq, input })
    },
    () => {},
    0,
    undefined,
    now,
  )
  seat.rttMs = rtt
  const me = () => seat.frame.roster[0]
  let move = east,
    lead = 0,
    snap = 0,
    smallest = Infinity,
    largest = 0,
    error = 0
  for (let ms = 0; ms <= 1600; ms += 16) {
    now = delay + ms
    while (next <= now) {
      while (up.length && up[0].at <= next) {
        const packet = up.shift()!
        game.input(hero.id, packet.input)
        ack = packet.seq
      }
      game.step()
      // Queue one snapshot long enough to bunch five in a single paint.
      const jitter = game.world.tick === queuedTick ? 220 : ((next / 50) * 11) % 17
      const at = Math.max(next + delay + jitter, down.at(-1)?.at ?? 0)
      down.push({ at, ack, frame: snapshot() })
      next += 50
    }
    while (down.length && down[0].at <= now) {
      const { at, ack, frame } = down.shift()!
      const before = pos(me())
      if (frame.tick === queuedTick) lead = before.x - frame.roster[0].x
      seat.receive(frame, ack, at)
      // A later packet in the batch can hide a backwards snap.
      snap = Math.max(snap, dist(me(), before))
    }
    if (ms) {
      const before = pos(me())
      seat.advance(0.016)
      smallest = Math.min(smallest, dot(sub(me(), before), move))
      largest = Math.max(largest, dist(me(), before))
      error = Math.max(error, dist(me(), hero))
    }
    // Two right-angle turns land two host ticks apart at all three RTTs.
    if (!ms || (juke && (ms === 880 || ms === 976))) {
      move = ms === 880 ? south : east
      seat.input({ move })
    }
  }
  assert.equal(ack, juke ? 3 : 1)
  assert(lead > 2.25, `queued snapshot only trailed by ${lead} m`)
  assert.equal(snap, 0, `snapshot moved the display by ${snap} m`)
  const stride = speed * 0.016
  assert(smallest > stride * 0.6, `smallest forward stride ${smallest} m`)
  assert(largest < stride * 1.4, `largest stride ${largest} m`)
  // Compare with the live host. Allow one leg and half a tick, plus the
  // two-tick sidestep while its acknowledgement is in flight.
  const budget = speed * (delay / 1000 + STEP / 2)
  assert(error < budget + (juke ? 2 * STEP * speed : 0), `peak error ${error} m`)
  assert(dist(me(), hero) < budget, `final error ${dist(me(), hero)} m`)
  seat.dispose()
}

for (const speed of [12, 18, 25])
  for (const rtt of [80, 150, 220])
    for (const juke of [false, true])
      test(`${speed} m/s, ${rtt} ms RTT with jitter, ${juke ? '90° jukes' : 'straight'}`, () =>
        checkRun(speed, rtt, juke),
      )
