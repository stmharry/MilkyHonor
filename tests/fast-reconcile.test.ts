import assert from 'node:assert/strict'
import test from 'node:test'
import { RemoteMotion } from '../src/net/interpolation.ts'
import { OnlineSession } from '../src/net/session.ts'
import { Game, STEP } from '../src/sim/game.ts'
import { add, pos, rotate } from '../src/sim/math.ts'
import { openingGate, RECALL_SECONDS } from '../src/sim/rules.ts'
import type { Frame } from '../src/sim/types.ts'

const move = { x: 1, z: 0 }
function duel(x = 20) {
  const game = new Game({
    mode: 'duel',
    players: [
      { team: 0, name: 'Seat', lane: 'mid', hero: 'frog', spell: 'flash' },
      { team: 1, name: 'Other', lane: 'mid', hero: 'egg', spell: 'heal' },
    ],
  })
  game.world.time = openingGate('duel')
  game.world.tick = Math.round(game.world.time / STEP)
  const [hero, other] = game.world.roster
  hero.x = x
  hero.stats.speed = 25
  const snapshot = () => structuredClone(game.view(0))
  const sent: number[] = []
  const session = new OnlineSession(
    hero.id,
    snapshot(),
    (_, seq) => sent.push(seq),
    () => {},
  )
  const me = () => session.frame.roster[0]
  return { game, hero, other, snapshot, session, me, sent }
}

test('the snap decision uses the residual after replay, on both sides of the distance limit', () => {
  for (const reset of [false, true]) {
    const { hero, game, snapshot, session, me } = duel()
    session.input({ move })
    session.advance(0.25)
    const before = me().x
    game.step()
    // At 25 m/s the threshold is 12.75 m and 200 ms of replay adds 5 m.
    // A raw gap of 13 m shrinks to 8. A raw gap of 9 m grows to 14.
    hero.x = before + (reset ? 9 : -13)
    session.receive(snapshot(), 0)
    assert.equal(me().x, reset ? hero.x : before)
    assert.equal(session['predicted'].x, reset ? hero.x : hero.x + 5)
    session.dispose()
  }
})

test('a late tick preserves the run animation, caps travel and never eases backward during a stall', () => {
  const { session, me, hero, game, snapshot } = duel()
  session.input({ move })
  session.advance(0.1)
  game.step()
  session.receive(snapshot(), 0)
  // Leave a nonzero residual so the starvation path actually has error to blend.
  for (let i = 0; i < 17; i++) {
    const x = me().x
    session.advance(0.016)
    assert(me().moving && me().x > x)
  }
  assert(Math.abs(session['predicted'].x - hero.x - 25 * 0.32) < 1e-9)
  const held = pos(me())
  session.advance(0.016)
  assert(me().moving)
  session.advance(0.2)
  assert(!me().moving)
  assert.deepEqual(pos(me()), held)
  session.advance(0.5)
  session.receive(snapshot(), 0)
  assert.deepEqual(pos(me()), pos(hero), 'the arrival clock reset after a real outage')
  session.dispose()
})

test('a seat uses its actual speed for small turns and keeps a right-angle turn immediate', () => {
  const { session, sent } = duel()
  session.input({ move })
  session.input({ move: rotate(move, 0.1) })
  assert.deepEqual(sent, [1])
  session.advance(1 / 120)
  assert.deepEqual(sent, [1, 2])
  session.input({ move: { x: 0, z: 1 } })
  assert.deepEqual(sent, [1, 2, 3])
  session.dispose()
})

test('an accepted blink with five metres of walking lead needs no rejection correction', () => {
  const { session, game, hero, snapshot, me } = duel()
  const blink = { action: { type: 'spell', aim: add(hero, move, 5) } } as const
  session.input(blink)
  session.input({ move })
  game.input(hero.id, blink)
  game.input(hero.id, { move })
  game.step()
  session.advance(0.25)
  const before = pos(me())
  assert.equal(me().x - hero.x, 5)
  session.receive(snapshot(), 2)
  assert.deepEqual(pos(me()), before)
  assert.deepEqual(session['predicted'], before)
  assert.equal(session['correctingUntil'], 0)
  session.dispose()
})

function sample(motion: RemoteMotion, f: Frame) {
  const out = { x: NaN, z: NaN }
  assert(motion.sample(f.roster[0], out))
  return out
}

for (const kind of ['flash', 'return', 'respawn', 'egg-revive'] as const) {
  test(kind + ' breaks a short movement segment once on the local seat, another player and TV', () => {
    const { session, hero, other, game, snapshot, me } = duel(4.5)
    const player = new RemoteMotion()
    const tv = new RemoteMotion()
    const deliver = (frame: Frame) => {
      session.receive(frame, 0)
      player.capture(frame, other.id)
      tv.capture(frame, 0)
    }
    if (kind === 'return') {
      game.input(hero.id, { action: { type: 'recall' } })
      for (let i = 1; i < Math.round(RECALL_SECONDS / STEP); i++) game.step()
    }
    deliver(snapshot())
    const previous = hero.x
    if (kind === 'flash') {
      game.input(hero.id, { action: { type: 'spell', aim: add(hero, move, 1.25) } })
    } else if (kind === 'respawn') {
      game.down(hero, other)
      hero.deadUntil = game.world.time + STEP // Miss the intervening dead frame.
    } else if (kind === 'egg-revive') {
      hero.x += 0.75
      game.combat.apply(other, hero, 'revive', 5, 0.4)
      game.combat.damage(other, hero, hero.hp + 1, { type: 'true', tag: 'test' })
    }
    game.step()
    const landing = snapshot()
    assert(landing.events.some((e) => e.tag === kind || (kind === 'respawn' && e.type === 'respawn')))
    assert(Math.abs(hero.x - previous) > 0 && Math.abs(hero.x - previous) < 2)
    deliver(landing)
    const at = pos(hero)
    assert.deepEqual(pos(me()), at)
    assert.deepEqual(sample(player, landing), at)
    assert.deepEqual(sample(tv, landing), at)
    game.input(hero.id, { move })
    game.step()
    const stride = snapshot()
    deliver(stride)
    assert(hero.x > at.x)
    assert.deepEqual(pos(me()), at)
    assert.deepEqual(sample(player, stride), at)
    assert.deepEqual(sample(tv, stride), at)
    session.dispose()
  })
}

test('a respawn between snapshots clears the old stick and accepts the same direction again', () => {
  const { session, game, hero, other, snapshot, me, sent } = duel(4.5)
  session.input({ move })
  game.input(hero.id, { move })
  game.step()
  session.receive(snapshot(), 1)
  game.down(hero, other)
  hero.deadUntil = game.world.time + STEP
  game.step()
  session.receive(snapshot(), 1)
  session.advance(0.016)
  assert.deepEqual(pos(me()), pos(hero))
  session.input({ move })
  assert.deepEqual(sent, [1, 2])
  session.dispose()
})
