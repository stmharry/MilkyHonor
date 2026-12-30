import assert from 'node:assert/strict'
import test from 'node:test'
import { Snapshots } from '../server/snapshots.ts'
import { deltaBody, withAck } from '../src/net/binary.ts'
import { MAX_PACKET } from '../src/net/binary-io.ts'
import { decodeReply, encodeReply, expand, VERSION } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { HERO_IDS, type GameEvent } from '../src/sim/types.ts'

function packets() {
  const g = new Game({ mode: 'duel', players: [], seed: 157 })
  const history = new Snapshots()
  const world = g.world
  const [hero, other] = world.roster
  hero.state.from2 = 0.25
  hero.state.streak = 3
  const id = hero.id
  history.update(world)
  const frame = history.current!
  delete hero.state.from2
  delete hero.state.streak
  hero.state.lock = 0
  hero.score.earned += 80
  hero.score.damage = 3.125
  hero.hp -= 9.125
  hero.cd[2] = 4.25
  world.time = ++world.tick / 20
  const attack: GameEvent = {
    id: 300,
    type: 'attack',
    time: world.time,
    source: id,
    target: other.id,
    team: 0,
    x: 4,
    z: 6,
    to: { x: 11, z: 12 },
    tag: 'frog',
  }
  world.events.push(attack)
  world.shots.push({
    id: 1,
    source: id,
    target: other.id,
    team: 0,
    x: 4,
    z: 6,
    end: attack.to!,
    speed: 19.25,
    tag: 'frog',
  })
  const delta = history.update(world)
  const timeline = { gold: [{ time: 0, blue: 350, red: 310 }], events: [] }
  const ack = 16384
  const code = '0072'
  return {
    frame,
    delta,
    next: history.current!,
    bytes: [
      encodeReply({ type: 'frame', frame, id, ack }),
      encodeReply({ type: 'delta', delta, ack }),
      encodeReply({ type: 'broadcast', frame, code, timeline }),
      encodeReply({ type: 'broadcast-delta', delta, code, add: timeline }),
    ],
  }
}

test('every prefix, extra byte and stale version fails for all four gameplay replies', () => {
  for (const bytes of packets().bytes) {
    const valid = decodeReply(bytes)
    assert.deepEqual(decodeReply(bytes.slice().buffer), valid)
    const padded = new Uint8Array(bytes.length + 7).fill(1)
    padded.set(bytes, 3)
    assert.deepEqual(decodeReply(padded.subarray(3, bytes.length + 3)), valid)
    for (let end = 0; end < bytes.length; end++) {
      assert.throws(() => decodeReply(bytes.subarray(0, end)), valid.type + ' prefix ' + end)
    }
    assert.throws(() => decodeReply(padded.subarray(3, bytes.length + 4)))
    for (const [slot, value] of [
      [0, 0],
      [0, 255],
      [1, VERSION - 1],
      [1, VERSION + 1],
    ]) {
      const broken = bytes.slice()
      broken[slot] = value
      assert.throws(() => decodeReply(broken))
    }
    const huge = new Uint8Array(MAX_PACKET + 1)
    huge.set(bytes)
    assert.throws(() => decodeReply(huge), /Oversized/)
  }
})

test('a shared packet retains separate ACKs, exact counter deletions and a local projectile anchor', () => {
  const { frame, delta, next } = packets()
  const saved = structuredClone(frame)
  const body = deltaBody(delta)
  const acknowledgements = [0, 1, 127, 128, 16383, 16384, Number.MAX_SAFE_INTEGER]
  const messages = acknowledgements.map((n) => withAck(body, n))
  body.fill(0)
  for (const [i, packet] of messages.entries()) {
    const ack = acknowledgements[i]
    assert.deepEqual(packet, encodeReply({ type: 'delta', delta, ack }))
    const reply = decodeReply(packet)
    assert(reply.type === 'delta')
    assert.equal(reply.ack, ack)
    const patch = reply.delta.units.updated.find((u) => u.id === frame.roster[0].id)!
    assert.deepEqual(patch.state, { from2: null, streak: null, lock: 0 })
    assert.deepEqual(patch.score, { earned: next.roster[0].score.earned, damage: 3.125 })
    assert.deepEqual(expand(frame, reply.delta), next)
    assert.equal(reply.delta.shots.added[0].spawnTime, delta.time)
  }
  assert.deepEqual(frame, saved)
})

test('all hero IDs round-trip through full public views and a nonconsecutive correction', () => {
  for (const hero of HERO_IDS) {
    const g = new Game({
      mode: 'duel',
      players: [{ team: 0, name: 'Player', hero, spell: 'flash', lane: 'mid' }],
      seed: 157,
    })
    const h = new Snapshots()
    h.update(g.view(0))
    const base = decodeReply(encodeReply({ type: 'frame', id: g.players[0], ack: 0, frame: h.current! }))
    assert(base.type === 'frame')
    assert.deepEqual(base.frame, h.current)
    for (let t = 0; t < 9; t++) g.step()
    const change = decodeReply(encodeReply({ type: 'delta', ack: 2, delta: h.update(g.view(0)) }))
    assert(change.type === 'delta')
    assert.equal(change.delta.tick - change.delta.base, 9)
    assert.deepEqual(expand(base.frame, change.delta), h.current)
  }
})
