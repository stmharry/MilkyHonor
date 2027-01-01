import assert from 'node:assert/strict'
import test from 'node:test'
import { clipFilename, maxClipBytes } from '../../server/clip-storage.ts'
import { validFishMp3 } from '../../server/fish-mp3.ts'
import { opusKey, packTake, validTake } from '../../server/live-take.ts'
import { SpeechCache } from '../../server/speech-core.ts'
import { accountHost } from '../../src/account-types.ts'
import { serveAsset } from '../assets.ts'
import { R2ClipStore } from '../clips.ts'

const key = 'en|lead|fish:private-voice|calm|Private words /?token=secret'
const record = opusKey(key)
const mp3 = Buffer.alloc(288)
for (const start of [0, 144]) mp3.set([0xff, 0xf3, 0x64], start)
const packet = Buffer.alloc(90)
packet[0] = 0xf8
const opus = packTake(record, 312, [packet])
const validOpus = (bytes) => validTake(record, bytes)

function install(t, cache) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'caches')
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: { default: cache } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'caches', previous)
    else delete globalThis.caches
  })
  const pending = []
  return { pending, waitUntil: (write) => pending.push(write) }
}

function object(bytes) {
  return { size: bytes.length, body: new Response(bytes).body }
}

function response(bytes, length = bytes.length, status = 200) {
  return new Response(bytes, { status, headers: { 'Content-Length': String(length) } })
}

test('validated MP3 and Opus replay across stores without R2 or a public clip URL', async (t) => {
  const entries = new Map()
  const ctx = install(t, {
    async match(request) {
      return entries.get(request.url)?.clone()
    },
    async put(request, response) {
      entries.set(request.url, response)
    },
  })
  const get = t.mock.fn((path) => object(path.endsWith('.opus') ? opus : mp3))
  const head = t.mock.fn()
  for (const [id, bytes, valid, method] of [
    [key, mp3, validFishMp3, 'read'],
    [record, opus, validOpus, 'snapshot'],
  ]) {
    const first = new R2ClipStore({ get, head }, ctx)
    assert.deepEqual(await first[method](id, valid), bytes)
    await Promise.all(ctx.pending)
    const url = accountHost + '/.mh-cache/tts/' + clipFilename(id)
    assert.match(url, /\/\.mh-cache\/tts\/[a-f0-9]{64}\.(mp3|opus)$/)
    const hit = entries.get(url)
    assert.deepEqual(Object.fromEntries(hit.headers), {
      'cache-control': 'max-age=31536000, immutable',
      'content-length': String(bytes.length),
      'content-type': 'application/octet-stream',
    })
    for (const verb of ['GET', 'HEAD']) {
      assert.equal((await serveAsset(new Request(url, { method: verb }), { fetch: assert.fail })).status, 404)
    }
    const next = new R2ClipStore({ get, head }, ctx)
    assert.equal(await next.has(id), true)
    assert.deepEqual(await next[method](id, valid), bytes)
  }
  assert.equal(get.mock.callCount(), 2)
  assert.equal(head.mock.callCount(), 0)
  assert.equal(ctx.pending.length, 2)
  assert.equal(entries.size, 2)
})

test('invalid or unavailable cache hits fall through to R2 and repair only from validated clips', async (t) => {
  const cache = { put: t.mock.fn(async () => {}) }
  const ctx = install(t, cache)
  const get = t.mock.fn(() => object(mp3))
  const store = new R2ClipStore({ get }, ctx)
  const cancel = t.mock.fn()
  const overflow = new ReadableStream({
    start(controller) {
      controller.enqueue(mp3)
      controller.enqueue(new Uint8Array(1))
    },
    cancel,
  })
  const misses = [
    () => Promise.reject(Error('offline')),
    () => new Response(mp3),
    () => response(mp3, maxClipBytes + 1),
    () => response(mp3, mp3.length - 1),
    () => response(mp3, mp3.length + 1),
    () => response(overflow, mp3.length),
    () => response(mp3, mp3.length, 206),
    () => response(new ReadableStream({ start: (c) => c.error(Error('stream failed')) }), mp3.length),
    () => response(Buffer.alloc(mp3.length)),
  ]
  for (const match of misses) {
    cache.match = match
    assert.deepEqual(await store.read(key, validFishMp3), mp3)
  }
  assert.equal(cancel.mock.callCount(), 1)
  assert.equal(get.mock.callCount(), misses.length)
  assert.equal(cache.put.mock.callCount(), misses.length)
  cache.match = () => response(packTake(opusKey('another voice'), 312, [packet]))
  const head = t.mock.fn(() => null)
  const empty = new R2ClipStore({ head, get: () => object(Buffer.alloc(opus.length)) }, ctx)
  assert.equal(await empty.has(record), false)
  assert.equal(head.mock.callCount(), 1)
  assert.equal(await empty.snapshot(record, validOpus), undefined)
  assert.equal(cache.put.mock.callCount(), misses.length)
})

test('only a successful R2 write warms the cache and a pending put never holds up playback', async (t) => {
  const ready = Promise.withResolvers()
  const put = t.mock.fn(() => ready.promise)
  const ctx = install(t, { put })
  const failed = new R2ClipStore({ put: () => Promise.reject(Error('R2 offline')) }, ctx)
  await failed.write(key, mp3)
  assert.equal(put.mock.callCount(), 0)
  const bucket = { put: t.mock.fn(async () => ({})) }
  await new R2ClipStore(bucket, ctx).write(record, opus)
  assert.deepEqual(bucket.put.mock.calls[0].arguments, ['tts/' + clipFilename(record), opus])
  assert.equal(put.mock.callCount(), 1)
  const [request, hit] = put.mock.calls[0].arguments
  assert.equal(request.url, accountHost + '/.mh-cache/tts/' + clipFilename(record))
  assert.deepEqual([...request.headers], [])
  assert.deepEqual(Buffer.from(await hit.arrayBuffer()), opus)
  assert.equal(ctx.pending.length, 1)
  ready.reject(Error('cache full'))
  await Promise.all(ctx.pending)
})

test('cache failures do not repeat paid synthesis or mask a durable hit', async (t) => {
  const fail = () => {
    throw Error('unavailable')
  }
  const ctx = install(t, { match: fail, put: fail })
  const objects = new Map()
  const bucket = {
    get: (path) => (objects.has(path) ? object(objects.get(path)) : null),
    put: (path, bytes) => objects.set(path, bytes),
  }
  const fish = {
    ready: true,
    timeout: 1000,
    identity: () => 'fish:private-voice',
    request: t.mock.fn(async () => ({ voice: 'fish:label', bytes: mp3 })),
  }
  for (let i = 0; i < 2; i++) {
    const speech = new SpeechCache(assert.fail, { disk: new R2ClipStore(bucket, ctx), fish })
    assert.deepEqual((await speech.say({ lang: 'en', text: 'Same line' })).bytes, mp3)
  }
  assert.equal(fish.request.mock.callCount(), 1)
})
