import { strict as assert } from 'node:assert'
import { test, type TestContext } from 'node:test'
import { Soundtrack, type MusicMode } from '../src/view/music.ts'

const flush = () => new Promise<void>((resolve) => setImmediate(resolve))
const rollcall = './audio/milky-rollcall.mp3'

function fixture(t: TestContext, choice: MusicMode = 'auto') {
  const urls: string[] = []
  const signals: AbortSignal[] = []
  const started: AudioContext[] = []
  const ctx = {
    state: 'running',
    currentTime: 0,
    starts: 0,
    createGain: () => ({ gain: { setTargetAtTime() {} }, connect() {}, disconnect() {} }),
    createBufferSource: () => ({
      connect() {},
      start() {
        ctx.starts++
      },
    }),
    async decodeAudioData() {
      return { duration: 30 }
    },
  }
  const context = ctx as unknown as AudioContext
  const player = new Soundtrack(choice, (device) => {
    assert.equal(ctx.starts, started.length + 1)
    started.push(device)
  })
  const fetch = t.mock.fn(async (): Promise<Response> => new Response('mp3'))
  t.mock.method(globalThis, 'fetch', (url: string, { signal }: RequestInit) => {
    urls.push(url)
    signals.push(signal!)
    return fetch()
  })
  return {
    player,
    ctx,
    context,
    started,
    urls,
    signals,
    fetch,
    sync: (level = 0.5) => player.sync(level, context),
  }
}

test('warm shares one pending core request across the first gesture and a suspended context', async (t) => {
  const { player, ctx, context, started, urls, fetch, sync } = fixture(t)
  let finish!: (response: Response) => void
  fetch.mock.mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve
      }),
  )
  player.warm()
  player.warm()
  assert.deepEqual(urls, [rollcall])
  assert.equal(player.current.playing, false)
  ctx.state = 'suspended'
  sync()
  ctx.state = 'running'
  sync()
  sync()
  assert.deepEqual(urls, [rollcall])
  assert.equal(started.length, 0)
  finish(new Response('mp3'))
  await flush()
  assert.equal(player.current.playing, true)
  assert.deepEqual(started, [context])
  assert.deepEqual(urls, [rollcall])
})

test('warm retains only the selected core bytes and leaves extras and battle alone', async (t) => {
  const { player, urls, started, sync } = fixture(t, 'milky-lofi')
  new Soundtrack('milky-swing').warm()
  const battle = new Soundtrack()
  battle.select(true)
  battle.warm()
  player.warm()
  await flush()
  assert.deepEqual(urls, ['./audio/milky-lofi.mp3'])
  assert.equal(started.length, 0)
  sync()
  await flush()
  assert.equal(urls.length, 1)
  assert.equal(started.length, 1)
})

for (const failure of ['offline', 'timeout']) {
  test('a warm fetch failure retries the same track on demand after ' + failure, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { player, urls, signals, fetch, sync } = fixture(t)
    fetch.mock.mockImplementationOnce(async () => {
      if (failure === 'offline') throw Error('offline')
      return new Promise<Response>(() => {})
    })
    player.warm()
    sync()
    if (failure === 'timeout') {
      t.mock.timers.tick(5001)
      assert(signals[0].aborted)
    }
    await flush()
    assert.deepEqual(urls, [rollcall, rollcall])
    assert(player.current.playing)
  })
}

test('switching during a warm fetch cancels the old request without a fallback or late start', async (t) => {
  const { player, urls, signals, started, fetch, sync } = fixture(t)
  fetch.mock.mockImplementationOnce(() => new Promise<Response>(() => {}))
  player.warm()
  sync()
  player.choose('milky-lofi')
  await flush()
  assert(signals[0].aborted)
  assert.deepEqual(urls, [rollcall, './audio/milky-lofi.mp3'])
  assert.equal(player.usingFallback, false)
  assert.equal(started.length, 1)
})

for (const result of ['decoded', 'rejected', 'InvalidStateError', 'AbortError']) {
  test(
    'interrupted decode (' + result + ') retries the pinned song on the next running sync',
    async (t) => {
      const { player, ctx, started, urls, sync } = fixture(t, 'milky-swing')
      const decode = ctx.decodeAudioData
      ctx.decodeAudioData = async () => {
        if (result === 'InvalidStateError' || result === 'AbortError') throw new DOMException('', result)
        ctx.state = 'interrupted'
        if (result === 'rejected') throw Error('device lost')
        return decode()
      }
      sync()
      await flush()
      assert.equal(started.length, 0)
      assert.equal(player.usingFallback, false)
      assert.equal(player.current.id, 'milky-swing')
      ctx.state = 'running'
      ctx.decodeAudioData = decode
      sync()
      await flush()
      assert.equal(started.length, 1)
      assert.equal(player.current.id, 'milky-swing')
      assert.equal(urls.length, result === 'decoded' ? 1 : 2)
    },
  )
}
