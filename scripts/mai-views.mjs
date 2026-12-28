// Run from the matching source and dist with node --import tsx scripts/mai-views.mjs.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fixture } from './fixture.mjs'
import { openPractice, openHub } from './match-hub.mjs'
import { selectHomeHero, setHomeLanguage, setPlayMode } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'

if (process.env.SITE || process.env.ROOM_SERVER) throw Error('Mai captures require a loopback build')
const viewport = { width: 1280, height: 800 }

await playTest(
  'mai-views',
  async ({ page, tap, shot, ready, b, watch, site }) => {
    await setHomeLanguage(page, 'tw')
    await selectHomeHero(page, 'frog')
    const reel = 'section.hero-carousel[data-hero-scrub] > .hero-reel > button'
    const prev = reel + '[data-step="-1"][data-reel-hero=mai]'
    const portrait = page.locator(prev + ' > .hero-medallion > img')
    assert.match(await portrait.getAttribute('src'), /\/mai\.webp$/)
    const inView = await portrait.evaluate(async (img) => {
      await img.decode()
      const stage = img.closest('.hero-carousel').getBoundingClientRect()
      const box = img.getBoundingClientRect()
      return box.width > 0 && box.left >= stage.left - 1 && box.right <= stage.right + 1 &&
        box.top >= stage.top - 1 && box.bottom <= stage.bottom + 1
    })
    assert.ok(inView, 'Mai portrait clipped by carousel')
    await tap(prev)
    await page.locator('#menu[data-hero=mai]').waitFor()
    await page.locator(reel + '[data-step="0"][data-reel-hero=mai][aria-pressed=true]').waitFor()
    await page.locator(reel + '[data-step="1"][data-reel-hero=frog]').waitFor()
    assert.equal(await page.locator('.hero-copy h2').innerText(), '奶麥')
    await shot('home')

    // Seed the two offline drafts only. With 18 heroes, seed 12 deals Mai to mid.
    await page.evaluate(() => {
      const random = crypto.getRandomValues.bind(crypto)
      crypto.getRandomValues = (a) => (a instanceof Uint32Array && a.length === 1 ? a.fill(12) : random(a))
    })
    await openPractice(page)
    await tap('.bp [data-card=egg]')
    await tap('.bp [data-confirm=ban]')
    await tap('.bp [data-filter=jungle]')
    await tap('.bp [data-card=mai]:enabled')
    await page.locator('.bp[data-phase=pick] [data-card=mai][aria-pressed=true]').waitFor()
    assert.equal(await page.locator('.bp-caption strong').innerText(), '奶麥')
    await shot('draft-classic')
    await tap('.bp [data-exit]')
    await openHub(page, 'aram')
    await setPlayMode(page, 'solo')
    await tap('[data-act=play]')
    await page.locator('[data-aram-start]').waitFor()
    assert.equal(await page.locator('[data-aram-hero]').getAttribute('data-aram-hero'), 'mai')
    await shot('draft-aram')
    await page.close()

    // A separate page keeps the offline worker out of the fixture routes.
    const field = await b.newPage({ viewport, serviceWorkers: 'block' })
    watch(field)
    const bundle = await build({
      entryPoints: ['scripts/mai-views-field.ts'],
      bundle: true,
      write: false,
      format: 'esm',
      target: 'es2022',
      loader: { '.css': 'empty' },
    })
    await fixture(field, bundle)
    await field.goto(site)
    await ready(field)
    await field.evaluate(async () => {
      await document.fonts.load('bold 12px Cloudrise', '奶麥')
    })
    for (const mode of ['duel', 'classic', 'aram']) {
      await field.evaluate((mode) => window.maiField.draw(mode), mode)
      await shot('battle-' + mode, field)
    }
    for (const [slot, key] of ['cotton', 'fear', 'cyclone'].entries()) {
      await field.evaluate((slot) => window.maiField.draw('duel', slot), slot)
      await shot('skill-' + key, field)
    }
    await field.evaluate(() => window.maiField.dispose())
    await field.close()
  },
  [viewport.width, viewport.height],
)
