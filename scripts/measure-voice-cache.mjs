// Measure the host-side lookup path in isolation. This exercises the MP3
// frame checks and disk bookkeeping, with no sockets, providers or speakers.
import assert from 'node:assert/strict'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SpeechCache } from '../server/tts.ts'
import { ClipStore } from '../server/clip-store.ts'

const dir = await mkdtemp(join(await realpath(tmpdir()), 'milky-voice-timing-'))
const bytes = Buffer.alloc(144 * 128)
// MPEG-2 Layer III mono frame headers with empty, synthetic payloads.
for (let i = 0; i < bytes.length; i += 144) bytes.set([0xff, 0xf3, 0x64, 0xc4], i)
let calls = 0
const engine = async () => {
  calls++
  return bytes
}
const newHost = () => new SpeechCache(engine, 3500, 240, 24 * 1024 * 1024, undefined, dir)
const line = { lang: 'tw', text: '小飛的奶蛙，嘎嘎墜辣蝦！', mood: 'tense' }
const host = newHost()
try {
  await host.say(line)
  for (const type of ['disk', 'memory']) {
    const samples = []
    for (let i = 0; i < 100; i++) {
      const current = type === 'disk' ? newHost() : host
      const start = performance.now()
      const clip = await current.say(line)
      samples.push(performance.now() - start)
      assert.deepEqual(clip.bytes, bytes)
    }
    samples.sort((a, b) => a - b)
    console.log(
      type,
      '100 lookups, 18 KiB fixture. Median and p95 in ms',
      samples[49].toFixed(3),
      samples[94].toFixed(3),
      'additional upstream calls',
      calls - 1,
    )
  }
  assert.equal(calls, 1)
} finally {
  // Queue behind outstanding memory-hit touches before removing the fixture.
  await new ClipStore(dir).read('drain', () => false)
  await rm(dir, { recursive: true, force: true })
}
