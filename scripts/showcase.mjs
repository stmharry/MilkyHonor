// SHOTS sets the local evidence directory. Pass hero ids for a focused check.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'
import sharp from 'sharp'
import { webkit } from 'playwright'
import { browser } from './browser.mjs'

const ids = process.argv.slice(2)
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
  const page = await b.newPage({ viewport: { width: 400, height: 390 } })
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (entry) => {
    if (entry.type() === 'error' || /GL_INVALID|WebGL:|Showcase reflections unavailable/.test(entry.text())) {
      console.error(entry.text().slice(-1800))
      errors.push(entry.text().slice(-350))
    }
  })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const series = await page.evaluate((ids) => window.exposures.series(ids, !!ids.length), ids)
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
  assert.deepEqual(
    results.flatMap((r) => r.info).filter((r) => r.fit < 0),
    [],
    'clipped turn',
  )
} finally {
  await b.close()
}
