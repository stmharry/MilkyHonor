// node --import tsx scripts/stereo.mjs (also with MOBILE_WEBKIT=1).
// Inject instant-feed frames at Reporter.update. Include queueing, two local
// WebSocket hops, encoding, decoding, panning and compression in the latency.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { webkit } from 'playwright'
import { plainLine } from '../src/broadcast/voice-line.ts'
import { Game } from '../src/sim/game.ts'
import { fixture, provision } from './booth-fixture.mjs'
import { browser, watchBrowser } from './browser.mjs'

const useWebkit = process.env.MOBILE_WEBKIT === '1'
const frame = new Game({ mode: 'classic', players: [], seed: 38 }).world
const root = await mkdtemp(join(tmpdir(), 'milky-stereo-'))

function observe() {
  const info = (window.info = {
    commands: [],
    replies: [],
    posts: [],
    packets: {},
    errors: [],
    ticks: {},
    heard: {},
    peak: 0,
    base: 0,
    duck: 0,
    nodes: 0,
    released: 0,
  })
  document.addEventListener('securitypolicyviolation', (e) => info.errors.push(e.violatedDirective))
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: undefined })
  // This page runs only the TV bundle. Track real deadlines through both
  // cancellation and firing, including long-lived socket idle callbacks.
  const timers = (window.timers = new Map())
  const schedule = window.setTimeout.bind(window)
  const cancel = window.clearTimeout.bind(window)
  window.setTimeout = (fn, delay, ...args) => {
    const id = schedule(() => {
      timers.delete(id)
      fn.apply(window, args)
    }, delay)
    timers.set(id, delay)
    return id
  }
  window.clearTimeout = (id) => {
    timers.delete(id)
    cancel(id)
  }
  const fetch = window.fetch
  window.fetch = (url, options) => {
    info.posts.push(JSON.parse(options.body))
    return fetch(url, options)
  }
  window.sockets = []
  window.WebSocket = class extends WebSocket {
    constructor(...args) {
      super(...args)
      window.sockets.push(this)
      this.addEventListener('message', ({ data }) => {
        if (typeof data === 'string') {
          const reply = JSON.parse(data)
          if (reply.type === 'start') info.packets[reply.id] = 0
          info.replies.push(reply)
        } else {
          const id = new DataView(data).getUint32(0)
          if (
            data.byteLength !== 94 ||
            !(id in info.packets) ||
            info.replies.some((m) => m.id === id && m.type === 'end')
          )
            info.errors.push('unordered packet')
          info.packets[id]++
        }
      })
    }
    send(message) {
      info.commands.push(JSON.parse(message))
      super.send(message)
    }
  }
  window.decoders = []
  if (window.AudioDecoder)
    window.AudioDecoder = class extends AudioDecoder {
      constructor(options) {
        super(options)
        window.decoders.push(this)
      }
    }
  if (window.AudioWorkletNode)
    window.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(audio, name, options) {
        super(audio, name, options)
        this.addEventListener('processorerror', () => info.errors.push(name))
        this.port.addEventListener('messageerror', () => info.errors.push(name))
        if (name !== 'booth-pcm-v1') return
        info.nodes++
        const disconnect = this.disconnect.bind(this)
        this.disconnect = () => {
          info.released++
          disconnect()
        }
      }
    }
  window.AudioContext = class extends AudioContext {
    createDynamicsCompressor() {
      return (window.bus = super.createDynamicsCompressor())
    }
  }
}

async function joinMatch(frame) {
  const { info, tv, speech } = window
  const { heard, ticks } = info
  const live = await window.prepared
  const audio = (window.audio = speech.audio)
  window.mixer = speech.mixer
  const clock = () => audio.currentTime * 1000
  const measure = ({ lead, cohost, double, triple, level, peak }) => {
    info.peak = Math.max(info.peak, peak)
    if (lead || cohost) heard.last = Math.max(lead || 0, cohost || 0)
    if (!ticks.rapid) {
      heard.analyst ??= cohost
      heard.first ??= lead
      if (cohost) heard.trail = cohost
      if (!heard.first) info.base = Math.max(info.base, level)
      if (cohost >= heard.first + 65 && cohost <= heard.first + 85) info.duck = Math.max(info.duck, level)
    } else {
      heard.rapid ??= lead
      heard.double ??= double
      heard.triple ??= triple
      heard.reaction ??= cohost
      if (lead && cohost) heard.both = Math.max(lead, cohost)
    }
  }
  if (audio.audioWorklet && window.AudioWorkletNode) {
    await audio.audioWorklet.addModule('./meter.js')
    const meter = new AudioWorkletNode(audio, 'stereo-meter')
    window.bus.connect(meter).connect(audio.destination)
    meter.port.onmessage = ({ data }) => measure(data)
    info.meter = 'post-compressor worklet'
  } else {
    // Old WebKit without AudioWorklet can still measure actual MP3 playback.
    // Sample each pan separately and report the polling delay in this mode.
    const tap = (channel) => {
      const analyser = audio.createAnalyser()
      analyser.fftSize = 1024
      channel.connect(analyser)
      const pcm = new Float32Array(analyser.fftSize)
      return () => {
        analyser.getFloatTimeDomainData(pcm)
        if (pcm.some((x) => Math.abs(x) > 0.002)) return clock()
      }
    }
    const lead = tap(speech.mixer.channels.lead)
    const cohost = tap(speech.mixer.channels.cohost)
    const timer = setInterval(() => {
      if (audio.state === 'closed') return clearInterval(timer)
      measure({ lead: lead(), cohost: cohost(), level: 0, peak: 0 })
    }, 4)
    info.meter = 'per-pan MP3 analyser (4 ms polling)'
  }

  const [first, killer] = frame.roster.filter((u) => u.team === 0)
  Object.assign(first, { name: '[urgent]Nova', bot: false })
  Object.assign(killer, { name: 'Milo', bot: false })
  const red = frame.roster.filter((u) => u.team === 1)
  const timeline = { events: [], gold: [{ time: 115, blue: 5800, red: 5900 }] }
  Object.assign(frame, { tick: 2300, time: 115, events: [] })
  tv.update(frame, timeline)
  window.play = (key) => {
    const index = ['wave', 'first', 'rapid', 'double', 'triple'].indexOf(key)
    const tick = [2320, 2339, 2401, 2405, 2409][index]
    const time = tick / 20
    const id = index + 1
    let event = { type: 'wave', amount: 5, team: 2, time, id }
    if (index) {
      const { team, id: source, x, z } = index === 1 ? first : killer
      event = {
        type: 'kill',
        time,
        id,
        team,
        source,
        x,
        z,
        target: red[index - 1].id,
        first: index === 1,
        multi: Math.max(1, index - 1),
      }
      timeline.events.push(event)
      frame.kills[team]++
    }
    Object.assign(frame, { tick, time, events: [event] })
    ticks[key] = { tick, at: clock() }
    return tv.update(frame, timeline).at(-1)
  }
  return live
}

function checkLive(log, info) {
  const { commands, replies, heard, ticks } = info
  const starts = replies.filter((m) => m.type === 'start')
  const lines = commands.filter((m) => m.type === 'speak' || m.type === 'open')
  const [analyst, first, rapid, reaction] = lines
  assert.deepEqual(
    lines.map((m) => [m.type, m.speaker]),
    [
      ['speak', 'cohost'],
      ['open', 'lead'],
      ['open', 'lead'],
      ['speak', 'cohost'],
    ],
  )
  assert.match(first.text, /^Hold that thought, First blood for .*Nova!$/)
  assert(['gasp', 'urgent'].includes(first.cue))
  assert.match(rapid.text, /Milo drops /)
  assert.equal(reaction.clauses.length, 2)
  assert(reaction.clauses.some(({ cue }) => ['gasp', 'cheer', 'amused'].includes(cue)))
  const appends = commands.filter((m) => m.type === 'append')
  assert.deepEqual(
    appends.map((m) => m.id),
    [rapid.id, rapid.id],
  )
  assert.match(appends[0].text, /Double kill/)
  assert.match(appends[1].text, /Triple kill/)
  assert(commands.some((m) => m.type === 'cancel' && m.id === analyst.id))
  assert.deepEqual(
    starts.map((m) => m.id),
    lines.map((m) => m.id),
  )
  assert(starts.every((m) => m.provider === 'fish' && !m.cached && info.packets[m.id] > 0))
  assert.notEqual(starts[0].voice, starts[1].voice)
  assert.notEqual(starts[2].voice, starts[3].voice)
  assert.deepEqual(
    replies.filter((m) => m.type !== 'start'),
    [{ type: 'end', id: first.id, sent: 1 }],
  )
  assert.deepEqual([info.nodes, info.released, info.decoders], [4, 4, 4])
  assert.deepEqual([...info.posts, ...log.mp3, ...log.edge], [])

  // The cancelled analyst socket is discarded. The completed First Blood
  // socket serves the next lead, alongside a second active Fish session.
  const [quiet, solo, chain, aside] = log.takes
  assert.equal(log.connections, 3)
  assert.equal(solo.socket, chain.socket)
  assert.notEqual(chain.socket, aside.socket)
  assert.deepEqual(
    log.takes.map((t) => t.speaker),
    lines.map((m) => m.speaker),
  )
  assert.deepEqual(
    log.takes.map((t) => t.flush),
    [0, 1, 3, 0],
  )
  assert(solo.finished && quiet.cancelled && chain.cancelled && aside.cancelled)
  // Compare every billable dispatch against its plain browser request. Two
  // short reaction clauses travel as one directed static Fish text event.
  for (const [index, take] of log.takes.entries()) {
    const requests = take === chain ? [rapid, ...appends] : [lines[index]]
    assert.equal(take.text.length, requests.length)
    for (const [i, request] of requests.entries()) {
      for (const { text } of request.clauses ?? [request]) {
        assert.equal(plainLine(text), text)
        assert(take.text[i].includes(text))
      }
    }
  }
  const overlap = heard.trail - heard.first
  assert(overlap > 240 && overlap < 420, 'analyst must trail off during the lead')
  const duck = info.duck / info.base
  assert(duck > 0.2 && duck < 0.55, 'expected about -9 dB after 70 ms')
  assert(Math.abs(heard.double - heard.rapid - 360) < 100, 'second calibration level out of sequence')
  assert(Math.abs(heard.triple - heard.rapid - 640) < 100, 'third calibration level out of sequence')
  assert(Math.abs(heard.reaction - heard.triple) < 150, 'reaction missed the audible escalation')
  assert(heard.both >= Math.max(heard.triple, heard.reaction))
  assert(heard.reaction >= ticks.triple.at, 'cohost spoke before the peak')
  assert(info.peak > 0 && info.peak < 1)
}

function checkBuffered(log, info) {
  assert.deepEqual([...info.commands, ...log.takes, ...log.edge], [])
  assert.deepEqual([info.decoders, info.nodes], [0, 0])
  const { posts } = info
  assert.deepEqual(
    posts.slice(0, 3).map((m) => m.speaker),
    ['cohost', 'lead', 'lead'],
  )
  assert.match(posts[1].text, /^Hold that thought, First blood for .*Nova!$/)
  assert.match(posts[2].text, /Milo drops /)
  assert.equal(new Set(posts.map((m) => m.text)).size, posts.length)
  assert.deepEqual(
    log.mp3.map((m) => m.speaker),
    posts.map((m) => m.speaker),
  )
  for (const [i, post] of posts.entries())
    for (const { text } of post.clauses ?? [post]) assert(log.mp3[i].text.includes(text))
}

async function exercise(page, live, mode) {
  await page.waitForFunction(
    (live) => !window.speech.needsGesture && (!live || window.sockets[0]?.readyState === WebSocket.OPEN),
    live,
  )
  const before = await page.evaluate(() => [
    window.sockets.length,
    window.info.commands.length,
    window.info.posts.length,
  ])
  assert.deepEqual(before, [live ? 1 : 0, 0, 0], 'silent match preconnect')

  const quiet = await page.evaluate(() => window.play('wave'))
  assert.equal(quiet.turns[0].speaker, 'cohost')
  assert.equal(quiet.priority, 0)
  await page.waitForFunction(
    () =>
      window.tv.floor?.speaker === 'cohost' &&
      window.audio.currentTime * 1000 > window.info.heard.analyst + 720,
  )
  const first = await page.evaluate(() => window.play('first'))
  assert.match(first.title, /First blood/)
  await page.waitForFunction(() => window.info.heard.first && window.tv.floor?.speaker === 'lead')
  // Leave the compressor lookahead and any queued meter readings behind.
  await page.waitForFunction(() => {
    const { tv, speech, audio, info } = window
    return !tv.floor && !speech.breath && !speech.current && audio.currentTime * 1000 > info.heard.last + 100
  })

  // Each follow-up gets its own frame, four simulation ticks apart. Wait
  // for the real opener to be on air before attempting the first append.
  await page.evaluate(() => window.play('rapid'))
  for (const [previous, next] of [
    ['rapid', 'double'],
    ['double', 'triple'],
  ]) {
    await page.waitForFunction(
      (key) => window.info.heard.rapid && window.audio.currentTime * 1000 >= window.info.ticks[key].at + 200,
      previous,
    )
    const call = await page.evaluate((key) => window.play(key), next)
    assert.match(call.title, next === 'double' ? /Double kill/ : /Triple kill/)
  }
  if (live) {
    await page.waitForFunction(() => {
      const { heard } = window.info
      const { lead, cohost } = window.speech.watermark
      return (
        heard.both >= Math.max(heard.triple, heard.reaction) + 60 &&
        lead.samples > 0 &&
        cohost.samples > 0 &&
        window.tv.floor?.speaker === 'lead'
      )
    })
  }
  await page.evaluate((mode) => {
    window.info.cut = window.audio.currentTime * 1000
    if (mode === 'mute') window.tv.setVoice(false)
    else window.speech.nextRound()
  }, mode)
  // Observe past the fight's 850 ms append window, including stale callbacks.
  await page.waitForTimeout(950)
  return page.evaluate(() => {
    const { speech, audio, tv, info, mixer, decoders } = window
    info.pending = !!(
      tv.floor ||
      speech.current ||
      speech.next ||
      speech.fight ||
      speech.ahead ||
      speech.reply ||
      speech.retiring ||
      speech.aside ||
      speech.reaction
    )
    info.timers = [...window.timers.values()]
    info.tracks = mixer.tracks.size
    info.remaining = speech.watermark.lead.samples + speech.watermark.cohost.samples
    info.decoders = decoders.length
    info.openDecoders = decoders.filter((d) => d.state !== 'closed').length
    info.state = audio.state
    info.connections = window.sockets.length
    info.closed = window.sockets.every((s) => s.readyState === WebSocket.CLOSED)
    speech.dispose()
    return info
  })
}

async function run(driver, mode) {
  const log = { connections: 0, takes: [], mp3: [], edge: [] }
  const errors = []
  const page = await driver.newPage()
  page.setDefaultTimeout(8000)
  const host = await fixture(root, log)
  try {
    watchBrowser(page, host.site, errors)
    await page.addInitScript(observe)
    const response = await page.goto(host.site)
    assert.match(response.headers()['content-security-policy'], /default-src 'self'/)
    await page.click('button')
    const live = await page.evaluate(joinMatch, frame)
    if (!live) {
      assert(useWebkit, 'Chromium failed to prepare live Opus')
      console.log(
        'WebKit LiveOutput.prepare unavailable. Measuring MP3 openers.',
        'Live append and pool checks require Opus/worklet support.',
      )
    }
    const info = await exercise(page, live, mode)
    await page.waitForFunction(() => window.audio.state === 'closed')
    assert.deepEqual([...errors, ...info.errors], [])
    assert.deepEqual(info.timers, [], 'stale TV timeout')
    assert.equal(info.connections, Number(live))
    assert(info.closed, 'live socket must close on reset')
    assert.deepEqual([info.pending, info.tracks, info.remaining, info.openDecoders], [false, 0, 0, 0])
    assert.equal(info.state, mode === 'mute' ? 'closed' : 'running')
    assert(info.heard.last < info.cut + 80, 'stale audio after teardown')
    if (live) checkLive(log, info)
    else checkBuffered(log, info)

    const times = {}
    for (const key of live ? ['first', 'rapid', 'double', 'triple', 'reaction'] : ['first', 'rapid']) {
      const { tick, at } = info.ticks[key === 'reaction' ? 'triple' : key]
      const ms = Math.round((info.heard[key] - at) * 10) / 10
      assert(ms >= 0 && ms < 750, key + ' event to sample: ' + ms + ' ms')
      times[key] = { tick, ms }
    }
    if (live) {
      times.analystTrailMs = Math.round(info.heard.trail - info.heard.first)
      times.reactionFromTripleMs = Math.round(info.heard.reaction - info.heard.triple)
    }
    console.log(mode, live ? 'Opus' : 'MP3', info.meter, JSON.stringify(times))
  } catch (error) {
    console.error(mode, log, errors, await page.evaluate(() => window.info).catch(() => {}))
    throw error
  } finally {
    await page.close()
    await host.close()
  }
}

let driver
try {
  await provision(root)
  driver = useWebkit
    ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
    : await browser()
  console.log(driver.browserType().name(), driver.version(), 'instant TV loopback')
  for (const mode of ['mute', 'rematch']) await run(driver, mode)
} finally {
  await driver?.close()
  await rm(root, { recursive: true, force: true })
}
