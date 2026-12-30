// Reproducible local Chromium / SwiftShader measurements. No network clients,
// test hooks in production, external voice providers or persistent storage.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { cpus } from 'node:os'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
import { webkit } from 'playwright'
import assert from 'node:assert/strict'
import { createGameServer } from '../server/index.ts'
import { browser } from './browser.mjs'

const out = process.env.SHOTS || 'test-results/profile'
const quick = !!process.env.QUICK
const dpr = Number(process.env.DPR || 1)
assert(dpr > 0 && dpr <= 4)
const iterations = quick ? 1 : Number(process.env.REPS || 3)
if (process.env.SITE || process.env.DIST) throw Error('Use a local production build')
mkdirSync(out, { recursive: true })
const { version, revision, assets } = JSON.parse(readFileSync('dist/build.json'))
const read = (file) => readFileSync(join('dist', file))
const js = assets.map((a) => a.path).filter((p) => p.endsWith('.js'))
function size(files) {
  const data = files.map(read)
  return {
    bytes: data.reduce((sum, b) => sum + b.length, 0),
    gzip: data.reduce((sum, b) => sum + gzipSync(b).length, 0),
  }
}
const html = read('index.html').toString()
const entry = html.match(/assets\/index-[^"]+?\.js/)?.[0]
assert.ok(js.includes(entry))
const bundle = await build({
  entryPoints: ['scripts/profile-scene.mjs'],
  platform: 'browser',
  format: 'esm',
  bundle: true,
  write: false,
  target: 'es2022',
  loader: { '.css': 'empty' },
  plugins: [
    {
      name: 'scene-probes',
      setup(build) {
        build.onLoad(
          { filter: /\/(?:terrain\/(?:paving|inlay)|art\/index|view\/pieces)\.ts$/ },
          ({ path }) => {
            const [name, stat] = path.endsWith('inlay.ts')
              ? ['inlay', 'paving']
              : path.endsWith('paving.ts')
                ? ['paving', 'paving']
                : path.endsWith('pieces.ts')
                  ? ['makePiece', 'piece']
                  : ['makeActor', 'actor']
            const code = readFileSync(path, 'utf8')
            const anchor = 'export function ' + name + '('
            assert.ok(code.includes(anchor), path)
            const wrapper =
              '\nexport function ' +
              name +
              '(...args){ const t=performance.now();let p;if(window.countPaving&&"' +
              stat +
              '"==="paving"){window.countPaving(()=>p=original' +
              name +
              '(...args))}else p=original' +
              name +
              '(...args);window.runs.' +
              stat +
              '.push({ms:performance.now()-t,w:p.width,h:p.height});' +
              (stat === 'paving' ? 'if(window.uploadPaving)window.uploadPaving(p,t);' : '') +
              'return p }'
            return {
              loader: 'ts',
              contents: code.replace(anchor, 'function original' + name + '(') + wrapper,
            }
          },
        )
      },
    },
  ],
})
const game = createGameServer()
const b =
  process.env.TRANSITIONS === '1' && process.env.MOBILE_WEBKIT === '1'
    ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
    : await browser()
const report = {
  version,
  revision,
  engine: b.version(),
  dpr,
  cpu: cpus()[0].model,
  iterations,
  entry: size([entry]),
  preloads: size(js.filter((j) => html.includes(j))),
  all: size(js),
  home: [],
  broadcast: [],
  terrain: [],
  arena: [],
  media: [],
}
const viewport = { width: 844, height: 390 }
const errors = []
const save = () => writeFileSync(join(out, 'browser.json'), JSON.stringify(report, null, 2) + '\n')
// Count one refresh and one reuse frame outside the timed sample. Three's
// counters include every target when info.autoReset is off.
function diagnostics(label, samples) {
  console.log(label, 'draw calls / triangles per frame')
  console.table(samples.map(({ buffer, ink, byPass, passes, calls, triangles }) => {
    for (const totals of [byPass, passes]) {
      const sum = (key) => Object.values(totals).reduce((n, row) => n + row[key], 0)
      assert.equal(sum('calls'), calls, label)
      assert.equal(sum('triangles'), triangles, label)
    }
    assert(byPass.main.calls > 0 && byPass.main.triangles > 0, label + ' no color pass')
    assert(ink.every((n, i) => n > 0 && n <= buffer[i]), label + ' overlay exceeds scene')
    const format = (row) => row.calls + ' / ' + row.triangles
    return {
      '#scene': buffer.join('×'),
      '#field-ink': ink.join('×'),
      'main color': format(byPass.main),
      shadow: format(byPass.shadow),
      'other offscreen': format(byPass.offscreen),
    }
  }))
}

async function run() {
  game.server.listen(0, '127.0.0.1')
  await once(game.server, 'listening')
  const site = 'http://127.0.0.1:' + game.server.address().port + '/'
  async function pageFor(fixture, dimensions = viewport) {
    const page = await b.newPage({
      viewport: dimensions,
      deviceScaleFactor: dpr,
      hasTouch: true,
      serviceWorkers: 'block',
    })
    page.on('pageerror', (err) => {
      errors.push(err.message)
      console.error(err.message)
    })
    if (fixture)
      await page.route('**/' + entry, (route) =>
        route.fulfill({ contentType: 'text/javascript', body: bundle.outputFiles[0].text }),
      )
    return page
  }
  if (process.env.TRANSITIONS === '1') {
    const data = { version, revision, engine: report.engine, dpr, rows: [] }
    // A fresh low-tier match has no previous sunlight draw to warm its
    // casters. Check this separately from an ordinary fall and recovery.
    async function checkSwitches(map, initial) {
      const width = 874,
        height = 402
      const page = await pageFor(true, { width, height })
      await page.goto(site + '?map=' + map + '&quality=' + initial)
      await page.waitForFunction(() => !!window.profile)
      const { rows, visibility, disposed, gallery, bake } = await page.evaluate(async () => {
        const profile = window.profile
        const { bake } = profile.start()
        profile.fight()
        const { rows, visibility } = await profile.transitions()
        const disposed = profile.close()
        const canvas = document.getElementById('scene')
        const gallery = [canvas.width, canvas.height]
        await profile.stop()
        return { rows, visibility, disposed, gallery, bake }
      })
      if (map === 'classic' && version !== '2.17.0') {
        const edge = initial === 'battery' ? 2176 : 3128
        assert.deepEqual([bake.w, bake.h], [edge, edge])
      }
      data.rows.push({ map, initial, rows, visibility, disposed, gallery, bake })
      writeFileSync(join(out, 'transitions.json'), JSON.stringify(data, null, 2) + '\n')
      console.log(map, initial, 'compileShader / linkProgram', rows.at(-1).shaders, '/', rows.at(-1).programs)
      if (version !== '2.17.0') diagnostics(map + ' from ' + initial, rows.flatMap((row) => row.samples))
      assert.equal(disposed.geometries, 0)
      const heroes = map === 'duel' ? 2 : 10
      const galleryDpr = Math.min(3, dpr)
      assert.deepEqual(gallery, [Math.floor(width * galleryDpr), Math.floor(height * galleryDpr)])
      assert.deepEqual(
        visibility.map((frame) => frame.labels),
        [true, false, true, true],
      )
      assert.deepEqual(
        visibility.map((frame) => frame.casters),
        [heroes, heroes - 1, heroes, 0],
      )
      for (const row of rows) {
        assert.equal(row.initialTier, initial === 'battery' ? 2 : 0)
        if (version === '2.17.0') continue // Record the reference stall.
        assert.equal(row.shaders, 0, 'A tier switch compiled a shader')
        assert.equal(row.programs, 0, 'A tier switch linked a program')
        assert.equal(row.sameTarget, true)
        assert.equal(row.opaque, 1)
        const detail = row.quality === 'detail'
        if (row.tier !== 2) assert.equal(row.shadow, detail ? (dpr > 2 ? 1536 : 2048) : row.tier === 1 ? 768 : 1024)
        assert.deepEqual(row.shadowDraws, [row.tier === 2 ? 0 : heroes, detail ? heroes : 0])
        const density = Math.min(dpr, detail ? 2.25 : [2, 1.5, 1.125][row.tier])
        assert.equal(row.density, density)
        assert.deepEqual(row.buffer, [Math.floor(width * density), Math.floor(height * density)])
        const ink = Math.min(density, detail ? 2 : 1.75)
        assert.deepEqual(row.ink, [Math.floor(width * ink), Math.floor(height * ink)])
        for (const [i, sample] of row.samples.entries()) {
          assert.deepEqual(sample.buffer, row.buffer)
          assert.deepEqual(sample.ink, row.ink)
          assert.equal(sample.byPass.shadow.calls > 0, row.shadowDraws[i] > 0)
        }
      }
      await page.close()
    }
    for (const map of ['classic', 'aram', 'duel']) {
      if (process.env.MAP && process.env.MAP !== map) continue
      await checkSwitches(map, 'auto')
      await checkSwitches(map, 'battery')
    }
    assert(data.rows.length)
    assert.deepEqual(errors, [])
    return
  }
  if (process.env.ALLOCATIONS === '1') {
    // Avoid changing the renderer for an allocation probe. Sample collected
    // objects too so short-lived hot-path work is visible after a GC.
    const warmup = Number(process.env.ALLOC_WARMUP ?? 240)
    assert(Number.isSafeInteger(warmup) && warmup >= 0 && warmup % 16 === 0)
    const prepared = process.env.ALLOC_PREPARE === '1'
    const data = { version, revision, engine: report.engine, dpr, warmup, prepared, rows: [] }
    const source = bundle.outputFiles[0].text.split('\n')
    let file = ''
    const owners = source.map((line) => {
      if (/^\/\/ (src|node_modules|scripts)\//.test(line)) file = line.slice(3)
      return file
    })
    for (const map of ['classic', 'aram']) {
      const page = await pageFor(true)
      const session = await page.context().newCDPSession(page)
      await page.goto(site + '?map=' + map)
      await page.waitForFunction(() => !!window.profile)
      await page.evaluate(
        async ({ warmup, prepared }) => {
          window.profile.start()
          if (prepared) await window.profile.prepare()
          window.profile.fight()
          window.profile.frames(4)
          window.profile.updateBatches(warmup / 16, 16)
        },
        { warmup, prepared },
      )
      await session.send('HeapProfiler.collectGarbage')
      await session.send('HeapProfiler.startSampling', {
        samplingInterval: 1024,
        includeObjectsCollectedByMajorGC: true,
        includeObjectsCollectedByMinorGC: true,
        stackDepth: 20,
      })
      const batches = 32,
        count = 16
      await page.evaluate(([a, b]) => window.profile.updateBatches(a, b), [batches, count])
      const { profile } = await session.send('HeapProfiler.stopSampling')
      const amounts = new Map()
      function visit(node, parent) {
        const { functionName: name, lineNumber: line } = node.callFrame
        const label = (owners[line] || 'runtime') + ' ' + (name || '<anonymous>') + ' ' + line
        if (node.selfSize) {
          const key = label + ' from ' + parent
          amounts.set(key, (amounts.get(key) || 0) + node.selfSize)
        }
        for (const child of node.children) visit(child, label)
      }
      visit(profile.head, '')
      const rows = [...amounts].sort((a, b) => b[1] - a[1])
      const disposed = await page.evaluate(() => window.profile.close())
      await page.evaluate(() => window.profile.stop())
      const updates = count * batches
      const sampledBytes = rows.reduce((sum, entry) => sum + entry[1], 0)
      assert(sampledBytes > 0, 'Empty allocation sample')
      assert.equal(disposed.geometries, 0)
      data.rows.push({ map, updates, sampledBytes, rows, disposed })
      console.log(map, Math.round(sampledBytes / updates), 'sampled bytes/update', rows.slice(0, 5))
      await session.detach()
      await page.close()
    }
    assert.deepEqual(errors, [])
    writeFileSync(join(out, 'allocations.json'), JSON.stringify(data, null, 2) + '\n')
    return
  }
  if (process.env.PROBE === '1') {
    const data = { version, revision, engine: report.engine, dpr, rows: [] }
    for (const map of ['classic', 'aram']) {
      for (let i = 0; i < iterations; i++) {
        const page = await pageFor(true)
        const session = await page.context().newCDPSession(page)
        const heap = async () => {
          await session.send('HeapProfiler.collectGarbage')
          return (await session.send('Runtime.getHeapUsage')).usedSize
        }
        await page.goto(site + '?map=' + map)
        await page.waitForFunction(() => !!window.profile)
        const before = await heap()
        const cold = await page.evaluate(() => window.profile.start())
        if (!i) await page.screenshot({ path: join(out, map + '-entry.png') })
        const setup = await page.evaluate(() => window.profile.fight())
        assert.equal(setup.visible, 20)
        const frames = await page.evaluate(() => window.profile.frames(12))
        if (!i) await page.screenshot({ path: join(out, map + '-crowd.png') })
        const sample = await page.evaluate(() => window.profile.submissions())
        const second = await page.evaluate(() => window.profile.submissions())
        diagnostics(map + ' probe', [sample, second])
        const active = await heap()
        const disposed = await page.evaluate(() => window.profile.close())
        assert.equal(disposed.geometries, 0)
        const final = await heap()
        await page.evaluate(() => window.profile.stop())
        data.rows.push({ map, cold, setup, frames, sample, second, before, active, final, disposed })
        await session.detach()
        await page.close()
        console.log(map, i, cold.bake, before, active, final, disposed)
      }
    }
    assert.deepEqual(errors, [])
    writeFileSync(join(out, 'probe.json'), JSON.stringify(data, null, 2) + '\n')
    return
  }
  // The short trials capture the first frames of a fight. Take a longer
  // sample in a separate context to distinguish steady cost from cold spikes.
  if (process.env.SUSTAINED === '1') {
    const map = process.env.MAP || 'classic'
    assert(['classic', 'aram'].includes(map))
    const page = await pageFor(true)
    await page.goto(site + '?map=' + map)
    await page.waitForFunction(() => !!window.profile)
    const sample = await page.evaluate(async () => {
      const profile = window.profile
      profile.start()
      const setup = profile.fight()
      profile.frames(12)
      const frames = profile.frames(180)
      const samples = [profile.submissions(), profile.submissions()]
      const disposed = profile.close()
      await profile.stop()
      return { setup, frames, samples, disposed }
    })
    diagnostics(map + ' steady combat', sample.samples)
    assert.equal(sample.setup.visible, 20)
    assert.equal(sample.disposed.geometries, 0)
    assert.deepEqual(errors, [])
    const data = { version, revision, engine: report.engine, dpr, map, cpu: report.cpu, ...sample }
    const file = map === 'classic' ? 'sustained.json' : 'sustained-aram.json'
    writeFileSync(join(out, file), JSON.stringify(data, null, 2) + '\n')
    console.log('Saved', sample.frames.length, 'steady combat frames in', out)
    await page.close()
    return
  }
  for (const kind of ['home', 'broadcast']) {
    for (let i = 0; i < iterations; i++) {
      const page = await pageFor(false)
      const files = new Set()
      page.on('response', (r) => {
        const key = new URL(r.url()).pathname.slice(1)
        if (js.includes(key)) files.add(key)
      })
      await page.addInitScript(() => {
        const ready = () => {
          const cover = document.querySelector('#loading')
          if (
            cover?.hidden &&
            document.querySelector(
              'body[data-page="broadcast"] #panels > *,#menu:not([hidden]) [data-act=battlefields]',
            )
          ) {
            window.readyAt = performance.now()
            observer.disconnect()
          }
        }
        const observer = new MutationObserver(ready)
        observer.observe(document, { attributes: true, childList: true, subtree: true })
      })
      await page.goto(site + (kind === 'broadcast' ? '?spectate=1' : ''))
      await page.waitForFunction(() => window.readyAt > 0, undefined, { timeout: 12000 })
      const ms = await page.evaluate(() => window.readyAt)
      const route = await page.evaluate(() => document.body.dataset.page)
      assert.equal(route === 'broadcast', kind === 'broadcast')
      report[kind].push({ ms, files: [...files].sort(), ...size([...files]) })
      console.log(kind, i, ms, report[kind].at(-1).bytes)
      await page.close()
    }
  }
  save()
  for (let i = 0; i < iterations; i++) {
    const page = await pageFor(true)
    await page.goto(site)
    await page.waitForFunction(() => !!window.profile)
    const floor = await page.evaluate(() => window.profile.terrain())
    assert(floor && floor.readyMs >= floor.ms)
    assert.deepEqual([floor.width, floor.height], [3128, 3128])
    report.terrain.push(floor)
    console.log('terrain', i, floor)
    await page.evaluate(() => window.profile.stop())
    await page.close()
    save()
  }
  for (const quality of quick ? ['auto'] : ['auto', 'detail', 'battery']) {
    const n = quality === 'auto' ? iterations : 1
    for (let i = 0; i < n; i++) {
      const page = await pageFor(true, quality === 'detail' ? { width: 1280, height: 720 } : viewport)
      await page.goto(site + '?quality=' + quality)
      await page.waitForFunction(() => !!window.profile)
      const invoke = (key, ...args) =>
        page.evaluate(([key, args]) => window.profile[key](...args), [key, args])
      const row = { quality, trial: i, cold: await invoke('start') }
      const edge = quality === 'battery' ? 2176 : 3128
      assert.deepEqual([row.cold.bake.w, row.cold.bake.h], [edge, edge])
      if (quality === 'auto') {
        assert.equal(row.cold.bake.w, report.terrain[i].width)
        assert.equal(row.cold.bake.h, report.terrain[i].height)
      }
      report.arena.push(row)
      console.log(quality, i, 'cold', row.cold)
      if (!i) await page.screenshot({ path: join(out, quality + '-base.png') })
      row.disposeFirst = await invoke('close')
      row.rematch = await invoke('start')
      row.setup = await invoke('fight')
      assert.equal(row.setup.visible, 20)
      await invoke('frames', 2)
      if (!i) await page.screenshot({ path: join(out, quality + '-fight.png') })
      row.frames = await invoke('frames', quick ? 4 : 12)
      row.samples = [await invoke('submissions'), await invoke('submissions')]
      diagnostics(quality + ' combat', row.samples)
      row.overlay = await invoke('countOverlay')
      await invoke('updateBatches', 2, 12)
      row.update = await invoke('updateBatches', quick ? 3 : 12, 16)
      row.reentry = await invoke('churn')
      row.disposeEnd = await invoke('close')
      console.log(
        quality,
        i,
        'rematch',
        row.rematch,
        'returning',
        row.reentry.at(-1),
        'disposed',
        row.disposeEnd,
      )
      await invoke('stop')
      await page.close()
      save()
    }
  }
  // Keep the instrumented canvas separate from both timing and media runs.
  const counter = await pageFor(true)
  await counter.goto(site)
  await counter.waitForFunction(() => !!window.profile)
  report.coldCanvas = await counter.evaluate(() => window.profile.countBake())
  await counter.evaluate(() => window.profile.stop())
  await counter.close()
  console.log('coldCanvas', report.coldCanvas)
  for (let i = 0; i < iterations; i++) {
    const page = await pageFor(true)
    await page.route(/\/(voices|portraits)\//, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 80))
      await route.continue()
    })
    await page.goto(site)
    await page.waitForFunction(() => !!window.profile)
    await page.mouse.click(10, 10)
    report.media.push(await page.evaluate(() => window.profile.media()))
    console.log('media', i, report.media.at(-1))
    await page.evaluate(() => window.profile.stop())
    await page.close()
    save()
  }
  assert.deepEqual(errors, [])
  console.log('Saved', out)
}
try {
  await run()
} finally {
  await b.close()
  await game.close()
}
