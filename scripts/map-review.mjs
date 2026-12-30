// Render only on a disposable loopback origin. No hooks ship in the game.
// Pair a clean build with the renderer from the same source revision.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'
import { webkit } from 'playwright'
import { createGameServer } from '../server/index.ts'
import { browser, watchBrowser } from './browser.mjs'

assert(!process.env.SITE && !process.env.DIST, 'Use the local build only')
const wk = process.env.MOBILE_WEBKIT === '1'
const dir = process.env.SHOTS || 'test-results/map-review'
const maps = (process.env.MAPS || 'classic,aram,duel').split(',')
const chosen = (process.env.TOUR || '').split(',').filter(Boolean)
const moments = process.env.MOMENTS === '1'
const stress = process.env.STRESS === '1'
const compare = process.env.CACHE_CHECK === '1'
const scenic = process.env.VISTAS === '1'
assert([moments, stress, scenic].filter(Boolean).length <= 1, 'Select a single camera tour')
const span = Number(process.env.SPAN ?? 0)
assert(span === 0 || (span >= 10 && span <= 38), 'Use a legal TV zoom between 10 and 38')
const sizes = {
  retina: [874, 402],
  benchmark: [844, 390],
  mobile: [852, 393],
  desktop: [1440, 900],
  fullhd: [1920, 1080],
  tv: [1600, 900],
  wide: [1920, 810],
  ultrawide: [1280, 360],
  phone: [932, 430],
}
const qualities = (process.env.QUALITY || 'auto').split(',')
const views = (process.env.VIEWS || 'mobile,desktop').split(',')
const ratio = Number(process.env.DPR || 1)
assert(ratio > 0 && ratio <= 4)
const budget = Number(process.env.MAX_DRAWS || 0)
const { version, revision } = JSON.parse(readFileSync('dist/build.json', 'utf8'))
const reference = version === '2.17.0'
const fullRate = reference || /^2\.(?:1[89]\.\d+|20\.0)$/.test(version)
const originalDetail = fullRate || version === '2.20.1'
const originalInk = originalDetail || version === '2.20.2'
const entry = readFileSync('dist/index.html', 'utf8').match(/assets\/index-[^"]+?\.js/)?.[0]
assert(entry)
const fixture = await build({
  entryPoints: ['scripts/map-scene.mjs'],
  bundle: true,
  write: false,
  format: 'esm',
  target: 'es2022',
  loader: { '.css': 'empty' },
})
const host = createGameServer()
const b = wk
  ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
  : await browser()
const engine = b.browserType().name() + ' ' + b.version()
const errors = [],
  rows = []
try {
  host.server.listen(0, '127.0.0.1')
  await once(host.server, 'listening')
  const site = 'http://127.0.0.1:' + host.server.address().port + '/'
  for (const size of views) {
    const [width, height] = sizes[size]
    const phone = !originalDetail && ratio > 2 && Math.min(width, height) <= 500 && Math.max(width, height) <= 1100
    const p = await b.newPage({
      viewport: { width, height },
      hasTouch: size === 'mobile' || size === 'benchmark' || size === 'retina',
      deviceScaleFactor: ratio,
      serviceWorkers: 'block',
    })
    watchBrowser(p, site, errors)
    await p.route('**/' + entry, (route) =>
      route.fulfill({ contentType: 'text/javascript', body: fixture.outputFiles[0].text }),
    )
    await p.goto(site)
    await p.waitForFunction(() => !!window.tour)
    await p.evaluate(async () => {
      await document.fonts.ready
    })
    for (const quality of qualities)
      for (const mode of maps) {
        const dest = join(dir, size, quality)
        mkdirSync(dest, { recursive: true })
        const names = await p.evaluate(
          ([m, q, s, a, v]) => window.tour.begin(m, q, s, a, v),
          [mode, quality, stress, moments, scenic],
        )
        for (const name of names) {
          if (chosen.length && !chosen.includes(name)) continue
          const row = await p.evaluate(([n, s]) => window.tour.render(n, s), [name, span])
          const peak = Math.max(...row.draws.map((r) => r.calls))
          const triangles = Math.max(...row.draws.map((r) => r.triangles))
          const battery = quality === 'battery'
          const medium = quality === 'medium'
          if (mode === 'classic' && !fullRate) {
            const edge = battery || originalDetail ? 2176 : 3128
            assert.deepEqual(row.paving, [edge, edge])
          }
          const stagger = !fullRate && (quality === 'auto' || medium)
          if (stagger) {
            const writes = row.draws.map((draw) => draw.shadowWrites)
            assert(writes.includes(0) && writes.includes(1), 'Expected alternating Auto shadows')
            assert(!writes.join('').includes('00'), 'Skipped two consecutive shadow passes')
          }
          for (const [i, draw] of row.draws.entries()) {
            const { bins, calls, shadow, height: shadowHeight, shadowWrites, terrainWrites } = draw
            assert.equal(
              Object.values(draw.trianglesByBatch).reduce((n, x) => n + x, 0),
              draw.triangles,
            )
            const skipped = battery || (stagger && !shadowWrites)
            assert.equal(
              Object.values(bins).reduce((n, x) => n + x, 0),
              calls,
            )
            if (!reference) {
              assert.equal(bins['shadow.crop'] ?? 0, skipped ? 0 : 1, 'Missing or duplicate terrain crop')
              if (battery || i > 0) assert.equal(terrainWrites, 0, 'Repeated static depth write')
              else if (terrainWrites) assert.equal(terrainWrites, 1)
            }
            assert.equal(
              shadow,
              battery ? (reference ? 0 : 1) : reference || quality === 'detail' ? (phone ? 1536 : 2048) : medium ? 768 : 1024,
              'Unexpected sun resolution',
            )
            assert.equal(shadowHeight, shadow)
            assert.equal(shadowWrites, skipped ? 0 : 1, 'Stale or duplicate directional shadow')
            if (skipped) assert(!Object.keys(bins).some((key) => key.startsWith('shadow.')))
            if (
              !skipped &&
              !moments &&
              !span &&
              ['teamfight', 'hats', 'crowns', 'siege', 'echo'].includes(name)
            ) {
              assert(bins['shadow.rig'] >= 1, 'Heroes need real silhouettes')
              assert(bins['shadow.waves'] >= 1, 'Packed soldiers need animated shadows')
            }
            if (
              !skipped &&
              !moments &&
              !span &&
              ['base', 'sanctuary', 'gate', 'tyrant', 'overlord'].includes(name)
            )
              assert(bins[reference ? 'shadow.garden' : 'shadow.crop'] >= 1, 'Landmarks must cast')

            if (stress) assert.equal(bins['scene.wardrobe'], 1, 'Outfits must share one draw')
            if (stress && name === 'echo')
              assert.equal(bins['scene.mirage'], 4, 'Each copied body and palette must share a draw')
          }
          if (compare && !reference && !battery) {
            row.cache = await p.evaluate(() => window.tour.compareShadow())
            console.log('Cache vs direct', mode, name, row.cache)
            assert(
              row.cache.mean < 0.15 && row.cache.fraction < 0.002,
              'Static shadows differ from the full scene',
            )
          }
          rows.push({ size, quality, ...row, peak, triangles })
          if (!originalInk) {
            assert(row.ink.every((n, i) => n > 0 && n <= row.buffer[i]), 'Ink exceeds the field')
            if (battery) {
              const scale = Math.min(ratio, 1.125, Math.sqrt(1_000_000 / (width * height)))
              assert.deepEqual(row.buffer, [Math.floor(width * scale), Math.floor(height * scale)])
              assert.deepEqual(row.ink, row.buffer)
            }
          }
          if (ratio === 3 && ['mobile', 'benchmark', 'retina'].includes(size) && (!battery || !originalDetail)) {
            const density = battery ? 1.125 : reference || quality === 'detail' ? (phone ? 2.25 : 3) : medium ? 1.5 : 2
            assert.equal(row.density, density)
            assert.deepEqual(row.buffer, [Math.floor(width * density), Math.floor(height * density)])
            if (!fullRate) {
              const ink = battery ? 1.125 : quality === 'detail' ? 2 : medium ? 1.5 : 1.75
              const round = originalInk ? Math.round : Math.floor
              assert.deepEqual(row.ink, [round(width * ink), round(height * ink)])
            }
          }
          if (!span && name === 'crowns') assert.deepEqual(row.hats, Array(10).fill(50))
          if (!span && name === 'hats')
            assert.deepEqual(row.hats.slice().sort(), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5])
          if (mode !== 'aram') assert.deepEqual(row.hats, [])
          await p.screenshot({
            path: join(dest, mode + '-' + name + '.png'),
            animations: 'disabled',
            scale: size === 'benchmark' || size === 'retina' ? 'device' : 'css',
            timeout: 60000,
          })
          console.log(size, quality, mode, name, peak, 'calls', triangles, 'triangles', row.visible, 'labels')
          assert(peak > 0 && triangles > 0)
          assert.deepEqual(errors, [])
        }
        const memory = await p.evaluate(() => window.tour.close())
        console.log('Released', mode, memory)
        // The shared floor keeps two textures. The context retains a DFG
        // lookup and one filtered sky atlas. All four must leave at stop().
        assert.equal(memory.geometries, 0)
        assert.equal(memory.overlays, 0)
        assert.equal(memory.materials, 0)
        assert(memory.textures <= 4, 'An old floor or private texture is still resident')
      }
    const empty = await p.evaluate(() => window.tour.stop())
    assert.deepEqual(empty, { geometries: 0, textures: 0 })
    await p.close()
  }
  assert(rows.length > 0)
  assert.deepEqual(errors, [])
  writeFileSync(join(dir, 'tour.json'), JSON.stringify({ version, revision, engine, rows }, null, 2) + '\n')
  if (budget)
    assert.deepEqual(
      rows
        .filter((row) => row.peak > budget)
        .map(({ size, quality, mode, name, peak }) => ({ size, quality, mode, name, peak })),
      [],
      'Over draw budget',
    )
} finally {
  await b.close()
  await host.close()
}
