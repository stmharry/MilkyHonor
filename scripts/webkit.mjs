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
    const carousel = page.locator('#menu[data-hero] section.hero-carousel[data-hero-scrub]')
    await carousel.waitFor()
    await page.locator('#loading').waitFor({ state: 'hidden' })
    await page.evaluate(() => document.fonts.ready)
    const gallery = page.locator('.hero-copy .gallery[data-act=roster]')
    const family = page.locator('dialog.family[open]')
    async function check(stage) {
      const hero = await page.locator('#menu').getAttribute('data-hero')
      const index = HERO_IDS.indexOf(hero)
      assert(index >= 0)
      const readings = await carousel.evaluate(async (root) => {
        await Promise.allSettled(root.querySelector('.hero-reel').getAnimations().map((a) => a.finished))
        const buttons = [...root.querySelectorAll(':scope > .hero-reel > button[data-step][data-reel-hero]')]
        await Promise.all(buttons.map((el) => el.querySelector('img').decode()))
        const frame = root.getBoundingClientRect()
        return buttons.map((el) => {
          const img = el.querySelector(':scope > span.hero-medallion > img')
          const button = el.getBoundingClientRect()
          const { width, height } = img.getBoundingClientRect()
          const x = button.left + button.width / 2
          const y = button.top + button.height / 2
          return {
            step: Number(el.dataset.step),
            id: el.dataset.reelHero,
            pressed: el.getAttribute('aria-pressed') === 'true',
            target: [button.width, button.height],
            offset: x - (frame.left + frame.right) / 2,
            hit: el.contains(document.elementFromPoint(x, y)),
            width,
            height,
            src: img.currentSrc,
            fit: getComputedStyle(img).objectFit,
            round: [img.parentElement, img].every((node) => getComputedStyle(node).borderRadius === '50%'),
          }
        })
      })
      const byStep = new Map(readings.map((r) => [r.step, r]))
      assert.equal(byStep.size, readings.length, 'Duplicate reel slots')
      const center = byStep.get(0)
      assert(center && Math.abs(center.offset) <= 1, 'Off-center reel')
      assert.deepEqual(readings.filter((r) => r.pressed).map((r) => r.id), [hero])
      for (const step of [-1, 0, 1]) assert(byStep.get(step)?.hit, 'Covered reel slot ' + step)
      assert(byStep.get(-1).offset < 0 && byStep.get(1).offset > 0)
      assert(Math.abs(byStep.get(-1).width - byStep.get(1).width) <= 1, 'Asymmetric portraits')
      assert(center.width > byStep.get(1).width, 'Selected portrait should be larger')
      for (const r of readings) {
        const expected = HERO_IDS[(index + r.step + HERO_IDS.length) % HERO_IDS.length]
        assert.equal(r.id, expected)
        assert(new URL(r.src).pathname.endsWith('/' + expected + '.webp'), r.src)
        if (
          Math.min(...r.target) < 44 ||
          r.target.some((value, axis) => Math.abs(value - center.target[axis]) > 1) ||
          r.width <= 0 ||
          r.height <= 0 ||
          Math.abs(r.width - r.height) > 1 ||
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
      await carousel.locator('.hero-reel > button[data-step="1"][data-reel-hero=frog]').tap()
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
