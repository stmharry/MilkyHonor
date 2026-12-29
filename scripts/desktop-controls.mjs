// Exercise the permanent Home carousel with mouse, wheel and keyboard.
import assert from 'node:assert/strict'
import { heroes } from '../src/sim/heroes.ts'
import { selectHomeHero, setHomeLanguage } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'
import { installPads } from './pad-fixture.mjs'

const carousel = '#menu section.hero-carousel[data-hero-scrub]'
const slot = ':scope > .hero-reel > button[data-step][data-reel-hero]'

async function measure(root, selector) {
  // Inspect resting boxes after any release snap or change of focus.
  await Promise.allSettled(
    root
      .getAnimations({ subtree: true })
      .filter((a) => a.effect.getComputedTiming().endTime !== Infinity)
      .map((a) => a.finished),
  )
  const get = (s) => document.querySelector(s).getBoundingClientRect()
  const stage = get('#spot')
  const strip = root.getBoundingClientRect()
  const copy = get('.hero-copy')
  const play = get('.playbook')
  const brand = get('.home-head > .brand')
  const tools = get('#menu .tools')
  const utility = get('.utility')
  const center = (r) => r.left + r.width / 2
  const hit = (r) => document.elementFromPoint(center(r), r.top + r.height / 2)
  const buttons = [...root.querySelectorAll(selector)]
  const mask = root.querySelector('.hero-reel').getBoundingClientRect()
  const visible = buttons.filter((el) => {
    const r = el.getBoundingClientRect()
    return (
      r.width &&
      r.left >= mask.left - 1 &&
      r.right <= mask.right + 1 &&
      getComputedStyle(el).visibility === 'visible'
    )
  })
  const portraits = visible
    .map((el) => {
      const r = el.getBoundingClientRect()
      const img = el.querySelector(':scope > span.hero-medallion > img')
      const box = img.getBoundingClientRect()
      const opacity = [root, el.parentElement, el, img.parentElement, img].reduce(
        (v, node) => v * Number(getComputedStyle(node).opacity),
        1,
      )
      return {
        step: Number(el.dataset.step),
        id: el.dataset.reelHero,
        x: center(r),
        size: box.width,
        opacity,
        round: box.width > 0 && Math.abs(box.width - box.height) < 0.1,
        target: !el.disabled && r.width >= 43.88 && r.height >= 43.88 && el.contains(hit(r)),
      }
    })
    .sort((a, b) => a.x - b.x)
  const hero = document.querySelector('#menu').dataset.hero
  const active = portraits.find((p) => p.step === 0)
  const edges = [portraits[0], portraits.at(-1)]
  const masked = [root, root.querySelector('.hero-reel')].some((el) =>
    getComputedStyle(el).maskImage.includes('gradient'),
  )
  return {
    hero,
    portraits,
    stageFree: hit(stage) === document.querySelector('#spot') && copy.top >= stage.bottom - 1,
    aligned: Math.abs(center(stage) - center(strip)) <= 1 && Math.abs(active?.x - center(strip)) <= 1,
    pressed:
      root.querySelectorAll('[aria-pressed=true]').length === 1 &&
      root.querySelector('button[data-step="0"][aria-pressed=true]')?.dataset.reelHero === hero,
    neighbors: [-1, 1].every((step) =>
      portraits.some((p) => p.step === step && (p.x - active?.x) * step > 0),
    ),
    faded: !!active && edges.every((p) => p.size < active.size && (masked || p.opacity < active.opacity)),
    pitch: portraits.find((p) => p.step === 1)?.x - active?.x,
    brandGap: tools.left - brand.right,
    toolbarGap: utility.left - tools.right,
    toolbarOffset: Math.abs(tools.top + tools.height / 2 - utility.top - utility.height / 2),
    dockGap: play.top - Math.max(tools.bottom, utility.bottom),
    bioGap: Math.max(copy.top - tools.bottom, copy.left - tools.right),
    copyGap: strip.top - copy.bottom,
    cardGap: play.left - Math.max(strip.right, copy.right),
    cardWidth: play.width / innerWidth,
  }
}

await playTest(
  'desktop-controls',
  async ({ page, resize, tap, ready }) => {
    page.setDefaultTimeout(45000)
    const scrub = page.locator(carousel)
    const check = async (label) => {
      await page.waitForFunction(() => document.querySelector('.hero-reel')?.getAnimations().length === 0)
      const report = await scrub.evaluate(measure, slot)
      const w = page.viewportSize().width
      const message = label + ' ' + w + ' ' + JSON.stringify(report)
      assert(report.stageFree && report.aligned && report.pressed && report.neighbors, message)
      assert(report.faded && report.portraits.every((p) => p.opacity > 0 && p.round && p.target), message)
      assert(Math.min(report.brandGap, report.bioGap, report.dockGap) >= 12, message)
      assert(report.toolbarGap >= 4 - 0.1 && report.toolbarOffset <= 1, message)
      assert(report.copyGap >= -1 && report.cardGap >= -1, message)
      assert(report.cardWidth >= 0.28 - 1 / w && report.cardWidth <= 0.3 + 1 / w, message)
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
    // Keep the same buttons throughout a drag and the following wheel gestures.
    const slots = await scrub.evaluateHandle(
      (el, selector) => [...el.querySelectorAll(selector)].map((node) => [node.dataset.step, node]),
      slot,
    )
    const stable = () =>
      slots.evaluate((entries) =>
        entries.every(([step, node]) => node.isConnected && node.dataset.step === step),
      )
    const { x, y, width, height } = await scrub.boundingBox()
    const { pitch } = await scrub.evaluate(measure, slot)
    const next = await scrub.locator('button[data-step="1"] img').getAttribute('src')
    const name = page.locator('#menu .hero-copy h2')
    const saved = () => JSON.parse(localStorage.getItem('milky-honor.preferences.1')).hero
    await page.mouse.move(x + width / 2, y + height / 2)
    await page.mouse.down()
    try {
      await page.mouse.move(x + width / 2 - pitch * 1.25, y + height / 2, { steps: 6 })
      await page.locator('#menu[data-hero=powder]').waitFor()
      assert.equal(await name.innerText(), heroes.powder.name[1])
      assert.equal(await scrub.locator('button[data-step="0"] img').getAttribute('src'), next)
      assert.equal(await page.evaluate(saved), 'frog', 'Drag committed before release')
      assert(await stable(), 'Preview replaced slot buttons')
    } finally {
      await page.mouse.up()
    }
    await page.mouse.move(0, 0)
    assert.equal(await page.evaluate(saved), 'powder')
    assert.equal(await check('swipe'), 'powder')
    assert(await stable(), 'Release replaced slot buttons')

    // Snapshot the preview in the wheel task, before the idle timer can fire
    // on slow software-rendered frames.
    for (const [input, before, after] of [
      [{ deltaY: pitch }, 'powder', 'powder'],
      [{ deltaX: -pitch }, 'powder', 'frog'],
      [{ deltaY: pitch, shiftKey: true }, 'frog', 'powder'],
    ]) {
      const preview = await scrub.evaluate((el, input) => {
        el.dispatchEvent(new WheelEvent('wheel', { ...input, bubbles: true, cancelable: true }))
        return {
          hero: document.querySelector('#menu').dataset.hero,
          name: document.querySelector('#menu .hero-copy h2').innerText,
          saved: JSON.parse(localStorage.getItem('milky-honor.preferences.1')).hero,
        }
      }, input)
      assert.deepEqual(preview, { hero: after, name: heroes[after].name[1], saved: before })
      await page.waitForFunction(
        (id) => JSON.parse(localStorage.getItem('milky-honor.preferences.1')).hero === id,
        after,
      )
      assert.equal(await check('wheel'), after)
      assert(await stable(), 'Selection replaced slot buttons')
    }
    await slots.dispose()
    for (const l of ['tw', 'cn', 'en']) {
      await setHomeLanguage(page, l)
      for (const id of ['sigma', 'little', 'powder', 'rooster', 'veil']) {
        await selectHomeHero(page, id)
        assert.equal(await check(l + ' ' + id), id)
      }
    }
    console.log('Drag and wheel selection passed, long names checked in all three languages')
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
