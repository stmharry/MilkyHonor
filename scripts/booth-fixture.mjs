// Loopback only. Exercise the actual host, Opus codec, cache and voice resolution
// even when the machine has credentials or a populated speech directory.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { decode, encode } from '@msgpack/msgpack'
import { build } from 'esbuild'
import { WebSocket, WebSocketServer } from 'ws'
import { hostPolicy } from '../server/access.ts'
import { Auth } from '../server/auth.ts'
import { FishAudio } from '../server/fish.ts'
import { FishBudget } from '../server/fish-budget.ts'
import { createHost } from '../server/http.ts'
import { SpeechCache } from '../server/tts.ts'

const lead = 'a'.repeat(32)
const cohost = 'b'.repeat(32)
const clips = {
  lead: await readFile('public/voices/frog/ultimate-2.mp3'),
  cohost: await readFile('public/voices/frog/kill.mp3'),
}

// 24 kHz mono, int16. A steered take stays continuous, with a distinct
// calibration level on each flush so the meter can locate both escalations.
function tone(hz, level, ms) {
  const pcm = Buffer.alloc(48 * ms)
  for (let i = 0; i < pcm.length / 2; i++)
    pcm.writeInt16LE(level * Math.sin((Math.PI * hz * i) / 12000), i * 2)
  return pcm
}

const analyst = tone(1500, 3500, 2400)
const firstBlood = tone(750, 3200, 1220)
const burst = [tone(750, 300, 360), tone(750, 1900, 280), tone(750, 9700, 1260)]
const reaction = tone(1500, 3500, 980)

export async function fixture(root, log, game = () => assert.fail()) {
  const provider = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  await once(provider, 'listening')
  const scripts = { cohost: [[analyst], [reaction]], lead: [[firstBlood], burst] }
  provider.on('connection', (ws) => {
    const socket = ++log.connections
    const timers = new Set()
    const later = (ms, fn) => {
      const timer = setTimeout(() => {
        timers.delete(timer)
        if (ws.readyState === WebSocket.OPEN) fn()
      }, ms)
      timers.add(timer)
    }
    let take, clauses
    ws.on('close', () => {
      for (const timer of timers) clearTimeout(timer)
      if (take && !take.finished) take.cancelled = true
    })
    ws.on('message', (bytes) => {
      const { event, request, text } = decode(bytes)
      if (event === 'start') {
        const speaker = request.reference_id === cohost ? 'cohost' : 'lead'
        clauses = scripts[speaker].shift()
        take = { socket, speaker, text: [], flush: 0, at: Date.now() }
        log.takes.push(take)
      } else if (event === 'text') {
        take.text.push(text)
      } else if (event === 'flush' || event === 'stop') {
        const current = take
        const send = (audio) => {
          current.audioAt ??= Date.now()
          ws.send(encode({ event: 'audio', audio }))
        }
        if (event === 'flush' || !current.flush) {
          const audio = clauses?.[current.flush]
          if (event === 'flush') current.flush++
          if (!audio) return ws.terminate()
          // First 160 ms at +60 ms, then the rest before the next flush.
          later(60, () => send(audio.subarray(0, 160 * 48)))
          later(120, () => send(audio.subarray(160 * 48)))
        }
        // The ordinary Fish path sends Stop immediately. Withhold its Finish
        // so a successful interruption/reaction has to beat EOF on both hops.
        if (event === 'stop')
          later(current.flush ? 0 : 1800, () => {
            current.finished = true
            ws.send(encode({ event: 'finish', reason: 'stop' }))
          })
      }
    })
  })
  const fish = new FishAudio(
    { apiKey: 'loopback', model: 's3-pro', latency: 'balanced', voice: lead, cohosts: { shared: [cohost] } },
    async (_, init) => {
      const { text, reference_id } = JSON.parse(init.body)
      const speaker = reference_id === cohost ? 'cohost' : 'lead'
      log.mp3.push({ speaker, text })
      return new Response(clips[speaker], { headers: { 'Content-Type': 'audio/mpeg' } })
    },
    3800,
    new FishBudget({ FISH_BURST_CALLS: '10', FISH_DAILY_CALLS: '10' }),
    (_, options) => new WebSocket('ws://127.0.0.1:' + provider.address().port, options),
  )
  const edge = async (_, text) => {
    log.edge.push(text)
    return clips.lead
  }
  const cache = new SpeechCache(edge, 1000, 20, 1 << 20, fish, false)
  const policy = hostPolicy({})
  const host = createHost(root, game, new Set(), cache, undefined, policy, new Auth(policy, {}))
  host.server.listen(0, '127.0.0.1')
  await once(host.server, 'listening')
  return {
    site: 'http://127.0.0.1:' + host.server.address().port,
    async close() {
      await host.close()
      for (const ws of provider.clients) ws.terminate()
      provider.close()
    },
  }
}

// Invert the equal-power mono pans (-0.2 and +0.2) on the *mixed* stereo
// signal. The compressor applies the same gain to both channels. Count the
// actual sample crossing the threshold, independent of main-thread stalls.
function registerMeter() {
  const near = Math.cos(Math.PI * 0.2)
  const far = Math.sin(Math.PI * 0.2)
  const scale = 1 / (near * near - far * far)
  registerProcessor(
    'stereo-meter',
    class extends AudioWorkletProcessor {
      process([[left, right]]) {
        if (!right) return true
        let lead, cohost, double, triple
        let peak = 0
        let level = 0
        for (let i = 0; i < left.length; i++) {
          const l = left[i]
          const r = right[i]
          const a = Math.abs(near * l - far * r) * scale
          const b = Math.abs(near * r - far * l) * scale
          const ms = ((currentFrame + i) * 1000) / sampleRate
          if (a > 0.002) lead ??= ms
          if (b > 0.002) cohost ??= ms
          if (a > 0.026) double ??= ms
          if (a > 0.15) triple ??= ms
          level = Math.max(level, b)
          peak = Math.max(peak, Math.abs(l), Math.abs(r))
        }
        if (lead || cohost) this.port.postMessage({ lead, cohost, double, triple, level, peak })
        return true
      }
    },
  )
}

export async function provision(root, delayed = false) {
  await mkdir(join(root, 'assets'))
  await copyFile('public/assets/booth-pcm-v1.js', join(root, 'assets/booth-pcm-v1.js'))
  await writeFile(join(root, 'meter.js'), '(' + registerMeter.toString() + ')()')
  await writeFile(
    join(root, 'index.html'),
    '<link rel="icon" href="data:,"><button>Enable</button><script type="module" src="./tv.js"></script>',
  )
  await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
        import { Reporter } from './src/broadcast/reporter.ts'
        import { CommentarySpeech } from './src/broadcast/speech.ts'
        import { LiveOutput } from './src/broadcast/live-output.ts'
        import { Watch } from './src/net/watch.ts'
        const url = location.origin.replace('http', 'ws') + '/ws'
        window.speech = new CommentarySpeech('en', url)
        window.watch = (events) => new Watch(url, undefined, 10, events)
        window.tv = new Reporter('en', speech, 38, 'balanced')
        document.querySelector('button').onclick = () => {
          tv.setVoice(true)
          if (!${delayed}) speech.setMatch(true)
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
