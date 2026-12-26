import test from 'node:test'
import assert from 'node:assert/strict'
import { validFishMp3 } from '../server/fish-mp3.ts'

// Use fixed expected lengths independent of the validator's bitrate tables.
function frame(length: number, header: number, format: number) {
  const bytes = Buffer.alloc(length)
  bytes.set([0xff, header, format, 0xc4])
  return bytes
}

const speech = frame(417, 0xfb, 0x90) // MPEG-1, 128 kbps, 44.1 kHz
const lowRate = frame(144, 0xf3, 0x64) // MPEG-2, 48 kbps, 24 kHz
const clip = Buffer.concat([speech, speech])

test('Fish accepts Layer III with varying bitrates, padding and CRC protection', () => {
  assert(validFishMp3(Buffer.concat([speech, frame(418, 0xfb, 0x92), frame(626, 0xfa, 0xb0)])))
  assert(validFishMp3(Buffer.concat([lowRate, frame(193, 0xf2, 0x86), frame(240, 0xf3, 0x94)])))
  for (const bytes of [
    frame(384, 0xfb, 0x94), // 48 kHz
    frame(576, 0xfb, 0x98), // 32 kHz
    frame(208, 0xf3, 0x80), // 22.05 kHz
    frame(288, 0xf3, 0x88), // 16 kHz
  ]) {
    assert(validFishMp3(Buffer.concat([bytes, bytes])))
  }
})

test('Fish enforces inclusive response size bounds even for complete streams', () => {
  const short = frame(96, 0xf3, 0x44)
  assert(!validFishMp3(Buffer.concat([short, lowRate])))
  assert(validFishMp3(Buffer.concat([lowRate, lowRate])))
  const tag = Buffer.alloc(128)
  tag.set([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 118])
  const prefix = Buffer.concat([tag, ...Array(3639).fill(lowRate)])
  assert.equal(prefix.length + lowRate.length, 524288)
  assert(validFishMp3(Buffer.concat([prefix, lowRate])))
  assert(!validFishMp3(Buffer.concat([prefix, frame(145, 0xf3, 0x66)])))
})

test('Fish skips one syncsafe ID3v2 tag and checks the optional v2.4 footer', () => {
  const body = Buffer.alloc(130)
  for (const version of [2, 3, 4]) {
    const header = Buffer.from([0x49, 0x44, 0x33, version, 0, 0, 0, 0, 1, 2])
    assert(validFishMp3(Buffer.concat([header, body, clip])))
    for (let i = 6; i < 10; i++) {
      const bad = Buffer.from(header)
      bad[i] |= 0x80
      assert(!validFishMp3(Buffer.concat([bad, body, clip])))
    }
  }
  const header = Buffer.from([0x49, 0x44, 0x33, 4, 0, 0x10, 0, 0, 1, 2])
  const footer = Buffer.concat([Buffer.from('3DI'), header.subarray(3)])
  assert(validFishMp3(Buffer.concat([header, body, footer, clip])))
  assert(!validFishMp3(Buffer.concat([header, body, clip])))
  footer[9]++
  assert(!validFishMp3(Buffer.concat([header, body, footer, clip])))
})

test('Fish rejects invalid tag versions, reserved flags, wrong lengths and metadata alone', () => {
  for (const fields of [
    [5, 0, 0, 0, 0, 0, 0],
    [4, 255, 0, 0, 0, 0, 0],
    [3, 0, 0x10, 0, 0, 0, 0],
    [4, 0, 0, 0, 0, 0, 1],
    [4, 0, 0, 127, 127, 127, 127],
    [4, 0, 0, 0, 0, 6, 66], // Entire 834-byte clip claimed as metadata.
  ]) {
    assert(!validFishMp3(Buffer.concat([Buffer.from('ID3'), Buffer.from(fields), clip])))
  }
})

test('Fish rejects invalid sync, version, layer, bitrate, frequency and emphasis inside a stream', () => {
  for (const [index, value] of [
    [0, 0xfe],
    [1, 0xeb], // Reserved version
    [1, 0xe3], // MPEG-2.5
    [1, 0xf9], // Reserved layer
    [1, 0xfd], // Layer II
    [1, 0xff], // Layer I
    [2, 0x00], // Free bitrate
    [2, 0xf0],
    [2, 0x9c],
    [3, 0xc6],
  ]) {
    const bad = Buffer.from(speech)
    bad[index] = value
    assert(!validFishMp3(Buffer.concat([clip, bad, speech])))
  }
})

test('Fish rejects non-audio, truncation, extra bytes, shifted boundaries and rate changes', () => {
  for (const invalid of [
    Buffer.alloc(512),
    Buffer.from('<html>upstream failure</html>'.repeat(20)),
    speech,
    clip.subarray(0, -1),
    Buffer.concat([clip, speech.subarray(0, 3)]),
    Buffer.concat([clip, Buffer.alloc(1)]),
    Buffer.concat([Buffer.alloc(1), clip]),
    Buffer.concat([speech, Buffer.alloc(1), speech]),
    Buffer.concat([clip, frame(384, 0xfb, 0x94)]),
    Buffer.concat([clip, lowRate]),
  ]) {
    assert(!validFishMp3(invalid))
  }
})
