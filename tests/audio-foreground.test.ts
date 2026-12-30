import { strict as assert } from 'node:assert'
import { test, type TestContext } from 'node:test'
import { prefs } from '../src/prefs.ts'
import { Sound } from '../src/view/audio.ts'

const flush = () => new Promise<void>((resolve) => setImmediate(resolve))

function lifecycle(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.mock.method(performance, 'now', () => 0)
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.includes('sprite') ? new Response(null, { status: 503 }) : new Response('mp3'),
  )
  const window = new EventTarget()
  const document = Object.assign(new EventTarget(), { hidden: false })
  const session = { type: 'ambient' }
  const contexts: Device[] = []
  class Device extends EventTarget {
    state = 'suspended'
    currentTime = 1
    resumes: string[] = []
    policy: 'allow' | 'deny' | 'pending' = 'allow'
    songs = new Set<object>()
    offsets: number[] = []
    constructor() {
      super()
      contexts.push(this)
    }
    async resume() {
      this.resumes.push(session.type)
      if (this.policy === 'pending') return new Promise<void>(() => {})
      if (this.policy === 'deny') throw new DOMException('A gesture is required', 'NotAllowedError')
      // WebKit can complete this promise without dispatching statechange.
      await Promise.resolve()
      this.state = 'running'
    }
    async suspend() {
      this.state = 'suspended'
      this.dispatchEvent(new Event('statechange'))
    }
    async close() {
      this.state = 'closed'
    }
    createGain() {
      return { gain: { value: 0, setTargetAtTime() {} }, connect() {}, disconnect() {} }
    }
    createBuffer() {
      return { duration: 0 }
    }
    async decodeAudioData() {
      return { duration: 40 }
    }
    createBufferSource() {
      const source = {
        context: this,
        loop: false,
        connect() {},
        disconnect() {},
        start: (_time: number, offset: number) => {
          if (!source.loop) return
          this.songs.add(source)
          this.offsets.push(offset)
        },
        stop: () => this.songs.delete(source),
      }
      return source
    }
  }
  for (const [key, value] of Object.entries({
    window, document, navigator: { audioSession: session }, AudioContext: Device,
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  const saved = { ...prefs }
  Object.assign(prefs, { muted: false, musicMode: 'milky-rollcall', music: 0.5, effects: 0.5 })
  const sound = new Sound()
  t.after(() => {
    sound.effects.dispose()
    Object.assign(prefs, saved)
  })
  const send = (event: string) => window.dispatchEvent(new Event(event))
  const visible = (show: boolean) => {
    document.hidden = !show
    document.dispatchEvent(new Event('visibilitychange'))
  }
  const play = async () => {
    send('touchend')
    await flush()
    const context = contexts[0]
    assert(sound.music.current.playing)
    context.currentTime += 5
    t.mock.timers.tick(300)
    return context
  }
  return { contexts, session, sound, send, visible, play }
}

for (const event of ['visibilitychange', 'pageshow']) {
  test(event + ' can supersede a pending focus resume without a new gesture', async (t) => {
    const { sound, send, visible, play, contexts } = lifecycle(t)
    const ctx = await play()
    send('pagehide')
    if (event === 'pageshow') ctx.state = 'interrupted'
    ctx.policy = 'pending'
    send('focus')
    send('focus')
    assert.equal(ctx.resumes.length, 2)
    ctx.policy = 'allow'
    if (event === 'pageshow') send('pageshow')
    else visible(true)
    await flush()
    assert.equal(sound.waitingForGesture, false)
    assert.deepEqual(ctx.resumes, ['playback', 'playback', 'playback'])
    send('pageshow')
    visible(true)
    assert.equal(contexts.length, 1)
    assert.equal(ctx.songs.size, 1)
    assert.deepEqual(ctx.offsets, [0, 5])
  })
}

test('a late suspend after a quick hide and return restores the same song', async (t) => {
  const { sound, visible, play } = lifecycle(t)
  const ctx = await play()
  const suspend = ctx.suspend.bind(ctx)
  ctx.suspend = async () => {
    await Promise.resolve()
    await suspend()
  }
  visible(false)
  visible(true)
  await flush()
  assert(sound.music.current.playing)
  assert.equal(ctx.songs.size, 1)
  assert.equal(ctx.offsets.at(-1), 5)
})

for (const gesture of ['touchend', 'click']) {
  test(gesture + ' retries a denied return and a pending pointerdown', async (t) => {
    const { sound, send, visible, play, contexts } = lifecycle(t)
    const ctx = await play()
    visible(false)
    ctx.policy = 'deny'
    visible(true)
    await flush()
    // A player may take longer than the clock probe to touch the game.
    t.mock.timers.tick(900)
    assert.equal(ctx.state, 'suspended')
    assert.equal(contexts.length, 1)
    assert(sound.waitingForGesture)
    ctx.policy = 'pending'
    send('pointerdown')
    ctx.policy = 'allow'
    send(gesture)
    await flush()
    assert.equal(contexts.length, 1)
    assert.equal(sound.waitingForGesture, false)
    assert.deepEqual(ctx.offsets, [0, 5])
    assert.equal(ctx.songs.size, 1)
  })
}

test('a synchronous activation denial preserves the device until the next gesture', async (t) => {
  const { send, play, contexts } = lifecycle(t)
  const ctx = await play()
  send('pagehide')
  const blocked = t.mock.method(ctx, 'resume', () => {
    throw new DOMException('Wait for a tap', 'NotAllowedError')
  })
  send('pageshow')
  await flush()
  t.mock.timers.tick(450)
  assert.equal(ctx.state, 'suspended')
  blocked.mock.restore()
  send('touchend')
  await flush()
  assert.equal(ctx.state, 'running')
  assert.equal(contexts.length, 1)
  assert.deepEqual(ctx.offsets, [0, 5])
})

test('a late denial cannot disable the watchdog for a newer stalled resume', async (t) => {
  const { send, play } = lifecycle(t)
  const ctx = await play()
  send('pagehide')
  let deny!: () => void
  const pending = t.mock.method(ctx, 'resume', () => new Promise<void>((_, reject) => {
    deny = () => reject(new DOMException('Wait for a tap', 'NotAllowedError'))
  }))
  send('focus')
  pending.mock.restore()
  ctx.policy = 'pending'
  send('pageshow')
  deny()
  await flush()
  t.mock.timers.tick(301)
  assert.equal(ctx.state, 'closed')
})

test('foreground events respect cold start, hidden pages and explicit mute', async (t) => {
  const { sound, send, visible, play, contexts, session } = lifecycle(t)
  send('pageshow')
  visible(true)
  assert.equal(contexts.length, 0)
  const ctx = await play()
  visible(false)
  send('pageshow')
  sound.setMuted(true)
  visible(true)
  send('pageshow')
  assert.equal(ctx.resumes.length, 1)
  assert.equal(session.type, 'ambient')
  assert.equal(sound.music.current.playing, false)
})

test('pageshow without pagehide still checks a silently interrupted clock once', async (t) => {
  const { sound, send, visible, play, contexts, session } = lifecycle(t)
  const ctx = await play()
  ctx.state = 'interrupted'
  ctx.policy = 'pending'
  send('pageshow')
  await flush()
  assert.equal(ctx.resumes.length, 2)
  t.mock.timers.tick(299)
  assert.equal(sound.effects.needsGesture, false)
  t.mock.timers.tick(1)
  assert(sound.effects.needsGesture)
  visible(true)
  send('pageshow')
  assert.equal(contexts.length, 1)
  assert.equal(session.type, 'ambient')
  send('click')
  await flush()
  assert.equal(contexts.length, 2)
  assert.deepEqual(contexts[1].offsets, [5])
})
