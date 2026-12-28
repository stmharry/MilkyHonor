// Run after npm run build with node --import tsx scripts/signature-field.mjs.
// MOBILE_WEBKIT=1 selects WebKit. SHOTS overrides the capture directory.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'
import { webkit } from 'playwright'
import { createGameServer } from '../server/index.ts'
import { browser, watchBrowser } from './browser.mjs'
import { fixture } from './fixture.mjs'

assert(!process.env.SITE && !process.env.DIST, 'Use a matching source checkout and local build')
const { version, revision } = JSON.parse(readFileSync('dist/build.json'))
const wk = process.env.MOBILE_WEBKIT === '1'
const dir = process.env.SHOTS || 'test-results/signature-field/' + (wk ? 'webkit' : 'chromium')
mkdirSync(dir, { recursive: true })
const bundle = await build({
  entryPoints: ['scripts/signature-field-fixture.ts'],
  bundle: true,
  write: false,
  format: 'esm',
  target: 'es2022',
  loader: { '.css': 'empty' },
})
const b = wk
  ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
  : await browser()
const host = createGameServer()
try {
  host.server.listen(0, '127.0.0.1')
  await once(host.server, 'listening')
  const site = 'http://127.0.0.1:' + host.server.address().port + '/'
  const p = await b.newPage({
    viewport: { width: 852, height: 393 },
    hasTouch: true,
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
  })
  const errors = []
  watchBrowser(p, site, errors)
  await fixture(p, bundle)
  await p.goto(site)
  await p.waitForFunction(() => !!window.prepareField)
  const { cases, warm } = await p.evaluate(() => window.prepareField())
  assert.equal(cases, 6 * 4 + 5 * 2)
  for (const [key, n] of Object.entries(warm)) assert(n > 0, key + ' probe inactive')
  const rows = []
  for (let i = 0; i < cases; i++) {
    const row = await p.evaluate((i) => window.draw(i), i)
    rows.push(row)
    await p.screenshot({ path: join(dir, row.name + '.png') })
  }
  const firstUse = await p.evaluate(() => window.stopField())
  for (const [key, n] of Object.entries(firstUse)) assert.equal(n, 0, 'After warm-up: ' + key)
  assert.deepEqual(errors, [])
  const engine = b.browserType().name() + ' ' + b.version()
  const summary = {
    engine,
    cases,
    firstUse,
    maxSubmissionMs: Math.max(...rows.map((r) => r.submissionMs)),
    maxFencedMs: Math.max(...rows.map((r) => r.fencedMs)),
  }
  writeFileSync(
    join(dir, 'signature-field.json'),
    JSON.stringify({ version, revision, ...summary, warm, rows }, null, 2) + '\n',
  )
  console.log('Signature field', summary)
} finally {
  await b.close()
  await host.close()
}
