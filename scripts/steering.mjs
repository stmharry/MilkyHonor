// node --import tsx scripts/steering.mjs (also with MOBILE_WEBKIT=1).
// Both providers are always local, even with real credentials in the environment.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decode, encode } from '@msgpack/msgpack'
import { build } from 'esbuild'
import { webkit } from 'playwright'
import { WebSocket, WebSocketServer } from 'ws'
import { hostPolicy } from '../server/access.ts'
import { Auth } from '../server/auth.ts'
import { FishAudio } from '../server/fish.ts'
import { FishBudget } from '../server/fish-budget.ts'
import { createHost } from '../server/http.ts'
import { SpeechCache } from '../server/tts.ts'
import { plainLine } from '../src/broadcast/voice-line.ts'
import { Game } from '../src/sim/game.ts'
import { browser, watchBrowser } from './browser.mjs'

const useWebkit = process.env.MOBILE_WEBKIT === '1'
const mp3 = await readFile('public/voices/frog/select.mp3')
const frame = new Game({ mode: 'classic', players: [], seed: 38 }).world
const root = await mkdtemp(join(tmpdir(), 'milky-steering-'))

async function provision() {
  await mkdir(join(root, 'assets'))
  await copyFile('public/assets/booth-pcm-v1.js', join(root, 'assets/booth-pcm-v1.js'))
  await writeFile(
    join(root, 'index.html'),
    '<link rel="icon" href="data:,"><button>Enable</button><script type="module" src="./tv.js"></script>',
  )
  // Observe every render quantum after the real mixer, independently of main-thread stalls.
  await writeFile(
    join(root, 'meter.js'),
    `
    registerProcessor('meter', class extends AudioWorkletProcessor {
      process([[pcm]]) {
        if (pcm?.some(x => Math.abs(x) > 0.002)) {
          this.port.postMessage([currentFrame, pcm.length])
        }
        return true
      }
    })
  `,
  )
  await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
        import { Reporter } from './src/broadcast/reporter.ts'
        import { CommentarySpeech } from './src/broadcast/speech.ts'
        import { LiveOutput } from './src/broadcast/live-output.ts'
        window.speech = new CommentarySpeech('en', location.origin.replace('http', 'ws') + '/ws')
        window.tv = new Reporter('en', speech, 38, 'balanced')
        document.querySelector('button').onclick = () => {
          tv.setVoice(true)
          window.prepared = LiveOutput.prepare(speech.audio)
        }
      `,
    },
    outfile: join(root, 'tv.js'),
    platform: 'browser',
    format: 'esm',
    bundle: true,
  })
}

// Continuous 1 kHz calibration signal at 24 kHz. Deliberately split the
// continuation across Opus frame boundaries to catch padding at each flush.
const opening = Buffer.alloc(1100 * 48)
for (let i = 0; i < opening.length / 2; i++) opening.writeInt16LE(4000 * Math.sin((i * Math.PI) / 12), i * 2)
const continuation = opening.subarray(0, 337 * 48)

function loopback(upstream, name, log) {
  upstream.on('connection', (ws) => {
    log.connections++
    ws.on('message', (bytes) => {
      const { event, text } = decode(bytes)
      log.events.push(event)
      if (event === 'text') log.text.push(text)
      if (event === 'flush') {
        if (name === 'lost') {
          if (log.text.length === 2) upstream.emit('billed')
          return
        }
        const audio = log.text.length === 1 ? opening : continuation
        ws.send(encode({ event: 'audio', audio }))
      }
      if (event === 'stop') ws.send(encode({ event: 'finish', reason: 'stop' }))
    })
  })
  const fish = new FishAudio(
    { apiKey: 'loopback', model: 's3-pro', latency: 'balanced', voice: 'b'.repeat(32) },
    async (_, request) => {
      log.mp3.push(JSON.parse(request.body).text)
      return new Response(mp3, { headers: { 'Content-Type': 'audio/mpeg' } })
    },
    3800,
    new FishBudget(name === 'budget' ? { FISH_BURST_CALLS: '1' } : {}),
    (_, options) => new WebSocket('ws://127.0.0.1:' + upstream.address().port, options),
  )
  const edge = async (_, text) => {
    log.edge.push(text)
    return mp3
  }
  const cache = new SpeechCache(edge, 1000, 20, 1 << 20, name === 'edge' ? undefined : fish, false)
  const policy = hostPolicy({})
  return createHost(root, () => assert.fail(), new Set(), cache, undefined, policy, new Auth(policy, {}))
}

function observe(buffered) {
  const info = (window.info = {
    commands: [],
    replies: [],
    posts: [],
    errors: [],
    packets: 0,
    clips: 0,
    contexts: 0,
    decoders: 0,
    worklets: 0,
    fades: 0,
    samples: 0,
    gap: 0,
  })
  document.addEventListener('securitypolicyviolation', (e) => info.errors.push(e.violatedDirective))
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: undefined })
  if (buffered) Object.defineProperty(window, 'AudioDecoder', { value: undefined })
  const fetch = window.fetch
  window.fetch = (url, options) => {
    info.posts.push({
      ...JSON.parse(options.body),
      fallback: new Headers(options.headers).get('X-TTS-Fallback'),
    })
    return fetch(url, options)
  }
  window.WebSocket = class extends WebSocket {
    constructor(...args) {
      super(...args)
      window.socket = this
      this.addEventListener('message', ({ data }) => {
        if (typeof data === 'string') return info.replies.push(JSON.parse(data))
        if (data.byteLength !== 94 || new DataView(data).getUint32(0) !== info.commands[0].id)
          info.errors.push('invalid Opus frame')
        info.packets++
      })
    }
    send(data) {
      info.commands.push(JSON.parse(data))
      super.send(data)
    }
  }
  if (window.AudioDecoder)
    window.AudioDecoder = class extends AudioDecoder {
      constructor(options) {
        super(options)
        info.decoders++
      }
    }
  if (window.AudioWorkletNode)
    window.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(audio, name, opts) {
        super(audio, name, opts)
        this.addEventListener('processorerror', () => info.errors.push(name))
        this.port.addEventListener('messageerror', () => info.errors.push(name))
        if (name !== 'booth-pcm-v1') return
        info.worklets++
        const post = this.port.postMessage.bind(this.port)
        this.port.postMessage = (data, ...args) => {
          if (data instanceof Float32Array) info.samples += data.length
          if (data && Object.hasOwn(data, 'stop')) info.fades++
          post(data, ...args)
        }
      }
    }
  window.AudioContext = class extends AudioContext {
    constructor(...args) {
      super(...args)
      info.contexts++
    }
    createBufferSource() {
      const node = super.createBufferSource()
      node.addEventListener('ended', () => {
        if (node.buffer?.length > 1) info.clips++
      })
      return node
    }
    createDynamicsCompressor() {
      return (window.bus = super.createDynamicsCompressor())
    }
  }
}

async function joinMatch(frame) {
  const live = await window.prepared
  const { tv, speech, info, bus } = window
  const audio = speech.audio
  if (live) {
    await audio.audioWorklet.addModule('./meter.js')
    const meter = new AudioWorkletNode(audio, 'meter')
    bus.connect(meter).connect(audio.destination)
    meter.port.onmessage = ({ data: [at, size] }) => {
      info.gap = Math.max(info.gap, at - (info.end ?? at))
      info.begin ??= at
      info.end = at + size
    }
    window.audible = () => !!info.end
  } else {
    const analyser = audio.createAnalyser()
    bus.connect(analyser)
    const pcm = new Float32Array(analyser.fftSize)
    window.audible = () => {
      analyser.getFloatTimeDomainData(pcm)
      return pcm.some((x) => Math.abs(x) > 0.002)
    }
  }
  const [killer, ally] = frame.roster.filter((u) => u.team === 0)
  const red = frame.roster.filter((u) => u.team === 1)
  Object.assign(killer, { bot: false, name: '[urgent]Nova' })
  const timeline = { events: [], gold: [{ time: 115, blue: 5800, red: 5900 }] }
  const kill = (time, attacker, victim, medals) => {
    const id = timeline.events.length + 1
    const { id: source, team, x, z } = attacker
    timeline.events.push({ id, time, type: 'kill', team, source, target: victim.id, x, z, ...medals })
    frame.events = timeline.events.filter((e) => e.time > time - 2)
    frame.kills[team]++
    frame.time = time
    frame.tick = Math.round(time * 20)
    return tv.update(frame, timeline).at(-1)
  }
  const history = kill(116, red[2], ally, { first: true })
  window.play = (n) => {
    if (n === 'shutdown') return kill(120.2, red[1], killer, { shutdown: 4 })
    return kill(120 + n / 10, killer, red[n - 1], { multi: n, ace: n === 5, streak: 3 + n })
  }
  return {
    live,
    history: history.id,
    silent: !speech.current && !tv.floor && !info.commands.length && !info.posts.length,
  }
}

const types = (messages) => messages.map(({ type }) => type)
const firstFlush = ['start', 'text', 'flush']
// One 24 kHz int16 byte corresponds to one 48 kHz decoded sample.
const inputSamples = (count) => opening.length + continuation.length * (count - 1)

function checkBuffered(name, log, info, clauses) {
  const copy = clauses.map(({ text }) => text)
  assert.deepEqual(
    info.posts.map(({ text }) => text),
    copy,
  )
  assert(info.posts.every(({ text, clauses }) => !clauses && plainLine(text) === text))
  assert.deepEqual([info.clips, info.decoders, info.worklets], [copy.length, 0, 0])
  assert.deepEqual(log.events, name === 'lost' ? [...firstFlush, 'text', 'flush'] : [])
  assert.deepEqual(log.edge, name === 'mp3' ? [] : copy)
  if (name === 'mp3') {
    assert.deepEqual(info.commands, [])
    assert.equal(log.mp3.length, copy.length)
    assert(log.mp3.every((line, index) => line.includes(copy[index])))
  } else {
    assert.deepEqual(log.mp3, [], 'unexpected Fish rebuy')
    if (name === 'lost') {
      assert.deepEqual(types(info.commands), ['open', 'append'])
      assert(info.posts.every(({ fallback }) => fallback === 'edge'))
    }
  }
}

function checkLive(name, log, info, clauses) {
  const cancel = name === 'mute' || name === 'rematch' || name === 'disconnect'
  const { packets, samples } = info
  const opener = info.commands[0].id
  const commands = info.commands.filter((m) => m.id === opener)
  const replies = info.replies.filter((m) => m.id === opener)
  const [start, end] = replies
  // This host deliberately has no second voice. A peak may try a single
  // interjection, but it must never buy an MP3 or duplicate the lead.
  const other = info.commands.filter((m) => m.id !== opener)
  const refused = info.replies.filter((m) => m.id !== opener)
  if (name === 'shutdown' || name === 'penta') {
    assert.deepEqual(other.map((m) => [m.type, m.speaker]), [['speak', 'cohost']])
    assert.deepEqual(refused, [{ type: 'error', id: other[0].id, code: 'mp3' }])
  } else assert.deepEqual([...other, ...refused], [])
  assert.deepEqual([log.connections, info.decoders, info.worklets], [1, 1, 1])
  assert.deepEqual([...info.posts, ...log.mp3, ...log.edge], [])
  assert.deepEqual(types(commands), [
    'open',
    ...clauses.slice(1).map(() => 'append'),
    ...(name === 'disconnect' ? [] : [cancel ? 'cancel' : 'close']),
  ])
  assert.deepEqual(types(replies), cancel ? ['start'] : ['start', 'end'])
  assert([...commands, ...replies].every(({ id }) => id === start.id))
  assert.equal(commands[0].speaker, 'lead')
  assert.equal(start.cached, false)
  assert.deepEqual(log.events, [
    'start',
    ...clauses.flatMap(() => ['text', 'flush']),
    ...(cancel ? [] : ['stop']),
  ])
  for (const [i, { text, mood, cue }] of clauses.entries()) {
    assert.equal(plainLine(text), text)
    assert.equal(commands[i].text, text)
    assert.equal(commands[i].mood, mood)
    assert.equal(commands[i].cue, cue)
    assert(log.text[i].includes('[' + (cue === 'cheer' ? 'cheering' : cue) + ']'))
    assert(log.text[i].includes(text))
  }
  assert.equal(info.fades, Number(cancel))
  if (cancel) return
  assert.equal(end.sent, clauses.length)
  if (name === 'shutdown') assert.equal(commands[1].cue, 'gasp')
  else assert(commands.slice(1, -1).every(({ cue }) => cue === 'fast' || cue === 'cheer'))
  assert.equal(packets, Math.ceil((inputSamples(clauses.length) + start.preSkip) / 960))
  assert.equal(samples, packets * 960 - start.preSkip)
  assert.equal(info.gap, 0, 'silent render quantum inside a continuous take')
  const control = replies.reduce((sum, msg) => sum + Buffer.byteLength(JSON.stringify(msg)) + 4, 0)
  assert((packets * 96 + control) / (packets * 0.02) <= 6000)
}

async function steer(name, page, upstream, clauses) {
  if (name === 'disconnect') {
    // A line already on air may fade. It may never be requested again.
    await page.evaluate(() => window.socket.close())
    await page.waitForFunction(() => !window.tv.floor && !window.speech.breath)
    return
  }
  if (name === 'budget') {
    clauses.push(await page.evaluate(() => window.play(2).fight.next))
    await page.waitForFunction(() => window.info.clips === 1 && !window.tv.floor)
    return
  }
  if (name === 'mute' || name === 'rematch') {
    const [ws] = upstream.clients
    const closed = once(ws, 'close', { signal: AbortSignal.timeout(5000) })
    await page.evaluate(
      (mute) => (mute ? window.tv.setVoice(false) : window.speech.nextRound()),
      name === 'mute',
    )
    return closed
  }
  if (name === 'shutdown') {
    const flip = await page.evaluate(() => window.play('shutdown'))
    assert.match(flip.title, /Shutdown/)
    clauses.push(flip.fight.reversal)
  } else {
    const kills = await page.evaluate(() => [2, 3, 4, 5].map(window.play))
    assert.match(kills.at(-1).title, /Penta kill.*Ace/)
    clauses.push(...kills.map((call) => call.fight.next))
  }
  // Wait for both drain and post-compressor coverage to within one Opus packet.
  await page.waitForFunction((samples) => {
    const { info, speech, tv } = window
    return !tv.floor && ((info.end - info.begin) * 48000) / speech.audio.sampleRate >= samples - 960
  }, inputSamples(clauses.length))
}

async function run(driver, name) {
  const page = await driver.newPage()
  page.setDefaultTimeout(12000)
  const errors = []
  const log = { connections: 0, events: [], text: [], mp3: [], edge: [] }
  const upstream = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  let host
  try {
    await once(upstream, 'listening')
    host = loopback(upstream, name, log)
    host.server.listen(0, '127.0.0.1')
    await once(host.server, 'listening')
    const site = 'http://127.0.0.1:' + host.server.address().port
    watchBrowser(page, site, errors)
    await page.addInitScript(observe, name === 'mp3')
    const response = await page.goto(site)
    assert.match(response.headers()['content-security-policy'], /default-src 'self'/)
    await page.click('button')
    const { live, silent, history } = await page.evaluate(joinMatch, frame)
    assert.equal(history, 1)
    assert(silent, 'a mid-game join must only rebuild the ticker')
    assert.deepEqual(errors, [])
    if (name === 'penta' && !live) {
      assert.deepEqual(await page.evaluate(() => window.info.errors), [])
      assert(useWebkit, 'Chromium failed to prepare Opus')
      console.log('WebKit has no native Opus/worklet path. Checking buffered playback.')
      return false
    }
    await page.waitForFunction(() => !window.speech.needsGesture)
    const lost = name === 'lost'
    const clauses = [await page.evaluate(() => window.play(1).fight.open)]
    if (lost) {
      const [, second] = await Promise.all([
        once(upstream, 'billed', { signal: AbortSignal.timeout(8000) }),
        page.evaluate(() => window.play(2).fight.next),
      ])
      clauses.push(second)
      // No error code or audio. The TV cannot know whether Fish charged.
      await page.evaluate(() => window.socket.close())
    }
    const heard = await page.waitForFunction(() => {
      const { tv, speech } = window
      if (tv.floor && window.audible())
        return { mode: tv.voiceMode, speaker: tv.floor.speaker, samples: speech.watermark.lead.samples }
    })
    const onAir = await heard.jsonValue()
    assert.equal(onAir.speaker, 'lead')
    assert.equal(onAir.mode, name === 'edge' || lost ? 'neural' : 'fish')
    const fallback = lost || name === 'mp3' || name === 'edge'
    if (fallback) {
      if (!lost) clauses.push((await page.evaluate(() => window.play(2))).fight.next)
      await page.waitForFunction((n) => window.info.clips >= n && !window.tv.floor, clauses.length)
    } else {
      assert(onAir.samples > 0)
      assert.deepEqual(log.events, firstFlush, 'audio must play before stop or any continuation')
      await steer(name, page, upstream, clauses)
    }
    const info = await page.evaluate(() => {
      const { info, tv, speech } = window
      info.remaining = speech.watermark.lead.samples + speech.watermark.cohost.samples
      info.playing = !!tv.floor
      speech.dispose()
      return info
    })
    assert.deepEqual([...errors, ...info.errors], [])
    assert.deepEqual([info.contexts, info.remaining, info.playing], [1, 0, false])
    if (name === 'budget') {
      assert.deepEqual(types(info.commands), ['open', 'append'])
      assert.deepEqual(types(info.replies), ['start', 'end'])
      assert.equal(info.replies[1].sent, 1)
      assert.deepEqual(log.events, [...firstFlush, 'stop'])
      assert.equal(info.posts.length, 1)
      assert.equal(info.posts[0].fallback, 'edge')
      assert.deepEqual(log.edge, [clauses[1].text])
      assert.deepEqual(log.mp3, [])
    } else if (fallback) checkBuffered(name, log, info, clauses)
    else checkLive(name, log, info, clauses)
    console.log(name, types(info.commands).join(' '), info.packets, 'packets,', info.clips, 'buffered takes')
    return live
  } catch (error) {
    console.error(name, log, errors, await page.evaluate(() => window.info).catch(() => {}))
    throw error
  } finally {
    await page.close()
    await host?.close()
    for (const ws of upstream.clients) ws.terminate()
    upstream.close()
  }
}

let driver
try {
  await provision()
  driver = useWebkit
    ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
    : await browser()
  console.log(driver.browserType().name(), driver.version(), 'loopback TV')
  if (await run(driver, 'penta'))
    for (const name of ['shutdown', 'mute', 'rematch', 'lost', 'disconnect', 'budget']) await run(driver, name)
  await run(driver, 'mp3')
  await run(driver, 'edge')
} finally {
  await driver?.close()
  await rm(root, { recursive: true, force: true })
}
