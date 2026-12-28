import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import test from 'node:test'
import { maxSpeechBytes, readSpeechBody } from '../server/speech-body.ts'

function released(body: PassThrough) {
  for (const event of ['end', 'error', 'data', 'close']) assert.equal(body.listenerCount(event), 0, event)
}

test('a UTF-8 speech document can split a character at the exact size limit', async () => {
  const body = new PassThrough()
  const text = ' '.repeat(maxSpeechBytes - 4) + '🐸'
  const bytes = Buffer.from(text)
  const result = readSpeechBody(body)
  body.write(bytes.subarray(0, -1))
  body.end(bytes.subarray(-1))
  assert.equal(await result, text)
  released(body)
})

test('a fragmented upload has a single total deadline and releases its listeners', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const body = new PassThrough()
  const result = readSpeechBody(body, 100)
  t.mock.timers.tick(85)
  body.write('opening')
  t.mock.timers.tick(15)
  assert.equal(await result, 408)
  released(body)
  body.end()
})

test('body reader rejects over-limit, truncated UTF-8 and interrupted streams once', async () => {
  for (const reason of ['size', 'utf8', 'closed', 'error']) {
    const body = new PassThrough()
    const result = readSpeechBody(body)
    if (reason === 'size') body.end(Buffer.alloc(maxSpeechBytes + 1))
    if (reason === 'utf8') body.end(Buffer.from([0xf0, 0x9f]))
    if (reason === 'closed') body.destroy()
    if (reason === 'error') body.destroy(Error('Disconnected'))
    assert.equal(await result, reason === 'size' ? 413 : 400)
    released(body)
  }
})
