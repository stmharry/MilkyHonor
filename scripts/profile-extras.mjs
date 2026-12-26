// Local production scripts, real Chromium caches and a real AudioContext. Give
// both releases the same predecessor and the same fixed origin response delay.
import { strict as assert } from 'node:assert'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, extname } from 'node:path'
import { build } from 'esbuild'
import { browser } from './browser.mjs'
import { createGameServer } from '../server/index.ts'

const prior = process.argv[2]
if (!prior) throw Error('Pass the path to a built earlier release')
const out = process.env.SHOTS || 'test-results/profile'
const { version, revision, assets } = JSON.parse(readFileSync('dist/build.json'))
const count = Number(process.env.REPS || 3)
const lag = Number(process.env.LATENCY || 25)
mkdirSync(out, { recursive: true })
const bundle = await build({
  stdin: { contents: "export {Hybrid} from './src/view/hybrid.ts'", resolveDir: process.cwd() },
  bundle: true,
  format: 'iife',
  globalName: 'profile',
  write: false,
  target: 'es2022',
})
const before = JSON.parse(readFileSync(join(prior, 'build.json')))
const after = JSON.parse(readFileSync('dist/build.json'))
assert.notEqual(before.fingerprint, after.fingerprint)
const b = await browser()
const report = {
  version,
  revision,
  engine: b.version(),
  prior: before.version,
  lag,
  install: [],
  upgrade: [],
  mix: [],
  lan: {},
}
const host = createGameServer()
const serve = async (server) => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port + '/'
}
const allowed = new Set(['sw.js', ...before.assets.map((a) => a.path), ...after.assets.map((a) => a.path)])
let source = prior
let downloads = []
const server = createServer((req, res) => {
  const file = new URL(req.url, 'http://localhost/').pathname.slice(1)
  if (file === 'bench')
    return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>Probe</title>')
  if (!allowed.has(file)) return res.writeHead(404).end()
  const data = readFileSync(join(source, file))
  downloads.push([file, data.length])
  const mime = {
    '.js': 'text/javascript',
    '.html': 'text/html',
    '.mp3': 'audio/mpeg',
    '.json': 'application/json',
  }[extname(file)]
  setTimeout(
    () =>
      res
        .writeHead(200, { 'Content-Type': mime || 'application/octet-stream', 'Cache-Control': 'no-store' })
        .end(data),
    lag,
  )
})
const save = () => writeFileSync(join(out, 'extras.json'), JSON.stringify(report, null, 2) + '\n')
try {
  const site = await serve(server)
  const lan = await serve(host.server)
  for (const asset of assets.filter((a) => /^assets\/.+\.(css|js)$/.test(a.path))) {
    const r = await fetch(lan + asset.path, { headers: { 'Accept-Encoding': 'gzip' } })
    assert.equal(r.status, 200)
    assert.ok(Buffer.from(await r.arrayBuffer()).equals(readFileSync(join('dist', asset.path))))
    const n = Number(r.headers.get('Content-Length'))
    assert.ok(n > 0)
    report.lan[asset.path] = [asset.bytes, n]
  }
  for (let i = 0; i < count; i++) {
    const page = await b.newPage()
    await page.goto(site + 'bench')
    for (const [type, dir, meta] of [
      ['install', prior, before],
      ['upgrade', 'dist', after],
    ]) {
      downloads = []
      source = dir
      const elapsed = await page.evaluate(async (id) => {
        const sw = navigator.serviceWorker
        const start = performance.now()
        const ready = new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(Error('activation timeout')), 20000)
          sw.addEventListener('controllerchange', () => {
            if (!sw.controller?.scriptURL.endsWith(id)) return
            clearTimeout(timeout)
            resolve(performance.now() - start)
          })
        })
        await sw.register('./sw.js?release=' + id, { updateViaCache: 'none', scope: './' })
        return ready
      }, meta.fingerprint)
      const size = downloads.reduce((n, d) => n + d[1], 0)
      const stored = await page.evaluate(async (id) => {
        const key = (await caches.keys()).find((k) => k.endsWith('-' + id))
        if (!key) return []
        return (await (await caches.open(key)).keys()).map((r) => new URL(r.url).pathname.slice(1))
      }, meta.fingerprint)
      assert(meta.assets.every((a) => a.optional || stored.includes(a.path)))
      report[type].push({ ms: elapsed, bytes: size, requests: downloads.length, stored: stored.length })
      console.log(type, i, report[type].at(-1))
    }
    await page.context().close()
    save()
  }
  source = 'dist'
  for (let trial = 0; trial < count; trial++) {
    const page = await b.newPage()
    await page.goto(site + 'bench')
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    await page.mouse.click(4, 4)
    const session = await page.context().newCDPSession(page)
    const heap = async () => {
      await session.send('HeapProfiler.collectGarbage')
      return (await session.send('Runtime.getHeapUsage')).usedSize
    }
    const first = await heap()
    const measurement = await page.evaluate(async () => {
      const ctx = new AudioContext()
      await ctx.resume()
      const gain = ctx.createGain()
      gain.gain.value = 0
      gain.connect(ctx.destination)
      const mix = new profile.Hybrid(ctx, gain, () => 0.5)
      if (!(await mix.load())) throw Error('no decoded bank')
      const stats = { sources: 0, gains: 0, panners: 0, rounds: 30 }
      for (const [key, stat] of [
        ['createBufferSource', 'sources'],
        ['createGain', 'gains'],
        ['createStereoPanner', 'panners'],
      ]) {
        const make = ctx[key].bind(ctx)
        ctx[key] = (...args) => {
          stats[stat]++
          return make(...args)
        }
      }
      const cues = ['stomp', 'splash', 'snip', 'feather', 'shell', 'squeak', 'tea', 'plop', 'crack', 'bonk']
      for (let k = 0; k < stats.rounds; k++) {
        for (let i = 0; i < 10; i++) {
          if (!mix.play(cues[i], { gap: 0, trim: 0.035, pan: i < 8 ? (i % 2 ? 0.32 : -0.32) : 0 }))
            throw Error('cue refused')
        }
        const start = performance.now()
        while (mix.voices) {
          if (performance.now() - start > 2000) throw Error('source not released')
          await new Promise((done) => setTimeout(done, 10))
        }
      }
      window.dropMix = async () => {
        mix.dispose()
        gain.disconnect()
        await ctx.close()
      }
      return stats
    })
    const active = await heap()
    await page.evaluate(async () => {
      await window.dropMix()
      delete window.dropMix
    })
    const final = await heap()
    assert.equal(measurement.sources, 300)
    report.mix.push({ ...measurement, beforeHeap: first, activeHeap: active, finalHeap: final })
    console.log('effects', trial, report.mix.at(-1))
    await session.detach()
    await page.context().close()
    save()
  }
} finally {
  await b.close()
  server.close()
  await host.close()
}
