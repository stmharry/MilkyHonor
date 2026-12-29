// Run with node --import tsx in a build tree. No hooks are exposed by the app.
// CONTACT_BASELINE=1 records the old code path for a matched comparison.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { webkit } from 'playwright'

const { createGameServer } = await import(pathToFileURL(resolve('server/index.ts')))
const { browser, watchBrowser } = await import(pathToFileURL(resolve('scripts/browser.mjs')))
assert(!process.env.SITE && !process.env.DIST, 'This test requires a matching source checkout and local build')
const baseline = process.env.CONTACT_BASELINE === '1'
const dir = process.env.SHOTS || 'test-results/first-contact'
const wk = process.env.MOBILE_WEBKIT === '1'
const duringGate = process.env.CONTACT_DURING_GATE === '1'
const adapt = process.env.CONTACT_ADAPT === '1'
assert(!adapt || !baseline)
const frames = Number(process.env.CONTACT_FRAMES || 100)
const runs = Number(process.env.REPS || 2)
const opening = Number(process.env.CONTACT_GATE || 90)
assert(frames >= 12 && opening >= 2 && runs >= 1)
const { version, revision } = JSON.parse(readFileSync('dist/build.json'))
const entry = readFileSync('dist/index.html', 'utf8').match(/assets\/index-[^"]+?\.js/)?.[0]
assert(entry)
mkdirSync(dir, { recursive: true })
const missingHooks = new Set()
const script = await build({
  stdin: {
    contents: readFileSync(new URL('./contact-scene.mjs', import.meta.url), 'utf8'),
    resolveDir: resolve('scripts'),
    sourcefile: 'contact-scene.mjs',
  },
  bundle: true,
  write: false,
  format: 'esm',
  target: 'es2022',
  loader: { '.css': 'empty' },
  plugins: [
    {
      name: 'constructors',
      setup(build) {
        function probe(filter, name, counter) {
          missingHooks.add(name)
          build.onLoad({ filter }, ({ path }) => {
            const anchor = 'export function ' + name + '('
            const text = readFileSync(path, 'utf8')
            assert.ok(text.includes(anchor), path)
            missingHooks.delete(name)
            const wrapper = `
              export function ${name}(...args) {
                window.${counter}++
                const value = construct(...args)
                ${name === 'makeActor' ? 'window.contactActor(value, args[2])' : ''}
                return value
              }`
            return { loader: 'ts', contents: text.replace(anchor, 'function construct(') + wrapper }
          })
        }
        probe(/\/src\/art\/index\.ts$/, 'makeActor', 'contactCounts.actor')
        probe(/\/src\/view\/pieces\.ts$/, 'makePiece', 'contactCounts.piece')
        if (!baseline) {
          // Cover both cached menu geometry and fresh subdivisions.
          probe(/\/src\/art\/detail\.ts$/, 'showcaseGeometry', 'contactIsolation.showcaseGeometry')
          probe(/\/src\/art\/showcase-geometry\.ts$/, 'refineShowcase', 'contactIsolation.refinements')
        }
      },
    },
  ],
})
assert.deepEqual([...missingHooks], [], 'Missing constructor probes in battle bundle')
function stats(rows) {
  const times = rows.map((r) => r.ms).sort((a, b) => a - b)
  const pct = (n) => times[Math.ceil(times.length * n) - 1]
  const totals = Object.fromEntries(
    ['actor', 'piece', 'detail', 'program', 'shader', 'buffer', 'texture'].map((k) => [
      k,
      rows.reduce((sum, r) => sum + r[k], 0),
    ]),
  )
  return {
    n: rows.length,
    meanMs: times.reduce((a, b) => a + b, 0) / times.length,
    p95: pct(0.95),
    p99: pct(0.99),
    maxFrameMs: pct(1),
    fencedMaxMs: Math.max(...rows.map((r) => r.fencedMs)),
    ...totals,
  }
}
const host = createGameServer()
const b = wk
  ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
  : await browser()
const results = {
  version,
  revision,
  engine: b.browserType().name() + ' ' + b.version(),
  opening,
  duringGate,
  adapt,
  frames,
  runs: [],
}
const errors = []
try {
  host.server.listen(0, '127.0.0.1')
  await once(host.server, 'listening')
  const site = 'http://127.0.0.1:' + host.server.address().port + '/'
  for (const mode of (process.env.MAPS || 'aram').split(',')) {
    const p = await b.newPage({
      viewport: { width: 852, height: 393 },
      hasTouch: true,
      deviceScaleFactor: 1,
      serviceWorkers: 'block',
    })
    watchBrowser(p, site, errors)
    await p.route('**/' + entry, (route) =>
      route.fulfill({ contentType: 'text/javascript', body: script.outputFiles[0].text }),
    )
    await p.goto(site)
    await p.waitForFunction(() => !!window.contact)
    await p.evaluate(() => document.fonts.ready)
    for (let rep = 0; rep < runs; rep++) {
      const row = await p.evaluate((args) => window.contact(args), {
        opening,
        duringGate,
        adapt,
        frames,
        mode,
        baseline,
        quality: adapt ? 'auto' : process.env.QUALITY || 'detail',
      })
      if (!baseline && !duringGate) {
        assert(row.loading.stages.length > 0)
        assert(row.loading.constructs.actor >= (mode === 'duel' ? 2 : 10))
      }
      const active = row.rows.filter((r) => !['gate', 'approach'].includes(r.stage))
      const summary = stats(active)
      const spikes = active.filter((r) => ['contact', 'cast', 'cross', 'copies', 'return'].includes(r.stage))
      results.runs.push({ ...row, summary, spikes })
      const spikeMs = Object.fromEntries(spikes.map((r) => [r.stage, +r.ms.toFixed(2)]))
      console.log(
        mode,
        rep,
        JSON.stringify({ summary, isolation: row.isolation, spikeMs, released: row.released }),
      )
      writeFileSync(join(dir, 'first-contact.json'), JSON.stringify(results, null, 2) + '\n')
      assert.equal(row.released.overlays, 0)
      if (!baseline) {
        assert.equal(row.isolation.fieldPMREM, 1, 'Expected one shared field atlas per surface')
        assert.equal(row.isolation.otherPMREM, 0, 'Unexpected PMREM generation in battle')
        assert.equal(row.isolation.showcaseActors, 0, 'Menu actor in battle')
        assert.equal(row.isolation.showcaseGeometry, 0, 'Requested showcase geometry in battle')
        assert.equal(row.isolation.refinements, 0, 'Showcase geometry built in battle')
        assert(row.isolation.rigs >= (mode === 'duel' ? 2 : 10), 'Missing combat rig probes')
        assert.equal(spikes.find((r) => r.stage === 'cast')?.vao, 0, 'First cast allocated a vertex array')
        assert.equal(row.released.geometries, 0)
        assert(row.released.textures <= 4, 'A match texture survived disposal')
        assert.equal(summary.actor, 0, 'Avatar constructed in combat')
        assert.equal(summary.detail, 0, 'Resampled rig in combat')
        assert.equal(summary.program, 0, 'A shader program was created in combat')
        assert.equal(summary.shader, 0, 'A shader compiled in combat')
        assert.equal(summary.piece, 0, 'A first-wave piece was constructed in combat')
        assert.equal(summary.buffer, 0, 'A mesh buffer was allocated in combat')
        assert.equal(summary.texture, 0, 'A texture was allocated in combat')
        if (rep > 0)
          assert.deepEqual(row.released, results.runs.at(-2).released, 'Rematch grew GPU allocations')
      }
    }
    const empty = await p.evaluate(() => window.contactStop())
    assert.equal(empty.geometries, 0)
    assert.equal(empty.textures, 0)
    if (!baseline) {
      assert.equal(empty.programs, 0)
      assert.equal(empty.driverPrograms, 0)
    }
    results.shutdown = empty
    writeFileSync(join(dir, 'first-contact.json'), JSON.stringify(results, null, 2) + '\n')
    assert.deepEqual(errors, [])
    await p.close()
  }
} finally {
  await b.close()
  await host.close()
}
