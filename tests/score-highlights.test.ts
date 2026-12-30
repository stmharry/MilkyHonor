import assert from 'node:assert/strict'
import test from 'node:test'
import { Snapshots } from '../server/snapshots.ts'
import { Tape } from '../server/tape.ts'
import { decodeReply, encodeReply, expand, packField, VERSION } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import type { Frame, Unit } from '../src/sim/types.ts'

function baseline(frame: Frame) {
  const reply = decodeReply(encodeReply({ type: 'frame', frame, id: frame.roster[0].id, ack: 0 }))
  assert(reply.type === 'frame')
  return reply.frame
}

function respawn(game: Game, hero: Unit) {
  game.world.tick = Math.ceil(hero.deadUntil * 20)
  game.step()
  assert(hero.hp > 0)
}

test('first blood and ace follow the credited kill, including a tower finish', () => {
  const g = new Game({ mode: 'classic', players: [] })
  const { roster, units, events } = g.world
  const [first, finisher] = roster.filter(u => u.team === 0)
  const rivals = roster.filter(u => u.team === 1)
  const tower = units.find(u => u.team === 0 && u.kind === 'tower')!
  for (const rival of rivals.slice(0, -1)) g.down(rival, first)
  assert.equal(events.find(e => e.type === 'kill')?.first, true)
  assert.equal(first.score.highlights, 1)
  const last = rivals.at(-1)!
  last.state['from' + first.id] = 1
  last.state['from' + finisher.id] = 2
  g.down(last, tower)
  const kill = events.at(-1)!
  assert.equal(kill.source, finisher.id)
  assert.equal(kill.ace, true)
  assert.equal(finisher.score.highlights, 2)
  assert.equal(first.score.assists, 1)
  assert.equal(first.score.highlights, 1)
  assert.equal(roster.filter(u => u.score.highlights).length, 2)
})

test('uncredited first blood and ace award no hero highlights', () => {
  const g = new Game({ mode: 'aram', players: [] })
  const { roster, units, events } = g.world
  const tower = units.find(u => u.team === 0 && u.kind === 'tower')!
  for (const rival of roster.filter(u => u.team === 1)) g.down(rival, tower)
  assert.equal(events.find(e => e.type === 'kill')?.first, true)
  assert.equal(events.at(-1)?.ace, true)
  assert(roster.every(u => !('highlights' in u.score)))
})

test('legendary requires seven consecutive kills and persists after death, respawn and event expiry', () => {
  const g = new Game({ mode: 'duel', players: [] })
  const [hero, rival] = g.world.roster
  for (const u of [hero, rival]) g.setBot(u.id, false)
  g.down(rival, hero)
  assert.equal(hero.score.highlights, 1)
  respawn(g, rival)
  g.down(hero, rival)
  respawn(g, hero)
  for (let run = 1; run <= 7; run++) {
    g.down(rival, hero)
    const kill = g.world.events.at(-1)!
    assert.equal(kill.streak, run)
    assert.equal(kill.ace, false)
    assert.equal(hero.score.highlights, run === 7 ? 5 : 1)
    respawn(g, rival)
  }
  g.down(hero, rival)
  assert.equal(hero.state.streak, undefined)
  assert.equal(hero.score.highlights, 5)
  respawn(g, hero)
  assert(!g.world.events.some(e => e.type === 'kill'))
  assert.equal(hero.score.highlights, 5)
})

test('v16 keeps the original score row and omits absent highlights on full frames and deltas', () => {
  assert.equal(VERSION, 16)
  const g = new Game({ mode: 'duel', players: [] })
  const hero = g.world.roster[0]
  const original = [0, 0, 0, 0, 0, 0, hero.score.earned, 0, 0]
  assert.deepEqual(packField('score', hero.score), original)
  const history = new Snapshots()
  history.update(g.view(0))
  const before = baseline(history.current!)
  assert(!('highlights' in before.roster[0].score))
  g.world.tick++
  hero.score.highlights = 7
  assert.deepEqual(packField('score', hero.score), [...original, 7])
  const after = expand(before, history.update(g.view(0)))
  assert.equal(after.roster[0].score.highlights, 7)
  assert(!('highlights' in before.roster[0].score))
  g.world.tick++
  delete hero.score.highlights
  const cleared = expand(after, history.update(g.view(0)))
  assert(!('highlights' in cleared.roster[0].score))
  assert.equal(after.roster[0].score.highlights, 7)
  for (const invalid of [-1, 1.5, 8]) {
    hero.score.highlights = invalid
    assert.throws(() => baseline(g.view(0)), /Invalid score highlights/)
  }
})

test('broadcast score patches retain highlights without exposing private ARAM state', () => {
  const g = new Game({ mode: 'aram', players: [] })
  const [hero] = g.world.roster
  hero.state.privateCounter = 13
  const tape = new Tape()
  tape.capture(g.world, 0)
  const start = decodeReply(tape.packet('1234', tape.last!, -1))
  assert(start.type === 'broadcast')
  g.world.tick = 2
  g.world.time = 0.1
  for (const rival of g.world.roster.filter(u => u.team === 1)) g.down(rival, hero)
  tape.capture(g.world, 100)
  const patch = decodeReply(tape.packet('1234', tape.last!, start.frame.tick))
  assert(patch.type === 'broadcast-delta')
  const row = expand(start.frame, patch.delta).roster[0]
  assert.equal(row.score.highlights, 3)
  assert.equal(row.state.privateCounter, undefined)
  assert.equal(row.offer, undefined)
  assert.deepEqual(row.build, [])
})

test('final full frames and deltas deliver public highlights in sight and through fog', () => {
  const g = new Game({ mode: 'duel', players: [] })
  const [blue, red] = g.world.roster
  red.state.privateCounter = 19
  const histories = [new Snapshots(), new Snapshots()]
  histories[0].update(g.view(0))
  histories[1].update(g.view(1))
  const previous = histories.map(h => baseline(h.current!))
  g.down(blue, red)
  g.world.tick = 50
  g.step()
  g.down(g.world.units.find(u => u.kind === 'crystal' && u.team === 0)!, red)
  for (const team of [0, 1] as const) {
    const history = histories[team]
    const reply = decodeReply(encodeReply({ type: 'delta', delta: history.update(g.view(team)), ack: 0 }))
    assert(reply.type === 'delta')
    const end = expand(previous[team], reply.delta)
    assert.deepEqual(end, baseline(history.current!))
    assert.equal(end.winner, 1)
    assert(!end.events.some(e => e.type === 'kill'))
    const row = end.roster[1]
    assert.equal(row.score.highlights, 1)
    if (team === 0) {
      assert(!end.units.some(u => u.id === red.id))
      assert.deepEqual([row.x, row.z, row.gold, row.build, row.runes], [-1, -1, 0, [], []])
      assert.deepEqual(row.state, { streak: 1 })
    } else assert.equal(end.units.find(u => u.id === red.id), row)
  }
})
