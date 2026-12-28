// Real WebKit with the iPhone 14 Pro CSS screen sizes and mobile touch/DPR.
// This exercises engine layout; it cannot measure physical iPhone performance.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { webkit, devices } from 'playwright'
import { createGameServer } from '../server/index.ts'
import { HERO_IDS } from '../src/sim/types.ts'

const out = process.env.SHOTS || 'test-results/webkit'
mkdirSync(out, { recursive: true })
const game = process.env.SITE ? null : createGameServer()
if (game) {
  game.server.listen(0, '127.0.0.1')
  await once(game.server, 'listening')
}
const site = process.env.SITE || 'http://127.0.0.1:' + game.server.address().port + '/'
const b = await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
const failures = []
try {
  for (const [width, height] of [
    [393, 852],
    [852, 393],
  ]) {
    const viewport = { width, height }
    const context = await b.newContext({ ...devices['iPhone 14 Pro'], screen: viewport, viewport })
    const page = await context.newPage()
    page.setDefaultTimeout(20000)
    page.on('pageerror', (e) => failures.push(e.message))
    page.on('console', (e) => {
      if (e.type() === 'error') console.warn(e.text().slice(0, 300))
    })
    await page.goto(site)
    await page.locator('.scrollcast').waitFor()
    await page.locator('#loading').waitFor({ state: 'hidden' })
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.querySelectorAll('.scrollcast img')].map((img) => img.decode()))
    })
    async function check(stage) {
      const readings = await page.evaluate(() => {
        const selectors = [
          '.scrollcast button',
          '.scrollcast button span',
          '.scrollcast img',
          '.cast > button.gallery',
        ]
        return selectors.map((selector) => ({
          selector,
          boxes: [...document.querySelectorAll(selector)].map((el) => {
            const { width, height } = el.getBoundingClientRect()
            const style = getComputedStyle(el)
            return {
              width,
              height,
              clip: style.borderRadius,
              fit: style.objectFit,
              isolation: style.isolation,
            }
          }),
        }))
      })
      for (const { selector, boxes } of readings) {
        assert.equal(boxes.length, selector.includes('gallery') ? 1 : HERO_IDS.length)
        const bad = boxes.filter(
          (box) =>
            box.width <= 0 ||
            box.height <= 0 ||
            Math.abs(box.width - box.height) > 1 ||
            box.clip !== '50%' ||
            (selector.endsWith(' img') && box.fit !== 'cover') ||
            (selector.endsWith(' span') && box.isolation !== 'isolate'),
        )
        if (bad.length) failures.push([width, height, stage, selector, bad.length, bad[0]])
      }
      console.log(
        width + '×' + height,
        stage,
        readings.map(({ boxes: [r] }) => r.width.toFixed(2) + '×' + r.height.toFixed(2)).join(' '),
      )
    }
    const guard = page.locator('.rotate-view[open]')
    assert.equal(await guard.count(), 0)
    await check('initial')
    await page.screenshot({ path: join(out, 'iphone-' + width + '.png'), scale: 'css' })
    if (width < height) {
      const rail = page.locator('.scrollcast')
      const last = rail.locator('[data-pick]').last()
      await last.scrollIntoViewIfNeeded()
      assert(
        await rail.evaluate((el) => ['auto', 'scroll'].includes(getComputedStyle(el).overflowX) && el.scrollLeft > 0),
        'Portrait hero rail did not scroll',
      )
      await last.tap()
      assert.equal(await last.getAttribute('aria-pressed'), 'true')
    }
    await page.locator('.scrollcast [data-pick="mouse"]').tap()
    await page.locator('.scrollcast [data-pick="mouse"][aria-pressed=true]').waitFor()
    await check('selected')
    await page.locator('.cast .gallery').tap()
    await page.locator('dialog.family[open]').waitFor()
    assert.equal(await guard.count(), 0)
    await page.locator('dialog.family [data-dismiss]').first().tap()
    await page.locator('dialog.family[open]').waitFor({ state: 'hidden' })
    await page.locator('[data-act=battlefields]').tap()
    if (width < height) {
      await page.locator('.battlefields [data-act=play]').waitFor()
      assert.equal(await guard.count(), 0)
      await page.setViewportSize({ width: height, height: width })
      await guard.waitFor({ state: 'detached' })
    } else {
      await page.locator('[data-mode=duel]').tap()
      await page.locator('[data-act=play]').tap()
      await page.locator('.mh-root').waitFor()
      await page.locator('#loading').waitFor({ state: 'hidden' })
      const boxes = await page.locator('.mh-tools button').evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect()
          return [r.width, r.height]
        }),
      )
      assert.ok(boxes.length > 0)
      for (const [w, h] of boxes) if (Math.abs(w - h) > 1) failures.push(['tools', w, h])
      await page.screenshot({ path: join(out, 'duel-iphone.png'), scale: 'css' })
    }
    await context.close()
  }
  assert.deepEqual(failures, [])
  console.log('WebKit passed at', site)
} finally {
  await b.close()
  await game?.close()
}
