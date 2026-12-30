// Exercise real 20 Hz room ticks, both WebSockets, Watch, Reporter and the
// post-compressor stereo meter. Only the game actions and provider are scripted.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { webkit } from 'playwright'
import { WebSocket } from 'ws'
import { decodeReply, encodeCommand } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { fixture, provision } from './booth-fixture.mjs'
import { browser, watchBrowser } from './browser.mjs'

const mobile = process.env.MOBILE_WEBKIT === '1'
const root = await mkdtemp(join(tmpdir(), 'milky-delayed-'))
const log = { connections: 0, takes: [], mp3: [], edge: [] }
const errors = []
const tick = 91
function engine(options) {
  const game = new Game(options)
  const w = game.world
  game.step = () => {
    w.time = ++w.tick / 20
    if (w.tick === tick) {
      log.event = Date.now()
      game.event('kill', w.roster[0], w.roster[1], { first: true, multi: 1 })
      w.kills[0]++
    }
    if (w.tick === tick + 190) log.preview = Date.now()
    if (w.tick === tick + 200) log.due = Date.now()
  }
  return game
}

function subscribe(tick) {
  const info = (window.info = { errors: [], packets: 0, seen: [], commands: [] })
  const { tv, speech } = window
  document.addEventListener('securitypolicyviolation', (e) => info.errors.push(e.violatedDirective))
  window.WebSocket = class extends WebSocket {
    constructor(...args) {
      super(...args)
      if (!this.url.endsWith('/tts/live')) return
      this.addEventListener('message', () => {
        if (info.visible !== tick) info.errors.push('early audio packet')
        info.packets++
      })
    }
    send(message) {
      if (this.url.endsWith('/tts/live')) info.commands.push(JSON.parse(message).type)
      super.send(message)
    }
  }
  window.feed = window.watch({
    status() {},
    ttsToken: (token) => speech.setTtsToken(token),
    error: (code) => info.errors.push(code),
    watch(room, booth) {
      speech.setMatch(room?.phase === 'match', booth)
      if (room?.phase === 'match') info.match = !!booth
    },
    play(code, frame, timeline) {
      info.tick = frame.tick
      const at = speech.audio?.currentTime * 1000
      const calls = tv.update(frame, timeline)
      if (
        frame.tick < tick &&
        (timeline.events.some((e) => e.type === 'kill') ||
          frame.events.some((e) => e.type === 'kill') ||
          calls.some((c) => c.title.includes('First blood')))
      )
        info.errors.push('early highlight')
      if (frame.tick === tick) {
        info.visible = frame.tick
        info.at = at
        info.title = calls.at(-1).title
        info.seen = timeline.events.map((e) => e.type)
      }
    },
  })
}

async function meter() {
  const { info, speech } = window
  const audio = speech.audio
  info.live = await window.prepared
  if (audio.audioWorklet) {
    await audio.audioWorklet.addModule('./meter.js')
    const node = new AudioWorkletNode(audio, 'stereo-meter')
    speech.mixer.nodes
      .find((n) => n instanceof DynamicsCompressorNode)
      .connect(node)
      .connect(audio.destination)
    node.port.onmessage = ({ data: { lead } }) => {
      info.first ??= lead
    }
  } else {
    const analyser = audio.createAnalyser()
    speech.mixer.channels.lead.connect(analyser)
    const pcm = new Float32Array(analyser.fftSize)
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(pcm)
      if (!pcm.some((x) => Math.abs(x) > 0.002)) return
      info.first = audio.currentTime * 1000
      clearInterval(timer)
    }, 4)
  }
}

let driver, page, host, seat
try {
  await provision(root, true)
  host = await fixture(root, log, engine)
  driver = mobile
    ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
    : await browser()
  page = await driver.newPage()
  page.setDefaultTimeout(20000)
  watchBrowser(page, host.site, errors)
  const response = await page.goto(host.site)
  assert.match(response.headers()['content-security-policy'], /default-src 'self'/)
  seat = new WebSocket(host.site.replace('http', 'ws') + '/ws', { origin: host.site })
  seat.on('message', (bytes, binary) => {
    const message = decodeReply(binary ? bytes : bytes.toString())
    if (message.type === 'error') errors.push(message.code)
    if (message.type === 'room' && message.room.phase === 'lobby') seat.emit('room')
  })
  await once(seat, 'open')
  const room = once(seat, 'room', { signal: AbortSignal.timeout(4000) })
  seat.send(
    encodeCommand({
      type: 'create',
      mode: 'duel',
      pick: {
        team: 0,
        lane: 'clash',
        hero: 'frog',
        name: 'Nova',
        spell: 'flash',
      },
    }),
  )
  await room
  await page.evaluate(subscribe, tick)
  seat.send(encodeCommand({ type: 'start' }))
  // Listen after the introductory line, well before the play is prepared.
  await page.waitForFunction(() => window.info.match && window.info.tick >= 20)
  await page.click('button')
  await page.evaluate(meter)
  await page.waitForFunction(() => window.info.first !== undefined)
  const info = await page.evaluate(() => {
    window.speech.dispose()
    window.feed.dispose()
    return window.info
  })
  assert.deepEqual([...errors, ...info.errors, ...log.edge], [])
  assert.deepEqual(info.seen, ['kill'])
  assert.equal(info.visible, tick)
  assert.match(info.title, /First blood/)
  const elapsed = info.first - info.at
  assert(elapsed >= 0 && elapsed < (info.live ? 250 : 800), 'delayed frame to first sample ' + elapsed)
  assert(log.due - log.event > 9500)
  if (info.live) {
    assert.deepEqual(info.commands.slice(0, 2), ['follow', 'open'])
    assert(info.packets > 1)
    assert.deepEqual(
      [log.connections, log.takes.length, log.takes[0].text.length, log.mp3.length],
      [1, 1, 1, 0],
    )
    assert(log.takes[0].at >= log.preview && log.takes[0].audioAt < log.due)
    assert.match(log.takes[0].text[0], /First blood for Nova!/)
  } else {
    assert(mobile, 'Chromium failed to prepare live Opus')
    assert.deepEqual([log.takes.length, log.mp3.length], [0, 1])
  }
  console.log(
    driver.browserType().name(),
    driver.version(),
    info.live ? 'Opus' : 'MP3',
    JSON.stringify({
      tick,
      release: tick + 200,
      delayMs: log.due - log.event,
      synthesisLeadMs: info.live ? log.due - log.takes[0].at : 0,
      early: 0,
      frameToSampleMs: +elapsed.toFixed(1),
    }),
  )
} catch (error) {
  console.error(log, errors, await page?.evaluate(() => window.info).catch(() => {}))
  throw error
} finally {
  seat?.terminate()
  await driver?.close()
  await host?.close()
  await rm(root, { recursive: true, force: true })
}
