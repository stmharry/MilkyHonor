// Run from source with node scripts/coat-probe.mjs. MOBILE_WEBKIT=1 selects WebKit.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'
import { webkit } from 'playwright'
import { browser } from './browser.mjs'

const out = process.env.SHOTS || 'test-results/coat-probe'
const bundle = await build({
  entryPoints: ['scripts/coat-probe-scene.ts'],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'probe',
  target: 'es2022',
})
const b =
  process.env.MOBILE_WEBKIT === '1'
    ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
    : await browser()
try {
  const errors = []
  const page = await b.newPage()
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (entry) => {
    if (['error', 'warning'].includes(entry.type()) || /GL_INVALID|WebGL:|Shader Error/i.test(entry.text())) {
      console.error(entry.text())
      errors.push(entry.text())
    }
  })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const { png, rows, before, after } = await page.evaluate(() => window.probe.render())
  const engine = b.browserType().name()
  mkdirSync(out, { recursive: true })
  const base = join(out, 'coat-probe-' + engine)
  writeFileSync(base + '.png', Buffer.from(png, 'base64'))
  writeFileSync(
    base + '.json',
    JSON.stringify({ engine, version: b.version(), rows, before, after }, null, 2) + '\n',
  )
  console.table(rows)
  assert.deepEqual(errors, [])
  assert.deepEqual(after, before, 'Actor disposal must return to the warm renderer baseline')
  assert.equal(rows.length, 18)
  for (const row of rows) {
    const label = row.hero + '/' + row.look
    assert(row.changed > 100, label + ' missing on the battle body')
    assert(row.range > 12, label + ' flat on a two-triangle plane')
    assert.equal(row.protectedError, 0, label + ' bled across the protected side of the seam')
    assert(row.paintedPixels > 100, label + ' missing dye on the opposite side of the seam')
    // RGB8, without MSAA. Allow subpixel interpolation/derivative differences at seams.
    assert(row.meanError < 0.5 && row.outliers < 0.01, label + ' depends on tessellation')
    if (row.look === 'cow') assert(row.transitions > 100, 'Hard-edged cow spots without pixel coverage')
  }
  const count = new Set(rows.map((row) => row.program)).size
  console.log(
    engine,
    rows.length,
    'outfits reused',
    count,
    'body programs, resources restored',
    after,
    base + '.png',
  )
} finally {
  await b.close()
}
