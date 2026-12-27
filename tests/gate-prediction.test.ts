import assert from 'node:assert/strict'
import test from 'node:test'
import { OnlineSession } from '../src/net/session.ts'
import { Game } from '../src/sim/game.ts'
import { add, dir, dist, pos } from '../src/sim/math.ts'
import { FOUNTAIN_RADIUS, openingGate } from '../src/sim/rules.ts'
import type { Input, Mode, Team, Vec } from '../src/sim/types.ts'

function seat(mode: Mode, team: Team, radius = 0) {
  const game = new Game({
    mode,
    players: [
      { team: 0, lane: 'mid', hero: 'frog', spell: 'flash', name: 'Blue' },
      { team: 1, lane: 'mid', hero: 'frog', spell: 'flash', name: 'Red' },
    ],
  })
  const base = game.arena.bases[team]
  const move = dir(base, game.arena.bases[team ? 0 : 1])
  const at = (r: number) => add(base, move, r)
  const gate = openingGate(mode)
  const frame = (time: number, r = radius) => {
    const f = structuredClone(game.world)
    f.time = time
    Object.assign(f.roster[team], at(r))
    return f
  }
  const sent: Input[] = []
  const session = new OnlineSession(
    game.world.roster[team].id,
    frame(gate - 0.05),
    (cmd) => sent.push(cmd),
    () => {},
  )
  const me = () => session.frame.roster[team]
  const onRing = (p: Vec) => assert(Math.abs(dist(base, p) - FOUNTAIN_RADIUS) < 1e-8)
  return { session, frame, gate, me, sent, base, move, at, onRing }
}

for (const mode of ['classic', 'duel', 'aram'] as const) {
  for (const team of [0, 1] as const) {
    const label = mode + ' team ' + team

    test(label + ' keeps stick and go orders through late packets and releases on the gate frame', () => {
      for (const stick of [true, false]) {
        const { session, frame, gate, me, base, move, at, onRing } = seat(mode, team, FOUNTAIN_RADIUS - 0.3)
        session.input(stick ? { move } : { go: at(12) })
        session.advance(0.15)
        onRing(me())
        session.receive(frame(gate - 0.01, FOUNTAIN_RADIUS), 0)
        session.advance(0.6)
        onRing(me())
        session.receive(frame(gate, FOUNTAIN_RADIUS), 1)
        session.advance(0.05)
        assert(dist(base, me()) > FOUNTAIN_RADIUS)
      }
    })

    test(label + ' keeps corrections inside the ring and allows shopping', () => {
      const { session, frame, gate, me, sent, move, onRing } = seat(mode, team, FOUNTAIN_RADIUS)
      session.input({ move })
      // A forward stride from the corrected origin could push the displayed seat past the ring.
      session.receive(frame(gate - 0.01, FOUNTAIN_RADIUS - 0.4), 1)
      session.advance(0.05)
      onRing(me())
      const buy = { action: { type: 'buy', item: 'knife' } } as const
      session.input(buy)
      assert.deepEqual(sent.at(-1), buy)
      assert.equal(session.feedback.cues[0].event.type, 'buy')
      assert.deepEqual(me().items, [])
    })

    test(label + ' gates Flash, roll and wall-crossing leap at input even across release', () => {
      for (const slot of [undefined, 1, 2] as const) {
        const { session, frame, gate, me, at, onRing } = seat(mode, team)
        const aim = at(12)
        if (slot === 2) session.frame.walls.push({ ...at(2), side: team, r: 0.5, id: 999, until: gate + 1 })
        session.input({ action: slot ? { type: 'skill', slot, aim } : { type: 'spell', aim } })
        const { motion, event } = session.feedback.cues[0]
        assert(motion && event.to)
        onRing(motion.to)
        onRing(event.to)
        if (!slot) onRing(me())
        else {
          assert.equal(motion.through, slot === 2)
          session.advance(motion.duration / 2)
          assert(dist(me(), at(FOUNTAIN_RADIUS / 2)) < 1e-8)
        }
        const before = pos(me())
        session.receive(frame(gate), 0)
        assert.deepEqual(pos(me()), before)
        session.advance(0.4)
        onRing(me())
      }
    })
  }
}

test('a rounded snapshot and outward movement leave no excess distance to undo on reversal', () => {
  const { session, me, move, base, onRing } = seat('classic', 1, FOUNTAIN_RADIUS + 0.004)
  onRing(me())
  session.input({ move })
  session.advance(0.15)
  onRing(me())
  session.input({ move: dir(me(), base) })
  session.advance(0.05)
  assert(dist(base, me()) < FOUNTAIN_RADIUS - 0.2)
})

test('remote extrapolation stays inside the other fountain on a late frame', () => {
  const { session, frame, gate } = seat('duel', 0)
  const base = session.arena.bases[1]
  for (const [time, radius] of [
    [gate - 0.05, FOUNTAIN_RADIUS - 0.2],
    [gate - 0.01, FOUNTAIN_RADIUS],
  ]) {
    const f = frame(time)
    Object.assign(f.roster[1], { x: base.x - radius, moving: true })
    session.receive(f, 0)
  }
  session.advance(0.3)
  const out = pos(base)
  assert(session.sampleRemote(session.frame.roster[1], out))
  assert(Math.abs(dist(base, out) - FOUNTAIN_RADIUS) < 1e-8)
})

test('ordinary ranged aim is unrestricted, as is a new Flash on the opening frame', () => {
  const { session, frame, gate, base, at } = seat('duel', 1)
  session.input({ action: { type: 'skill', slot: 0, aim: at(12) } })
  assert(dist(base, session.feedback.cues[0].event.to!) > FOUNTAIN_RADIUS)
  session.receive(frame(gate), 1)
  session.input({ action: { type: 'spell', aim: at(12) } })
  assert.equal(dist(base, session.feedback.cues[0].motion!.to), 5)
})
