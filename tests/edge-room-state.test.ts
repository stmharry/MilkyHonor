import assert from 'node:assert/strict'
import test from 'node:test'
import { Rooms, type Peer, type RoomLobbyState } from '../server/rooms.ts'
import { decodeReply, type Command, type Reply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import type { PickConfig } from '../src/sim/types.ts'

const now = 1_800_000_000_000
const code = '0012'
const alice = 'a'.repeat(24)
const bob = 'b'.repeat(24)
const pick: PickConfig = {
  hero: 'frog', team: 0, lane: 'mid', name: 'Guest', spell: 'flash', build: ['knife'], runes: ['guard'],
}
const create = { type: 'create', mode: 'classic', pick } as const
const join = { type: 'join', code, pick: { ...pick, team: 1, hero: 'dog' } } as const
const ready = { type: 'ready', ready: true, warmup: true } as const

class Socket implements Peer {
  packets: Reply[] = []
  token = ''
  key = ''
  constructor(readonly id: string, public accountId?: string) {}
  buffered() { return 0 }
  close() {}
  send(data: string | Uint8Array) {
    const msg = decodeReply(data)
    this.packets.push(msg)
    if (msg.type === 'room') {
      this.token = msg.token ?? this.token
      this.key = msg.key
    }
  }
  get room() {
    const packet = this.packets.filter((p) => p.type === 'room' || p.type === 'watch').at(-1)
    assert(packet?.room)
    return packet.room
  }
}

function rooms(fixed = code) {
  return new Rooms((options) => {
    const game = new Game(options)
    game.step = () => {
      game.world.tick++
      game.world.winner = 0
    }
    return game
  }, undefined, { maxRooms: 2, code: fixed })
}

function send(host: Rooms, peer: Peer, command: Command, at = now) {
  assert.equal(host.handle(peer, command, at), undefined, command.type)
}

function peerKey(peer: Peer) {
  assert(peer instanceof Socket)
  return peer.id
}

function save(host: Rooms) {
  const state = host.saveLobby(code, peerKey)
  assert(state && host.summary(code)?.hibernatable)
  const json: RoomLobbyState = JSON.parse(JSON.stringify(state))
  assert.deepEqual(json, state)
  return json
}

function restore(state: RoomLobbyState, at: number, ...peers: Socket[]) {
  const host = rooms()
  const before = peers.map((p) => p.packets.length)
  host.restoreLobby(state, (id) => peers.find((p) => p.id === id), at)
  assert.deepEqual(peers.map((p) => p.packets.length), before)
  return host
}

function unsafe(host: Rooms) {
  assert.equal(host.summary(code)?.hibernatable, false)
  assert.equal(host.saveLobby(code, peerKey), undefined)
}

test('a fixed code cannot be malformed, replaced by another create or overwritten on restore', () => {
  for (const invalid of ['', '012', '1234567', '0a12', '0-12', '123456\n']) {
    assert.equal(rooms(invalid).handle(new Socket('x'), create, now), 'invalid')
  }
  const host = rooms(), a = new Socket('a', alice)
  send(host, a, create)
  assert.equal(a.room.code, code)
  const saved = save(host)
  assert.equal(host.handle(new Socket('b'), create, now), 'full')
  host.restoreLobby(saved, () => new Socket('b'), now)
  assert.deepEqual(save(host), saved)
  const other = rooms('1234')
  other.restoreLobby(saved, () => a, now)
  assert.deepEqual(other.directory(), [])
  assert.equal(restore(saved, saved.expires, a).summary(code), undefined)
  assert.equal(restore(saved, saved.expires - 1, a).update(saved.expires - 1), saved.expires)
})

test('private setup survives a silent restart with the same host, invitations, picks and cooldown', () => {
  const host = rooms(), a = new Socket('a', alice), b = new Socket('b', bob), guest = new Socket('g')
  send(host, a, create)
  send(host, b, join)
  send(host, guest, join)
  send(host, a, { type: 'rules', rules: { difficulty: 'hard', draft: false } })
  send(host, a, { type: 'ban', hero: 'cat' })
  send(host, a, { type: 'transfer', key: b.key })
  send(host, a, { type: 'pick', pick: { ...pick, head: 'crown' } })
  send(host, a, ready)
  send(host, b, { type: 'nudge' }, now + 1)
  const before = host.summary(code)!
  assert.deepEqual(before.channel, host.directory()[0])
  assert.deepEqual(before.members.map((m) => m.id), [alice, bob])
  assert(before.members.every((m) => m.invite && m.invite !== m.key))
  assert(!JSON.stringify(before).includes(a.token))
  assert.equal(host.saveLobby(code, () => 'duplicate'), undefined)
  const state = save(host)
  const live = restore(state, now + 500, guest, b, a)
  assert.deepEqual(live.summary(code), before)
  assert.equal(live.presence(a), 'lobby')
  assert.equal(live.invitation(b)?.destination.code, code)
  assert.deepEqual(save(live), state)
  const tv = new Socket('tv')
  send(live, tv, { type: 'spectate', code }, now + 500)
  assert.equal(tv.room.host, b.key)
  assert.equal(tv.room.members[0].ready, true)
  assert.equal(tv.room.members[0].head, 'crown')
  assert.equal(tv.room.members[0].build, undefined)
  assert.deepEqual(tv.room.banned, ['cat'])
  assert.deepEqual(tv.room.rules, { difficulty: 'hard', draft: false })
  assert.equal(live.handle(a, { type: 'nudge' }, now + 501), 'host')
  assert.equal(live.handle(b, { type: 'nudge' }, now + 5000), 'rate')
  send(live, b, { type: 'nudge' }, now + 5001)
  send(live, b, { type: 'kick', key: guest.key }, now + 5002)
  assert.equal(live.handle(guest, { type: 'resume', code, token: guest.token }, now + 5003), 'expired')
  assert.deepEqual(a.room.members[0].build, pick.build)
  assert.equal(b.room.members[0].build, undefined)
  assert.equal(state.seats.length, 3)
})

test('missing or mismatched sockets lose authority, preserve resume grace once and expire on time', () => {
  const host = rooms(), a = new Socket('a', alice), b = new Socket('b', bob), guest = new Socket('g')
  send(host, a, create)
  send(host, b, join)
  send(host, guest, join)
  send(host, a, ready)
  const invite = host.summary(code)!.members[0].invite
  host.disconnect(guest, now + 50)
  const wrong = new Socket('a', bob)
  const live = restore(save(host), now + 100, wrong, b)
  assert(!live.linked(wrong))
  assert.deepEqual(live.summary(code)!.members.map((m) => m.id), [bob])
  assert.equal(live.update(now + 100), now + 20_050)
  const saved = save(live)
  assert.equal(saved.host, b.key)
  assert.equal(saved.seats[0].ready, false)
  const wake = restore(saved, now + 20_050, b)
  assert.equal(wake.update(now + 20_050), now + 20_100)
  assert.equal(wake.handle(guest, { type: 'resume', code, token: guest.token }, now + 20_050), 'expired')
  const replacement = new Socket('new', alice)
  send(wake, replacement, { type: 'resume', code, token: a.token }, now + 20_099)
  assert.equal(replacement.key, a.key)
  assert.equal(replacement.token, a.token)
  assert.notEqual(wake.summary(code)!.members[0].invite, invite)
  assert(!JSON.stringify(b.packets).includes(a.token))
  const resumed = restore(save(wake), now + 20_101, replacement, b)
  assert.deepEqual(resumed.summary(code), wake.summary(code))
  assert.equal(resumed.update(now + 20_101), saved.expires)
  assert.equal(restore(saved, now + 20_100).summary(code)!.channel.players, 0)
  const absent = restore(saved, now + 20_100, b)
  assert.equal(absent.handle(replacement, { type: 'resume', code, token: a.token }, now + 20_100), 'expired')
  absent.disconnect(b, now + 20_101)
  assert.equal(restore(save(absent), now + 40_101).summary(code), undefined)
})

test('a superseded connection, a full room, a mode change and a cancelled draft retire invitations', () => {
  const host = rooms(), a = new Socket('a', alice), b = new Socket('b', alice), guest = new Socket('g')
  send(host, a, { ...create, mode: 'duel' })
  const invite = () => host.summary(code)!.members[0].invite
  const generations = [invite()]
  send(host, b, { type: 'resume', code, token: a.token })
  generations.push(invite())
  assert(!host.linked(a))
  send(host, guest, join)
  assert.equal(invite(), undefined)
  host.disconnect(guest, now, true)
  generations.push(invite())
  send(host, b, { type: 'battlefield', mode: 'classic' })
  generations.push(invite())
  send(host, b, { type: 'rules', rules: { difficulty: 'hard', draft: true } })
  send(host, b, { type: 'start' })
  assert.equal(invite(), undefined)
  assert(host.summary(code)?.active)
  unsafe(host)
  send(host, b, { type: 'rules', rules: { difficulty: 'hard', draft: false } })
  generations.push(invite())
  assert(generations.every(Boolean))
  assert.equal(new Set(generations).size, generations.length)
})

test('presence follows session changes, but a match keeps its original settlement owner', () => {
  const host = rooms(), a = new Socket('a', alice)
  send(host, a, create)
  const original = host.summary(code)!.members[0].invite
  a.accountId = undefined
  assert.deepEqual(host.summary(code)?.members, [])
  a.accountId = alice
  assert.notEqual(host.summary(code)!.members[0].invite, original)
  send(host, a, { type: 'start' })
  const replacement = new Socket('b', bob)
  send(host, replacement, { type: 'resume', code, token: a.token })
  assert.deepEqual(host.summary(code)?.members, [{ id: bob, key: a.key }])
  assert.deepEqual(host.summary(code)?.accounts, [alice])
  assert.equal(replacement.room.resultKey, undefined)
})

test('an untimed ARAM deal retains both decks, private dice, warmup and TV concealment', () => {
  const host = rooms(), a = new Socket('a', alice), b = new Socket('b', bob)
  send(host, a, { ...create, mode: 'aram' })
  send(host, b, join)
  send(host, b, ready)
  send(host, a, { type: 'start' })
  const original = a.room.members[0].hero
  send(host, a, { type: 'aram', current: original })
  send(host, b, ready)
  const rolled = a.room.members[0].hero
  const state = save(host)
  const live = restore(state, now + 60_000, a, b)
  assert.deepEqual(save(live), state)
  assert.equal(live.summary(code)?.active, false)
  assert(live.summary(code)?.members.every((m) => !m.invite))
  const tv = new Socket('tv')
  send(live, tv, { type: 'spectate', code }, now + 60_000)
  assert(tv.room.members.every((m) => m.concealed))
  assert.equal(tv.room.aram, undefined)
  send(live, a, { type: 'aram', current: rolled, hero: original }, now + 60_001)
  assert.equal(a.room.aram?.dice, 1)
  assert.deepEqual(a.room.aram?.bench, [rolled])
  assert(b.room.members[0].concealed)
  send(live, a, { type: 'start', warmup: true }, now + 60_002)
  assert.equal(live.update(now + 60_002), now + 95_052)
  assert.deepEqual(live.summary(code)?.accounts, [alice, bob])
  assert.equal(live.summary(code)?.matchId, a.room.resultKey)
  assert(live.summary(code)?.active)
  unsafe(live)
})

test('matched drafts stay active and private, with settlement owners retained across disconnect', () => {
  for (const mode of ['ranked', 'aram'] as const) {
    const host = rooms(), a = new Socket('a', alice)
    const matchId = '75af1452-c6c1-44ce-8f54-16669de8d3ce'
    assert.equal(host.launch({
      mode, matchId, tickets: [], difficulty: 'hard',
      players: [{
        mode, peer: a, pick, accountId: alice, team: 0, lane: 'mid', primary: 'mid', secondary: 'fill',
        mmr: 1000, stars: 0, allowBots: true,
      }],
    }, now), code)
    const info = host.summary(code)!
    assert(info.active)
    assert.equal(info.matchId, matchId)
    assert.equal(info.queue, mode)
    assert.deepEqual(info.members, [{ id: alice, key: a.key }])
    assert.deepEqual(host.directory(), [])
    assert.equal(host.handle(new Socket('tv'), { type: 'spectate', code }, now), 'not-found')
    host.disconnect(a, now + 1)
    assert.deepEqual(host.summary(code)?.members, [])
    assert.deepEqual(host.summary(code)?.accounts, [alice])
    unsafe(host)
    host.update(now + 60_000)
    assert.equal(host.summary(code)?.channel.phase, 'match')
    host.update(now + 60_050)
    assert.equal(host.summary(code)?.active, false)
    unsafe(host)
  }
})

test('rematch waits for both the delayed TV report and private pending frames before saving', () => {
  const host = rooms(), a = new Socket('a', alice), b = new Socket('b', bob), tv = new Socket('tv')
  send(host, a, create)
  send(host, b, join)
  send(host, b, ready)
  send(host, a, { type: 'start' })
  send(host, tv, { type: 'spectate', code, delay: 10 })
  host.disconnect(b, now + 1)
  assert.deepEqual(host.summary(code)?.accounts, [alice, bob])
  assert.deepEqual(host.summary(code)?.members, [{ id: alice, key: a.key }])
  host.update(now + 50)
  assert.deepEqual(host.summary(code)?.members, [])
  assert(host.summary(code)?.active)
  unsafe(host)
  send(host, a, { type: 'rematch' }, now + 51)
  send(host, b, { type: 'resume', code, token: b.token }, now + 52)
  assert.deepEqual(host.summary(code)?.members.map((m) => m.id), [alice])
  assert(host.summary(code)?.active)
  unsafe(host)
  host.update(now + 10_050)
  assert(host.summary(code)?.active)
  host.update(now + 15_050)
  assert.equal(host.summary(code)?.active, false)
  unsafe(host)
  send(host, b, { type: 'rematch' }, now + 15_051)
  assert.equal(save(host).round, 2)
})
