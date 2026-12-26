// Measure only PCM reachable through the player and its incoming decode.
// Browser-internal copies and the time until GC cannot be inferred from this.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'
import { browser } from './browser.mjs'
import { createGameServer } from '../server/index.ts'

const out = process.env.SHOTS || 'test-results/profile'
const { version, revision } = JSON.parse(readFileSync('dist/build.json'))
const bundle = await build({
  entryPoints: ['src/view/music.ts'],
  bundle: true,
  format: 'iife',
  globalName: 'music',
  write: false,
  target: 'es2022',
})
const app = createGameServer()
const b = await browser()
try {
  app.server.listen(0, '127.0.0.1')
  await once(app.server, 'listening')
  const url = 'http://127.0.0.1:' + app.server.address().port + '/measure'
  const page = await b.newPage({ serviceWorkers: 'block' })
  await page.route(url, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Music probe</title>' }),
  )
  await page.goto(url)
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  await page.mouse.click(4, 4)
  const measurements = await page.evaluate(async () => {
    const ctx = new AudioContext({ sampleRate: 48000 })
    await ctx.resume()
    const silent = ctx.createGain()
    silent.gain.value = 0
    silent.connect(ctx.destination)
    const player = new music.Soundtrack(music.tracks[0])
    const size = (incoming) => {
      const buffers = new Set(player.buffers?.values() ?? [])
      if (player.decoded) buffers.add(player.decoded.buffer)
      if (player.source?.buffer) buffers.add(player.source.buffer)
      if (incoming) buffers.add(incoming)
      return [...buffers].reduce(
        (total, b) => total + b.length * b.numberOfChannels * Float32Array.BYTES_PER_ELEMENT,
        0,
      )
    }
    let overlap = 0
    const decode = ctx.decodeAudioData.bind(ctx)
    ctx.decodeAudioData = async (bytes) => {
      const next = await decode(bytes)
      overlap = size(next)
      return next
    }
    const rows = []
    player.sync(0.3, ctx, silent)
    for (const id of music.tracks) {
      if (rows.length) player.choose(id)
      const start = performance.now()
      while (!player.current.playing) {
        if (performance.now() - start > 10000) throw Error('No playback for ' + id)
        await new Promise((done) => setTimeout(done, 5))
      }
      if (player.current.id !== id || player.usingFallback) throw Error('Wrong recording for ' + id)
      const buffer = player.source.buffer
      rows.push({ id, frames: buffer.length, channels: buffer.numberOfChannels, overlap, held: size() })
    }
    player.sync(0)
    silent.disconnect()
    await ctx.close()
    return { rate: ctx.sampleRate, rows }
  })
  assert.equal(measurements.rows.length, 14)
  const held = Math.max(...measurements.rows.map((row) => row.held))
  const overlap = Math.max(...measurements.rows.map((row) => row.overlap))
  const report = { version, revision, engine: b.version(), held, overlap, ...measurements }
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'music.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(
    version,
    measurements.rows.length,
    'songs at',
    measurements.rate,
    'Hz. Maximum reachable PCM bytes during playback',
    held,
    'and on handoff',
    overlap,
  )
} finally {
  await b.close()
  await app.close()
}
