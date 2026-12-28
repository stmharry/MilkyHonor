import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { Soundtrack, playlists, trackNames, musicMode,coreTracks,tracks, endings, endingNames, isEnding } from '../src/view/music.ts'

import endingCues from '../src/view/endings.json' with { type: 'json' }
import type { TestContext } from 'node:test'
import { Sound } from '../src/view/audio.ts'
import { prefs } from '../src/prefs.ts'
import { HeroVoices } from '../src/view/hero-voices.ts'

const flush = () => new Promise((resolve) => setImmediate(resolve))
class Node {
  events: [number, number, number][] = []
  removed: number[] = []
  gain = {
    value: 0,
    cancelScheduledValues: (at: number) => { this.removed.push(at) },
    setTargetAtTime: (v: number, at: number, tau: number) => {
      this.events.push([v, at, tau])
      this.gain.value = v
    },
  }
  connect() {}
  disconnect() {}
}
class Source extends Node {
  buffer?: AudioBuffer
  onended?: () => void
  when = 0
  offset = 0
  stopped = false
  loop = false
  loopStart = 0
  loopEnd = 0
  constructor(readonly context: Context) {
    super()
  }
  start(_time = 0, offset = 0) {
    this.when = _time
    this.offset = offset
  }
  stop() {
    this.stopped = true
  }
}
class Context extends EventTarget {
  state = 'running'
  currentTime = 4
  sampleRate = 48000
  destination = new Node()
  sources: Source[] = []
  gains: Node[] = []
  resumes = 0
  stalled = false
  get last() {
    return this.sources.at(-1)!
  }
  createGain() {
    const n = new Node()
    this.gains.push(n)
    return n
  }
  createBufferSource() {
    const src = new Source(this)
    this.sources.push(src)
    return src
  }
  createBuffer() {
    return { duration: 0 }
  }
  async decodeAudioData() {
    return { duration: 35 }
  }
  change(state: string) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
  async resume() {
    this.resumes++
    if (this.stalled) return new Promise<void>(() => {})
    this.change('running')
  }
  async close() {
    this.change('closed')
  }
}
function fixture(t: TestContext) {
  const ctx = new Context(),
    player = new Soundtrack(),
    urls: string[] = []
  const sync = (n: number) => player.sync(n, ctx as unknown as AudioContext)
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(url)
    return new Response(new Uint8Array([1]))
  })
  return { ctx, player, sync, urls }
}
test('14 playlist songs and two separate result themes have three labels and verified MP3 frames', () => {
  assert.equal(tracks.length,14)
  assert.deepEqual(coreTracks,['milky-rollcall','milky-lofi','milky-guofeng','milky-edm'])
  const tour=new Set(['milky-swing','milky-funk','milky-latin','milky-eurobeat','milky-celtic','milky-matsuri','milky-bollywood'])
  for (const list of Object.values(playlists)){
    assert.equal(new Set(list).size,list.length)
    assert(list.filter(track=>tour.has(track)).length>=4)
    assert(list.filter(track=>coreTracks.includes(track)).length>=2)
  }
  const catalog = new Set([...playlists.lobby, ...playlists.battle])
  assert.deepEqual([...catalog].sort(), Object.keys(trackNames).sort())
  assert.deepEqual(endings, ['milky-victory', 'milky-defeat'])
  for (const id of [...catalog, ...endings]) {
    const ending = isEnding(id)
    const labels = ending ? endingNames[id] : trackNames[id]
    if (ending) assert.equal(musicMode(id), 'auto')
    assert(labels.length === 3 && labels.every(Boolean))
    const data = readFileSync('public/audio/' + id + '.mp3')
    if (!id.startsWith('milky-')) continue
    const extended = ending || tour.has(id)
    assert(data.length >= (ending ? 239000 : 350000) && data.length <= 722000)
    let pos = 0,
      seconds = 0
    while (pos < data.length) {
      assert.equal(data[pos], 255)
      assert.equal(data[pos + 1] & 254, 250)
      assert.equal(data[pos + 2] >>> 4, extended ? 7:8, id + ' at ' + pos)
      assert(data[pos + 3] >> 6 < 3, id)
      const rate = [44100, 48000, 32000][(data[pos + 2] >> 2) & 3]
      if (ending) assert.equal(rate, 44100)
      seconds += 1152 / rate
      pos += Math.floor((144 * (extended?96000:112000)) / rate) + ((data[pos + 2] >> 1) & 1)
    }
    assert.equal(pos, data.length)
    if (ending) {
      // The first frame carries the Xing/Info header and no music.
      const frames = Math.round((seconds * 44100) / 1152)
      assert.equal(endingCues[id].encodedFrames, frames - 1)
      const min = id === 'milky-victory' ? 25 : 20
      assert(seconds >= min && seconds <= min + 10.1, id + ': ' + seconds)
    } else assert(seconds >= (extended ? 45 : 30) && seconds <= 60.1)
  }
})

test('single Web Audio mix advances on a real end, carries a shared song and preserves mixer levels', async (t) => {
  const { player, ctx, urls, sync } = fixture(t)
  sync(0)
  assert.equal(urls.length, 0)
  sync(0.21)
  await flush()
  assert.deepEqual(player.current, { id: 'milky-rollcall', position: 1, count: playlists.lobby.length, playing: true })
  player.select(false)
  sync(0.25)
  assert.equal(urls.length, 1)
  assert.equal(ctx.gains[0].gain.value, 0.25)
  const end = ctx.last.onended!
  end()
  end()
  await flush()
  assert.equal(player.current.id, 'milky-lofi')
  player.select(true)
  await flush()
  assert.equal(player.current.id, 'milky-guofeng')
  player.select(false)
  await flush()
  assert.equal(player.current.id, 'milky-swing')
  player.select(true)
  await flush()
  assert.equal(player.current.id, 'milky-eurobeat')
  for (const id of playlists.battle.slice(2,7)) {ctx.last.onended!(); await flush();assert.equal(player.current.id,id)}
  assert.equal(player.current.id, 'across-the-tea-gardens')
  assert(Math.abs(ctx.gains[0].gain.value - 0.25 * 0.82 * 10 ** (3.9 / 20)) < 0.001)
  for (const id of [...playlists.battle.slice(7),...playlists.battle]) {
    ctx.last.onended!()
    await flush()
    assert.equal(player.current.id, id)
    assert.equal(urls.at(-1), './audio/' + id + '.mp3')
  }
})
test('stop is not a natural end, paused time does not elapse and resumes use decoded PCM', async (t) => {
  const { player, ctx, urls, sync } = fixture(t)
  const seen: string[] = []
  const close = player.observe(() => seen.push(player.current.id))
  sync(0.5)
  await flush()
  const prior = ctx.last,
    late = prior.onended!
  ctx.currentTime += 3.75
  sync(0)
  assert(prior.stopped && !prior.onended)
  late()
  ctx.currentTime += 60
  sync(0.5)
  assert.equal(ctx.last.offset, 3.75)
  assert.equal(ctx.last.buffer, prior.buffer)
  assert.equal(urls.length, 1)
  sync(0)
  player.next()
  assert(!player.current.playing)
  assert.equal(urls.length, 1)
  assert.equal(seen.at(-1), 'milky-lofi')
  close()
  player.select(true)
  player.select(false)
  sync(0.5)
  await flush()
  assert.equal(player.current.id, 'milky-lofi')
  player.next()
  await flush()
  assert.equal(player.current.id, 'milky-swing')
  assert.equal(seen.at(-1), 'milky-lofi')
})
test('stale decodes cannot take over and a shared song crosses scenes without restart', async (t) => {
  const { player, ctx, sync, urls } = fixture(t)
  let complete!: () => void
  const initial = ctx.decodeAudioData
  ctx.decodeAudioData = async () => {
    await new Promise<void>((resolve) => {
      complete = resolve
    })
    return { duration: 32 }
  }
  sync(0.4)
  await flush()
  ctx.decodeAudioData = initial
  for (let i = 0; i < playlists.lobby.indexOf('milky-guofeng'); i++) player.next()
  await flush()
  assert.equal(ctx.sources.length, 0, 'wait for the superseded native decode to finish')
  complete()
  await flush()
  const count = urls.length
  assert.equal(ctx.sources.length, 1)
  assert.equal(ctx.last.buffer?.duration, 35)
  player.select(true)
  assert.equal(urls.length, count)
  assert.equal(ctx.sources.length, 1)
  assert.equal(player.current.count, playlists.battle.length)
  player.select(false)
  assert.equal(player.current.id, 'milky-latin')
})
test('decode errors skip at most one rotation until explicit retry', async (t) => {
  const { player, ctx, sync, urls } = fixture(t)
  const good = ctx.decodeAudioData
  ctx.decodeAudioData = async () => {
    throw Error('bad audio')
  }
  sync(0.5)
  await flush()
  assert.equal(urls.length, playlists.lobby.length)
  sync(0.4)
  assert.equal(urls.length, playlists.lobby.length)
  ctx.decodeAudioData = good
  player.retry()
  await flush()
  assert.equal(urls.length, playlists.lobby.length + 1)
  assert(player.current.playing)
})

test('iOS pagehide without pageshow, stalled interruption and closed context recover music, speech and effects', async (t) => {
  const win = new EventTarget(),
    doc = Object.assign(new EventTarget(), { hidden: false })
  const contexts: Context[] = []
  const originals = new Map<string, PropertyDescriptor | undefined>()
  for (const [k, v] of Object.entries({
    window: win,
    document: doc,
    Audio: class {
      constructor() {
        throw Error('unexpected media element')
      }
    },
    AudioContext: class extends Context {
      constructor() {
        super()
        contexts.push(this)
      }
    },
  })) {
    originals.set(k, Object.getOwnPropertyDescriptor(globalThis, k))
    Object.defineProperty(globalThis, k, { value: v, configurable: true })
  }
  t.after(() => {
    for (const [k, v] of originals)
      if (v) Object.defineProperty(globalThis, k, v)
      else Reflect.deleteProperty(globalThis, k)
  })
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.includes('milky-') || url.includes('voices/')
      ? new Response('mp3')
      : new Response(null, { status: 503 }),
  )
  const sound = new Sound()
  const dispatch = (event: string) => win.dispatchEvent(new Event(event))
  const show = () => doc.dispatchEvent(new Event('visibilitychange'))
  dispatch('focus')
  assert.equal(contexts.length, 0)
  dispatch('touchend')
  await flush()
  const ctx = contexts[0]
  assert.equal(ctx.resumes, 1, 'prime and resume even an initially running clock')
  assert(sound.music.current.playing)
  ctx.currentTime += 7
  dispatch('pagehide')
  assert.equal(sound.effects.voiceBus()!.master.gain.value, 0)
  assert(!sound.music.current.playing)
  ctx.currentTime += 300
  show()
  assert.equal(ctx.last.offset, 7)
  assert(sound.music.current.playing)
  assert.equal(sound.effects.voiceBus()!.master.gain.value, prefs.effects)
  const beforePick=ctx.sources.length
  sound.heroes.select('soy')
  await flush()
  assert.equal(ctx.sources.length,beforePick+1)
  assert.equal(ctx.last.buffer?.duration, 35)
  ctx.change('interrupted')
  ctx.stalled = true
  dispatch('focus')
  assert.equal(ctx.resumes, 2)
  assert(!sound.music.current.playing)
  ctx.stalled = false
  dispatch('click')
  await flush()
  assert.equal(ctx.resumes, 3)
  assert(sound.music.current.playing)
  ctx.change('suspended')
  dispatch('pointerdown')
  await flush()
  assert(sound.music.current.playing)
  await ctx.close()
  assert(!sound.music.current.playing)
  dispatch('keydown')
  assert.equal(contexts.length, 2)
  assert(sound.music.current.playing)
  assert.equal(contexts[1].last.offset, 7)
  doc.hidden = true
  show()
  dispatch('click')
  assert(!sound.music.current.playing)
  doc.hidden = false
  dispatch('pageshow')
  assert(sound.music.current.playing)
  sound.effects.dispose()
})

test('a locked song loops across scene changes, mute and several full passes without redownloading', async t=>{
 const {player,ctx,urls,sync}=fixture(t)
 assert.equal(player.selected,'auto')
 player.choose('milky-bollywood')
 assert.equal(urls.length,0)
 sync(.21);await flush()
 assert(ctx.last.loop)
 const source=ctx.last
 ctx.currentTime+=74.75
 player.select(true)
 assert.equal(ctx.last,source)
 sync(0);sync(.21)
 assert.equal(ctx.last.offset,4.75)
 assert.equal(urls.length,1)
 assert.equal(player.current.id,'milky-bollywood')
 player.next();await flush()
 assert.equal(player.selected,'milky-matsuri')
 assert(ctx.last.loop)
 const playing=ctx.last
 player.choose('auto')
 assert.equal(ctx.last,playing)
 assert(!ctx.last.loop)
 ctx.last.onended!();await flush()
 assert.equal(player.current.id,'milky-funk')
 assert(!ctx.last.loop)
})
test('offline lock plays the core fallback then restores exactly that lock when online',async t=>{
 const ctx=new Context(),player=new Soundtrack('milky-celtic')
 let online=false
 const calls:string[]=[]
 t.mock.method(globalThis,'fetch',async(url:string)=>{
   calls.push(url)
   return !online && url.endsWith('milky-celtic.mp3')?new Response(null,{status:503}):new Response('music')
 })
 player.sync(.3,ctx as unknown as AudioContext);await flush()
 assert(player.usingFallback)
 assert.equal(player.selected,'milky-celtic')
 assert.equal(player.current.id,'milky-rollcall')
 assert(ctx.last.loop && player.current.playing)
 player.select(true);await flush()
 assert.equal(calls.length,2)
 online=true;player.retry();await flush()
 assert.equal(player.current.id,'milky-celtic')
 assert(!player.usingFallback)
 assert(ctx.last.loop)
 assert.equal(calls.length,3)
})
test('only the current song retains decoded audio and saved choices are validated',async t=>{
 for(const input of ['../remote','constructor','__proto__','',null,[],3,{}]) assert.equal(musicMode(input),'auto')
 for(const id of tracks)assert.equal(musicMode(id),id)
 const {player,urls,sync}=fixture(t)
 sync(.5);await flush()
 for(const id of ['milky-funk','milky-rollcall','milky-swing','milky-rollcall','milky-funk'] as const){
   player.choose(id);await flush()
 }
 assert.deepEqual(urls.map(u=>u.split('/').pop()),[
   'milky-rollcall.mp3','milky-funk.mp3','milky-rollcall.mp3','milky-swing.mp3','milky-rollcall.mp3','milky-funk.mp3',
 ])
 sync(0);sync(.4);await flush()
 assert.equal(urls.length,6)
})

test('a replaced audio context never waits for the abandoned native decoder', async (t) => {
  const { ctx, player, sync } = fixture(t)
  let complete!: (result: { duration: number }) => void
  ctx.decodeAudioData = () => new Promise((resolve) => { complete = resolve })
  sync(0.4)
  await flush()
  await ctx.close()
  const replacement = new Context()
  player.sync(0.4, replacement as unknown as AudioContext)
  await flush()
  assert.equal(replacement.sources.length, 1)
  assert.equal(player.current.playing, true)
  complete({ duration: 99 })
  await flush()
  assert.equal(ctx.sources.length, 0)
  assert.equal(replacement.last.buffer!.duration, 35)
  assert.equal(replacement.sources.length, 1)
})

test('only distinct early songs are shared on first claim, and a blocked install expires', async (t) => {
  const { player, sync, urls } = fixture(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const sw = Object.assign(new EventTarget(), { controller: null as null | { postMessage: Function } })
  const saved = ['navigator', 'document', 'isSecureContext'].map((key) =>
    [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const)
  t.after(() => {
    for (const [k, value] of saved)
      if (value) Object.defineProperty(globalThis, k, value)
      else Reflect.deleteProperty(globalThis, k)
  })
  for (const [key, value] of Object.entries({
    isSecureContext: true,
    navigator: { serviceWorker: sw, onLine: true },
    document: { baseURI: 'https://example.org/MilkyHonor/', querySelector: () => ({ content: 'next-tour' }) },
  })) Object.defineProperty(globalThis, key, { configurable: true, value })

  player.choose('milky-funk')
  sync(0.25)
  await flush()
  assert.equal(urls.at(-1), './audio/milky-funk.mp3?release=next-tour')
  assert(player.current.playing)
  t.mock.timers.tick(45_001)
  for (const id of ['milky-swing', 'milky-latin', 'milky-swing'] as const) {
    player.choose(id)
    await flush()
  }
  player.finish(true)
  await flush()
  assert.equal(urls.at(-1), './audio/milky-victory.mp3?release=next-tour')
  assert(player.scoringResult)
  player.select(false)
  await flush()
  assert(!player.scoringResult)
  const received: string[] = []
  sw.controller = {
    postMessage: (data: { url: string, bytes: ArrayBuffer }) => {
      assert.equal(data.bytes.byteLength, 1)
      received.push(data.url)
    },
  }
  sw.dispatchEvent(new Event('controllerchange'))
  sw.dispatchEvent(new Event('controllerchange'))
  assert.deepEqual(received, ['milky-swing', 'milky-latin'].map((name) =>
    'https://example.org/MilkyHonor/audio/' + name + '.mp3'))
  player.choose('milky-matsuri')
  await flush()
  assert.equal(urls.at(-1), './audio/milky-matsuri.mp3')
})

function coldStart(t: TestContext, policy = 'disallowed', protectedSession = false) {
  const win = new EventTarget()
  const doc = Object.assign(new EventTarget(), { hidden: false })
  const session = { type: 'auto' }
  const contexts: Context[] = []
  let granted = false
  let elapsed = 0
  const originalPrefs = { ...prefs }
  const originals = new Map<string, PropertyDescriptor | undefined>()
  for (const [k, v] of Object.entries({
    window: win,
    document: doc,
    navigator: {
      getAutoplayPolicy: () => policy,
      get audioSession() {
        if (protectedSession) throw Error('No audio session access')
        return session
      },
    },
    AudioContext: class extends Context {
      state = 'suspended'
      constructor() {
        super()
        contexts.push(this)
      }
      async resume() {
        this.resumes++
        if (!granted && policy !== 'allowed') return new Promise<void>(() => {})
        await Promise.resolve()
        // Model the successful WebKit path without any statechange event.
        this.state = 'running'
      }
    },
  })) {
    originals.set(k, Object.getOwnPropertyDescriptor(globalThis, k))
    Object.defineProperty(globalThis, k, { value: v, configurable: true })
  }
  t.mock.method(performance, 'now', () => elapsed)
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.includes('/milky-') ? new Response('offline-song') : new Response(null, { status: 503 }))
  t.after(() => {
    Object.assign(prefs, originalPrefs)
    for (const [k, v] of originals)
      if (v) Object.defineProperty(globalThis, k, v)
      else Reflect.deleteProperty(globalThis, k)
  })
  return {
    session, contexts, doc,
    send(event: string, allow = false) {
      granted = allow
      elapsed += 50
      win.dispatchEvent(new Event(event))
    },
  }
}

for (const gesture of ['touchend', 'click', 'pointerup', 'keydown']) {
  test('a stalled pointerdown does not consume ' + gesture + ' activation 50 ms later', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { contexts, session, send } = coldStart(t)
    const sound = new Sound()
    assert.equal(contexts.length, 0)
    send('pointerdown')
    const ctx = contexts[0]
    assert.equal(ctx.resumes, 1)
    assert.equal(ctx.sources.length, 1)
    assert.equal(session.type, 'playback')
    assert(!sound.music.current.playing)
    send(gesture, true)
    assert.equal(ctx.resumes, 2)
    assert.equal(ctx.sources.length, 2)
    await flush()
    assert.equal(session.type, 'playback')
    assert(sound.music.current.playing)
    assert.equal(ctx.last.buffer?.duration, 35)
    ctx.currentTime += 0.2
    t.mock.timers.tick(300)
    send('click', true)
    await flush()
    assert.equal(contexts.length, 1)
    assert.equal(ctx.resumes, 2)
    assert.equal(ctx.sources.length, 3, 'two silent primes and one song')
    send('pagehide')
    assert.equal(session.type, 'auto')
    assert(!sound.music.current.playing)
    send('pageshow', true)
    assert(sound.music.current.playing)
    assert.equal(session.type, 'playback')
    sound.toggle()
    assert.equal(session.type, 'auto')
    assert(!sound.music.current.playing)
    sound.effects.dispose()
  })
}

test('granted autoplay starts once on silent promise resolution and a locked session does not block it', async t => {
  const { contexts } = coldStart(t, 'allowed', true)
  const sound = new Sound()
  await flush()
  assert(sound.music.current.playing)
  assert.equal(contexts.length,1)
  assert.equal(contexts[0].sources.length,1)
  sound.effects.dispose()
})

test('saved mute and a hidden startup do not request audio even if autoplay is granted', async t => {
  const { contexts, session, doc } = coldStart(t,'allowed')
  prefs.muted = true
  new Sound()
  prefs.muted = false
  doc.hidden = true
  new Sound()
  await flush()
  assert.equal(contexts.length,0)
  assert.equal(session.type,'auto')
})

test('one music envelope covers overlapping voices, interruptions, level changes and delayed stingers', async (t) => {
  const { ctx, player, sync } = fixture(t)
  player.choose('milky-matsuri')
  sync(0.5)
  await flush()
  const node = ctx.gains[0]
  const voice = new HeroVoices(() => ({
    context: ctx as unknown as AudioContext, master: new Node() as unknown as GainNode,
  }), player.duck)
  voice.setEnabled(true)
  // A different master after an async decode must not duck a silent pick.
  voice.select('rabbit')
  await flush()
  assert.equal(node.gain.value, 0.5)
  voice.dispose()
  const bus = { context: ctx as unknown as AudioContext, master: new Node() as unknown as GainNode }
  const lines = new HeroVoices(() => bus, player.duck)
  t.after(() => lines.dispose())
  lines.setEnabled(true)
  lines.select('rabbit')
  assert.equal(node.gain.value, 0.5)
  await flush()
  const factor = 10 ** (-5 / 20)
  const pickup = ctx.last
  const endPick = pickup.onended!
  assert.deepEqual(node.events.at(-1), [0.5 * factor, 4, 0.012])
  const changes = node.events.length
  ctx.currentTime += 0.04
  const endKill = player.duck(ctx.currentTime)
  sync(0.5)
  assert.equal(node.events.length, changes)
  endPick()
  assert.equal(node.events.length, changes)
  sync(0.2)
  assert.equal(node.gain.value, 0.2 * factor)
  endKill()
  endKill()
  assert.deepEqual(node.events.at(-1), [0.2, ctx.currentTime, 0.1])
  player.select(true)
  assert.equal(node.gain.value, 0.2 * 0.82)
  const resultAt = ctx.currentTime + 1.45
  const cancelResult = player.duck(resultAt)
  assert.deepEqual(node.events.at(-1), [0.2 * 0.82 * factor, resultAt, 0.012])
  cancelResult()
  assert.equal(node.removed.at(-1), ctx.currentTime)
  assert.equal(node.gain.value, 0.2 * 0.82)
  lines.select('veil')
  await flush()
  assert.equal(node.gain.value, 0.2 * 0.82 * factor)
  lines.setEnabled(false)
  assert.deepEqual(node.events.at(-1), [0.2 * 0.82, ctx.currentTime, 0.1])
  assert(ctx.last.stopped)
  assert.equal(ctx.gains.length, 1, 'one gain for the entire soundtrack')
  player.select(false)
  assert.equal(node.gain.value, 0.2)
})

test('a released audio context cannot hold the next song down', async (t) => {
  const { ctx, player, sync }=fixture(t)
  sync(0.3)
  const old = player.duck(ctx.currentTime)
  await ctx.close()
  const fresh = new Context()
  player.sync(0.3, fresh as unknown as AudioContext)
  const gain=fresh.gains[0]
  assert.equal(gain.gain.value,0.3)
  const done=player.duck(fresh.currentTime)
  old()
  assert.equal(gain.gain.value,0.3 * 10**(-5/20))
  done()
  assert.equal(gain.gain.value,0.3)
  await flush()
})

for (const [won, id, intro] of [
  [true, 'milky-victory', 2],
  [false, 'milky-defeat', 4],
] as const) {
  test(id + ' trims decoder padding and resumes on the same beat at both browser rates', async (t) => {
    const { ctx, player, sync } = fixture(t)
    const { duration, encodedFrames } = endingCues[id]
    for (const rate of [44100, 48000]) {
      for (const padded of [true, false]) {
        const decoded = padded ? Math.floor((encodedFrames * 1152 * rate) / 44100) / rate : duration
        const delay = padded ? Math.round((1105 * rate) / 44100) / rate : 0
        ctx.decodeAudioData = async () => ({ duration: decoded, sampleRate: rate })
        player.select(true)
        sync(0.3)
        player.finish(won)
        await flush()
        assert.equal(ctx.last.loopStart, intro + delay)
        assert.equal(ctx.last.loopEnd, duration + delay)
        assert.equal(ctx.last.offset, delay)
        ctx.currentTime += duration + 3 * (duration - intro) + 0.25
        sync(0)
        sync(0.3)
        await flush()
        assert(Math.abs(ctx.last.offset - (intro + delay + 0.25)) < 1e-6)
        player.select(false)
        await flush()
      }
    }
  })

  test(id + ' replaces a pinned song, plays its intro once and releases it on rematch', async (t) => {
    const {ctx, player, sync, urls} = fixture(t)
    player.choose('milky-lofi')
    player.select(true)
    sync(0.7)
    await flush()
    const previous = ctx.last
    player.finish(won)
    player.finish(won)
    await flush()
    assert(previous.stopped)
    assert.equal(player.current.id, id)
    assert.equal(player.current.count, 1)
    assert.equal(player.selected, 'milky-lofi')
    assert.equal(ctx.last.loop, true)
    assert.equal(ctx.last.loopStart, intro)
    assert.equal(ctx.last.loopEnd, 35)
    assert.equal(ctx.last.offset, 0)
    assert.equal(urls.filter((url) => url.endsWith(id + '.mp3')).length, 1)
    assert.equal(ctx.gains[0].gain.value, 0.7)
    previous.onended?.()
    const first = ctx.last
    player.next()
    ctx.currentTime += 35 + 2 * (35 - intro) + 1.5
    sync(0)
    assert(first.stopped)
    assert.equal(player.current.playing, false)
    sync(0.4)
    await flush()
    assert.equal(ctx.gains[0].gain.value, 0.4)
    assert.equal(ctx.last.offset, intro + 1.5)
    assert.equal(urls.length, 2)
    const loop = ctx.last
    player.select(true)
    await flush()
    assert(loop.stopped)
    assert.equal(player.current.id, 'milky-lofi')
    assert.equal(ctx.last.offset, 0)
    assert.equal(ctx.last.loopStart, 0)
    assert.equal(urls.length, 3)
    player.finish(!won)
    await flush()
    assert.equal(player.current.id, won ? 'milky-defeat' : 'milky-victory')
    player.select(false)
    await flush()
    assert.equal(player.current.id, 'milky-lofi')
    assert.equal(player.current.playing, true)
  })
}

test('an audible crystal gets the foreground once and cannot eat the first brass note on resume', async (t) => {
  const { ctx, player, sync } = fixture(t)
  player.select(true)
  sync(0.45)
  const firstNote = ctx.currentTime + 1.35
  player.finish(true, true)
  await flush()
  const scheduled = ctx.last
  assert.equal(scheduled.when, firstNote)
  ctx.currentTime += 0.4
  sync(0)
  assert(scheduled.stopped)
  sync(0.45)
  await flush()
  assert.equal(ctx.last.when, firstNote)
  assert.equal(ctx.last.offset, 0)
  ctx.currentTime = firstNote + 1.25
  sync(0)
  sync(0.45)
  await flush()
  assert.equal(ctx.last.when, ctx.currentTime)
  assert.equal(ctx.last.offset, 1.25)
  player.select(true)
  player.finish(false, false)
  await flush()
  assert.equal(ctx.last.when, ctx.currentTime)
})

test('changing scenes cancels a pending ending and mute cancels its outgoing fade', async (t) => {
  const {ctx, player, sync, urls} = fixture(t)
  player.select(true)
  sync(0.5)
  await flush()
  const battle = ctx.last
  player.finish(true)
  assert.equal(player.current.id, 'milky-victory')
  assert(battle.onended)
  sync(0)
  assert.equal(battle.onended, null)
  await flush()
  assert.equal(ctx.sources.length, 1)
  assert.equal(player.current.playing, false)
  player.choose('milky-jazz')
  assert.equal(player.current.id, 'milky-victory')
  player.select(false)
  sync(0.5)
  await flush()
  assert.equal(ctx.sources.length, 2)
  assert.equal(urls.at(-1), './audio/milky-jazz.mp3')
  assert.equal(player.current.id, 'milky-jazz')
})

test('a silent result starts on unmute, with the correct loop after an OS interruption', async (t) => {
  const {ctx, player, sync, urls} = fixture(t)
  sync(0)
  player.select(true)
  player.finish(false)
  await flush()
  assert.equal(urls.length, 0)
  sync(0.6)
  await flush()
  assert.equal(ctx.last.loopStart, 4)
  ctx.currentTime += 36.25
  ctx.change('suspended')
  sync(0.6)
  assert.equal(player.current.playing, false)
  ctx.change('running')
  sync(0.6)
  await flush()
  assert.equal(ctx.last.offset, 5.25)
  assert.equal(urls.length, 1)
  player.select(false)
  await flush()
  assert.equal(player.current.id, 'milky-rollcall')
  assert.equal(ctx.last.loop, false)
})

test('a missing result recording resumes the normal soundtrack and ignores duplicate snapshots', async (t) => {
  const {player, sync} = fixture(t)
  const realFetch = globalThis.fetch
  let tries = 0
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (!url.endsWith('milky-victory.mp3')) return realFetch(url)
    tries++
    return new Response(null, {status: 404})
  })
  player.select(true)
  sync(0.3)
  await flush()
  const playing = player.current.id
  player.finish(true)
  await flush()
  player.finish(true)
  await flush()
  assert.equal(tries, 1)
  assert.equal(player.current.id, playing)
  assert.equal(player.current.playing, true)
})

function interruptedDevice(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const window = new EventTarget()
  const document = Object.assign(new EventTarget(), { hidden: false })
  const changes: string[] = []
  const session = {
    get type() {
      return changes.at(-1) ?? 'ambient'
    },
    set type(value: string) {
      changes.push(value)
    },
  }
  const activation = { isActive: false }
  const order: string[] = []
  class Device extends Context {
    suspends = 0
    closes = 0
    constructor() {
      super()
      order.push('open ' + session.type)
      contexts.push(this)
    }
    async suspend() {
      this.suspends++
      this.change('suspended')
    }
    async resume() {
      order.push('resume ' + session.type)
      return super.resume()
    }
    async close() {
      this.closes++
      this.change('closed')
      // A lost hardware route may never finish its asynchronous close.
      return new Promise<void>(() => {})
    }
  }
  const contexts: Device[] = []
  for (const [k, value] of Object.entries({
    window,
    document,
    AudioContext: Device,
    navigator: { audioSession: session, userActivation: activation },
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, k)
    Object.defineProperty(globalThis, k, { value, configurable: true })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, k, original)
      else Reflect.deleteProperty(globalThis, k)
    })
  }
  const original = { ...prefs }
  Object.assign(prefs, { muted: false, heroVoices: true, effects: 0.7, music: 0.5 })
  t.after(() => Object.assign(prefs, original))
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.includes('sprite') ? new Response(null, { status: 503 }) : new Response('mp3'),
  )
  const sound = new Sound(false)
  t.after(() => sound.effects.dispose())
  const send = (event: string) => window.dispatchEvent(new Event(event))
  const visible = (show: boolean) => {
    document.hidden = !show
    document.dispatchEvent(new Event('visibilitychange'))
  }
  send('touchend')
  return { sound, contexts, session, activation, order, changes, visible, send }
}

test('hide suspends once, clears a frozen fade and lets a healthy clock keep one song', async (t) => {
  const { sound, contexts, visible, session, order, send } = interruptedDevice(t)
  await flush()
  const first = contexts[0]
  first.currentTime += 3
  const master = sound.effects.voiceBus()!.master as unknown as Node
  visible(false)
  send('pagehide')
  assert.equal(first.suspends, 1)
  assert.equal(master.gain.value, 0)
  assert.equal(session.type, 'ambient')
  assert.equal(sound.music.current.playing, false)
  t.mock.timers.tick(1000)
  visible(true)
  send('pageshow')
  send('pointerdown')
  await flush()
  assert.deepEqual(order, ['open playback', 'resume playback', 'resume playback', 'resume playback'])
  assert.equal(master.gain.value, prefs.effects)
  assert.equal(master.removed.at(-1), first.currentTime)
  assert(first.sources.at(-1)?.buffer?.duration === 0, 'prime even if already running')
  first.currentTime += 0.2
  t.mock.timers.tick(301)
  send('click')
  assert.equal(contexts.length, 1)
  assert.equal(first.resumes, 3)
  assert.equal(first.closes, 0)
  assert.equal(sound.music.current.playing, true)
  assert.deepEqual(
    first.sources.filter((s) => !s.stopped && s.buffer?.duration === 35).map((s) => s.offset),
    [3],
  )
})

test('a second suspension starts a new verification window only after resuming', async (t) => {
  const { contexts, activation, send, sound } = interruptedDevice(t)
  await flush()
  const device = contexts[0]
  send('pagehide')
  send('pageshow')
  await flush()
  device.currentTime += 0.1
  t.mock.timers.tick(160)
  activation.isActive = true
  // A second route change can arrive inside the first 300 ms and hold
  // the device for longer than a probe. No resume was requested yet.
  await device.suspend()
  t.mock.timers.tick(680)
  assert.equal(contexts.length, 1)
  assert.equal(sound.music.current.playing, false)
  send('focus')
  await flush()
  device.currentTime += 0.18
  t.mock.timers.tick(301)
  assert.equal(contexts.length, 1)
  assert.equal(sound.music.current.playing, true)
})

for (const failure of ['frozen', 'interrupted', 'suspended']) {
  test(failure + ' clock is replaced on one gesture with a fresh music, effects and voice bus', async (t) => {
    const { sound, contexts, visible, order, send } = interruptedDevice(t)
    await flush()
    const old = contexts[0]
    const original = sound.effects.voiceBus()!
    old.currentTime += 4
    visible(false)
    if (failure === 'interrupted') old.change('interrupted')
    old.stalled = failure !== 'frozen'
    visible(true)
    await flush()
    assert.equal(old.state, failure === 'frozen' ? 'running' : failure)
    t.mock.timers.tick(299)
    assert.equal(old.closes, 0)
    t.mock.timers.tick(1)
    assert.equal(contexts.length, 1, 'an inactive page must wait for activation')
    send('touchend')
    await flush()
    const fresh = contexts[1]
    assert.equal(old.closes, 1)
    assert.equal(contexts.length, 2)
    assert.notEqual(sound.effects.voiceBus()?.master, original.master)
    assert.equal(sound.effects.audible, true)
    assert.equal(fresh.sources[0].buffer?.duration, 0)
    assert.equal(fresh.last.offset, 4)
    assert(sound.music.current.playing)
    assert(order.every((x) => x.endsWith(' playback')))
    sound.heroes.select('soy')
    await flush()
    assert.equal(fresh.sources.filter((s) => s.buffer?.duration === 35).length, 2)
    fresh.currentTime += 0.1
    t.mock.timers.tick(350)
    send('click')
    assert.equal(contexts.length, 2)
  })
}

test('repeated focus does not claim and release the device while waiting for activation', async (t) => {
  const { contexts, changes, send } = interruptedDevice(t)
  await flush()
  send('pagehide')
  send('pageshow')
  t.mock.timers.tick(301)
  const count = changes.length
  assert.equal(changes.at(-1), 'ambient')
  send('focus')
  send('pageshow')
  assert.equal(changes.length, count)
  send('touchend')
  await flush()
  assert.equal(changes.at(-1), 'playback')
  assert.equal(contexts.length, 2)
})

test('one automatic repair during activation, with no recycling loop if both clocks are dead', async (t) => {
  const { contexts, activation, send } = interruptedDevice(t)
  await flush()
  send('pagehide')
  activation.isActive = true
  send('pageshow')
  t.mock.timers.tick(301)
  await flush()
  assert.equal(contexts.length, 2)
  t.mock.timers.tick(1900)
  assert.equal(contexts.length, 2)
  send('keydown')
  assert.equal(contexts.length, 3)
})

test('explicit mute in Settings still works when the speaker would unlock a stale context', async (t) => {
  const { contexts, sound, send, session } = interruptedDevice(t)
  await flush()
  send('pagehide')
  send('pageshow')
  t.mock.timers.tick(301)
  sound.setMuted(true)
  t.mock.timers.tick(1000)
  assert.equal(session.type, 'ambient')
  assert.equal(contexts.length, 1)
  sound.toggle()
  await flush()
  assert.equal(contexts.length, 2)
  assert.equal(session.type, 'playback')
  assert.equal(sound.music.current.playing, true)
})

test('pausing abandons an interrupted native decode on the same device', async (t) => {
  const { ctx, player, sync } = fixture(t)
  const normal = ctx.decodeAudioData
  ctx.decodeAudioData = () => new Promise(() => {})
  sync(0.4)
  await flush()
  sync(0)
  ctx.decodeAudioData = normal
  sync(0.4)
  await flush()
  assert(player.current.playing)
  assert.equal(ctx.sources.length, 1)
})

test('a hung native decoder cannot block a skip or the next track after the decode deadline', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { ctx, player, sync } = fixture(t)
  const normal = ctx.decodeAudioData
  ctx.decodeAudioData = () => new Promise(() => {})
  sync(0.4)
  await flush()
  player.next()
  await flush()
  t.mock.timers.tick(510)
  await flush()
  ctx.decodeAudioData = normal
  t.mock.timers.tick(15000)
  await flush()
  assert(player.current.playing)
  assert.equal(ctx.sources.length, 1)
})

function coldClock(t: TestContext, { fine = false, pending = false } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let elapsed = 0
  t.mock.method(performance, 'now', () => elapsed)
  const window = Object.assign(new EventTarget(), {
    matchMedia: (query: string) => ({ matches: fine && /pointer:\s*fine/.test(query) }),
  })
  const session = { type: 'ambient' }
  const activation = { hasBeenActive: false, isActive: false }
  const contexts: Device[] = []
  class Device extends Context {
    currentTime = 0
    openedWith = session.type
    stalled = pending
    primes = 0
    constructor() {
      super()
      contexts.push(this)
    }
    async suspend() {
      this.change('suspended')
    }
    createBufferSource() {
      const source = super.createBufferSource()
      const start = source.start.bind(source)
      source.start = (when, offset) => {
        if (source.buffer?.duration === 0) this.primes++
        start(when, offset)
      }
      return source
    }
    get songs() {
      return this.sources.filter((s) => s.buffer?.duration === 35 && !s.stopped)
    }
  }
  for (const [key, value] of Object.entries({
    window,
    document: Object.assign(new EventTarget(), { hidden: false }),
    navigator: { audioSession: session, userActivation: activation },
    AudioContext: Device,
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  const original = { ...prefs }
  Object.assign(prefs, { muted: false, music: 0.5, effects: 0.7 })
  t.after(() => Object.assign(prefs, original))
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.includes('sprite') ? new Response(null, { status: 503 }) : new Response('mp3'))
  const sound = new Sound()
  t.after(() => sound.effects.dispose())
  return {
    sound, contexts, session, activation,
    gesture(event: string) {
      activation.hasBeenActive = activation.isActive = true
      window.dispatchEvent(new Event(event))
      activation.isActive = false
    },
    tick(ms: number) {
      elapsed += ms
      t.mock.timers.tick(ms)
    },
  }
}

test('cold start with a fine pointer and unknown autoplay policy waits for activation', async (t) => {
  const { sound, contexts, session, gesture } = coldClock(t, { fine: true })
  sound.play(false)
  await flush()
  assert.equal(contexts.length, 0)
  assert.equal(session.type, 'ambient')
  assert.equal(sound.music.current.playing, false)
  assert.equal(sound.waitingForGesture, true)
  gesture('click')
  assert.equal(contexts[0].openedWith, 'playback')
  await flush()
})

test('cold running clock frozen at zero is replaced on the next gesture after 300 ms', async (t) => {
  const { sound, contexts, gesture, tick } = coldClock(t)
  gesture('pointerdown')
  await flush()
  const first = contexts[0]
  assert.equal(first.openedWith, 'playback')
  assert.equal(first.state, 'running')
  assert.equal(first.currentTime, 0)
  tick(299)
  assert.equal(sound.effects.needsGesture, false)
  tick(1)
  assert.equal(sound.effects.needsGesture, true)
  assert.equal(sound.waitingForGesture, true)
  assert.equal(contexts.length, 1)
  gesture('touchend')
  assert.equal(contexts.length, 2)
  const fresh = contexts[1]
  assert.equal(fresh.openedWith, 'playback')
  assert.equal(first.state, 'closed')
  fresh.currentTime += 0.2
  await flush()
  tick(300)
  assert.equal(sound.effects.voiceBus()?.context, fresh)
  assert.equal(sound.effects.needsGesture, false)
  assert.equal(sound.waitingForGesture, false)
  assert.equal(first.songs.length, 0)
  assert.equal(fresh.songs.length, 1)
  assert.equal(sound.music.current.playing, true)
})

test('a slow first decode rechecks the clock when playback actually starts', async (t) => {
  const { sound, contexts, gesture, tick } = coldClock(t)
  gesture('keydown')
  const ctx = contexts[0]
  let finish!: () => void
  ctx.decodeAudioData = () => new Promise((resolve) => {
    finish = () => resolve({ duration: 35 })
  })
  await flush()
  ctx.currentTime = 0.2
  tick(301)
  assert.equal(ctx.songs.length, 0)
  finish()
  await flush()
  assert.equal(ctx.songs.length, 1)
  tick(300)
  assert.equal(sound.waitingForGesture, true)
  assert.equal(ctx.state, 'closed')
  assert.equal(ctx.songs.length, 0)
  gesture('click')
  await flush()
  assert.equal(contexts[1].songs.length, 1)
})

test('automatic cold repair reclaims the session before opening the replacement and stops after one retry', async (t) => {
  const { contexts, session, activation, gesture, tick } = coldClock(t)
  gesture('pointerdown')
  await flush()
  activation.isActive = true
  session.type = 'ambient'
  tick(300)
  await flush()
  assert.equal(contexts[1].openedWith, 'playback')
  tick(1800)
  assert.equal(contexts.length, 2)
  assert.equal(contexts[1].state, 'closed')
  assert.equal(session.type, 'ambient')
})

for (const gesture of ['touchend', 'click', 'pointerup', 'keydown']) {
  test('cold ' + gesture + ' retries a silent running pointerdown with resume still pending', async (t) => {
    const { sound, contexts, gesture: send, tick } = coldClock(t, { pending: true })
    send('pointerdown')
    const ctx = contexts[0]
    assert.equal(ctx.state, 'running')
    assert.equal(ctx.resumes, 1)
    assert.equal(ctx.primes, 1)
    await flush()
    tick(50)
    assert.equal(ctx.currentTime, 0)
    ctx.stalled = false
    send(gesture)
    assert.equal(ctx.resumes, 2)
    assert.equal(ctx.primes, 2)
    ctx.currentTime += 0.15
    await flush()
    tick(300)
    assert.equal(contexts.length, 1)
    assert.equal(ctx.songs.length, 1)
    assert.equal(sound.waitingForGesture, false)
  })
}

test('cold speaker toggle unlocks first, then mutes and resumes a live song', async (t) => {
  const { sound, contexts, session, tick } = coldClock(t)
  assert.equal(sound.waitingForGesture, true)
  sound.toggle()
  assert.equal(prefs.muted, false)
  const ctx = contexts[0]
  assert.equal(ctx.openedWith, 'playback')
  await flush()
  ctx.currentTime += 0.2
  tick(300)
  assert.equal(sound.waitingForGesture, false)
  assert.equal(ctx.songs.length, 1)
  sound.toggle()
  assert.equal(prefs.muted, true)
  assert.equal(sound.waitingForGesture, false)
  assert.equal(session.type, 'ambient')
  assert.equal(ctx.songs.length, 0)
  sound.toggle()
  await flush()
  ctx.currentTime += 0.2
  tick(300)
  assert.equal(prefs.muted, false)
  assert.equal(session.type, 'playback')
  assert.equal(sound.waitingForGesture, false)
  assert.equal(ctx.songs.length, 1)
  assert.equal(ctx.songs[0].offset, 0.2)
})
