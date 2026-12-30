import assert from 'node:assert/strict'
import test from 'node:test'
import { Rooms, type Peer } from '../server/rooms.ts'
import { validate } from '../server/validation.ts'
import { type Room } from '../src/net/api.ts'
import { decodeReply, expand, VERSION, type Command, type Reply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import {
  DIFFICULTIES,
  HERO_IDS,
  type Frame,
  type Mode,
  type Options,
  type PickConfig,
} from '../src/sim/types.ts'

const blue: PickConfig = {
  team: 0,
  lane: 'mid',
  hero: 'frog',
  name: '青蛙',
  spell: 'flash',
  build: ['axe'],
  runes: ['force'],
}
const red: PickConfig = {
  team: 1,
  lane: 'mid',
  hero: 'veil',
  name: 'Red',
  spell: 'execute',
  build: ['knife'],
  runes: ['guard'],
}
const rules = { type: 'rules', rules: { difficulty: 'hard', draft: true } } as const
const ready = { type: 'ready', ready: true } as const
const start = { type: 'start' } as const
const rematch = { type: 'rematch' } as const

class Player implements Peer {
  key = ''
  token = ''
  room!: Room
  frame!: Frame
  ack = -1
  id = -1
  packets: Reply[] = []
  buffered() {
    return 0
  }
  close() {}
  send(data: string | Uint8Array) {
    const msg = decodeReply(data)
    this.packets.push(msg)
    if (msg.type === 'room') {
      this.key = msg.key
      this.token = msg.token ?? this.token
      this.room = msg.room
    }
    if (msg.type === 'delta' || msg.type === 'frame') this.ack = msg.ack
    if (msg.type === 'frame') {
      this.id = msg.id
      this.frame = msg.frame
    }
    if (msg.type === 'delta') this.frame = expand(this.frame, msg.delta)
  }
}
function party(mode: Mode = 'classic') {
  const games: Game[] = [],
    options: Options[] = []
  const rooms = new Rooms((opts) => {
    options.push(structuredClone(opts))
    const game = new Game({ ...opts, seed: 35 })
    games.push(game)
    return game
  })
  const a = new Player(),
    b = new Player()
  const send = (p: Player, c: Command, t = 0) => rooms.handle(p, c, t)
  assert.equal(send(a, { type: 'create', mode, pick: blue }), undefined)
  const { code } = a.room
  assert.equal(send(b, { type: 'join', code, pick: red }), undefined)
  function finish(t: number) {
    const g = games.at(-1)!
    const hero = g.world.roster[0]
    const end = g.world.units.find((u) => u.kind === 'crystal' && u.team !== hero.team)!
    const step = g.step.bind(g)
    g.step = () => {
      step()
      g.down(end, hero)
    }
    rooms.update(t)
    assert.equal(a.room.phase, 'finished')
    assert.equal(a.frame.winner, hero.team)
  }
  return { a, b, code, rooms, games, options, send, finish }
}

test('v19 admits only bounded party commands, legal picks and exact pings', () => {
  const valid = (packet: object) => validate({ v: VERSION, ...packet }, new Set(['knife', 'axe']))
  const choose = { type: 'draft', turn: 11, hero: 'frog', pick: blue }
  for (const cmd of [
    rematch,
    rules,
    { type: 'create', mode: 'classic', pick: blue, difficulty: 'novice' },
    { type: 'battlefield', mode: 'duel' },
    { type: 'swap' },
    choose,
    { type: 'draft', turn: 0, hero: 'egg' },
    { type: 'ping', nonce: 0 },
  ]) {
    assert(valid(cmd))
    assert(!valid({ ...cmd, v: VERSION - 1 }))
    assert(!valid({ ...cmd, token: 'test' }))
  }
  for (const difficulty of DIFFICULTIES) assert(valid({ ...rules, rules: { draft: true, difficulty } }))
  for (const difficulty of ['', 0, {}, 'constructor', 'nightmare'])
    assert(!valid({ ...rules, rules: { draft: true, difficulty } }))
  for (const mode of [undefined, 'toString', 'duels', 0, null]) {
    assert(!valid({ type: 'battlefield', mode }))
    assert(!valid({ type: 'create', mode, pick: blue }))
  }
  assert(!valid({ type: 'create', mode: 'classic', pick: blue, difficulty: 'nightmare' }))
  assert(!valid({ type: 'battlefield', mode: 'classic', difficulty: 'hard' }))
  for (const bad of [
    { ...rules.rules, seed: 3 },
    { draft: 1, difficulty: 'normal' },
    { draft: false },
    { difficulty: 'hard' },
  ])
    assert(!valid({ type: 'rules', rules: bad }))
  for (const n of [-1, 0.1, Number.MAX_SAFE_INTEGER + 1, Number.NaN, Infinity, true, '1', null]) {
    assert(!valid({ type: 'ping', nonce: n }))
    assert(!valid({ ...choose, turn: n }))
  }
  for (const bad of [
    { ...choose, turn: 12 },
    { ...choose, pick: { ...blue, bot: true } },
    { ...choose, pick: red },
    { ...choose, hero: 'other' },
    { ...choose, pick: { ...blue, build: ['nonexistent'] } },
  ])
    assert(!valid(bad))
})

test('the first lobby snapshot and subsequent match use the requested battlefield and difficulty', () => {
  for (const mode of ['classic', 'aram', 'duel'] as const) {
    for (const difficulty of DIFFICULTIES) {
      const host = new Player()
      const rooms = new Rooms((opts) => {
        assert.equal(opts.mode, mode)
        assert.equal(opts.difficulty, difficulty)
        return new Game({ ...opts, seed: 42 })
      })
      assert.equal(rooms.handle(host, { type: 'create', mode, pick: blue, difficulty }, 0), undefined)
      const first = host.packets.find((p) => p.type === 'room')
      assert.equal(first?.room.mode, mode)
      assert.deepEqual(first?.room.rules, { difficulty, draft: false })
      if (mode === 'aram') assert.equal(rooms.handle(host, start, 50), undefined)
      assert.equal(rooms.handle(host, start, 100), undefined)
      assert.equal(host.room.phase, 'match')
      assert.equal(rooms.handle(host, { type: 'battlefield', mode: 'duel' }, 101), 'started')
    }
  }
})

test('a host can change maps without losing players, leaking loadouts or carrying obsolete bans', () => {
  const { a, b, send, code } = party()
  const duel = { type: 'battlefield', mode: 'duel' } as const
  assert.equal(send(b, duel), 'host')
  assert.equal(send(b, { type: 'pick', pick: { ...red, lane: 'farm', team: 0 } }), undefined)
  assert.equal(send(a, { type: 'ban', hero: 'cat' }), undefined)
  send(b, ready)
  const keys = a.room.members.map((m) => m.key)
  assert.equal(send(a, duel), undefined)
  for (const client of [a, b]) {
    assert.equal(client.room.code, code)
    assert.equal(client.room.mode, 'duel')
    assert.deepEqual(client.room.members.map((m) => m.key), keys)
    assert.deepEqual(client.room.members.map((m) => [m.team, m.lane]), [[0, 'mid'], [1, 'mid']])
    assert.deepEqual(client.room.banned, [])
    assert(client.room.members.every((m) => !m.ready && !m.build && !m.runes))
  }
  assert.equal(send(a, start), 'not-ready')
  assert.equal(send(a, { type: 'battlefield', mode: 'aram' }), undefined)
  assert.equal(send(b, { type: 'pick', pick: { ...red, hero: blue.hero } }), undefined)
  assert(a.room.members[1].concealed)
  assert.equal(send(a, { type: 'battlefield', mode: 'classic' }), undefined)
  assert.equal(new Set(a.room.members.map((m) => m.hero)).size, 2)
  assert.equal(send(a, rules), undefined)
  assert.equal(send(a, duel), undefined)
  assert.deepEqual(b.room.rules, { difficulty: 'hard', draft: false })
})

test('a smaller map never evicts members and a disconnected seat stays reserved', () => {
  const { a, b, send, code, rooms } = party()
  const c = new Player()
  assert.equal(send(c, { type: 'join', code, pick: blue }), undefined)
  const before = structuredClone(a.room)
  const duel = { type: 'battlefield', mode: 'duel' } as const
  assert.equal(send(a, duel), 'full')
  assert.deepEqual(a.room, before)
  rooms.disconnect(c, 10, true)
  rooms.disconnect(b, 20)
  assert.equal(send(a, duel, 30), 'not-ready')
  assert.equal(a.room.mode, 'classic')
  assert.equal(send(new Player(), { type: 'resume', token: b.token, code }, 40), undefined)
  assert.equal(send(a, duel, 50), undefined)
  assert.equal(a.room.members.length, 2)
})

test('deal and draft locks prevent switching maps to scout hands or restart bans', () => {
  for (const mode of ['aram', 'classic'] as const) {
    const { a, b, send } = party(mode)
    if (mode === 'classic') send(a, rules)
    send(b, ready)
    assert.equal(send(a, start), undefined)
    assert(a.room.aram || a.room.draft)
    assert.equal(send(a, { type: 'battlefield', mode: 'duel' }), 'started')
    assert.equal(a.room.mode, mode)
  }
})

test('only the host controls difficulty and side swaps, and changes invalidate ready state', () => {
  const { a, b, send, options, games } = party('duel')
  assert.equal(send(a, rules), 'invalid')
  assert.equal(send(b, rules), 'host')
  assert.equal(send(b, { type: 'swap' }), 'host')
  assert.equal(send(a, rematch), 'invalid')
  send(b, ready)
  send(a, { type: 'rules', rules: { draft: false, difficulty: 'novice' } })
  assert.equal(a.room.members[1].ready, false)
  assert.equal(send(a, start), 'not-ready')
  send(b, ready)
  assert.equal(send(a, { type: 'swap' }), undefined)
  assert.deepEqual(
    b.room.members.map((m) => [m.key, m.team, m.ready]),
    [
      [a.key, 1, false],
      [b.key, 0, false],
    ],
  )
  assert.equal(a.room.members[1].build, undefined)
  assert.deepEqual(b.room.members[1].runes, ['guard'])
  assert.equal(b.room.rules?.difficulty, 'novice')
  send(b, ready)
  send(a, start)
  assert.equal(options[0].difficulty, 'novice')
  assert.equal(games[0].world.roster[0].team, 1)
  assert.equal(send(a, rematch), 'invalid')
  assert.equal(send(a, { type: 'swap' }), 'started')
})

test('a linked probe gets one private reply without affecting any order or deadline', () => {
  const { a, b, send, rooms } = party()
  const ping = { type: 'ping', nonce: 777 } as const
  assert.equal(send(new Player(), ping), 'expired')
  send(b, ready)
  send(a, start)
  const left = a.packets.length,
    right = b.packets.length
  assert.equal(send(a, ping, 34), undefined)
  assert.equal(a.packets.length, left + 1)
  assert.deepEqual(a.packets.at(-1), { type: 'pong', nonce: 777 })
  assert.equal(b.packets.length, right)
  assert.equal(rooms.update(34), 50)
  assert.equal(a.ack, 0)
})
test('draft deadlines, team captains, stale turns, illegal slots, ten unique picks and real bot fill', () => {
  const { a, b, rooms, games, options, send, code } = party()
  send(a, rules)
  send(b, ready)
  send(a, start, 100)
  assert.equal(a.room.phase, 'lobby')
  assert.equal(games.length, 0)
  assert.equal(rooms.update(101), 18100)
  assert.equal(a.room.draft?.stage ?? '', 'ban')
  assert.equal(a.room.draft!.key, a.key)
  assert.equal(send(a, { type: 'ban', hero: 'fish' }, 104), 'started')
  assert.equal(send(b, { type: 'draft', turn: 0, hero: 'fish' }, 105), 'invalid')
  assert.equal(send(new Player(), { type: 'join', code, pick: red }, 106), 'started')
  assert.equal(send(a, { type: 'draft', turn: 0, hero: 'fish' }, 110), undefined)
  assert.equal(send(a, start, 114), 'not-ready')
  assert.equal(send(a, { type: 'draft', turn: 0, hero: 'egg' }, 118), 'invalid')
  assert.equal(send(b, { type: 'draft', turn: 1, hero: 'fish' }, 120), 'banned')
  assert.equal(send(b, { type: 'draft', turn: 1, hero: 'tea' }, 130), undefined)
  let t = 140
  while (a.room.draft!.stage !== 'locked') {
    const d = a.room.draft!
    assert.equal(d.stage, 'pick')
    const owner = d.key === a.key ? a : b
    const initial = d.key === a.key ? blue : red
    const hero = HERO_IDS.find((id) => !a.room.banned.includes(id) && !d.slots.some((s) => s.hero === id))!
    const pick = { ...initial, hero }
    const cmd = { type: 'draft', turn: d.turn, hero, pick } as const
    assert.equal(send(owner, { ...cmd, pick: { ...pick, name: 'Other' } }, t++), 'invalid')
    assert.equal(send(owner, { ...cmd, pick: { ...pick, lane: 'roam' } }, t++), 'invalid')
    assert.equal(send(owner, cmd, t++), undefined)
    assert.ok(t < 200)
  }
  assert.equal(a.room.members[1].build, undefined)
  assert.equal(b.room.members[0].runes, undefined)
  assert.equal(a.room.draft!.slots.length, 10)
  assert.equal(send(a, start, t), undefined)
  assert.equal(games.length, 1)
  const roster = games[0].world.roster
  assert.equal(new Set(roster.map((u) => u.hero)).size, 10)
  assert.equal(new Set(roster.map((u) => [u.lane, u.team].join('/'))).size, 10)
  assert.equal(roster.filter((u) => u.bot).length, 8)
  assert.deepEqual(
    roster.slice(0, 2).map((u) => u.name),
    [blue.name, red.name],
  )
  assert.deepEqual(
    roster.slice(0, 2).map((u) => u.id),
    [a.id, b.id],
  )
  assert.ok(roster.every((u) => !options[0].banned!.includes(u.hero!)))
  assert.equal(options[0].difficulty, 'hard')
  assert.equal(a.room.draft, undefined)
})
test('timeouts run on room deadlines without input and cancellation returns to legal free picks', () => {
  const { a, b, rooms, send } = party()
  send(a, rules)
  send(b, ready)
  send(a, start)
  assert.equal(rooms.update(17999), 18000)
  assert.equal(rooms.update(18000), 36000)
  assert.equal(a.room.draft!.key, b.key)
  assert.equal(a.room.banned.length, 1)
  rooms.update(72001)
  assert.equal(a.room.draft!.stage, 'locked')
  assert.equal(a.room.banned.length, 2)
  assert.equal(send(a, { type: 'rules', rules: { draft: false, difficulty: 'normal' } }, 72002), undefined)
  assert.equal(a.room.draft, undefined)
  assert.deepEqual(b.room.banned, [])
  assert.equal(send(a, start, 72003), 'not-ready')
})
test('a dropped draft seat can reclaim its turn, permanent departure cancels the draft', () => {
  const { a, b, code, rooms, send } = party()
  send(a, rules)
  send(b, ready)
  send(a, start)
  rooms.disconnect(a, 70)
  assert.equal(b.room.host, b.key)
  const again = new Player()
  send(again, { type: 'resume', code, token: a.token }, 1000)
  assert.equal(again.room.draft!.remainingMs, 17000)
  assert.equal(again.room.draft!.key, a.key)
  assert.equal(send(again, { type: 'draft', turn: 0, hero: 'egg' }, 1001), undefined)
  rooms.disconnect(b, 1100, true)
  assert.equal(again.room.host, a.key)
  assert.equal(again.room.draft, undefined)
  assert.equal(again.room.members.length, 1)
  assert.equal(again.room.rules!.draft, true)
  assert.equal(send(again, start, 1150), undefined)
  assert.equal(again.room.draft!.turn, 0)
})

test('a rematch preserves players and rules, resets private turn state and starts from a fresh baseline', () => {
  const { a, b, rooms, code, games, send, finish } = party()
  const ids = [a.key, b.key],
    tokens = [a.token, b.token]
  send(a, { type: 'rules', rules: { draft: false, difficulty: 'hard' } })
  send(b, ready)
  send(a, start)
  for (let seq = 1; seq <= 4; seq++)
    assert.equal(send(a, { type: 'input', input: { signal: { id: 'gather' } }, seq }), undefined)
  rooms.update(50)
  assert.equal(a.ack, 4)
  finish(100)
  assert.equal(send(b, rematch, 121), undefined)
  assert.equal(a.room.code, code)
  assert.equal(b.room.round, 2)
  assert.equal(a.room.host, a.key)
  assert.equal(b.room.members[0].pending, true)
  assert.equal(b.room.members[1].pending, undefined)
  assert.equal(send(a, start, 123), 'not-ready')
  assert.equal(send(b, { type: 'battlefield', mode: 'aram' }, 125), 'host')
  assert.equal(send(a, { type: 'battlefield', mode: 'aram' }, 126), 'not-ready')
  assert.equal(send(a, rematch, 128), undefined)
  assert.equal(send(b, ready, 129), undefined)
  assert.equal(send(a, rematch, 130), undefined)
  assert.ok(a.room.members[1].ready)
  send(a, { type: 'swap' }, 131)
  send(b, ready, 138)
  send(a, start, 140)
  assert.equal(a.packets.at(-1)?.type, 'frame')
  assert.equal(a.ack, 0)
  assert.equal(a.frame.tick, 0)
  assert.equal(a.frame.winner, null)
  assert.deepEqual([a.key, b.key], ids)
  assert.deepEqual([a.token, b.token], tokens)
  assert.equal(games.length, 2)
  assert.equal(a.room.rules!.difficulty, 'hard')
  assert.deepEqual(
    a.frame.roster.slice(0, 2).map((u) => u.team),
    [1, 0],
  )
  assert.equal(send(a, { type: 'input', seq: 1, input: { signal: { id: 'retreat' } } }, 141), undefined)
  rooms.update(190)
  assert.equal(a.ack, 1)
  assert.ok(a.frame.events.some((e) => e.type === 'signal' && e.tag === 'retreat'))
  assert.ok(!b.frame.events.some((e) => e.type === 'signal'))
  finish(240)
  send(a, rematch, 270)
  assert.equal(b.room.round, 3)
})

test('a phone that missed the finish gets its own previous final and can rejoin after a side swap', () => {
  const { a, b, code, rooms, send, finish } = party('duel')
  send(b, ready)
  send(a, start)
  const id = b.id
  rooms.disconnect(b, 20)
  finish(50)
  send(a, rematch, 60)
  send(a, { type: 'swap' }, 70)
  const c = new Player()
  assert.equal(send(c, { type: 'resume', code, token: b.token }, 100), undefined)
  assert.equal(c.key, b.key)
  assert.equal(c.room.round, 2)
  assert.equal(c.room.members[1].team, 0)
  assert.equal(c.frame.winner, 0)
  assert.equal(c.frame.roster.find((u) => u.id === id)?.team, 1)
  assert.equal(send(a, start, 101), 'not-ready')
  assert.equal(send(c, rematch, 110), undefined)
  send(c, ready, 120)
  send(a, start, 130)
  assert.equal(c.frame.winner, null)
  assert.equal(c.frame.tick, 0)
  assert.equal(c.frame.roster.find((u) => u.id === c.id)?.team, 0)
})

for (const difficulty of DIFFICULTIES) {
  test(
    'LAN classic ' +
      difficulty +
      ' scales the two original players and eight bots through a reconnect and a drafted rematch',
    () => {
      const { a, b, rooms, games, options, send, code, finish } = party()
      const [human, ai, defense] = {
        novice: [1.2, 0.8, 1],
        easy: [1.1, 0.9, 1],
        normal: [1, 1, 1],
        hard: [1, 1.15, 1.1],
      }[difficulty]
      const check = (index: number) => {
        const g = games[index]
        const baseline = new Game({ ...options[index], difficulty: 'normal', seed: 35 })
        assert.equal(options[index].difficulty, difficulty)
        assert.equal(g.world.roster.length, 10)
        for (const [i, u] of g.world.roster.entries()) {
          const reference = baseline.world.roster[i]
          assert.equal(u.hero, reference.hero)
          for (const stat of ['hp', 'ap', 'ad', 'armor', 'mr'] as const) {
            const factor = stat === 'armor' || stat === 'mr' ? (i < 2 ? 1 : defense) : i < 2 ? human : ai
            assert.equal(u.stats[stat], reference.stats[stat] * factor)
          }
        }
      }
      assert.equal(send(a, { type: 'rules', rules: { difficulty, draft: false } }), undefined)
      send(b, ready)
      send(a, start)
      check(0)
      const original = games[0].world.roster[1]
      original.hp *= 0.42
      const life = original.hp
      rooms.disconnect(b, 1)
      assert.equal(original.bot, true)
      check(0)
      const c = new Player()
      assert.equal(send(c, { type: 'resume', token: b.token, code }, 2), undefined)
      assert.equal(c.id, original.id)
      assert.equal(original.bot, false)
      assert.equal(original.hp, life)
      check(0)
      finish(50)
      send(a, rematch, 70)
      send(c, rematch, 75)
      assert.equal(a.room.rules?.difficulty, difficulty)
      send(a, { type: 'swap' }, 80)
      assert.equal(send(a, { type: 'rules', rules: { difficulty, draft: true } }, 90), undefined)
      send(c, ready, 100)
      send(a, start, 110)
      rooms.update(72120)
      assert.equal(a.room.draft!.stage, 'locked')
      assert.equal(send(a, start, 72130), undefined)
      check(1)
      assert.equal(games[1].world.roster.filter((u) => u.bot).length, 8)
    },
  )
}

test('a pinned TV receives the complete delayed ending, then rebases on the swapped room', () => {
  const { a, b, code, rooms, send, finish, games } = party('duel')
  const tv = new Player()
  send(b, ready)
  send(a, start)
  assert.equal(send(tv, { type: 'spectate', code, delay: 10 }), undefined)
  const g = games[0]
  const [host, guest] = g.world.roster
  g.combat.damage(guest, host, 39000, { type: 'true', basic: true })
  assert(host.recap?.rows.length)
  rooms.update(50)
  finish(100)
  assert(a.frame.roster[0].recap)
  assert(!b.frame.roster[0].recap)
  send(a, rematch, 120)
  send(b, rematch, 130)
  send(a, { type: 'swap' }, 140)
  assert.equal(rooms.update(145), 10000)
  send(b, ready, 150)
  send(a, start, 160)
  for (let now = 210; now < 10000; now += 50) rooms.update(now)
  assert.deepEqual(
    tv.packets.map((p) => p.type),
    ['watch'],
  )
  rooms.update(10000)
  const opening = tv.packets.at(-1)
  assert(opening?.type === 'broadcast' && opening.code === code && opening.frame.tick === 0)
  rooms.update(10050)
  const kill = tv.packets.at(-1)
  assert(kill?.type === 'broadcast-delta')
  const middle = expand(opening.frame, kill.delta)
  assert.equal(middle.tick, 1)
  assert(middle.events.some(e => e.type === 'kill'))
  assert(!middle.roster.some(u => u.recap))
  assert(!middle.units.some(u => u.recap))
  rooms.update(10100)
  const final = tv.packets.at(-1)
  assert(final?.type === 'broadcast-delta')
  const old = expand(middle, final.delta)
  assert.equal(old.winner, 0)
  assert(!old.roster.some((u) => u.recap))
  assert(!old.units.some((u) => u.recap))
  for (let now = 10150; now < 15100; now += 50) rooms.update(now)
  assert.equal(tv.packets.at(-1), final)
  rooms.update(15100)
  const round = tv.packets.at(-2),
    next = tv.packets.at(-1)
  assert(round?.type === 'watch' && round.room?.round === 2 && round.room.code === code)
  assert(next?.type === 'broadcast' && next.frame.winner === null)
  assert.equal(next.frame.roster[0].team, 1)
})

test('only a connected player can change their own live setting, with no room or observer message', async () => {
  const { boosted } = await import('../src/sim/boost.ts')
  const { a, b, rooms, games, send, code, finish } = party()
  const on = { type: 'boost', enabled: true } as const
  const off = { type: 'boost', enabled: false } as const
  const valid = (packet: object) => validate({ v: VERSION, ...packet }, new Set())
  for (const command of [on, off]) {
    assert(valid(command))
    for (const extra of [{ id: 1 }, { team: 0 }, { target: 2 }, { room: code }, { input: {} }])
      assert(!valid({ ...command, ...extra }))
  }
  for (const bad of [undefined, null, 0, 'false', [], {}]) assert(!valid({ ...on, enabled: bad }))
  assert(!valid({ type: 'pick', pick: { ...blue, build: [], boost: true } }))
  assert(!valid({ type: 'input', seq: 1, input: { boost: true } }))
  assert.equal(send(a, on), 'invalid')
  assert.equal(send(new Player(), on), 'expired')
  send(b, ready)
  send(a, start)
  const tv = new Player()
  assert.equal(send(tv, { type: 'spectate', code, delay: 0 }), undefined)
  assert.equal(send(tv, on), 'invalid')
  const game = games[0]
  const before = [a, b, tv].map((p) => p.packets.length)
  assert.equal(send(a, on, 3), undefined)
  assert.deepEqual(
    game.world.roster.filter(boosted).map((u) => u.id),
    [a.id],
  )
  assert.deepEqual(
    [a, b, tv].map((p) => p.packets.length),
    before,
  )
  assert.equal(send(b, off, 4), undefined)
  assert.equal(boosted(game.get(a.id)!), true)
  rooms.update(100)
  for (const person of [a, b, tv]) assert.doesNotMatch(JSON.stringify(person.packets), /boost|is-armed/i)
  rooms.disconnect(a, 103)
  assert.equal(boosted(game.get(a.id)!), false)
  assert.equal(send(a, on, 104), 'expired')
  const replacement = new Player()
  assert.equal(send(replacement, { type: 'resume', code, token: a.token }, 105), undefined)
  assert.equal(boosted(game.get(a.id)!), true)
  assert.equal(send(replacement, off, 110), undefined)
  assert(!game.world.roster.some(boosted))
  rooms.disconnect(replacement, 120)
  assert.equal(send(a, { type: 'resume', code, token: a.token }, 121), undefined)
  finish(200)
  assert.equal(send(b, on, 201), 'invalid')
})
