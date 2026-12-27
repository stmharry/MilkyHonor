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
const stress = process.env.STRESS === '1'
const span = Number(process.env.SPAN ?? 0)
assert(span === 0 || (span >= 10 && span <= 38), 'Use a legal TV zoom between 10 and 38')
const sizes = {
  mobile: [852, 393],
  desktop: [1440, 900],
  tv: [1600, 900],
  wide: [1920, 810],
  ultrawide: [1280, 360],
  phone: [932, 430],
}
const qualities = (process.env.QUALITY || 'auto').split(',')
const views = (process.env.VIEWS || 'mobile,desktop').split(',')
const budget = Number(process.env.MAX_DRAWS || 0)
const { version, revision } = JSON.parse(readFileSync('dist/build.json', 'utf8'))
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
    const p = await b.newPage({
      viewport: { width, height },
      hasTouch: size === 'mobile',
      deviceScaleFactor: 1,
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
        const names = await p.evaluate(([m, q, s]) => window.tour.begin(m, q, s), [mode, quality, stress])
        for (const name of names) {
          if (chosen.length && !chosen.includes(name)) continue
          const row = await p.evaluate(([n, s]) => window.tour.render(n, s), [name, span])
          const peak = Math.max(...row.draws.map((r) => r.calls))
          const triangles = Math.max(...row.draws.map((r) => r.triangles))
          rows.push({ size, quality, ...row, peak, triangles })
          for (const { bins, calls } of row.draws) {
            assert.equal(
              Object.values(bins).reduce((n, x) => n + x, 0),
              calls,
            )
            if (!budget) continue
            if (stress) assert.equal(bins['scene.wardrobe'], 1, 'Outfits must share one draw')
            if (stress && name === 'echo')
              assert.equal(bins['scene.mirage'], 4, 'Each copied body and palette must share a draw')
            for (const key of Object.keys(bins)) {
              if (!key.startsWith('shadow.')) continue
              assert.notEqual(quality, 'battery', 'A shadow pass ran in Battery')
              assert.match(key, /^shadow\.(rig|mirage|crystal|tower|tyrant|overlord)$/)
            }
          }
          if (budget && !span && name === 'crowns') assert.deepEqual(row.hats, Array(10).fill(50))
          if (budget && !span && name === 'hats')
            assert.deepEqual(row.hats.slice().sort(), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5])
          if (mode !== 'aram') assert.deepEqual(row.hats, [])
          await p.screenshot({
            path: join(dest, mode + '-' + name + '.png'),
            animations: 'disabled',
            scale: 'css',
            timeout: 60000,
          })
          console.log(size, quality, mode, name, peak, 'calls', triangles, 'triangles', row.visible, 'labels')
          assert(peak > 0 && triangles > 0)
          assert.deepEqual(errors, [])
        }
        const memory = await p.evaluate(() => window.tour.close())
        console.log('Released', mode, memory)
        // Two textures belong to the reusable floor. Three.js can also keep
        // its single 16x16 DFG lookup texture until the context is released.
        assert.equal(memory.geometries, 0)
        assert.equal(memory.overlays, 0)
        assert.equal(memory.materials, 0)
        assert(memory.textures <= 3, 'An old floor or private texture is still resident')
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
