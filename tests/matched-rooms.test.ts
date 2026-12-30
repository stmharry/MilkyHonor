import assert from 'node:assert/strict'
import test from 'node:test'
import type { Completion, FoundMatch } from '../server/matched.ts'
import { Rooms, type Peer } from '../server/rooms.ts'
import { decodeReply, type Reply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import type { Options, PickConfig } from '../src/sim/types.ts'

const alice = 'a'.repeat(24)
const bob = 'b'.repeat(24)
const pick: PickConfig = { team: 1, lane: 'mid', hero: 'frog', name: 'P', spell: 'flash', build: ['knife'] }
const loaded = { type: 'loaded', round: 1 } as const

class Player implements Peer {
  closed = false
  token = ''
  latest!: Extract<Reply, { type: 'room' }>
  messages: Reply[] = []
  constructor(readonly accountId?: string) {}
  buffered() {
    return 0
  }
  close() {
    this.closed = true
  }
  send(data: string | Uint8Array) {
    const msg = decodeReply(data)
    this.messages.push(msg)
    if (msg.type === 'room') {
      this.latest = msg
      if (msg.token) this.token = msg.token
    }
  }
  get room() {
    return this.latest.room
  }
  get me() {
    return this.room.members.find((m) => m.key === this.latest.key)!
  }
}

function match(mode: FoundMatch['mode'], ...peers: Player[]): FoundMatch {
  return {
    mode,
    difficulty: 'hard',
    matchId: '75af1452-c6c1-44ce-8f54-16669de8d3ce',
    tickets: [],
    players: peers.map((peer, i) => ({
      peer,
      mode,
      accountId: peer.accountId,
      stars: i * 3,
      mmr: 1000 + i * 40,
      pick: structuredClone(pick),
      team: i ? 1 : 0,
      lane: 'clash',
      primary: 'fill',
      secondary: 'fill',
      allowBots: true,
    })),
  }
}

function fixture() {
  const starts: Options[] = []
  const results: {
    seats: ReadonlySet<number>
    accounts?: ReadonlyMap<number, string>
    details: Completion
  }[] = []
  const closed: { code: string; ids: readonly string[] }[] = []
  let game!: Game
  let finish = false
  const rooms = new Rooms(
    (options) => {
      starts.push(options)
      game = new Game({ ...options, seed: 7 })
      const step = game.step.bind(game)
      game.step = () => {
        step()
        if (finish) game.world.winner = 0
      }
      return game
    },
    (_frame, _timeline, seats, accounts, details) => results.push({ seats, accounts, details }),
    undefined,
    (code, ids) => closed.push({ code, ids }),
  )
  return {
    rooms,
    starts,
    results,
    closed,
    end() {
      finish = true
    },
    get game() {
      return game
    },
  }
}

test('only a former party can regroup and only authenticated seats receive the result key', () => {
  const { rooms, end, results } = fixture()
  const a = new Player(alice), guest = new Player(), solo = new Player(bob)
  const game = match('aram', a, guest, solo)
  game.players[1].team = 0
  game.players[1].lane = 'mid'
  game.tickets = [
    { since: 0, members: game.players.slice(0, 2), party: true },
    { since: 0, members: game.players.slice(2) },
  ]
  assert.ok(rooms.launch(game, 0))
  assert.ok(a.room.regroup && guest.room.regroup)
  assert.equal(solo.room.regroup, undefined)
  assert.equal(a.room.resultKey, undefined)
  rooms.update(20_001)
  for (const player of [a, guest, solo]) rooms.handle(player, loaded, 20_002)
  assert.equal(a.room.resultKey, game.matchId)
  assert.equal(guest.room.resultKey, undefined)
  assert.equal(solo.room.resultKey, game.matchId)
  end()
  rooms.update(20_102)
  assert.equal(results[0].details.id, game.matchId)
  assert.equal(solo.room.regroup, undefined)
  assert.equal(guest.room.resultKey, undefined)
})

test('ranked launches privately, uses assigned seats and starts immediately on the last lock', () => {
  const { rooms, starts } = fixture()
  const a = new Player(alice),
    other = new Player(bob),
    tv = new Player()
  const found = match('ranked', a)
  const code = rooms.launch(found, 0)!
  assert.match(code, /^\d{4}$/)
  assert.deepEqual(rooms.directory(), [])
  assert.equal(rooms.activeMatch(alice), code)
  assert.equal(rooms.activeMatch(bob), undefined)
  assert.equal(a.room.queue, 'ranked')
  assert.equal(a.room.matchId, found.matchId)
  assert.equal(a.room.draft?.remainingMs, 15_000)
  assert.equal(a.room.rules?.draft, true)
  assert.equal(a.me.team, 0)
  assert.equal(a.me.lane, 'clash')
  assert.equal(found.players[0].pick.team, 1)
  assert.equal(rooms.handle(other, { type: 'join', code, pick }, 0), 'not-found')
  assert.equal(rooms.handle(other, { type: 'spectate', code, delay: 10 }, 0), 'not-found')
  assert.equal(rooms.handle(tv, { type: 'spectate', delay: 10 }, 0), undefined)
  assert.equal(rooms.handle(a, { type: 'rules', rules: { difficulty: 'easy', draft: false } }, 0), 'started')
  assert.equal(rooms.handle(a, { type: 'start' }, 0), 'started')
  assert.equal(rooms.handle(a, { type: 'draft', turn: 0, hero: 'dog' }, 100), undefined)
  assert.equal(rooms.update(101), 15_100)
  const lock = { type: 'draft', turn: 2, hero: 'frog' } as const
  assert.equal(rooms.handle(a, { ...lock, pick }, 200), 'invalid')
  const assigned = { ...pick, team: 0, lane: 'clash' } as const
  assert.equal(rooms.handle(a, { ...lock, pick: assigned }, 300), undefined)
  assert.equal(starts.length, 1)
  assert.equal(starts[0].ranked, true)
  assert.equal(starts[0].difficulty, 'hard')
  assert.equal(starts[0].banned?.length, 2)
  assert.deepEqual(starts[0].players[0], assigned)
  assert.equal(starts[0].players.filter((p) => p.bot).length, 9)
  assert.equal(a.room.phase, 'match')
  assert.equal(rooms.handle(a, { type: 'boost', enabled: true }, 301), 'invalid')
  assert.equal(rooms.update(35_300), 35_350)
  assert.deepEqual(tv.messages, [{ type: 'watch', auto: true, delay: 10 }])
})

test('ARAM preserves a private hand, permits rolls and loadouts and enforces the original deadline', () => {
  const f = fixture()
  const { rooms, starts } = f
  const a = new Player(),
    b = new Player(bob)
  const found = match('aram', a, b)
  const code = rooms.launch(found, 100)!
  assert.equal(rooms.activeMatch(bob), undefined)
  assert.equal(a.room.draftRemainingMs, 20_000)
  assert(a.room.members[1].concealed)
  assert(b.room.members[0].concealed)
  assert.notEqual(a.token, b.token)
  const old = a.me.hero
  assert.equal(rooms.handle(a, { type: 'aram', current: old }, 200), undefined)
  assert.deepEqual(a.room.aram?.bench, [old])
  assert.deepEqual(b.room.aram?.bench, [])
  assert.equal(rooms.handle(a, { type: 'aram', current: a.me.hero, hero: old }, 300), undefined)
  const change = { ...pick, team: 0, lane: 'clash', hero: old } as const
  assert.equal(rooms.handle(a, { type: 'pick', pick: { ...change, team: 1 } }, 400), 'invalid')
  assert.equal(rooms.handle(a, { type: 'pick', pick: change }, 500), undefined)
  rooms.disconnect(a, 600)
  const back = new Player()
  assert.equal(rooms.handle(back, { type: 'resume', code, token: a.token }, 10_100), undefined)
  assert.equal(back.room.draftRemainingMs, 10_000)
  assert.equal(rooms.update(20_099), 20_100)
  assert.equal(rooms.handle(back, { type: 'aram', current: old }, 20_100), 'started')
  rooms.update(20_100)
  assert.equal(back.room.draftRemainingMs, undefined)
  assert.equal(starts[0].mode, 'aram')
  assert.deepEqual(starts[0].players[0], change)
  assert.equal(starts[0].players.filter((p) => p.bot).length, 8)
  rooms.handle(back, loaded, 20_200)
  rooms.update(20_250)
  assert.equal(f.game.world.tick, 0)
  rooms.handle(b, loaded, 20_300)
  f.end()
  rooms.update(20_350)
  assert.equal(f.results[0].details.id, found.matchId)
  assert.equal(f.results[0].details.queue, 'aram')
  assert.deepEqual([...f.results[0].accounts!], [[f.game.players[1], bob]])
  assert.equal(rooms.handle(b, { type: 'rematch' }, 20_400), 'invalid')
})

test('ranked keeps absent humans through draft, rebinds by account, and settles sticky AFK once', () => {
  const f = fixture()
  const { rooms } = f
  const a = new Player(alice),
    b = new Player(bob)
  const found = match('ranked', a, b)
  const code = rooms.launch(found, 0)!
  rooms.disconnect(a, 10)
  rooms.disconnect(b, 20, true)
  assert.equal(rooms.update(29_000), 30_000)
  assert.equal(rooms.activeMatch(alice), code)
  assert.equal(rooms.reconnectRanked(new Player(), 30_000), false)
  assert.equal(rooms.reconnectRanked(new Player('c'.repeat(24)), 30_000), false)
  assert.equal(rooms.handle(new Player(bob), { type: 'resume', code, token: a.token }, 31_000), 'expired')
  assert.equal(rooms.update(60_000), 60_050)
  assert(f.game.world.roster.every((u) => u.bot))
  const back = new Player(alice),
    second = new Player(bob)
  assert(rooms.reconnectRanked(back, 60_011))
  assert(rooms.reconnectRanked(second, 60_020))
  assert.equal(back.latest.key, a.latest.key)
  assert.notEqual(back.token, a.token)
  assert.equal(rooms.handle(new Player(alice), { type: 'resume', code, token: a.token }, 60_021), 'expired')
  const current = new Player(alice)
  assert(rooms.reconnectRanked(current, 60_022))
  assert(back.closed)
  rooms.disconnect(back, 60_023)
  assert(rooms.linked(current))
  assert(f.game.world.roster.slice(0, 2).every((u) => !u.bot))
  assert.doesNotMatch(JSON.stringify(current.messages), /accountId|mmr|stars|inactiveSince|afk/)
  f.end()
  rooms.update(60_050)
  rooms.update(60_100)
  assert.equal(rooms.activeMatch(alice), undefined)
  assert.equal(rooms.reconnectRanked(new Player(alice), 60_100), false)
  assert.equal(f.results.length, 1)
  const { seats, accounts, details } = f.results[0]
  const [blue, red] = f.game.players
  assert.deepEqual([...seats], [blue, red])
  assert.deepEqual(
    [...accounts!],
    [
      [blue, alice],
      [red, bob],
    ],
  )
  assert.equal(details.id, found.matchId)
  assert.equal(details.queue, 'ranked')
  assert.equal(details.code, code)
  assert.deepEqual(details.ratings.get(red), { stars: 3, mmr: 1040 })
  assert.deepEqual([...details.afk], [blue])
})

test('brief disconnects do not accumulate and closing the previous game preserves a new ranked seat', () => {
  const f = fixture()
  const { rooms } = f
  const a = new Player(alice),
    b = new Player(bob)
  const code = rooms.launch(match('ranked', a, b), 0)!
  assert(a.room.members[1].concealed)
  rooms.disconnect(a, 0)
  const returning = new Player(alice)
  assert(rooms.reconnectRanked(returning, 12_000))
  assert.equal(returning.room.draft?.remainingMs, 3_000)
  assert.equal(returning.latest.key, a.latest.key)
  rooms.disconnect(returning, 12_001)
  rooms.update(60_000)
  assert(f.game.world.roster[0].bot)
  assert(!f.game.world.roster[1].bot)
  assert(rooms.reconnectRanked(a, 60_100))
  f.end()
  rooms.handle(b, loaded, 60_150)
  rooms.update(60_200)
  assert.equal(f.results[0].details.afk.size, 0)
  rooms.disconnect(a, 60_300, true)
  rooms.disconnect(b, 60_300, true)
  const next = match('ranked', a)
  next.matchId = '20f37faa-8364-4c17-bdf0-b04ff2ec1371'
  const nextCode = rooms.launch(next, 120_000)!
  assert(nextCode)
  rooms.update(120_200)
  assert.equal(rooms.activeMatch(alice), nextCode)
  assert.deepEqual(f.closed, [{ code, ids: [bob] }])
})

test('a connected but idle player can take back control without erasing AFK', () => {
  const f = fixture()
  const a = new Player(alice)
  f.rooms.launch(match('ranked', a), 0)
  f.rooms.update(30_000)
  f.rooms.handle(a, loaded, 30_000)
  f.rooms.update(30_050)
  f.rooms.update(90_000)
  assert(!f.game.world.roster[0].bot)
  f.rooms.update(90_050)
  assert(f.game.world.roster[0].bot)
  f.rooms.handle(a, { type: 'input', seq: 1, input: { move: { x: 1, z: 0 } } }, 90_051)
  assert(!f.game.world.roster[0].bot)
  f.end()
  f.rooms.update(90_100)
  assert(f.results[0].details.afk.has(f.game.players[0]))
})

test('failed admissions leave no partial links and an expired draft clears its ranked accounts', () => {
  const { rooms, closed } = fixture()
  const a = new Player(alice)
  assert.equal(rooms.launch(match('ranked', a, new Player()), 0), undefined)
  assert.equal(rooms.launch(match('ranked', a, new Player(alice)), 0), undefined)
  const stale = match('ranked', a)
  stale.players[0].accountId = bob
  assert.equal(rooms.launch(stale, 0), undefined)
  assert(!rooms.linked(a))
  const code = rooms.launch(match('ranked', a), 0)!
  assert.equal(rooms.launch(match('ranked', new Player(alice)), 1), undefined)
  rooms.update(30 * 60_000)
  assert.deepEqual(closed, [{ code, ids: [alice] }])
  assert(!rooms.linked(a))
  assert.equal(rooms.activeMatch(alice), undefined)
})

test('custom rematches stay public and receive distinct unranked settlement IDs', () => {
  const f = fixture()
  const a = new Player(alice)
  f.rooms.handle(a, { type: 'create', mode: 'duel', pick }, 0)
  assert.equal(f.rooms.directory().length, 1)
  f.end()
  f.rooms.handle(a, { type: 'start' }, 0)
  f.rooms.update(50)
  f.rooms.handle(a, { type: 'rematch' }, 51)
  f.rooms.handle(a, { type: 'start' }, 52)
  f.rooms.update(102)
  const [first, second] = f.results
  assert.notEqual(first.details.id, second.details.id)
  assert.equal(first.details.queue, undefined)
  assert.equal(second.details.ratings.size, 0)
  assert.equal(second.accounts?.get(f.game.players[0]), alice)
})
