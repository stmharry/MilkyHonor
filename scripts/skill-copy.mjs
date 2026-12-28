// Use the current production CSS, the real component code and deterministic
// local frames. No extra controls or authoring scripts enter the shipped game.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { once } from 'node:events'
import { build } from 'esbuild'
import { fixture } from './fixture.mjs'
import { devices, webkit } from 'playwright'
import { browser } from './browser.mjs'
import { createGameServer } from '../server/index.ts'

if (process.env.SITE) throw Error('Skill layout tests use a local fixture')
const mobile = process.env.MOBILE_WEBKIT === '1'
const out = process.env.SHOTS || 'test-results/skill-copy'
mkdirSync(out, { recursive: true })
const bundle = await build({
  entryPoints: ['scripts/skill-copy-scene.ts'],
  platform: 'browser',
  format: 'esm',
  bundle: true,
  write: false,
  loader: { '.css': 'empty' },
})
const b = mobile
  ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
  : await browser()
const game = createGameServer()
try {
  game.server.listen(0, '127.0.0.1')
  await once(game.server, 'listening')
  const site = 'http://127.0.0.1:' + game.server.address().port + '/'
  const context = await b.newContext({
    ...(mobile ? devices['iPhone 13'] : {}),
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    hasTouch: true,
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await fixture(page, bundle)
  await page.goto(site)
  await page.waitForFunction(() => window.heroes?.length === 18, null, { timeout: 9000 })
  await page.evaluate(async () => {
    window.check('frog', 'tw')
    await document.fonts.ready
  })
  let checked = 0
  for (const [width, height] of [
    [320, 568],
    [480, 270],
    [390, 844],
    [844, 390],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height })
    const failures = await page.evaluate(async () => {
      await document.fonts.ready
      return ['tw', 'cn', 'en'].flatMap((lang) => window.heroes.flatMap((id) => window.check(id, lang)))
    })
    console.log(
      b.browserType().name(),
      width,
      height,
      '54 hero and language combinations,',
      failures.length,
      'issues',
      failures.slice(0, 3),
    )
    for (const err of failures) errors.push(width + '×' + height + ' ' + err)
    checked += 54
    if (width === 320 || width === 844) {
      for (const [hero, lang, show] of [
        ['fish', 'tw', 'home'],
        ['fish', 'tw', 'hud'],
        ['powder', 'en', 'home'],
        ['dog', 'en', 'hud'],
        ['little', 'tw', 'recap'],
      ]) {
        await page.evaluate(
          ([h, l, s]) => {
            document.querySelector('dialog.prompt')?.remove()
            window.check(h, l, s)
          },
          [hero, lang, show],
        )
        await page.screenshot({
          path: join(out, width + '-' + (hero === 'fish' ? 'fish-' : '') + show + '.png'),
          scale: 'css',
          animations: 'disabled',
        })
      }
    }
  }
  writeFileSync(join(out, 'layout.json'), JSON.stringify({ checked, errors }, null, 2))
  assert.deepEqual(errors.slice(0, 8), [])
  console.log(
    'Passed all',
    checked,
    'hero/locale/screen checks in dialogs, HUD, recaps and keyboard/pad labels',
  )
} finally {
  await b.close()
  await game.close()
}
