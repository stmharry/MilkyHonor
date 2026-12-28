// Loopback only. CAST_SOURCE points to a separate source + dist snapshot
// for a matched baseline, with the same browser and instrumentation.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { build } from 'esbuild'
import { webkit } from 'playwright'
import { createGameServer } from '../server/index.ts'
import { HERO_IDS } from '../src/sim/types.ts'
import { browser, watchBrowser } from './browser.mjs'
import { fixture } from './fixture.mjs'

assert(!process.env.SITE && !process.env.DIST)
const baseline = !!process.env.CAST_SOURCE
const root = resolve(process.env.CAST_SOURCE || '.')
const dist = (process.env.DIST = join(root, 'dist'))
const { version, revision } = JSON.parse(readFileSync(join(dist, 'build.json')))
const dir = process.env.SHOTS || 'test-results/first-cast'
mkdirSync(dir, { recursive: true })
const heroes =
  process.env.CAST_HEROES === 'all'
    ? HERO_IDS
    : (process.env.CAST_HEROES || 'mai,tea,soy,frog,sigma,veil,little').split(',')
const bundle = await build({
  stdin: {
    contents: readFileSync(new URL('./cast-scene.mjs', import.meta.url), 'utf8'),
    resolveDir: root,
    sourcefile: 'cast-scene.mjs',
  },
  bundle: true,
  write: false,
  format: 'esm',
  target: 'es2022',
  loader: { '.css': 'empty' },
  define: { 'import.meta.env.PROD': 'false' },
})
const host = createGameServer(dist)
const b =
  process.env.MOBILE_WEBKIT === '1'
    ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
    : await browser()
const errors = []
const runs = []
const result = { version, revision, engine: b.browserType().name() + ' ' + b.version(), runs }
try {
  host.server.listen(0, '127.0.0.1')
  await once(host.server, 'listening')
  const site = 'http://127.0.0.1:' + host.server.address().port + '/'
  for (const hero of heroes) {
    const p = await b.newPage({
      viewport: { width: 720, height: 360 },
      hasTouch: true,
      deviceScaleFactor: 1,
      serviceWorkers: 'block',
    })
    watchBrowser(p, site, errors)
    await fixture(p, bundle)
    await p.goto(site)
    await p.waitForFunction(() => !!window.prepareCast, undefined, { timeout: 12000 })
    // The device deliberately stays locked through launch and scene upload.
    await p.evaluate((hero) => window.prepareCast(hero), hero)
    await p.mouse.click(360, 152)
    const run = await p.evaluate((baseline) => window.firstCast(baseline), baseline)
    runs.push(run)
    writeFileSync(join(dir, 'profiles.json'), JSON.stringify(result, null, 2) + '\n')
    const first = run.frames[0]
    console.log(
      hero,
      'prefetch',
      run.locked,
      'ready',
      run.ready,
      'first ms',
      first.ms,
      'high',
      run.peak,
      run.lazy,
    )
    await p.close()
  }
  assert.deepEqual(errors, [])
  if (!baseline)
    for (const run of runs) {
      assert.equal(run.locked.reads, run.takes + 2, run.hero + ' compressed audio before unlock')
      assert.equal(run.locked.decode, 0)
      assert.equal(run.ready.voices, run.takes)
      assert.equal(run.ready.stingers, 4)
      assert(run.ready.sub && run.ready.sprite && run.ready.upload)
      assert.deepEqual(run.lazy, {}, run.hero + ' built resources on a first cast')
      // Compare CPU submissions, excluding the GPU fence. Allow for cold JIT
      // and timer precision on shared software WebGL rather than asserting FPS.
      assert(run.frames[0].ms < Math.max(24, run.control * 1.6 + 6), run.hero + ' first submission spike')
      assert(run.peak < Math.max(32, run.control * 2 + 8), run.hero + ' cast submission spike')
    }
} finally {
  await b.close()
  await host.close()
}
