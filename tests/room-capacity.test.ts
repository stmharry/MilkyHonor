import assert from 'node:assert/strict'
import test from 'node:test'
import { Rooms, type Factory, type Peer } from '../server/rooms.ts'
import { decodeReply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'

const factory: Factory = (options) => new Game(options)
const pick = { team: 0, lane: 'mid', hero: 'frog', name: 'A', spell: 'flash' } as const
const create = { type: 'create', mode: 'duel', pick } as const
const ip = '192.0.2.13'
const other = '2001:db8::7'

class Client implements Peer {
  packets: (string | Uint8Array)[] = []
  constructor(readonly ip: string) {}
  send(data: string | Uint8Array) {
    this.packets.push(data)
  }
  close() {}
  buffered() {
    return 0
  }
}

test('LAN defaults allow one address to create all 64 rooms', () => {
  const rooms = new Rooms(factory)
  for (let i = 0; i < 64; i++) assert.equal(rooms.handle(new Client(ip), create, 0), undefined)
  assert.equal(rooms.handle(new Client(other), create, 0), 'full')
})

test('public limits count active rooms and release capacity on leave and lobby expiry', () => {
  const rooms = new Rooms(factory, undefined, { maxRooms: 12, maxPerIp: 3 })
  const host = new Client(ip)
  const retry = new Client(ip)
  assert.equal(rooms.handle(host, create, 0), undefined)
  for (let i = 0; i < 2; i++) assert.equal(rooms.handle(new Client(ip), create, 0), undefined)
  assert.equal(rooms.handle(retry, create, 0), 'rate')
  for (let i = 1; i <= 9; i++) {
    assert.equal(rooms.handle(new Client('198.51.100.' + i), create, 0), undefined)
  }
  assert.equal(rooms.handle(new Client(other), create, 0), 'full')
  assert.equal(rooms.handle(host, { type: 'leave' }, 1), undefined)
  assert.equal(rooms.handle(retry, create, 1), undefined)
  assert.equal(rooms.directory().length, 12)
  rooms.update(30 * 60_000 + 1)
  assert.equal(rooms.directory().length, 0)
  assert.equal(rooms.handle(retry, create, 30 * 60_000 + 2), undefined)
})

test('a disconnect reserves the creator slot across an address change until the seat expires', () => {
  const rooms = new Rooms(factory, undefined, { maxRooms: 2, maxPerIp: 1 })
  const host = new Client(ip)
  const replacement = new Client(other)
  assert.equal(rooms.handle(host, create, 0), undefined)
  const first = decodeReply(host.packets[0])
  assert(first.type === 'room' && first.token)
  rooms.disconnect(host, 1)
  assert.equal(rooms.handle(new Client(ip), create, 2), 'rate')
  assert.equal(rooms.handle(replacement, { type: 'resume', code: first.room.code, token: first.token }, 3), undefined)
  assert.equal(rooms.handle(new Client(ip), create, 4), 'rate')
  assert.equal(rooms.handle(new Client(other), create, 5), undefined)
  rooms.disconnect(replacement, 6)
  rooms.update(20_006)
  assert.equal(rooms.handle(new Client(ip), create, 20_007), undefined)
})

test('joins and TV work at capacity without exposing addresses or moving the creator slot', () => {
  const rooms = new Rooms(factory, undefined, { maxRooms: 2, maxPerIp: 1 })
  const host = new Client(ip)
  const guest = new Client(other)
  const tv = new Client(ip)
  const second = new Client(other)
  assert.equal(rooms.handle(host, create, 0), undefined)
  const [{ code }] = rooms.directory()
  assert.equal(rooms.handle(second, create, 0), undefined)
  assert.equal(rooms.handle(guest, { type: 'join', code, pick }, 1), undefined)
  assert.equal(rooms.handle(tv, { type: 'spectate', code }, 2), undefined)
  assert.equal(rooms.handle(host, { type: 'leave' }, 3), undefined)
  assert.equal(rooms.handle(second, { type: 'leave' }, 4), undefined)
  assert.equal(rooms.handle(guest, { type: 'start' }, 5), undefined)
  rooms.update(5)
  assert.equal(rooms.handle(new Client(ip), create, 6), 'rate')
  assert.equal(rooms.handle(new Client(other), create, 7), undefined)
  assert(tv.packets.some((data) => decodeReply(data).type === 'broadcast'))
  const data = [JSON.stringify(rooms.directory()), ...host.packets, ...guest.packets, ...tv.packets]
    .map((packet) => typeof packet === 'string' ? packet : JSON.stringify(decodeReply(packet)) + Buffer.from(packet).toString())
    .join('\n')
  for (const address of [ip, other]) assert(!data.includes(address))
})
