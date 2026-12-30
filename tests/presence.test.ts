import { decodeReply } from '../src/net/protocol.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { Online } from '../server/online.ts'
import { Rooms, type Peer } from '../server/rooms.ts'
import { initialRanked } from '../server/season.ts'
import { Game } from '../src/sim/game.ts'
import type { Mode, PickConfig } from '../src/sim/types.ts'

const alice = 'a'.repeat(24)
const bob = 'b'.repeat(24)
const eve = 'e'.repeat(24)
const mutual = new Set([alice])
const name = (id: string) => (id === alice ? 'Frog' : undefined)
const pick: PickConfig = { hero: 'frog', lane: 'mid', team: 0, spell: 'flash', name: 'Untrusted' }
const party = {
  type: 'queue:party',
  mode: 'aram',
  primary: 'mid',
  secondary: 'fill',
  allowBots: true,
  pick,
} as const

class Player implements Peer {
  code = ''
  matchId = ''
  constructor(public accountId?: string) {}
  send(data: string | Uint8Array) {
    const packet = decodeReply(data)
    if (packet.type === 'room') this.code = packet.room.code
    if (packet.type === 'queue:party') this.code = packet.code
    if (packet.type === 'queue:found') this.matchId = packet.matchId
  }
  buffered() {
    return 0
  }
  close() {}
}

function setup() {
  let now = 1_800_000_000_000
  const rooms = new Rooms((options) => new Game(options))
  const online = new Online(
    rooms,
    undefined,
    () => {},
    () => now,
  )
  const { presence, queue } = online
  function connect(id?: string) {
    const peer = new Player(id)
    presence.connect(peer)
    return peer
  }
  function create(peer: Player, mode: Mode = 'classic') {
    assert.equal(rooms.handle(peer, { type: 'create', mode, pick }, 0), undefined)
    return peer.code
  }
  function send(code: string, kind: 'room' | 'party' = 'room') {
    presence.pulse(bob)
    assert.equal(presence.invite(alice, bob, kind, code), undefined)
    const entries = presence.inbox(bob, mutual, name)
    assert.equal(entries.length, 1)
    return entries[0]
  }
  return {
    rooms,
    presence,
    queue,
    connect,
    create,
    send,
    advance(ms: number) {
      now += ms
    },
  }
}

test('leases refresh for 25 seconds and live socket credentials are checked even after connection', () => {
  const { presence, connect, create, advance } = setup()
  const peer = connect()
  const code = create(peer)
  assert.equal(presence.status(alice), 'offline')
  assert.equal(presence.destination(alice), null)
  peer.accountId = alice
  assert.equal(presence.status(alice), 'lobby')
  assert.deepEqual(presence.destination(alice), { kind: 'room', mode: 'classic', code })
  presence.pulse(alice)
  presence.forget(alice)
  assert.equal(presence.status(alice), 'lobby')
  peer.accountId = undefined
  assert.equal(presence.status(alice), 'offline')
  assert.equal(presence.destination(alice), null)
  presence.pulse(alice)
  advance(24_999)
  assert.equal(presence.status(alice), 'online')
  presence.pulse(alice)
  advance(25_000)
  assert.equal(presence.status(alice), 'offline')
  presence.pulse(alice)
  presence.forget(alice)
  assert.equal(presence.status(alice), 'offline')
})

test('match, search, lobby and connected tabs take precedence in that order', () => {
  const { rooms, presence, queue, connect, create } = setup()
  const home = connect(alice),
    lobby = connect(alice),
    search = connect(alice),
    game = connect(alice)
  create(lobby)
  queue.handle(search, { ...party, type: 'queue:join' }, 0)
  assert.equal(presence.status(alice), 'queue')
  create(game, 'duel')
  assert.equal(rooms.handle(game, { type: 'start' }, 0), undefined)
  assert.equal(presence.status(alice), 'match')
  presence.disconnect(game)
  assert.equal(presence.status(alice), 'queue')
  queue.handle(search, { type: 'queue:cancel' }, 1)
  assert.equal(presence.status(alice), 'lobby')
  assert.equal(rooms.handle(lobby, { type: 'leave' }, 1), undefined)
  assert.equal(presence.status(alice), 'online')
  for (const p of [search, lobby, home]) presence.disconnect(p)
  assert.equal(presence.status(alice), 'offline')
})

test('invites require a live destination and expose only the current handle to the mutual recipient', () => {
  const { presence, connect, create, send } = setup()
  const code = create(connect(alice))
  assert.equal(presence.invite(alice, bob, 'room', code), 'offline')
  assert.equal(presence.invite(eve, bob, 'room', code), 'no_room')
  assert.equal(presence.invite(alice, bob, 'party', code), 'no_room')
  assert.equal(presence.invite(alice, bob, 'room', 'invalid'), 'no_room')
  const invite = send(code)
  assert.deepEqual(invite, {
    kind: 'room',
    mode: 'classic',
    code,
    id: invite.id,
    name: 'Frog',
    expires: 1_800_000_060_000,
  })
  assert.match(invite.id, /^[0-9a-f-]{36}$/)
  assert.equal(presence.invite(alice, bob, 'room', code), 'already_sent')
  presence.dismiss(eve, invite.id)
  assert.equal(presence.resolve(eve, invite.id, mutual, name), undefined)
  assert.deepEqual(
    presence.resolve(bob, invite.id, mutual, () => 'New'),
    { ...invite, name: 'New' },
  )
  assert.equal(presence.resolve(bob, invite.id, mutual, name), undefined)
  assert.equal(presence.resolve(bob, send(code).id, new Set(), name), undefined)
  send(code)
  assert.deepEqual(
    presence.inbox(bob, mutual, () => undefined),
    [],
  )
  presence.dismiss(bob, send(code).id)
  assert.deepEqual(presence.inbox(bob, mutual, name), [])
  send(code)
  presence.remove(bob, alice)
  assert.deepEqual(presence.inbox(bob, mutual, name), [])
  create(connect(bob))
  assert.equal(presence.invite(alice, bob, 'room', code), 'busy')
})

test('timeout, full rooms, mode changes and leaving the same code permanently invalidate Join', () => {
  const { rooms, presence, connect, create, send, advance } = setup()
  const peer = connect(alice),
    guest = connect()
  const code = create(peer, 'duel')
  const expired = send(code)
  advance(60_000)
  assert.equal(presence.resolve(bob, expired.id, mutual, name), undefined)
  const full = send(code)
  assert.equal(rooms.handle(guest, { type: 'join', code, pick }, 1), undefined)
  assert.equal(presence.destination(alice), null)
  rooms.disconnect(guest, 2, true)
  assert.equal(presence.resolve(bob, full.id, mutual, name), undefined)
  const changed = send(code)
  assert.equal(rooms.handle(peer, { type: 'battlefield', mode: 'classic' }, 3), undefined)
  assert.equal(presence.resolve(bob, changed.id, mutual, name), undefined)
  const left = send(code)
  assert.equal(rooms.handle(guest, { type: 'join', code, pick }, 4), undefined)
  rooms.disconnect(peer, 5, true)
  assert.equal(rooms.handle(peer, { type: 'join', code, pick }, 6), undefined)
  assert.equal(presence.resolve(bob, left.id, mutual, name), undefined)
  const revoked = send(code)
  peer.accountId = undefined
  assert.equal(presence.resolve(bob, revoked.id, mutual, name), undefined)
})

test('a cancelled draft or an ARAM deal retires outstanding invites', () => {
  for (const mode of ['classic', 'aram'] as const) {
    const { rooms, presence, connect, create, send } = setup()
    const host = connect(alice)
    const code = create(host, mode)
    const invite = send(code)
    if (mode === 'classic') {
      const rules = { difficulty: 'normal', draft: true } as const
      assert.equal(rooms.handle(host, { type: 'rules', rules }, 1), undefined)
    }
    assert.equal(rooms.handle(host, { type: 'start' }, 2), undefined)
    assert.equal(presence.destination(alice), null)
    if (mode === 'classic') {
      const rules = { difficulty: 'normal', draft: false } as const
      assert.equal(rooms.handle(host, { type: 'rules', rules }, 3), undefined)
      assert.equal(presence.destination(alice)?.code, code)
    }
    assert.equal(presence.resolve(bob, invite.id, mutual, name), undefined)
  }
})

test('party membership, capacity, search, ready checks and matched drafts follow queue transitions', () => {
  const { presence, queue, connect, send } = setup()
  const peer = connect(alice)
  queue.handle(peer, party, 0)
  const code = peer.code
  assert.equal(presence.status(alice), 'lobby')
  assert.deepEqual(presence.destination(alice), { kind: 'party', mode: 'aram', code })
  const full = send(code, 'party')
  const guests = Array.from({ length: 4 }, () => connect())
  for (const guest of guests) queue.handle(guest, { ...party, code }, 1)
  assert.equal(presence.destination(alice), null)
  queue.disconnect(guests[0], 2)
  assert.equal(presence.resolve(bob, full.id, mutual, name), undefined)
  const left = send(code, 'party')
  queue.handle(peer, { type: 'queue:cancel' }, 3)
  queue.handle(peer, { ...party, code }, 4)
  assert.equal(presence.resolve(bob, left.id, mutual, name), undefined)
  const former = send(code, 'party')
  queue.handle(peer, { type: 'queue:cancel' }, 5)
  queue.handle(peer, { ...party, mode: 'ranked' }, 6, initialRanked())
  assert.equal(presence.destination(alice)?.mode, 'ranked')
  assert.equal(presence.resolve(bob, former.id, mutual, name), undefined)
  const searching = send(peer.code, 'party')
  queue.handle(peer, { type: 'queue:start' }, 7)
  assert.equal(presence.status(alice), 'queue')
  assert.equal(presence.destination(alice), null)
  assert.equal(presence.resolve(bob, searching.id, mutual, name), undefined)
  queue.update(15_007)
  assert.ok(peer.matchId)
  assert.equal(presence.status(alice), 'queue')
  queue.handle(peer, { type: 'queue:ready', matchId: peer.matchId, accept: true }, 15_008)
  assert.equal(presence.status(alice), 'lobby')
  assert.equal(presence.destination(alice), null)
})
