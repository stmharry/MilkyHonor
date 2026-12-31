// SHOTS sets the local evidence directory. Pass hero ids for a focused check.
// SCULPT=1 mounts local GLBs. MOBILE_WEBKIT=1 selects WebKit in either mode.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'
import sharp from 'sharp'
import { webkit } from 'playwright'
import { browser } from './browser.mjs'

const ids = process.argv.slice(2)
const sculpt = process.env.SCULPT === '1'
const out = process.env.SHOTS || 'test-results/showcase'
mkdirSync(out, { recursive: true })
const bundle = await build({
  entryPoints: ['scripts/showcase-scene.mjs'],
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  loader: { '.css': 'empty' },
})
const b =
  process.env.MOBILE_WEBKIT === '1'
    ? await webkit.launch({
        executablePath: process.env.WEBKIT || webkit.executablePath(),
      })
    : await browser()
try {
  const errors = []
  const fetched = new Set()
  const page = await b.newPage({ viewport: { width: 400, height: 390 } })
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (entry) => {
    if (entry.type() === 'error' || /GL_INVALID|WebGL:|Showcase reflections unavailable/.test(entry.text())) {
      console.error(entry.text().slice(-1800))
      errors.push(entry.text().slice(-350))
    }
  })
  if (sculpt) {
    const site = 'http://localhost/'
    // Leave the GLB's in-memory blob: images to WebKit. Only network
    // requests belong to this fixture.
    await page.route(/^https?:\/\//, (route) => {
      const url = new URL(route.request().url())
      if (url.href === site)
        return route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><link rel="icon" href="data:,"><body>',
        })
      const model = /^\/models\/showcase\/([a-z]+)\.glb$/.exec(url.pathname)
      if (url.origin === 'http://localhost' && model) {
        const path = ['public', 'dist'].map((dir) => join(dir, url.pathname)).find(existsSync)
        if (path) {
          fetched.add(model[1])
          return route.fulfill({ path, contentType: 'model/gltf-binary' })
        }
      }
      errors.push('Missing model or unexpected request ' + url.href)
      return route.abort()
    })
    await page.goto(site)
  }
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const series = await page.evaluate(
    ([ids, fittings]) => window.exposures.series(ids, fittings),
    [ids, process.env.FITTINGS === '1'],
  )
  const results = []
  for (const row of series) {
    const { name, info, png } = await page.evaluate((options) => window.exposures.sheet(options), row)
    await sharp(Buffer.from(png, 'base64'))
      .webp({ quality: 92 })
      .toFile(join(out, name + '.webp'))
    results.push({ name, info })
    console.log(name, info.map((r) => r.fit).join(' '))
    assert.deepEqual(errors, [])
  }
  const readings = ids.length ? [] : await page.evaluate(() => window.exposures.repeat())
  const recovery =
    !ids.length && process.env.MOBILE_WEBKIT !== '1'
      ? await page.evaluate(() => window.exposures.restore())
      : undefined
  if (recovery) assert.deepEqual(recovery.recovered, recovery.initial)
  const end = await page.evaluate(() => window.exposures.stop())
  console.log(JSON.stringify({ readings, recovery, ...end }))
  writeFileSync(join(out, 'showcase.json'), JSON.stringify({ results, readings, recovery, ...end }, null, 2))
  assert.deepEqual(errors, [])
  if (!ids.length) assert.equal(end.seen.length, 18)
  else assert.deepEqual(new Set(end.seen), new Set(ids))
  if (sculpt) assert.deepEqual(fetched, new Set(end.seen), 'GLB requests')
  assert.deepEqual(
    results.flatMap((r) => r.info).filter((r) => !Number.isFinite(r.fit) || r.fit < 0),
    [],
    'clipped turn',
  )
} finally {
  await b.close()
}
