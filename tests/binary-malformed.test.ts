import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Reader, Writer } from '../src/net/binary-io.ts'
import { decodeCommand, decodeReply, encodeCommand, encodeReply, VERSION } from '../src/net/protocol.ts'

const ping = { type: 'ping', nonce: 16384 } as const
const pong = { type: 'pong', nonce: 16384 } as const
const input = { type: 'input', seq: 128, input: { go: { x: -2.25, z: 3.75 } } } as const

function binary(packet: string | Uint8Array) {
  assert.ok(packet instanceof Uint8Array)
  return packet
}

test('binary controls consume exactly their view and reject incomplete or extended packets', () => {
  for (const [packet, decode, expected] of [
    [encodeCommand(input), decodeCommand, { ...input, v: VERSION }],
    [encodeCommand(ping), decodeCommand, { ...ping, v: VERSION }],
    [encodeReply(pong), decodeReply, pong],
  ] as const) {
    const bytes = binary(packet)
    const storage = new Uint8Array(bytes.length + 9).fill(255)
    storage.set(bytes, 5)
    const view = storage.subarray(5, 5 + bytes.length)
    assert.deepEqual(decode(view), expected)
    assert.deepEqual(decode(view.slice().buffer), expected)
    for (let end = 0; end < view.length; end++) {
      assert.throws(() => decode(view.subarray(0, end)), `prefix length ${end}`)
    }
    assert.throws(() => decode(storage.subarray(5, 6 + bytes.length)))
    const stale = view.slice()
    stale[1] = VERSION - 1
    assert.throws(() => decode(stale))
    const unknown = view.slice()
    unknown[0] = 255
    assert.throws(() => decode(unknown))
  }
})

test('gameplay requires binary packets in the correct direction', () => {
  for (const command of [ping, input]) {
    assert.throws(() => decodeReply(binary(encodeCommand(command))))
    assert.throws(() => decodeCommand(JSON.stringify({ ...command, v: VERSION })))
  }
  assert.throws(() => decodeCommand(binary(encodeReply(pong))))
  assert.throws(() => decodeReply(JSON.stringify(pong)))
  for (const type of ['frame', 'delta', 'broadcast', 'broadcast-delta']) {
    assert.throws(() => decodeReply(JSON.stringify({ type })))
  }
})

test('packet limits count bytes including otherwise legal JSON whitespace', () => {
  const loaded = { type: 'loaded', round: 1 } as const
  const alive = { type: 'alive' } as const
  const command = encodeCommand(loaded)
  const reply = encodeReply(alive)
  assert.equal(typeof command, 'string')
  assert.equal(typeof reply, 'string')
  assert.deepEqual(decodeCommand(command), { ...loaded, v: VERSION })
  assert.deepEqual(decodeReply(reply), alive)
  // A padded binary packet alone could fail solely because of trailing junk.
  assert.throws(() => decodeCommand(String(command).padEnd(4097)))
  assert.throws(() => decodeReply(String(reply).padEnd(1024 * 1024 + 1)))
  for (const [packet, limit, decode] of [
    [encodeCommand(ping), 4096, decodeCommand],
    [encodeReply(pong), 1024 * 1024, decodeReply],
  ] as const) {
    const oversized = new Uint8Array(limit + 1)
    oversized.set(binary(packet))
    assert.throws(() => decode(oversized))
  }
})

test('unsigned varints must terminate, be minimal and fit the requested range', () => {
  for (const bytes of [
    [0x80],
    [0x80, 0],
    [0x81, 0],
    Array(12).fill(0x80),
    [...Array(7).fill(0x80), 0x10], // 2^53
  ]) {
    assert.throws(() => new Reader(Uint8Array.from(bytes)).uint())
    assert.throws(() => decodeCommand(Uint8Array.of(2, VERSION, ...bytes)))
    assert.throws(() => decodeReply(Uint8Array.of(3, VERSION, ...bytes)))
  }
  assert.throws(() => new Reader(Uint8Array.of(128, 1)).uint(127))
  for (const n of [-1, 1.5, NaN, Infinity, 2 ** 53]) assert.throws(() => new Writer().uint(n))
  const writer = new Writer(1)
  for (const n of [0, 127, 128, Number.MAX_SAFE_INTEGER]) writer.uint(n)
  const reader = new Reader(writer.finish())
  for (const n of [0, 127, 128, Number.MAX_SAFE_INTEGER]) assert.equal(reader.uint(), n)
  reader.done()
})

test('invalid enum indices, booleans and coordinates fail at the codec boundary', () => {
  const table = ['left', 'right'] as const
  assert.throws(() => new Writer().enum(table, 'up'))
  for (const index of [2, 255]) {
    assert.throws(() => new Reader(Uint8Array.of(index)).enum(table))
    assert.throws(() => new Reader(Uint8Array.of(index)).bool())
  }
  for (const n of [NaN, Infinity, -Infinity, -256.01, 256.01]) {
    assert.throws(() => new Writer().coord(n))
    assert.throws(() => encodeCommand({ ...input, input: { go: { x: 0, z: n } } }))
  }
  for (const raw of [-25601, 25601]) {
    assert.throws(() => new Reader(Uint8Array.of(raw & 255, (raw >>> 8) & 255)).coord())
  }
  const writer = new Writer()
  writer.point({ x: -256, z: 256 })
  writer.enum(table, 'right')
  const reader = new Reader(writer.finish())
  assert.deepEqual(reader.point(), { x: -256, z: 256 })
  assert.throws(() => reader.done())
  assert.equal(reader.enum(table), 'right')
  reader.done()
})

test('names require complete, valid UTF-8 within 96 encoded bytes', () => {
  const name = 'é'.repeat(48)
  const writer = new Writer()
  writer.name(name)
  const bytes = writer.finish()
  assert.equal(new Reader(bytes).name(), name)
  assert.throws(() => new Writer().name(name + 'a'))
  assert.throws(() => new Reader(bytes.subarray(0, -1)).name())
  const malformed = bytes.slice()
  malformed[malformed.length - 1] = 0xff
  assert.throws(() => new Reader(malformed).name())
  assert.throws(() => new Reader(Uint8Array.of(97, ...new Uint8Array(97).fill(65))).name())
})

test('seeded packet mutations cannot shift an input payload or cross the command/reply boundary', () => {
  // Construct only provably invalid mutations. A random bit flip in a
  // coordinate or sequence can also represent a different, legitimate order.
  let seed = 0x18b17
  const random = (max: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed / 4294967296) * max)
  }
  for (let i = 0; i < 512; i++) {
    const seq = 1 + random(0x7fffffff)
    const angle = (random(3600) * Math.PI) / 1800
    const packet = encodeCommand({
      type: 'input',
      seq,
      input: {
        move: { x: Math.cos(angle), z: Math.sin(angle) },
        action: { type: 'attack', target: random(1000), aim: { x: random(512) - 256, z: random(512) - 256 } },
      },
    })
    const end = packet.findIndex((b, offset) => offset >= 2 && b < 128)
    const stretched = new Uint8Array(packet.length + 1)
    stretched.set(packet.subarray(0, end + 1))
    stretched[end] |= 128
    stretched.set(packet.subarray(end + 1), end + 2)
    assert.throws(() => decodeCommand(stretched), /varint/)
    assert.throws(() => decodeCommand(packet.subarray(0, random(packet.length))))
    const wrong = packet.slice()
    wrong[1] ^= 1 + random(255)
    assert.throws(() => decodeCommand(wrong))
    const extra = new Uint8Array(packet.length + 1 + random(12)).fill(random(256))
    extra.set(packet)
    assert.throws(() => decodeCommand(extra))
    assert.throws(() => decodeReply(packet))
    const valid = decodeCommand(packet)
    assert(valid.type === 'input' && valid.seq === seq)
  }
})
