import assert from 'node:assert/strict'
import test from 'node:test'
import { Rooms, type Peer } from '../server/rooms.ts'
import { decodeReply, type Reply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { LANES, type Mode, type PickConfig } from '../src/sim/types.ts'

class Player implements Peer {
  token = ''
  messages: Reply[] = []
  constructor(readonly accountId?: string) {}
  buffered() {
    return 0
  }
  close() {}
  send(data: string | Uint8Array) {
    const reply = decodeReply(data)
    this.messages.push(reply)
    if (reply.type === 'room' && reply.token) this.token = reply.token
  }
  get team() {
    const state = this.messages.slice().reverse().find((m) => m.type === 'team')
    assert(state?.type === 'team')
    return state
  }
}

const pick: PickConfig = { name: 'Blue', hero: 'frog', lane: 'mid', team: 0, spell: 'flash' }

function fixture(count: number, mode: Mode | 'ranked' = 'classic') {
  let game!: Game
  let now = 0
  const results: { winner: number | null; queue?: string }[] = []
  const rooms = new Rooms(
    (opts) => (game = new Game({ ...opts, seed: 13 })),
    (frame, _timeline, _seats, _accounts, details) => results.push({ winner: frame.winner, queue: details.queue }),
  )
  const blue = Array.from({ length: count }, (_, i) => new Player(String(i + 1).repeat(24)))
  const red = new Player('a'.repeat(24))
  const tv = new Player()
  const players = [...blue, red]
  let code: string
  if (mode === 'ranked') {
    code = rooms.launch({
      mode, difficulty: 'hard', tickets: [], matchId: '75af1452-c6c1-44ce-8f54-16669de8d3ce',
      players: players.map((peer, i) => ({
        peer, mode, accountId: peer.accountId, stars: 0, mmr: 1000, pick: { ...pick },
        team: peer === red ? 1 : 0, lane: LANES[i], primary: 'fill', secondary: 'fill', allowBots: true,
      })),
    }, now)!
    assert(code)
    rooms.update((now = 300_000)) // Expire draft turns before the first simulation tick.
    for (const peer of players) assert.equal(rooms.handle(peer, { type: "loaded", round: 1 }, now), undefined)
  } else {
    assert.equal(rooms.handle(blue[0], { type: 'create', mode, pick }, now), undefined)
    code = rooms.directory()[0].code
    for (const peer of players.slice(1)) {
      const other: PickConfig = { ...pick, team: peer === red ? 1 : 0, name: 'P' + players.indexOf(peer) }
      assert.equal(rooms.handle(peer, { type: 'join', code, pick: other }, now), undefined)
    }
    for (let i = 0; i < (mode === 'aram' ? 2 : 1); i++) {
      for (const peer of players.slice(1))
        assert.equal(rooms.handle(peer, { type: 'ready', ready: true }, now), undefined)
      assert.equal(rooms.handle(blue[0], { type: 'start' }, now), undefined)
    }
    assert.equal(rooms.handle(tv, { type: 'spectate', code, delay: 0 }, now), undefined)
  }
  const world = game.world
  function clock(seconds: number) {
    world.tick = Math.round(seconds * 20)
    world.time = world.tick / 20
  }
  const tick = () => rooms.update((now += 50))
  const vote = (peer: Player, id?: number, yes = true, round = 1) =>
    rooms.handle(peer, { type: 'surrender', round, yes, ...(id === undefined ? {} : { vote: id }) }, now)
  const drop = (peer: Player) => rooms.disconnect(peer, now)
  function reclaim(peer: Player) {
    const back = new Player(peer.accountId)
    assert.equal(rooms.handle(back, { type: 'resume', code, token: peer.token }, now), undefined)
    return back
  }
  return { rooms, blue, red, tv, world, results, clock, tick, vote, drop, reclaim }
}

test('two casts in the same network burst replace a blocked order before the release tick', () => {
  const { rooms, blue: [peer], world, clock, tick } = fixture(2)
  clock(10)
  const u = world.roster.find(hero => hero.name === pick.name)!
  u.cd[0] = u.healCd = .05
  assert.equal(rooms.handle(peer, { type: 'input', seq: 1, input: { action: { type: 'skill', slot: 0 } } }, 0), undefined)
  assert.equal(rooms.handle(peer, { type: 'input', seq: 2, input: { action: { type: 'heal' } } }, 0), undefined)
  tick()
  assert.equal(u.cd[0], 0)
  assert.ok(u.healCd > 1)
})

for (const [mode, gate] of [['classic', 360], ['aram', 240]] as const) {
  test(mode + ' opens at the match-clock boundary and keeps ballots private', () => {
    const { blue: [a, b], red, tv, world, vote, clock, tick } = fixture(2, mode)
    clock(gate - 0.05)
    vote(a)
    assert.equal(Boolean(a.team.vote), false)
    tick()
    assert.equal(world.time, gate)
    vote(a)
    const ballot = a.team.vote!
    assert(ballot)
    assert.equal(ballot.until, gate + 20)
    assert.equal(ballot.mine, true)
    assert.equal(b.team.vote?.mine, undefined)
    assert.deepEqual(new Set(a.team.humans), new Set(world.roster.filter(u => !u.bot && u.team === 0).map(u => u.id)))
    assert.deepEqual(a.team.takeovers, [])
    vote(red, ballot.id)
    tick()
    assert.equal(a.team.vote?.yes, 1)
    assert(tv.messages.some(m => m.type === 'broadcast'))
    assert(!tv.messages.some(m => m.type === 'team'))
    assert(![...tv.messages, ...red.messages].some(m => JSON.stringify(m).includes('"vote":')))
  })
}

for (const [count, required] of [[2, 2], [3, 2], [4, 3], [5, 4]]) {
  test('surrender requires ' + required + '/' + count + ' and settles once', () => {
    const { blue, vote, world, results, clock, tick } = fixture(count)
    clock(360)
    vote(blue[0])
    const ballot = blue[0].team.vote
    assert(ballot)
    assert.equal(ballot.total, count)
    vote(blue[0], ballot.id)
    vote(blue[0], ballot.id, false)
    vote(blue[1], ballot.id + 1)
    vote(blue[1], ballot.id, true, 2)
    assert.equal(blue[0].team.vote?.yes, 1)
    assert.equal(blue[0].team.vote?.no, 0)
    if (count > required) {
      vote(blue.at(-1)!, ballot.id, false)
      assert.equal(blue.at(-1)!.team.vote?.mine, false)
      assert.equal(blue[0].team.vote?.no, 1)
    }
    for (let i = 1; i < required; i++) {
      assert.equal(world.winner, null)
      assert.equal(blue[i].team.vote?.yes, i)
      vote(blue[i], ballot.id)
    }
    tick()
    assert.equal(world.winner, 1)
    vote(blue[1], ballot.id)
    tick()
    assert.deepEqual(results.map(r => r.winner), [1])
  })
}

test('expiry imposes a 90 second cooldown and old ballots cannot carry over', () => {
  const { blue: [a, b], vote, clock, tick } = fixture(2)
  clock(360)
  vote(a)
  const first = a.team.vote!
  clock(379.9)
  tick()
  assert.equal(b.team.vote?.id, first.id)
  tick()
  assert.equal(Boolean(b.team.vote), false)
  assert.equal(b.team.availableAt, 470)
  clock(469.95)
  vote(b)
  assert.equal(Boolean(a.team.vote), false)
  tick()
  vote(b)
  const second = a.team.vote!
  assert.notEqual(second.id, first.id)
  vote(a, first.id)
  assert.equal(b.team.vote?.yes, 1)
})

for (const mode of ['classic', 'aram', 'duel'] as const) {
  test(mode + ' excludes a lone human with no human teammates at kickoff', () => {
    const { blue, world, vote, clock, tick } = fixture(1, mode)
    clock(400)
    vote(blue[0])
    tick()
    assert.equal(world.winner, null)
    assert(!blue[0].messages.some(m => m.type === 'team' && m.vote))
  })
}

for (const mode of ['classic', 'aram', 'ranked'] as const) {
  test(mode + ' reclaim restores the gate and a takeover allows an immediate 1/1', () => {
    const { blue: [a, b], drop, reclaim, vote, world, results, tick } = fixture(2, mode)
    drop(b)
    tick()
    assert.equal(a.team.takeovers.length, 1)
    const [id] = a.team.takeovers
    assert(a.team.humans.includes(id))
    assert(world.roster.some(u => u.id === id && u.bot))
    const back = reclaim(b)
    tick()
    assert.deepEqual(a.team.takeovers, [])
    vote(a)
    assert.equal(Boolean(a.team.vote), false)
    drop(back)
    tick()
    vote(a)
    tick()
    tick()
    assert.equal(world.winner, 1)
    assert.equal(results.length, 1)
    assert.equal(results[0].winner, 1)
    if (mode === 'ranked') assert.equal(results[0].queue, 'ranked')
  })
}
