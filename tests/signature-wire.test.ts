import assert from 'node:assert/strict'
import test from 'node:test'
import { Rooms, type Peer } from '../server/rooms.ts'
import { Snapshots } from '../server/snapshots.ts'
import { Tape } from '../server/tape.ts'
import { validate } from '../server/validation.ts'
import { decodeReply, encodeReply, expand, VERSION, type Reply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { copyLook } from '../src/sim/looks.ts'
import { RECALLS, SIGNATURES, type PickConfig } from '../src/sim/types.ts'

const pick: PickConfig = { name: 'A', hero: 'frog', team: 0, lane: 'clash', spell: 'flash' }
const outfit = {
  skin: 'silverMist', signature: 'pondSovereign', recall: 'seasonGlory', head: 'crown', face: 'pixel', back: 'cape',
} as const
const malformed = [
  { signature: 'starCourier' }, { signature: 'classic' }, { signature: 'starGate' }, { signature: null },
  { signature: ['pondSovereign'] }, { signature: '__proto__' }, { recall: 'pondSovereign' },
  { recall: 'none' }, { recall: null }, { recall: ['seasonGlory'] }, { skin: 'pondSovereign' },
]

test('v19 checks the hero and each slot for room, draft and queue commands and refuses v13', () => {
  assert.equal(VERSION, 19)
  const items = new Set<string>()
  const queue = { primary: 'fill', secondary: 'fill', allowBots: true }
  for (const command of [
    { type: 'create', mode: 'classic' }, { type: 'join', code: '1234' }, { type: 'pick' },
    { type: 'draft', turn: 2, hero: 'frog' }, { type: 'queue:join', mode: 'ranked', ...queue },
    { type: 'queue:party', mode: 'aram', ...queue },
  ]) {
    const accepts = (look: object, v: number = VERSION) =>
      validate({ v, ...command, pick: { ...pick, ...look } }, items)
    assert(accepts({}))
    assert(!accepts({}, 13))
    for (const recall of RECALLS) assert(accepts({ ...outfit, recall }))
    for (const bad of [...malformed, { signatures: ['pondSovereign'] }]) assert(!accepts(bad))
  }
  for (const [hero, signature] of Object.entries(SIGNATURES)) {
    const accepts = (hero: string) => validate({ v: VERSION, type: 'pick', pick: { ...pick, hero, signature } }, items)
    assert(accepts(hero))
    assert(!accepts('tea'))
  }
  assert(!validate({ type: 'spectate', v: 13 }, items))
})

test('custom hosts cannot put invalid looks on members, hidden scores or visible units', () => {
  const frame = new Game({ mode: 'duel', players: [pick] }).world
  const hero = frame.roster[0]
  const history = new Snapshots()
  history.update(frame)
  const before = history.current!
  frame.tick++
  const delta = history.update(frame)
  for (const type of ['room', 'watch']) {
    const read = (look: object) => decodeReply(JSON.stringify({
      type, room: { mode: 'duel', code: '1234', banned: [], members: [{ ...pick, key: 'A', ...look }] },
    }))
    assert.equal(read(outfit).type, type)
    for (const bad of [...malformed, { ...outfit, concealed: true }]) assert.throws(() => read(bad), /Invalid member/)
  }
  const baseline = (row: typeof hero) => decodeReply(encodeReply({
    type: 'frame', id: hero.id, ack: 0, frame: { ...frame, units: [row], roster: [] },
  }))
  const old = encodeReply({type:'frame',id:hero.id,ack:0,frame})
  old[1] = 13
  assert.throws(() => decodeReply(old))
  for (const bad of malformed) {
    const changed = { ...hero, ...bad } as typeof hero
    const updated = [{ id: changed.id, ...bad }] as typeof delta.units.updated
    const patch = { ...delta, units: { ...delta.units, updated } }
    // A null value is the explicit deletion marker only inside an update.
    if (Object.values(bad).includes(null)) {
      const result = expand(before, patch).roster[0]
      assert(!(Object.keys(bad)[0] in result))
    } else assert.throws(() => expand(before, patch))
    assert.throws(() => expand(before, { ...delta,
      units: { ...delta.units, removed: [changed.id] }, roster: { ...delta.roster, added: [changed] },
    }), /Invalid unit/)
  }
  assert.throws(() => baseline({ ...hero, signature: 'moonPhantom' }), /Invalid unit/)
  const tower = frame.units.find(u => u.kind === 'tower')!
  assert.throws(() => baseline({ ...tower, recall: 'starGate' }), /Invalid unit/)
})

test('reveal and fog transitions preserve public looks while hiding the clone and recall timer', () => {
  const game = new Game({ mode: 'duel', players: [{ ...pick, ...outfit }] })
  const hero = game.world.roster[0]
  const clone = game.combat.context(hero).clone(hero, 4)
  hero.recallUntil = 5
  const history = new Snapshots()
  history.update(game.view(1))
  const first = decodeReply(encodeReply({ type: 'frame', frame: history.current!, ack: 0, id: game.players[1] }))
  assert(first.type === 'frame')
  assert.deepEqual(copyLook(first.frame.roster[0]), outfit)
  assert.equal(first.frame.roster[0].recallUntil, 0)
  assert(!first.frame.units.some(u => u.id === hero.id || u.id === clone.id))
  const update = () => {
    game.world.tick++
    return JSON.parse(JSON.stringify(history.update(game.view(1))))
  }
  hero.buffs.reveal = clone.buffs.reveal = { until: 1, value: 1, source: game.players[1] }
  const visible = expand(first.frame, update())
  for (const id of [hero.id, clone.id]) assert.deepEqual(copyLook(visible.units.find(u => u.id === id)!), outfit)
  delete hero.buffs.reveal
  delete clone.buffs.reveal
  const hidden = expand(visible, update())
  assert.equal(hidden.roster[0].x, -1)
  assert.deepEqual(copyLook(hidden.roster[0]), outfit)
  assert(!hidden.units.some(u => u.id === hero.id || u.id === clone.id))
  delete hero.signature
  delete hero.recall
  const cleared = expand(hidden, update())
  assert.equal(cleared.roster[0].signature, undefined)
  assert.equal(cleared.roster[0].recall, undefined)
  assert.deepEqual(copyLook(hidden.roster[0]), outfit)
})

test('live and delayed tapes replay additions and removals without mutating earlier outfits', () => {
  const frame = new Game({ mode: 'duel', players: [pick] }).world
  const tape = new Tape()
  const hero = frame.roster[0]
  const capture = (tick: number) => {
    frame.tick = tick
    frame.time = tick / 20
    tape.capture(frame, tick * 50)
  }
  capture(0)
  Object.assign(hero, outfit)
  capture(2)
  delete hero.signature
  delete hero.recall
  capture(4)
  const packet = (delay: 0 | 10, base: number) =>
    decodeReply(tape.packet('1234', tape.at(delay, frame.tick * 50)!, base))
  const live = packet(0, -1)
  assert(live.type === 'broadcast')
  assert.equal(live.frame.roster[0].signature, undefined)
  assert.equal(live.frame.roster[0].recall, undefined)
  capture(200)
  const start = packet(10, -1)
  assert(start.type === 'broadcast')
  assert.deepEqual(copyLook(start.frame.roster[0]), {})
  capture(202)
  const add = packet(10, 0)
  assert(add.type === 'broadcast-delta')
  const equipped = expand(start.frame, add.delta)
  assert.deepEqual(copyLook(equipped.roster[0]), outfit)
  assert.deepEqual(equipped.roster[0].build, [])
  capture(204)
  const remove = packet(10, 2)
  assert(remove.type === 'broadcast-delta')
  assert.deepEqual(expand(equipped, remove.delta), live.frame)
})

class Socket implements Peer {
  constructor(readonly accountId?: string) {}
  messages: Reply[] = []
  buffered() { return 0 }
  close() {}
  send(data: string | Uint8Array) { this.messages.push(decodeReply(data)) }
  get room() {
    const reply = this.messages.at(-1)
    assert((reply?.type === 'room' || reply?.type === 'watch') && reply.room)
    return reply.room
  }
}

test('a ranked reconnect restores queue preferences privately and the timed pick retains them', () => {
  const rooms = new Rooms(options => new Game(options))
  const blue = new Socket('a'.repeat(24)), red = new Socket('b'.repeat(24))
  const code = rooms.launch({
    mode: 'ranked', difficulty: 'normal', tickets: [], matchId: '1234567890abcdef',
    players: [blue, red].map((peer, i) => ({
      peer, accountId: peer.accountId, mode: 'ranked', primary: 'fill', secondary: 'fill', allowBots: true,
      mmr: 1000, stars: 10, lane: 'clash', team: i === 0 ? 0 : 1,
      pick: i === 0 ? { ...pick, ...outfit } : { ...pick, hero: 'dog' },
    })),
  }, 0)
  assert(code)
  assert(red.room.members[0].concealed)
  assert.deepEqual(copyLook(red.room.members[0]), {})
  rooms.disconnect(blue, 1)
  const back = new Socket(blue.accountId)
  assert(rooms.reconnectRanked(back, 2))
  assert.deepEqual(copyLook(back.room.members[0]), outfit)
  rooms.update(60_000)
  const msg = red.messages.at(-1)
  assert(msg?.type === 'frame')
  assert.deepEqual(copyLook(msg.frame.roster[0]), outfit)
  assert.equal(msg.frame.roster[0].x, -1)
})

test('reassignment clears the old outfit and draft lock publishes the selected outfit to players and TV', () => {
  const rooms = new Rooms(options => new Game(options))
  const host = new Socket(), guest = new Socket(), tv = new Socket()
  const dressed = { ...pick, ...outfit }
  assert.equal(rooms.handle(host, { type: 'create', mode: 'classic', pick: dressed }, 0), undefined)
  const { code } = host.room
  assert.equal(rooms.handle(guest, { type: 'join', code, pick: dressed }, 1), undefined)
  assert.notEqual(guest.room.members[1].hero, 'frog')
  assert.deepEqual(copyLook(guest.room.members[1]), {})
  rooms.handle(guest, { type: 'leave' }, 2)
  rooms.handle(tv, { type: 'spectate', code }, 3)
  assert.deepEqual(copyLook(tv.room.members[0]), outfit)
  rooms.handle(host, { type: 'pick', pick }, 4)
  rooms.update(4)
  assert.deepEqual(copyLook(tv.room.members[0]), {})
  rooms.handle(host, { type: 'rules', rules: { draft: true, difficulty: 'normal' } }, 5)
  rooms.handle(host, { type: 'start' }, 6)
  rooms.handle(host, { type: 'draft', turn: 0, hero: 'dog' }, 7)
  assert.equal(rooms.handle(host, { type: 'draft', turn: 2, hero: 'frog', pick: dressed }, 8), undefined)
  rooms.update(8)
  assert.equal(host.room.draft?.stage, 'locked')
  assert.deepEqual(copyLook(tv.room.members[0]), outfit)
  assert.equal(rooms.handle(host, { type: 'start' }, 9), undefined)
  rooms.update(9)
  for (const viewer of [host, tv]) {
    const msg = viewer.messages.at(-1)
    assert(msg?.type === 'frame' || msg?.type === 'broadcast')
    assert.deepEqual(copyLook(msg.frame.roster[0]), outfit)
  }
})
