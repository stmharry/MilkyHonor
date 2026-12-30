import assert from 'node:assert/strict'
import test from 'node:test'
import { Rooms, type Peer } from '../server/rooms.ts'
import { validate } from '../server/validation.ts'
import type { Room } from '../src/net/api.ts'
import { decodeReply, VERSION, type Command, type Reply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { checkRoom } from '../src/net/wire.ts'
import { copyLook } from '../src/sim/looks.ts'
import { LANES, type Frame, type Mode, type Options, type PickConfig } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'

const pick: PickConfig = {
  name: 'Host',
  hero: 'frog',
  lane: 'roam',
  team: 0,
  spell: 'flash',
  build: ['knife'],
  runes: ['guard'],
}
const ready = { type: 'ready', ready: true } as const
const start = { type: 'start' } as const
const swap = { type: 'swap' } as const
const rematch = { type: 'rematch' } as const
const privateFields = /"(aram|hands|bench|dice|reserve)":/

class Player implements Peer {
  accountId?: string
  key = ''
  token = ''
  room!: Room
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
  }
  get me() {
    return this.room.members.find((m) => m.key === this.key)!
  }
  get roll() {
    return { type: 'aram', current: this.me.hero } as const
  }
}

function lobby(mode: Mode = 'aram') {
  const options: Options[] = []
  const history: unknown[] = []
  // Inspect exactly what the match factory receives, then finish on the first tick.
  const rooms = new Rooms(
    (opts) => {
      options.push(structuredClone(opts))
      const roster = opts.players.map((p, i) => ({
        ...unit(i + 1, 'hero', p.team, { x: 0, z: 0 }, p.lane),
        hero: p.hero,
        bot: !!p.bot,
      }))
      const world: Frame = {
        mode: opts.mode,
        tick: 0,
        time: 0,
        winner: null,
        roster,
        units: roster,
        walls: [],
        zones: [],
        events: [],
        shots: [],
        kills: [0, 0],
        runes: [],
        vanguard: [0, 0],
        tyrant: [0, 0],
      }
      return {
        world,
        players: roster.map((u) => u.id),
        view: () => world,
        input() {},
        setBot() {},
        step() {
          world.tick++
          world.winner = 0
        },
      }
    },
    (frame, timeline, seats) => history.push({ frame, timeline, seats: [...seats] }),
  )
  const send = (p: Player, cmd: Command, now = 0) => rooms.handle(p, cmd, now)
  const host = new Player()
  assert.equal(send(host, { type: 'create', mode, pick }), undefined)
  const { code } = host.room
  function join(overrides: Partial<PickConfig> = {}) {
    const guest = new Player()
    assert.equal(
      send(guest, { type: 'join', code, pick: { ...pick, name: 'Guest', ...overrides } }),
      undefined,
    )
    return guest
  }
  return { rooms, options, history, send, host, join, code }
}

test('a replacement pick clears removed slots for the lobby, TV and match', () => {
  const { host, join, send, code, rooms, options } = lobby('classic')
  const looks = [
    { skin: 'gold', head: 'crown', face: 'shades', back: 'chain' },
    { head: 'sprout' },
    {},
  ] as const
  const mate = join({ lane: 'mid', ...looks[0] })
  assert.notEqual(mate.me.hero, pick.hero)
  assert.deepEqual(copyLook(mate.me), {})
  const tv = new Player()
  send(tv, { type: 'spectate', code })
  for (const look of looks) {
    assert.equal(send(host, { type: 'pick', pick: { ...pick, ...look } }), undefined)
    rooms.update(0)
    const watch = tv.packets.at(-1)
    assert(watch?.type === 'watch' && watch.room)
    assert.deepEqual(copyLook(host.me), look)
    for (const room of [mate.room, watch.room]) {
      const member = room.members[0]
      assert.deepEqual(copyLook(member), look)
      assert.equal(member.build, undefined)
      assert.equal(member.runes, undefined)
    }
  }
  send(mate, ready)
  assert.equal(send(host, start), undefined)
  assert.deepEqual(copyLook(options[0].players[0]), {})
})

test('v19 validates ARAM IDs and rejects client control of the deck or slot', () => {
  const valid = (cmd: object) => validate({ v: VERSION, ...cmd }, new Set(['knife']))
  const roll = { type: 'aram', current: 'frog' }
  assert(valid({ type: 'create', mode: 'aram', pick }))
  assert(valid(roll))
  assert(valid({ ...roll, hero: 'egg' }))
  for (const bad of [undefined, null, 1, [], {}, 'constructor', 'missing']) {
    assert(!valid({ ...roll, current: bad }))
    if (bad !== undefined) assert(!valid({ ...roll, hero: bad }))
  }
  for (const extra of [
    { v: 7 },
    { v: 3 },
    { team: 1 },
    { lane: 'mid' },
    { dice: 2 },
    { bench: [] },
    { pick },
  ])
    assert(!valid({ ...roll, ...extra }))
  for (const mode of ['classic', 'duel'] as const) {
    const { host, send } = lobby(mode)
    assert.equal(send(host, host.roll), 'invalid')
  }
})

test('a room resumes the exact manual hand before one second and returns the bot pick after it', () => {
  let game!: Game
  const rooms = new Rooms((opts) => (game = new Game({ ...opts, seed: 51 })))
  const host = new Player(),
    guest = new Player()
  assert.equal(rooms.handle(host, { type: 'create', mode: 'aram', pick }, 0), undefined)
  const { code } = host.room
  assert.equal(rooms.handle(guest, { type: 'join', code, pick: { ...pick, team: 1 } }, 0), undefined)
  for (let i = 0; i < 2; i++) {
    assert.equal(rooms.handle(guest, ready, 0), undefined)
    assert.equal(rooms.handle(host, start, 0), undefined)
  }
  let now = 0
  const advance = (ticks: number) => {
    for (let i = 0; i < ticks; i++) rooms.update((now += 50))
  }
  const resume = (peer: Player) => {
    const next = new Player()
    assert.equal(rooms.handle(next, { type: 'resume', code, token: peer.token }, now), undefined)
    const last = next.packets.at(-1)
    assert(last?.type === 'frame')
    const hero = last.frame.roster.find((u) => u.id === last.id)!
    assert(!hero.bot)
    return { next, hero }
  }
  const player = game.world.roster[1]
  const original = structuredClone(player.offer!)
  advance(340)
  assert.equal(game.world.time, 17)
  assert.deepEqual(player.offer, original)
  rooms.disconnect(guest, now)
  advance(19)
  const first = resume(guest)
  assert.deepEqual(first.hero.offer, original)
  advance(3)
  assert.deepEqual(player.offer, original)
  rooms.disconnect(first.next, now)
  advance(20)
  const second = resume(first.next)
  assert.equal(second.hero.offer, undefined)
  assert.equal(second.hero.augments?.length, 1)
  assert(original.choices.includes(second.hero.augments![0]))
  assert.equal(game.world.roster[0].offer?.until, 0)
})

test('ten seats allow duplicate placeholders, then lock sides and require a second ready check', () => {
  const { host, join, code, send, options } = lobby()
  const guest = join()
  assert.equal(send(guest, { type: 'pick', pick }), 'taken')
  assert.equal(send(guest, { type: 'pick', pick: { ...pick, team: 1 } }), undefined)
  assert.equal(send(guest, swap), 'host')
  assert.equal(send(host, host.roll), 'invalid')
  assert.equal(send(host, { type: 'ban', hero: 'tea' }), 'invalid')
  assert.equal(send(host, { type: 'draft', hero: 'tea', turn: 0 }), 'invalid')
  assert.equal(send(host, { type: 'rules', rules: { draft: true, difficulty: 'hard' } }), 'invalid')
  send(guest, ready)
  assert.equal(send(host, swap), undefined)
  assert.equal(guest.me.team, 0)
  assert.equal(host.me.team, 1)
  assert.equal(guest.me.ready, false)
  const guests = [guest, ...Array.from({ length: 8 }, () => join())]
  assert.equal(new Set(host.room.members.map((m) => [m.team, m.lane].join('/'))).size, 10)
  assert.equal(send(new Player(), { type: 'join', code, pick }), 'full')
  assert.equal(send(guest, start), 'host')
  assert.equal(send(host, start), 'not-ready')
  for (const g of guests) send(g, ready)
  send(host, { type: 'rules', rules: { draft: false, difficulty: 'hard' } })
  assert(host.room.members.every((m) => !m.ready))
  for (const g of guests) send(g, ready)
  assert.equal(send(host, start), undefined)
  assert.equal(options.length, 0)
  assert.equal(host.room.phase, 'lobby')
  for (const p of [host, ...guests]) {
    const { hands, bench, dice } = p.room.aram!
    assert.equal(new Set(hands).size, 5)
    assert.equal(hands[LANES.indexOf(p.me.lane)], p.me.hero)
    assert.deepEqual(bench, [])
    assert.equal(dice, 2)
    assert.equal(p.me.ready, false)
    assert.equal(p.me.build, undefined)
    assert.equal(p.me.runes, undefined)
  }
  assert.equal(send(host, swap), 'started')
  assert.equal(send(new Player(), { type: 'join', code, pick }), 'started')
  assert.equal(send(host, start), 'not-ready')
  for (const g of guests) send(g, ready)
  assert.equal(send(host, start), undefined)
  assert.equal(options[0].difficulty, 'hard')
  assert.deepEqual(
    options[0].players.map((p) => p.hero),
    host.room.members.map((m) => m.hero),
  )
  assert(options[0].players.every((p) => !p.bot))
})

test('a roll spends only the owner’s dice and bench swaps are atomic, free and team-private', () => {
  const { host, join, send, code, rooms } = lobby()
  const mate = join({ lane: 'mid' })
  const enemy = join({ team: 1 })
  const tv = new Player()
  send(tv, { type: 'spectate', code })
  send(mate, ready)
  send(enemy, ready)
  send(host, start)
  const initial = mate.roll
  const look = { skin: 'porcelain', head: 'sprout', face: 'monocle', back: 'frame' } as const
  const config = { ...pick, lane: mate.me.lane, hero: initial.current, ...look }
  send(mate, ready)
  assert.equal(send(mate, { type: 'pick', pick: config }), undefined)
  assert.equal(mate.me.ready, false)
  assert.deepEqual(mate.me.build, pick.build)
  assert.equal(host.room.members[1].build, undefined)
  assert.deepEqual(copyLook(host.room.members[1]), look)
  rooms.update(0)
  const watch = tv.packets.at(-1)
  assert(watch?.type === 'watch' && watch.room)
  assert.deepEqual(copyLook(watch.room.members[1]), {})
  for (const change of [{ hero: host.me.hero }, { team: 1 }, { lane: 'farm' }] as const)
    assert.equal(send(mate, { type: 'pick', pick: { ...config, ...change } }), 'invalid')
  send(mate, ready)
  send(enemy, ready)
  const enemyView = enemy.room.aram
  assert.equal(rooms.directory()[0].locked, true)
  const publicHand = enemy.room.members[1]
  assert.equal(publicHand.concealed, true)
  assert.equal(publicHand.hero, 'frog')
  assert.equal(publicHand.build, undefined)
  assert.deepEqual(copyLook(publicHand), {})
  assert.equal(send(mate, initial), undefined)
  assert.equal(mate.me.ready, false)
  assert.equal(enemy.me.ready, true)
  assert.deepEqual(enemy.room.members[1], { ...publicHand, ready: false })
  assert.equal(mate.me.build, undefined)
  assert.equal(mate.me.runes, undefined)
  assert.deepEqual(copyLook(mate.me), {})
  assert.deepEqual(host.room.aram!.bench, [initial.current])
  assert.deepEqual(mate.room.aram, { ...host.room.aram, dice: 1 })
  assert.equal(host.room.aram!.dice, 2)
  assert.deepEqual(enemy.room.aram, enemyView)
  assert.deepEqual(Object.keys(mate.room.aram!).sort(), ['bench', 'dice', 'hands'])
  assert.equal(send(mate, initial), 'invalid')
  assert.equal(send(mate, { type: 'pick', pick: config }), 'invalid')
  assert.equal(send(enemy, { ...enemy.roll, hero: initial.current }), 'invalid')
  const oldHost = host.me.hero
  assert.equal(send(host, { ...host.roll, hero: initial.current }), undefined)
  assert.equal(host.me.hero, initial.current)
  assert.equal(host.room.aram!.dice, 2)
  assert.equal(send(mate, { ...mate.roll, hero: initial.current }), 'invalid')
  assert.equal(mate.room.aram!.dice, 1)
  assert.equal(send(mate, mate.roll), undefined)
  assert.equal(send(mate, mate.roll), 'invalid')
  assert.equal(send(mate, { ...mate.roll, hero: oldHost }), undefined)
  assert.equal(mate.room.aram!.dice, 0)
  assert.deepEqual(enemy.room.aram, enemyView)
  rooms.update(1)
  assert.equal(tv.packets.at(-1)?.type, 'watch')
  assert.doesNotMatch(JSON.stringify(tv.packets), privateFields)
})

test('resume retains rolls, expiry leaves the same hand for a bot and connected seats lead the roster', () => {
  const { host, join, send, rooms, options, code } = lobby()
  const guest = join({ lane: 'jungle' })
  const enemy = join({ team: 1 })
  send(guest, ready)
  send(enemy, ready)
  send(host, start)
  send(guest, guest.roll)
  send(guest, ready)
  const view = guest.room.aram!
  rooms.disconnect(guest, 10)
  assert.equal(send(host, start, 11), 'not-ready')
  const back = new Player()
  const resume = { type: 'resume', code, token: guest.token } as const
  assert.equal(send(back, resume, 20), undefined)
  assert.equal(back.me.ready, false)
  assert.deepEqual(back.room.aram, view)
  assert.equal(send(back, back.roll, 21), undefined)
  assert.equal(back.room.aram!.dice, 0)
  const hands = [host.room.aram!.hands, enemy.room.aram!.hands]
  rooms.disconnect(back, 30)
  rooms.update(20030)
  assert.equal(send(guest, resume, 20031), 'expired')
  assert.equal(send(guest, { type: 'join', code, pick }, 20032), 'started')
  assert.equal(host.room.members.length, 2)
  assert.deepEqual(host.room.aram!.hands, hands[0])
  send(enemy, ready, 20033)
  assert.equal(send(host, start, 20034), undefined)
  const { players } = options[0]
  assert.equal(players.length, 10)
  assert.deepEqual(
    players.slice(0, 2).map((p) => p.team),
    [0, 1],
  )
  assert(players.slice(2).every((p) => p.bot))
  for (const p of players) assert.equal(p.hero, hands[p.team][LANES.indexOf(p.lane)])
})

test('host migration cannot unlock the teams or grant access to the other bench', () => {
  const { host, join, send, code, options } = lobby()
  const guest = join({ team: 1 })
  send(guest, ready)
  send(host, start)
  send(host, host.roll)
  const botHero = host.me.hero
  const guestView = guest.room.aram
  assert.equal(send(host, { type: 'leave' }), undefined)
  assert.equal(guest.room.host, guest.key)
  assert.deepEqual(guest.room.aram, guestView)
  assert.equal(send(guest, swap), 'started')
  assert.equal(send(host, { type: 'resume', code, token: host.token }), 'expired')
  assert.equal(send(guest, start), undefined)
  assert.equal(options[0].players.find((p) => p.team === 0 && p.lane === pick.lane)?.hero, botHero)
})

test('match, history and rematch discard the private draft and the next deal resets dice', () => {
  const { host, join, send, rooms, options, history, code } = lobby()
  const guest = join({ team: 1 })
  send(guest, ready)
  send(host, start)
  send(host, host.roll)
  send(host, { type: 'pick', pick: { ...pick, hero: host.me.hero } })
  send(guest, ready)
  host.packets.length = 0
  assert.equal(send(host, start), undefined)
  assert.equal(send(host, host.roll), 'started')
  assert.deepEqual(options[0].players[0].runes, pick.runes)
  const tv = new Player()
  send(tv, { type: 'spectate', code, delay: 0 })
  rooms.update(50)
  assert.equal(host.room.phase, 'finished')
  assert.equal(history.length, 1)
  assert.doesNotMatch(JSON.stringify([host.packets, tv.packets, history, options]), privateFields)
  assert.equal(send(host, rematch, 60), undefined)
  assert.equal(host.room.round, 2)
  assert(!Object.hasOwn(host.room, 'aram'))
  assert.equal(send(host, start, 61), 'not-ready')
  send(guest, rematch, 62)
  assert.equal(send(host, swap, 63), undefined)
  send(guest, ready, 64)
  assert.equal(send(host, start, 65), undefined)
  assert.equal(options.length, 1)
  assert.equal(host.room.aram!.dice, 2)
  assert.deepEqual(host.room.aram!.bench, [])
  assert.equal(host.me.runes, undefined)
  assert.equal(guest.me.ready, false)
})

test('ARAM only shows host-confirmed mastery for public heroes, including rerolls', () => {
  const host = new Player()
  const red = new Player()
  host.accountId = 'a'.repeat(24)
  red.accountId = 'b'.repeat(24)
  const rooms = new Rooms((opts) => new Game(opts), undefined, undefined, undefined,
    (account) => account === host.accountId ? 4 : 2)
  const send = (p: Player, cmd: Command) => assert.equal(rooms.handle(p, cmd, 0), undefined)
  send(host, { type: 'create', mode: 'aram', pick })
  send(red, { type: 'join', code: host.room.code, pick: { ...pick, team: 1 } })
  const publicOnly = () => {
    for (const p of [host, red]) {
      const rival = p.room.members.find((m) => m.team !== p.me.team)!
      assert.ok(rival.concealed)
      assert.equal(rival.mastery, undefined)
      assert.equal(p.me.mastery, p === host ? 4 : 2)
      assert.throws(() => checkRoom({ ...p.room, members: [{ ...rival, mastery: 2 }] }), /Invalid member/)
    }
  }
  publicOnly()
  send(red, ready)
  send(host, start)
  send(host, host.roll)
  publicOnly()
  send(red, ready)
  send(host, start)
  for (const p of [host, red]) {
    assert.equal(p.room.phase, 'match')
    checkRoom(p.room)
    assert.deepEqual(p.room.members.map((m) => m.mastery), [4, 2])
    assert.doesNotMatch(JSON.stringify(p.room), /accountId|daily|lastMastery|career/)
    const invalid = JSON.parse(JSON.stringify(p.room))
    invalid.members[0].mastery = 5
    assert.throws(() => checkRoom(invalid), /Invalid member/)
  }
  const untrusted = validate({ v: VERSION, type: 'pick', pick: { ...pick, mastery: 4 } }, new Set(['knife']))
  assert.equal(untrusted, false)
})
