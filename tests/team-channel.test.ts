import assert from 'node:assert/strict'
import test from 'node:test'
import { Tape } from '../server/tape.ts'
import { validate } from '../server/validation.ts'
import { decodeCommand, decodeReply, encodeCommand, encodeReply, VERSION, type Command } from '../src/net/protocol.ts'
import { RoundChannel, type TeamUpdate, type HonorsUpdate } from '../src/net/team-play.ts'
import { Game } from '../src/sim/game.ts'
import type { Session } from '../src/sim/types.ts'

const players = [
  { team: 0, hero: 'frog', spell: 'flash', lane: 'mid', name: 'Alice' },
  { team: 0, hero: 'soy', spell: 'flash', lane: 'clash', name: 'Bob' },
  { team: 1, hero: 'frog', spell: 'heal', lane: 'mid', name: 'C' },
] as const

function setup() {
  const game = new Game({mode: 'classic', players: [...players]})
  const [id, friend, rival] = game.players
  const frame = game.view(0)
  const session = { id, frame, resultKey: 'verified-result' } as Session
  const sent: Command[] = []
  const channel = new RoundChannel(session, 3, command => sent.push(command))
  const update: TeamUpdate = { type: 'team', humans: [id, friend], takeovers: [], round: 3, availableAt: 360 }
  return { game, session, id, friend, rival, frame, sent, channel, update }
}

test('takeover edges are deduplicated, ignore self and reject stale or cross-team state', () => {
  const { id, friend, rival, channel, update } = setup()
  const changes: unknown[] = []
  channel.onChange = (...args) => changes.push(args)
  channel.update(update)
  channel.update({ ...update, takeovers: [friend], round: 2 })
  channel.update({ ...update, humans: [id, rival], takeovers: [rival] })
  assert.deepEqual([...channel.humans], [id, friend])
  assert(!channel.takeovers.size)
  for (const takeovers of [[friend], [friend], [friend, id], [id], []]) channel.update({ ...update, takeovers })
  channel.update({ ...update, takeovers: [friend], idle: [friend] })
  channel.update(update)
  assert.deepEqual(changes, [[friend, 'away'], [friend, 'back'], [friend, 'idle'], [friend, 'active']])
})

test('a takeover never changes the opposing scoreboard in or out of sight', () => {
  const { game, friend } = setup()
  const player = game.get(friend)!
  game.setBot(friend, true)
  assert(game.view(0).roster.find(u => u.id === friend)!.bot)
  const hidden = game.view(1)
  assert(!hidden.units.some(u => u.id === friend))
  assert(!hidden.roster.find(u => u.id === friend)!.bot)
  const opposing = game.world.roster.find(u => u.team === 1)!
  player.x = opposing.x
  player.z = opposing.z
  const visible = game.view(1)
  assert.equal(visible.units.find(u => u.id === friend)!.bot, false)
  assert.equal(visible.roster.find(u => u.id === friend)!.bot, false)
  assert(player.bot, 'redaction must not interrupt the authoritative bot')
  assert(visible.roster.some(u => u.team === 0 && u.bot), 'permanent bots remain identifiable')
})

test('the initiator and each ballot are tied to the live round and use only the match clock', () => {
  const { channel, update, sent, frame } = setup()
  channel.update(update)
  channel.surrender(true)
  frame.time = 360
  channel.surrender(false)
  channel.surrender(true)
  assert.deepEqual(decodeCommand(encodeCommand(sent[0])), { v: VERSION, type: 'surrender', yes: true, round: 3 })
  const vote = { id: 8, total: 2, until: 380, yes: 1, no: 0 }
  channel.update({ ...update, vote })
  channel.surrender(false)
  assert.deepEqual(sent[1], { type: 'surrender', round: 3, vote: 8, yes: false })
  channel.update({ ...update, vote: { ...vote, mine: false } })
  channel.surrender(true)
  channel.update({ ...update, vote })
  frame.time = vote.until
  channel.surrender(true)
  assert.equal(sent.length, 2)
})

test('honors refresh live, deduplicate toasts and strip handles on unverified rooms', () => {
  const { channel, frame, id, friend, rival, sent, session } = setup()
  const seen: number[] = []
  let count = 0
  const off = channel.subscribe(() => count++)
  channel.onLike = from => seen.push(from)
  const players = [{ id, likes: 1, liked: false }, { id: friend, likes: 0, liked: false, handle: 'Bob' }]
  const update: HonorsUpdate = { type: 'honors', round: 3, players, from: friend, to: id }
  channel.update({ ...update, round: 2 })
  assert.equal(count, 0)
  channel.update(update)
  channel.like(friend)
  frame.winner = 1
  channel.update(update)
  channel.like(id)
  channel.like(rival)
  channel.like(friend)
  off()
  channel.update({ ...update, players: [players[0], { ...players[1], liked: true, likes: 1 }] })
  channel.like(friend)
  assert.deepEqual(seen, [friend])
  assert.equal(count, 2)
  assert.deepEqual(sent, [{type: 'like', round: 3, target: friend}])
  assert.equal(channel.players[1].handle, 'Bob')
  Object.assign(session, {externalRoom: true})
  channel.update(update)
  assert(!channel.players[1].handle)
})

test('room control commands and team state reject forged fields, counts and invalid identifiers', () => {
  const valid = (c: object) => validate({ v: VERSION, ...c }, new Set())
  for (const c of [{ type: 'kick', key: 'a'.repeat(12) }, { type: 'transfer', key: 'x'.repeat(12) },
    { type: 'shuffle' }, { type: 'nudge' }, { type: 'like', target: 1, round: 5 },
    { type: 'surrender', round: 5, vote: 1, yes: false }]) {
    assert(valid(c))
    assert(!valid({ ...c, team: 1 }))
  }
  for (const c of [{ type: 'surrender', round: 1, yes: false }, { type: 'surrender', round: 1, yes: 1 },
    { type: 'surrender', round: 1, yes: true, vote: -1 }, { type: 'kick', key: null },
    { type: 'like', round: 1, target: 0 }, { type: 'like', target: 1 }]) assert(!valid(c))
  const { update } = setup()
  assert.deepEqual(decodeReply(encodeReply(update)), update)
  for (const m of [{ ...update, takeovers: [999] }, { ...update, humans: [1,1] },
    { ...update, vote: { id: 1, until: 5, yes: 2, no: 1, total: 2 }},
    { type: 'honors', round: 1, players: [{ id: 1, likes: 1, liked: true }] },
    { type: 'honors', round: 1, players: [{ id: 1, likes: 0, liked: false, handle: '<svg>' }] }])
    assert.throws(() => decodeReply(JSON.stringify(m)))
})

test('live and delayed TV receive the same clean finish without cooldown pings or fake bounty', () => {
  const { game, id, rival } = setup()
  const tape = new Tape()
  tape.capture(game.world, 0)
  game.input(id, { signal: { id: 'ultimate' } })
  game.input(id, { signal: { id: 'enemySpell', target: rival } })
  assert.equal(game.view(0).events.length, 2)
  assert.equal(game.view(1).events.length, 0)
  const before = game.world.roster.map(u => [u.gold, u.xp, u.score.kills])
  game.step(0)
  assert.deepEqual(game.world.roster.map(u => [u.gold, u.xp, u.score.kills]), before)
  assert.equal(game.world.events.filter(e => e.type === 'end').length, 1)
  tape.capture(game.world, 50)
  assert.equal(tape.at(10, 10_049)?.frame.winner, null)
  for (const delay of [0, 10] as const) {
    const entry = tape.at(delay, 50 + delay * 1000)!
    assert.equal(entry.frame.winner, 1)
    assert(entry.frame.events.some(e => e.type === 'end'))
    for (const base of [-1, 0]) {
      const reply = decodeReply(tape.packet('1234', entry, base))
      assert.equal(reply.type, base === -1 ? 'broadcast' : 'broadcast-delta')
      assert.doesNotMatch(JSON.stringify(reply), /"type":"signal"/)
    }
  }
})
