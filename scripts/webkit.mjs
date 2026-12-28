// Real WebKit with the iPhone 14 Pro CSS screen sizes and mobile touch/DPR.
// This exercises engine layout; it cannot measure physical iPhone performance.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { webkit, devices } from 'playwright'
import { createGameServer } from '../server/index.ts'
import { HERO_IDS } from '../src/sim/types.ts'
import { selectHomeHero } from './menu-actions.mjs'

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
    await page.locator('#menu[data-hero] .hero-carousel').waitFor()
    await page.locator('#loading').waitFor({ state: 'hidden' })
    await page.evaluate(() => document.fonts.ready)
    const gallery = page.locator('.hero-copy .gallery[data-act=roster]')
    const family = page.locator('dialog.family[open]')
    async function check(stage) {
      const hero = await page.locator('#menu').getAttribute('data-hero')
      const index = HERO_IDS.indexOf(hero)
      assert(index >= 0)
      assert.equal(await page.locator('.scrollcast').evaluate((el) => getComputedStyle(el).opacity), '0')
      const readings = await page.locator('.hero-peek[data-step]').evaluateAll(async (peeks) =>
        Promise.all(
          peeks.map(async (peek) => {
            const img = peek.querySelector('img')
            await img.decode()
            const button = peek.getBoundingClientRect()
            const { width, height } = img.getBoundingClientRect()
            return {
              step: Number(peek.dataset.step),
              target: [button.width, button.height],
              width,
              height,
              src: img.currentSrc,
              fit: getComputedStyle(img).objectFit,
              round: [peek, img.parentElement, img].every((el) => getComputedStyle(el).borderRadius === '50%'),
            }
          }),
        ),
      )
      assert.deepEqual(readings.map((r) => r.step).sort(), [-1, 1])
      for (const r of readings) {
        const neighbor = HERO_IDS[(index + r.step + HERO_IDS.length) % HERO_IDS.length]
        assert(new URL(r.src).pathname.endsWith('/' + neighbor + '.webp'), r.src)
        if (
          Math.min(...r.target) < 44 ||
          Math.abs(r.target[0] - r.target[1]) > 1 ||
          r.width <= 0 ||
          r.height <= 0 ||
          Math.abs(r.width - r.height) > 1 ||
          Math.abs(r.width - readings[0].width) > 1 ||
          !r.round ||
          r.fit !== 'cover'
        ) failures.push([width, height, stage, r])
      }
      const box = await gallery.boundingBox()
      assert(box && box.width >= 44 && box.height >= 44)
      console.log(width + '×' + height, stage, hero, readings)
    }
    const guard = page.locator('.rotate-view[open]')
    assert.equal(await guard.count(), 0)
    await check('initial')
    await page.screenshot({ path: join(out, 'iphone-' + width + '.png'), scale: 'css' })
    await gallery.tap()
    await family.waitFor()
    assert.equal(await guard.count(), 0)
    const cards = family.locator('[data-card]')
    const ids = await cards.evaluateAll(async (buttons) => {
      await Promise.all(buttons.map((button) => button.querySelector('img').decode()))
      return buttons.map((button) => button.dataset.card)
    })
    assert.deepEqual(ids, HERO_IDS)
    if (width < height) {
      await cards.last().scrollIntoViewIfNeeded()
      const section = family.locator('section')
      assert(
        await section.evaluate((el) =>
          ['auto', 'scroll'].includes(getComputedStyle(el).overflowY) &&
          (el.scrollHeight <= el.clientHeight || el.scrollTop > 0),
        ),
        'Portrait roster did not scroll to its last hero',
      )
      await cards.last().tap()
      await page.locator('#menu[data-hero="' + HERO_IDS.at(-1) + '"]').waitFor()
      await page.locator('.hero-peek[data-step="1"]').tap()
      await page.locator('#menu[data-hero="' + HERO_IDS[0] + '"]').waitFor()
    } else await family.locator('[data-dismiss]').first().tap()
    await family.waitFor({ state: 'hidden' })
    await selectHomeHero(page, 'mouse')
    await check('selected')
    await gallery.tap()
    await family.waitFor()
    assert.equal(await guard.count(), 0)
    assert.equal(await family.locator('[data-card][aria-pressed=true]').getAttribute('data-card'), 'mouse')
    await family.locator('[data-dismiss]').first().tap()
    await family.waitFor({ state: 'hidden' })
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
