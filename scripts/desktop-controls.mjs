// Exercise the mouse drag strip and keyboard wrap at desktop sizes.
import assert from 'node:assert/strict'
import { selectHomeHero, setHomeLanguage } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'
import { installPads } from './pad-fixture.mjs'

function measure() {
  const get = (s) => document.querySelector(s).getBoundingClientRect()
  const stage = get('#spot')
  const carousel = get('.hero-carousel')
  const copy = get('.hero-copy')
  const play = get('.playbook')
  const brand = get('.home-head > .brand')
  const tools = get('#menu .tools')
  const peeks = [...document.querySelectorAll('.hero-carousel .hero-peek')]
  const size = peeks[0]?.getBoundingClientRect().width
  return {
    hero: document.querySelector('#menu').dataset.hero,
    aligned: ['left', 'top', 'right', 'bottom'].every((k) => Math.abs(stage[k] - carousel[k]) <= 1),
    round: peeks.length === 2 && peeks.every((el) => {
      const r = el.getBoundingClientRect()
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      return Math.abs(r.width - r.height) < 0.1 && r.width === size && r.width >= 44 && el.contains(hit)
    }),
    brandGap: tools.top - brand.bottom,
    toolbarGap: get('.utility').left - Math.max(tools.right, brand.right),
    bioGap: Math.max(copy.top - tools.bottom, copy.left - tools.right),
    copyGap: copy.top - stage.bottom,
    cardGap: play.left - Math.max(carousel.right, copy.right),
    cardWidth: play.width / innerWidth,
  }
}

await playTest(
  'desktop-controls',
  async ({ page, resize, tap, ready }) => {
    page.setDefaultTimeout(45000)
    const check = async (label) => {
      const report = await page.evaluate(measure)
      const w = page.viewportSize().width
      const message = label + ' ' + w + ' ' + JSON.stringify(report)
      assert(report.aligned && report.round, message)
      assert(Math.min(report.brandGap, report.bioGap, report.toolbarGap) >= 12, message)
      assert(report.copyGap >= -1 && report.cardGap >= -1, message)
      assert(report.cardWidth >= 0.28 - 1 / w && report.cardWidth <= 0.30 + 1 / w, message)
      return report.hero
    }
    await setHomeLanguage(page, 'en')
    await selectHomeHero(page, 'frog')
    for (const [w, h] of [
      [1280, 800],
      [1440, 900],
      [1512, 982],
      [1920, 1080],
      [1280, 720],
      [1152, 680],
    ]) {
      await resize(w, h)
      await ready()
      assert.equal(await check('initial'), 'frog')
      await page.keyboard.press('ArrowLeft')
      await page.locator('#menu[data-hero=mai]').waitFor()
      assert.equal(await check('wrap to last'), 'mai')
      await page.keyboard.press('ArrowRight')
      await page.locator('#menu[data-hero=frog]').waitFor()
      assert.equal(await check('return to first'), 'frog')
      console.log(w, h, 'keyboard wrap, target geometry and stage fit')
    }
    // Stop between portraits. Preview while dragging and commit on release.
    const scrub = page.locator('[data-hero-scrub]')
    const strip = scrub.locator('.scrollcast')
    const { x, y, width, height } = await scrub.boundingBox()
    const pitch = (await strip.locator('.hero-reel').boundingBox()).width
    const waitForOpacity = (value) => page.waitForFunction((v) => {
      const strip = document.querySelector('[data-hero-scrub] .scrollcast')
      return strip && Number(getComputedStyle(strip).opacity) === v
    }, value)
    await waitForOpacity(0)
    await page.mouse.move(x + width / 2, y + height / 2)
    const next = await page.locator('.hero-peek[data-step="1"] img').getAttribute('src')
    await page.mouse.down()
    try {
      await page.mouse.move(x + width / 2 - pitch * 1.25, y + height / 2, { steps: 6 })
      await waitForOpacity(1)
      assert.equal(await page.locator('#menu').getAttribute('data-hero'), 'frog')
      const preview = await strip.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const portraits = [...el.querySelectorAll('img')].map((img) => {
          const box = img.getBoundingClientRect()
          return { src: img.getAttribute('src'), box }
        }).filter(({ box }) => box.left >= r.left && box.right <= r.right)
        const distance = ({ box }) => Math.abs(box.left + box.right - r.left - r.right)
        return {
          center: portraits.sort((a, b) => distance(a) - distance(b))[0]?.src,
          round: portraits.every(({ box }) => box.width > 0 && Math.abs(box.width - box.height) < 0.1),
        }
      })
      assert.deepEqual(preview, { center: next, round: true })
    } finally {
      await page.mouse.up()
    }
    await page.locator('#menu[data-hero=powder]').waitFor()
    await waitForOpacity(0)
    assert.equal(await check('swipe'), 'powder')
    for (const l of ['tw', 'cn', 'en']) {
      await setHomeLanguage(page, l)
      for (const id of ['sigma', 'little', 'powder', 'rooster', 'veil']) {
        await selectHomeHero(page, id)
        assert.equal(await check(l + ' ' + id), id)
      }
    }
    console.log('Swipe selection and long names passed in all three languages')
    await page.evaluate(installPads)
    for (const [layout, ...ids] of [
      ['switch', 'Joy-Con (L/R)'],
      ['pair', '057e-2006', '057e-2007'],
      ['left', '057e-2006'],
      ['right', 'Joy-Con (R)'],
      ['sony', 'DualSense Wireless Controller'],
      ['generic', 'Xbox Wireless Controller'],
    ]) {
      await page.evaluate((names) => window.plug(names), ids)
      await tap('#menu .pad-badge[data-layout=' + layout + ']')
      const manual = page.locator('[data-pad-manual]')
      await manual.waitFor()
      if (layout === 'switch') {
        await resize(852, 393)
        await page.evaluate(() => window.stroke(15))
        await page.locator('.pad-guide .pad-legend').getByText('Scroll').waitFor()
      }
      for (const [w, h] of [
        [1152, 680],
        [1280, 800],
        [1512, 982],
        [1920, 1080],
      ]) {
        await resize(w, h)
        await ready()
        const fit = await manual.evaluate((el) => {
          const groups = [...el.querySelectorAll('.pad-map section')]
          const top = groups[0].getBoundingClientRect().top
          const panel = el.parentElement
          return {
            columns: groups.filter((g) => g.getBoundingClientRect().top === top).length,
            scroll: panel.scrollHeight > panel.clientHeight + 1,
            overflow: [...el.querySelectorAll('.pad-map div')].some((r) => r.scrollWidth > r.clientWidth + 1),
          }
        })
        assert.deepEqual(fit, { columns: 3, scroll: false, overflow: false }, layout + ' ' + w)
        if (layout === 'switch') {
          // The game refreshes controller hints on the frame after resize.
          const legend = page.locator('.pad-guide .pad-legend')
          await legend.getByText('Scroll').waitFor({ state: 'hidden' })
          assert.match(await legend.innerText(), /Back/)
        }
      }
      await tap('.pad-guide header [data-dismiss]')
      console.log(layout, 'full controller guide in view')
    }
  },
  [1280, 800],
  process.env.MOBILE_WEBKIT === '1',
  undefined,
  { mouse: true },
)
