import assert from 'node:assert/strict'
import test from 'node:test'
import { Rooms, type Peer } from '../server/rooms.ts'
import { decodeReply, type Command, type Reply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import type { PickConfig } from '../src/sim/types.ts'

const pick: PickConfig = { team: 0, lane: 'mid', hero: 'frog', name: 'Guest', spell: 'flash', build: ['knife'] }
type Honors = Extract<Reply, { type: 'honors' }>

class Player implements Peer {
  token = ''
  latest!: Extract<Reply, { type: 'room' }>
  honors: Honors[] = []
  nudges = 0
  kicked = 0
  readonly accountId?: string
  readonly handle?: string
  constructor(accountId?: string, handle?: string) {
    this.accountId = accountId
    this.handle = handle
  }
  buffered() { return 0 }
  close() {}
  send(data: string | Uint8Array) {
    const reply = decodeReply(data)
    if (reply.type === 'room') {
      this.latest = reply
      if (reply.token) this.token = reply.token
    } else if (reply.type === 'nudge') this.nudges++
    else if (reply.type === 'kicked') this.kicked++
    else if (reply.type === 'honors') this.honors.push(reply)
  }
  get key() { return this.latest.key }
  get room() { return this.latest.room }
  result(id: number) {
    const player = this.honors.at(-1)?.players.find((p) => p.id === id)
    assert.ok(player)
    return player
  }
}

function lobby(size = 3) {
  let game!: Game
  let finish = false
  const rooms = new Rooms((options) => {
    game = new Game({ ...options, seed: 7 })
    const step = game.step.bind(game)
    game.step = () => {
      step()
      if (finish) game.world.winner = 0
    }
    return game
  })
  const players = [new Player('a'.repeat(24), 'Alice'), new Player('b'.repeat(24), 'Bob')]
  while (players.length < size) players.push(new Player())
  const [host, other, guest] = players
  function send(peer: Player, command: Command, now = 0) {
    assert.equal(rooms.handle(peer, command, now), undefined, command.type)
  }
  send(host, { type: 'create', mode: 'classic', pick })
  const { code } = host.room
  for (const peer of players.slice(1)) send(peer, { type: 'join', code, pick })
  return {
    rooms, players, host, other, guest, send, code,
    start(now = 0) {
      finish = false
      for (const peer of players.slice(1)) send(peer, { type: 'ready', ready: true }, now)
      send(host, { type: 'start' }, now)
      return game
    },
    end(now: number) {
      finish = true
      rooms.update(now)
      assert.equal(host.room.phase, 'finished')
    },
  }
}

function denyControls(rooms: Rooms, actor: Player, target: Player) {
  const key = target.key
  const commands: Command[] = [{ type: 'kick', key }, { type: 'transfer', key }, { type: 'shuffle' }, { type: 'nudge' }]
  const before = actor.room
  for (const command of commands) assert.ok(rooms.handle(actor, command, 0), command.type)
  assert.deepEqual(actor.room, before)
  assert.equal(target.kicked + target.nudges, 0)
}

test('only the private host can shuffle all ten seats and transfer control to a connected member', () => {
  const { rooms, players, host, other, guest, send } = lobby(10)
  denyControls(rooms, other, guest)
  for (const peer of players) send(peer, { type: 'ready', ready: true })
  send(host, { type: 'shuffle' })
  const { members } = host.room
  assert.deepEqual(members.map((m) => m.key).sort(), players.map((p) => p.key).sort())
  assert.ok(members.every((m) => !m.ready))
  for (const team of [0, 1]) {
    assert.equal(new Set(members.filter((m) => m.team === team).map((m) => m.lane)).size, 5)
  }
  rooms.disconnect(guest, 1)
  assert.ok(rooms.handle(host, { type: 'transfer', key: guest.key }, 2))
  send(host, { type: 'transfer', key: other.key }, 3)
  assert.equal(host.room.host, other.key)
  assert.ok(rooms.handle(host, { type: 'kick', key: other.key }, 4))
  send(other, { type: 'kick', key: host.key }, 5)
  assert.equal(host.kicked, 1)
  assert.ok(!other.room.members.some((m) => m.key === host.key))
})

test('kicking a disconnected seat revokes its resume token immediately', () => {
  const { rooms, host, guest, send, code } = lobby()
  const { token, key } = guest
  assert.ok(token)
  rooms.disconnect(guest, 1)
  assert.equal(host.room.members.find((m) => m.key === key)?.connected, false)
  send(host, { type: 'kick', key }, 2)
  assert.equal(host.room.members.length, 2)
  assert.equal(rooms.handle(new Player(), { type: 'resume', code, token }, 3), 'expired')
})

test('nudge skips the host and ready members and rechecks readiness after five seconds', () => {
  const { rooms, host, other, guest, send } = lobby()
  send(other, { type: 'ready', ready: true })
  send(host, { type: 'nudge' }, 100)
  assert.deepEqual([host.nudges, other.nudges, guest.nudges], [0, 0, 1])
  send(other, { type: 'ready', ready: false }, 101)
  send(guest, { type: 'ready', ready: true }, 102)
  rooms.handle(host, { type: 'nudge' }, 5099)
  assert.equal(other.nudges, 0)
  send(host, { type: 'nudge' }, 5100)
  assert.deepEqual([host.nudges, other.nudges, guest.nudges], [0, 1, 1])
})

test('live play and matchmaking both disable private lobby controls', () => {
  const { rooms, host, other, start } = lobby()
  start()
  denyControls(rooms, host, other)
  const a = new Player(), b = new Player()
  assert.ok(rooms.launch({
    mode: 'aram', difficulty: 'hard', tickets: [], matchId: '75af1452-c6c1-44ce-8f54-16669de8d3ce',
    players: [a, b].map((peer, i) => ({
      peer, mode: 'aram', pick, team: i ? 1 : 0, lane: 'mid', primary: 'fill', secondary: 'fill',
      mmr: 1000, stars: 0, allowBots: true,
    })),
  }, 0))
  denyControls(rooms, a, b)
})

test('finished players give one like, with live personalized counts and signed-in handles only', () => {
  const { rooms, host, other, guest, send, start, end } = lobby()
  const game = start()
  const [alice, bob, anon] = game.players
  const bot = game.world.roster.find((u) => u.bot)!
  const like = (target: number): Command => ({ type: 'like', round: 1, target })
  assert.ok(rooms.handle(host, like(bob), 1))
  end(100)
  assert.ok(rooms.handle(host, like(alice), 101))
  assert.ok(rooms.handle(host, like(bot.id), 102))
  send(host, like(bob), 103)
  assert.equal(host.result(bob).handle, 'Bob')
  assert.equal(host.result(anon).handle, undefined)
  assert.ok(guest.honors.at(-1)!.players.every((p) => p.handle === undefined))
  assert.equal(host.result(bob).liked, true)
  assert.equal(other.result(bob).liked, false)
  assert.equal(guest.result(bob).likes, 1)
  assert.deepEqual([other.honors.at(-1)?.from, other.honors.at(-1)?.to], [alice, bob])
  assert.equal(rooms.handle(host, like(bob), 104), 'invalid')
  send(host, like(anon), 105)
  send(guest, like(bob), 106)
  for (const peer of [host, other, guest]) {
    assert.equal(peer.result(bob).likes, 2)
    assert.equal(peer.result(anon).likes, 1)
  }
})

test('likes survive resume but reset on rematch and reject delayed votes', () => {
  const { rooms, players, host, other, guest, code, start, end, send } = lobby()
  const [alice, bob] = start().players
  end(100)
  const vote = { type: 'like', round: 1, target: bob } as const
  send(other, { ...vote, target: alice }, 101)
  rooms.disconnect(other, 102)
  const back = new Player(other.accountId, other.handle)
  send(back, { type: 'resume', code, token: other.token }, 103)
  players[1] = back
  assert.ok(back.honors.at(-1)?.players.some((p) => p.liked && p.likes === 1))
  for (const peer of [host, back, guest]) send(peer, { type: 'rematch' }, 104)
  const [, target] = start(110).players
  end(210)
  assert.equal(back.honors.at(-1)?.round, 2)
  assert.ok(back.honors.at(-1)!.players.every((p) => !p.liked && p.likes === 0))
  assert.ok(rooms.handle(host, { ...vote, target }, 211))
  send(host, { type: 'like', round: 2, target }, 212)
  assert.equal(back.result(target).likes, 1)
})
