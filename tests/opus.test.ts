import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDecoder, getPacketInfo } from 'libopus-wasm'
import { createOpus } from '../server/opus.ts'
import {
  MAX_PACKETS,
  PACKET_BYTES,
  SAMPLES_PER_PACKET,
  validOpusPacket,
} from '../src/broadcast/live-packet.ts'

test('arbitrary PCM splits stream identical packets and preserve the last samples after pre-skip', async (t) => {
  const samples = 3 * 480
  const pcm = Buffer.alloc(samples * 2)
  for (let i = 0; i < samples; i++) pcm.writeInt16LE(Math.round(12000 * Math.sin((i * Math.PI) / 24)), 2 * i)
  const packets: Buffer[] = []
  const stream = await createOpus((packet) => packets.push(packet))
  t.after(stream.dispose)
  assert.equal(stream.preSkip, 312)
  stream.write(pcm.subarray(0, 1))
  stream.write(new Uint8Array())
  stream.write(pcm.subarray(1, 959))
  assert.equal(packets.length, 0)
  stream.write(pcm.subarray(959, 961))
  assert.equal(packets.length, 1)
  stream.write(pcm.subarray(961))
  assert.equal(packets.length, 3)
  stream.finish()
  assert.equal(packets.length, 4)

  const whole: Buffer[] = []
  const reference = await createOpus((packet) => whole.push(packet))
  reference.write(pcm)
  reference.finish()
  assert.deepEqual(packets, whole)

  const decoder = await createDecoder({ sampleRate: 48_000, channels: 1 })
  t.after(() => decoder.free())
  const decoded = new Int16Array(packets.length * SAMPLES_PER_PACKET)
  for (const [index, packet] of packets.entries()) {
    assert.ok(Buffer.isBuffer(packet) && validOpusPacket(packet))
    assert.equal(packet.length, 90)
    const info = await getPacketInfo(packet)
    assert.equal(info.channels, 1)
    assert.equal(info.durationMs, 20)
    const frame = decoder.decode(packet)
    assert.equal(frame.length, 960)
    decoded.set(frame, index * SAMPLES_PER_PACKET)
  }
  // The last 144 source samples are entirely in the flush packet. Allow
  // some loss, but check their phase and level at the advertised offset.
  let error = 0
  for (let i = samples - 144; i < samples; i++) {
    error += Math.abs(decoded[stream.preSkip + 2 * i] - pcm.readInt16LE(2 * i))
  }
  assert.ok(error / 144 < 3000)
})

test('flush rounds up only after accounting for lookahead, including a one-sample clip', async () => {
  for (const [samples, expected] of [
    [1, 1],
    [324, 1],
    [325, 2],
    [804, 2],
    [805, 3],
  ]) {
    let count = 0
    const stream = await createOpus(() => count++)
    stream.write(new Uint8Array(samples * 2))
    stream.finish()
    assert.equal(count, expected)
  }
})

test('empty, truncated and oversized PCM close the stream without flushing a bad tail', async () => {
  for (const bytes of [0, 1, 959, 961]) {
    let count = 0
    const stream = await createOpus(() => count++)
    stream.write(new Uint8Array(bytes))
    assert.throws(stream.finish, /Empty or truncated/)
    assert.equal(count, Math.floor(bytes / 960))
    assert.throws(() => stream.write(new Uint8Array(2)), /closed/)
  }
  assert.equal(MAX_PACKETS, 3750)
  const stream = await createOpus(() => assert.fail('over-limit chunk reached the encoder'))
  const maxSamples = (MAX_PACKETS * 960 - stream.preSkip) / 2
  stream.write(new Uint8Array(2))
  assert.throws(() => stream.write(new Uint8Array(maxSamples * 2)), /limit/)
  assert.throws(stream.finish, /closed/)
})

test('cancellation and output errors release the encoder during both write and finish', async () => {
  const cancelled = await createOpus(() => assert.fail('cancelled'))
  cancelled.write(new Uint8Array(80))
  cancelled.dispose()
  cancelled.dispose()
  assert.throws(cancelled.finish, /closed/)
  for (const bytes of [2, 960]) {
    const stream = await createOpus(() => {
      throw Error('disconnected')
    })
    assert.throws(() => {
      stream.write(new Uint8Array(bytes))
      stream.finish()
    }, /disconnected/)
    assert.throws(() => stream.write(new Uint8Array(2)), /closed/)
    stream.dispose()
  }
})

test('packet validation checks mono duration, frame counts, sizes and padding inside the fixed envelope', () => {
  function check(expected: boolean, ...header: number[]) {
    const packet = new Uint8Array(PACKET_BYTES)
    packet.set(header)
    assert.equal(validOpusPacket(packet), expected, Buffer.from(header).toString('hex'))
  }
  assert.equal(validOpusPacket(new Uint8Array(89).fill(0x68)), false)
  assert.equal(validOpusPacket(new Uint8Array(91).fill(0x68)), false)
  for (const toc of [0x08, 0x68, 0xf8]) check(true, toc) // SILK, hybrid, CELT
  for (const toc of [0x6c, 0x60, 0x10]) check(false, toc) // stereo, 10 ms, 40 ms
  check(false, 0x61) // Two equal frames cannot share 89 bytes.
  check(true, 0x62, 44)
  for (const size of [0, 88, 252]) check(false, 0x62, size)
  check(false, 0x6b, 0)
  check(false, 0x6b, 2)
  check(true, 0x6b, 0x41, 8)
  check(false, 0x6b, 0x41, 87) // Padding consumes all frame data.
  check(false, 0x6b, 0x41, 255)
  check(true, 0x83, 8) // Eight equal 2.5 ms frames.
  check(false, 0x83, 0x48, 0) // Padding header leaves an uneven split.
  check(true, 0x8b, 0x84, 20, 20, 20)
  check(false, 0x8b, 0x84, 20, 20, 45) // No space for the fourth frame.
  check(false, 0x8b, 0xc4, 24, 20, 20, 20) // Same after accounting for padding.
})
