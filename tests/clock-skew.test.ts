import test from 'node:test'
import assert from 'node:assert/strict'
import { OnlineSession } from '../src/net/session.ts'
import { Game } from '../src/sim/game.ts'
import { add, dist, rotate } from '../src/sim/math.ts'
import { openingGate } from '../src/sim/rules.ts'
import type { Frame, Input, Unit } from '../src/sim/types.ts'

const forward = { x: 1, z: 0 }
const stop = { x: 0, z: 0 }
function runner() {
  const game = new Game({
    mode: 'duel',
    players: [{ team: 0, lane: 'mid', spell: 'flash', name: 'Run', hero: 'frog' }],
  })
  while (game.world.time < openingGate(game.world.mode)) game.step()
  const frame = game.view(0)
  const base = frame.roster[0]
  // A long straight track in the clear centre of the duel map. Limit speed so
  // one continuous 120 s walk never encounters a wall, spawn or turn.
  const speed = 0.35
  const sample = (elapsed: number, plus: Partial<Unit> = {}): Frame => {
    const tick = frame.tick + elapsed
    const me = {
      ...base,
      stats: { ...base.stats, speed },
      x: 8 + (speed * elapsed) / 20,
      z: 15,
      dir: forward,
      moving: elapsed > 0,
      ...plus,
    }
    return { ...frame, time: tick / 20, tick, roster: [me], units: [me] }
  }
  const sent: { cmd: Input; seq: number }[] = []
  const session = new OnlineSession(
    base.id,
    sample(0),
    (cmd, seq) => sent.push({ cmd, seq }),
    () => {},
  )
  const me = () => session.frame.roster[0]
  return { session, sent, sample, me, speed }
}

for (const [ms, hz, jitter] of [
  [50.6, 60, 0],
  [50.6, 120, 125],
  [49.4, 60, 125],
]) {
  test(`120 s held stick with ${ms} ms ticks, ${hz} Hz paint and ${jitter} ms spikes`, (t) => {
    const { session, me, sample, speed } = runner()
    session.input({ move: forward })
    let tick = 1,
      late = 0,
      stops = 0,
      snaps = 0,
      worst = 0,
      smallest = Infinity
    const due = () => Math.max(late, tick * ms + 10 + (tick % 23 === 3 ? jitter : 0))
    let gap = 0
    for (let paint = 1; paint <= 120 * hz; paint++) {
      const before = me().x
      while (due() <= (paint * 1000) / hz) {
        late = due()
        const prior = me().x
        session.receive(sample(tick++), 1)
        if (Math.abs(me().x - prior) > 1e-7) snaps++
      }
      session.advance(1 / hz)
      if (!me().moving) stops++
      const stride = me().x - before
      worst = Math.max(worst, stride)
      smallest = Math.min(smallest, stride)
      gap = Math.max(gap, Math.abs(me().x - (8 + ((tick - 1) * speed) / 20)))
    }
    t.diagnostic(JSON.stringify({ ticks: tick - 1, stops, snaps, smallest, worst, gap }))
    assert.equal(stops, 0)
    assert.equal(snaps, 0)
    assert(smallest > (speed / hz) * 0.5 && worst < (speed / hz) * 1.5)
    assert(gap < speed * 0.26)
    session.dispose()
  })
}

test('an input predating a newer unacknowledged snapshot never re-walks simulated time', () => {
  const { session, me, sample, speed } = runner()
  session.advance(0.04)
  session.input({ move: forward })
  session.advance(0.12)
  session.receive(sample(3, { x: 8, moving: false }), 0)
  const lead = session['predicted'].x - 8
  assert(lead >= 0 && lead < speed * 0.011, 'pending time overlap ' + lead)
  assert(me().moving)
  session.dispose()
})

test('every small turn is local immediately, even before the next packet or paint', () => {
  const { session, sent, sample, me } = runner()
  session.input({ move: forward })
  const first = rotate(forward, 0.07)
  const last = rotate(forward, 0.14)
  session.input({ move: first })
  assert(dist(me().dir, first) < 1e-8)
  session.input({ move: last })
  assert(dist(me().dir, last) < 1e-8)
  assert.equal(sent.length, 1, 'only the initial heading goes on the wire')
  session.receive(sample(1), 1)
  assert(dist(me().dir, last) < 1e-8)
  const here = { x: me().x, z: me().z }
  session.advance(0.01)
  assert(me().z > here.z)
  session.advance(0.014)
  assert.equal(sent.length, 2)
  assert.deepEqual(sent[1].cmd.move, last)
  const turn = rotate(last, 0.22)
  session.input({ move: turn })
  assert.deepEqual(sent.at(-1)?.cmd.move, turn)
  const small = rotate(turn, 0.01)
  session.input({ move: small })
  session.input({
    action: { type: 'skill', slot: 0, aim: add(me(), forward, 3) },
  })
  assert.equal(sent.at(-1)?.cmd.action?.type, 'skill')
  assert(sent.some((s) => s.cmd.move === small))
  session.input({ move: stop })
  assert.deepEqual(sent.at(-1)?.cmd.move, stop)
  assert(!me().moving)
  session.advance(0.1)
  assert.deepEqual(sent.at(-1)?.cmd.move, stop)
  assert(sent.every((entry, i) => !i || entry.seq > sent[i - 1].seq))
  session.dispose()
})

for (const hz of [60, 120])
  test(
    hz + ' Hz stick sweeps update every paint, limit tiny packets and bypass the limit on a reversal',
    () => {
      const { session, me, sent, sample } = runner()
      const initial = sample(0)
      for (let paint = 0; paint < hz * 2; paint++) {
        const target = rotate(forward, paint * 0.015)
        session.input({ move: target })
        assert(dist(me().dir, target) < 1e-8)
        if (paint % (hz / 20) === 0) {
          // A packet one transmission behind should never claw back the stick.
          const ack = sent.at(-2)?.seq ?? 0
          const hero = { ...initial.roster[0], x: me().x, z: me().z, dir: forward }
          session.receive(sample(paint / (hz / 20), hero), ack)
          assert(dist(me().dir, target) < 1e-8)
        }
        session.advance(1 / hz)
        assert(dist(me().dir, target) < 1e-8)
      }
      assert(sent.length <= 92 && sent.length >= 58, 'wire samples ' + sent.length)
      const reverse = rotate(me().dir, Math.PI)
      session.input({ move: reverse })
      assert.deepEqual(sent.at(-1)?.cmd.move, reverse)
      session.input({ move: rotate(reverse, 0.03) })
      assert.deepEqual(sent.at(-1)?.cmd.move, reverse)
      const count = sent.length
      session.dispose()
      session.advance(0.1)
      assert.equal(sent.length, count)
    },
  )

test('small successive nudges cross the sharp-turn limit relative to the last transmitted heading', () => {
  const { session, sent } = runner()
  session.input({ move: forward })
  for (let i = 1; i < 12; i++) session.input({ move: rotate(forward, (i * Math.PI) / 180) })
  assert.equal(sent.length, 1)
  session.input({ move: rotate(forward, (12 * Math.PI) / 180) })
  session.input({ move: rotate(forward, (13 * Math.PI) / 180) })
  assert.equal(sent.length, 2)
  assert.equal(sent.at(-1)?.seq, 13)
  session.input({ move: stop })
  assert.deepEqual(sent.at(-1)?.cmd.move, stop)
  session.dispose()
})
