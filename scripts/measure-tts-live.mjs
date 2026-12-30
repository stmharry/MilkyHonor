// Compare the same recording, same upstream completion time and same mixer.
// LIVE_FISH=1 opts into two paid, uncached calls with public copy.
// WARM_FISH=1 with LIVE_FISH=1 adds one short warm-up sentence.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { decode, encode } from '@msgpack/msgpack'
import { build } from 'esbuild'
import { webkit } from 'playwright'
import { WebSocket, WebSocketServer } from 'ws'
import { hostPolicy } from '../server/access.ts'
import { FishAudio } from '../server/fish.ts'
import { FishBudget } from '../server/fish-budget.ts'
import { createHost } from '../server/http.ts'
import { SpeechCache } from '../server/tts.ts'
import { browser } from './browser.mjs'

const paid = process.env.LIVE_FISH === '1'
const warm = paid && process.env.WARM_FISH === '1'
const useWebkit = process.env.MOBILE_WEBKIT === '1'
const root = await mkdtemp(join(tmpdir(), 'milky-tts-'))
const mp3 = await readFile('public/voices/frog/select.mp3')
const step = 125
const finish = 600
const counts = { live: 0, http: 0, edge: 0, cancelled: 0 }
const publicText = '中路开团，蓝方拿下双杀！'
let pcm, upstream, host, driver

async function provision() {
  await mkdir(join(root, 'assets'))
  await copyFile('public/assets/booth-pcm-v1.js', join(root, 'assets/booth-pcm-v1.js'))
  await writeFile(
    join(root, 'index.html'),
    '<button>Enable</button><script src="./probe.js" type="module"></script>',
  )
  await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
      import { CommentarySpeech } from './src/broadcast/speech.ts'
      import { LiveOutput } from './src/broadcast/live-output.ts'
      window.probe = new CommentarySpeech('tw', location.origin.replace('http', 'ws') + '/ws')
      document.querySelector('button').onclick = () => {
        probe.setVoice(true)
        window.prepared = LiveOutput.prepare(probe.audio)
      }
    `,
    },
    outfile: join(root, 'probe.js'),
    platform: 'browser',
    format: 'esm',
    bundle: true,
  })
}

async function fixture() {
  const server = (upstream = new WebSocketServer({ host: '127.0.0.1', port: 0 }))
  await once(server, 'listening')
  server.on('connection', (ws) => {
    let text
    ws.on('message', async (bytes) => {
      const message = decode(bytes)
      if (message.event === 'text') text = message.text
      if (message.event !== 'stop') return
      counts.live++
      if (text.includes('reject')) {
        ws.send(encode({ event: 'error', code: 500 }))
        return
      }
      if (text.includes('cancel'))
        ws.on('close', () => {
          counts.cancelled++
        })
      const start = performance.now()
      for (let i = 0; i < 5; i++) {
        await wait(Math.max(0, start + step + i * 100 - performance.now()))
        if (ws.readyState !== WebSocket.OPEN) return
        const audio = pcm.subarray(Math.floor((i * pcm.length) / 5), Math.floor(((i + 1) * pcm.length) / 5))
        ws.send(encode({ event: 'audio', audio }))
        if (text.includes('cancel')) return // Hold EOF until the TV releases its floor.
      }
      await wait(Math.max(0, start + finish - performance.now()))
      if (ws.readyState === WebSocket.OPEN) ws.send(encode({ event: 'finish', reason: 'stop' }))
    })
  })
  return new FishAudio(
    {
      apiKey: 'in-process',
      model: 's3-pro',
      latency: 'balanced',
      voice: 'b'.repeat(32),
      cohosts: { shared: ['c'.repeat(32)] },
    },
    async () => {
      counts.http++
      await wait(finish)
      return new Response(mp3, { headers: { 'Content-Type': 'audio/mpeg' } })
    },
    3800,
    new FishBudget({}),
    (_, opts) => new WebSocket('ws://127.0.0.1:' + server.address().port, opts),
  )
}

async function open(fish, disk = false) {
  const speech = new SpeechCache(
    async () => {
      counts.edge++
      if (paid) throw Error('No live provider')
      return mp3
    },
    1000,
    20,
    1 << 20,
    fish,
    disk,
  )
  host = createHost(root, () => assert.fail(), new Set(), speech, undefined, hostPolicy({}))
  host.server.listen(0, '127.0.0.1')
  await once(host.server, 'listening')
}

// Tap the actual post-compressor samples. No fake clocks, audio nodes or decoder.
function observe(disable) {
  const info = (window.info = {
    samples: 0,
    frames: 0,
    bytes: 0,
    control: 0,
    posts: 0,
    sockets: 0,
    errors: 0,
  })
  if (disable) Object.defineProperty(window, 'AudioDecoder', { value: undefined, configurable: true })
  const delta = () => Math.round((performance.now() - info.start) * 10) / 10
  document.addEventListener('securitypolicyviolation', () => info.errors++)
  const real = window.fetch
  window.fetch = async (...args) => {
    info.posts++
    const result = await real(...args)
    info.response = delta()
    return result
  }
  window.WebSocket = class extends WebSocket {
    constructor(url, ...args) {
      super(url, ...args)
      info.sockets++
      this.addEventListener('message', ({ data }) => {
        if (typeof data === 'string') {
          const packet = JSON.parse(data)
          if (packet.type === 'start') info.cached = packet.cached
          if (packet.type === 'end') info.eof = delta()
          info.control += data.length + (data.length <= 125 ? 2 : 4)
        } else {
          info.first ??= delta()
          info.frames++
          info.bytes += data.byteLength + 2
          if (data.byteLength !== 94) info.errors++
        }
      })
    }
  }
  window.AudioContext = class extends AudioContext {
    createDynamicsCompressor() {
      const node = super.createDynamicsCompressor()
      const analyser = this.createAnalyser()
      analyser.fftSize = 1024
      node.connect(analyser)
      const data = new Float32Array(analyser.fftSize)
      const timer = setInterval(() => {
        if (this.state === 'closed') return clearInterval(timer)
        if (!info.start) return
        const reading = window.probe.watermark.lead
        info.samples = Math.max(reading.samples, info.samples)
        if (reading.ms !== reading.samples / 48) info.errors++
        if (
          window.probe.floor?.speaker === 'cohost' &&
          reading.samples &&
          window.probe.watermark.cohost.samples
        )
          info.overlap = true
        if (info.output) return
        analyser.getFloatTimeDomainData(data)
        if (data.some((value) => Math.abs(value) > 0.001)) {
          info.output = delta()
          info.mode = window.probe.mode
          info.floor = window.probe.floor?.speaker
        }
      }, 4)
      return node
    }
  }
}

async function run(text, disable = false, cancel = false, primer = false) {
  const errors = []
  const page = await driver.newPage()
  try {
    page.on('pageerror', (error) => errors.push(error.name))
    page.on('console', (event) => {
      if (event.type() === 'error') errors.push(event.text().slice(0, 100))
    })
    await page.addInitScript(observe, disable)
    const res = await page.goto('http://127.0.0.1:' + host.server.address().port)
    assert.match(res.headers()['content-security-policy'], /default-src 'self'/)
    if (!pcm && !paid) {
      const samples = await page.evaluate(async (data) => {
        const ctx = new OfflineAudioContext(1, 1, 24000)
        const clip = await ctx.decodeAudioData(Uint8Array.from(atob(data), (x) => x.charCodeAt(0)).buffer)
        const raw = Int16Array.from(clip.getChannelData(0), (x) =>
          Math.round(Math.min(1, Math.max(-1, x)) * 32767),
        )
        return btoa(Array.from(new Uint8Array(raw.buffer), (x) => String.fromCharCode(x)).join(''))
      }, mp3.toString('base64'))
      pcm = Buffer.from(samples, 'base64')
    }
    await page.click('button')
    const support = await page.evaluate(() => window.prepared)
    if (paid && !disable && !support) throw Error('Browser cannot stream Opus')
    await page.waitForFunction(() => !window.probe.needsGesture)
    if (primer) {
      await page.evaluate(() => {
        window.info.start = performance.now()
        window.probe.speak({ id: 6, spoken: '開戰！', mood: 'calm' }, 2)
      })
      await page.waitForFunction(() => !!window.info.output && !window.probe.floor, null, { timeout: 12000 })
      await page.waitForTimeout(200)
      const first = await page.evaluate(() => {
        const info = window.info
        const result = { first: info.first, output: info.output, eof: info.eof, mode: info.mode }
        for (const key of ['first', 'output', 'eof', 'start', 'mode', 'floor', 'cached']) delete info[key]
        info.frames = info.control = info.bytes = info.samples = 0
        return result
      })
      console.log('warmup', JSON.stringify(first))
      assert.equal(first.mode, 'fish')
      assert(first.eof)
    }
    await page.evaluate((spoken) => {
      const turns =
        spoken === 'duet'
          ? [
              { speaker: 'lead', text: 'Opening', mood: 'tense' },
              { speaker: 'cohost', text: 'Handoff', mood: 'hype' },
            ]
          : undefined
      window.info.start = performance.now()
      window.probe.speak({ id: 7, spoken, mood: 'tense', turns }, 2)
    }, text)
    try {
      await page.waitForFunction(() => !!window.info.output, null, { timeout: 11500 })
      if (cancel) {
        await page.evaluate(() => window.probe.nextRound())
        await page.waitForTimeout(100)
      }
      await page.waitForFunction(() => !window.probe.floor, null, { timeout: 15000 })
    } catch (err) {
      console.error('Audio probe', await page.evaluate(() => window.info), errors)
      throw err
    }
    const result = await page.evaluate(() => {
      const { start, ...info } = window.info
      info.remaining = window.probe.watermark.lead.samples
      window.probe.dispose()
      return info
    })
    assert.deepEqual(errors, [])
    assert.equal(result.errors, 0)
    assert.equal(result.floor, 'lead')
    assert.equal(result.remaining, 0)
    if (!support) {
      assert.equal(result.sockets, 0)
      assert.equal(result.posts, 1)
    } else {
      assert.equal(result.sockets, 1)
      if (text.includes('reject')) {
        assert.equal(result.mode, 'neural')
        assert.equal(result.posts, 1)
      } else {
        assert.equal(result.posts, 0)
        assert(result.frames >= 3 && result.samples > 0)
        if (cancel) assert.equal(result.eof, undefined)
        else if (!result.cached) assert(result.output < result.eof, JSON.stringify(result))
      }
    }
    if (!text.includes('reject')) assert.equal(result.mode, 'fish')
    if (text === 'duet')
      assert.equal(result.overlap, true, 'cohost must pick up while lead is still draining')
    console.log(text === publicText ? 'provider' : text, JSON.stringify(result))
    return result
  } finally {
    await page.close()
  }
}

const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
try {
  await provision()
  driver = useWebkit
    ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
    : await browser()
  console.log(
    driver.browserType().name(),
    driver.version(),
    paid ? 'Fish live sample' : 'local reference, first 125 ms, complete 600 ms',
  )
  const fish = paid ? FishAudio.configured() : await fixture()
  assert(fish?.supportsLive)
  const second = paid ? FishAudio.configured() : fish
  if (paid) {
    // Same initial delivery settings in both arms. No external requests on
    // a cache replay or fallback, even if the cache volume becomes unavailable.
    const deny = async () => {
      throw Error('No duplicate provider dispatch')
    }
    const send = fish.request.bind(fish)
    const stream = second.stream.bind(second)
    fish.stream = second.request = deny
    fish.request = (...args) => {
      fish.request = deny
      return send(...args)
    }
    let remaining = warm ? 2 : 1
    second.stream = (...args) => {
      if (!--remaining) second.stream = deny
      return stream(...args)
    }
  }
  const disk = join(root, 'cache')
  const http = [],
    opus = []
  const rounds = paid ? 1 : 3
  await open(fish)
  for (let i = 0; i < rounds; i++) http.push(await run(paid ? publicText : 'buffered ' + i, true))
  await host.close()
  await open(second, disk)
  for (let i = 0; i < rounds; i++) {
    const live = await run(paid ? publicText : 'streamed ' + i, false, false, warm)
    if (!live.frames) {
      assert(useWebkit && !paid)
      console.log('Native decoder or worklet unavailable. Verified automatic MP3 playback.')
      break
    }
    opus.push(live)
  }
  if (opus.length) {
    const line = paid ? publicText : 'streamed 0'
    const ram = await run(line)
    assert.equal(ram.cached, true)
    await host.close()
    await open(fish, disk)
    const replay = await run(line)
    assert.equal(replay.cached, true)
    if (!paid) {
      await run('duet')
      const rejected = await run('reject')
      assert.equal(rejected.frames, 0)
      await run('cancel', false, true)
      assert.deepEqual(counts, { http: rounds, live: rounds + 4, edge: 1, cancelled: 1 })
    }
    const buffered = median(http.map((x) => x.output))
    const live = median(opus.map((x) => x.output))
    const bytesPerSecond = median(opus.map((x) => x.bytes / (x.frames * 0.02)))
    assert.equal(bytesPerSecond, 4800)
    const wire = median(opus.map((x) => (x.bytes + x.control) / (x.frames * 0.02)))
    assert(wire <= 6000)
    console.log(
      'TTFA',
      JSON.stringify({
        rounds,
        warm,
        buffered,
        live,
        speedup: +(buffered / live).toFixed(2),
        bytesPerSecond,
        withControls: +wire.toFixed(1),
        ramFirstPacket: ram.first,
        diskFirstPacket: replay.first,
      }),
    )
  }
} finally {
  await driver?.close()
  await host?.close()
  for (const ws of upstream?.clients ?? []) ws.terminate()
  upstream?.close()
  await rm(root, { recursive: true, force: true })
}
