// Run against dist with node --import tsx scripts/hero-carousel.mjs.
// MOBILE_WEBKIT=1 selects WebKit. SHOTS overrides test-results/hero-carousel.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { accountHost } from './account-host.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Carousel checks require a local build')
const webkit = process.env.MOBILE_WEBKIT === '1'
const engine = webkit ? 'webkit' : 'chromium'
const results = []
const tolerance = 1.5

function setup() {
  // Only the reel is captured. Skip subsequent software 3D draws without
  // pausing the page clock, pointer events, CSS transitions or snap animation.
  const devtools = (window.__THREE_DEVTOOLS__ = new EventTarget())
  devtools.addEventListener('observe', ({ detail }) => {
    if (detail.isWebGLRenderer) window.homeRenderer = detail
  })
  window.addEventListener(
    'pointerdown',
    (event) => {
      window.pressedStep =
        event.isTrusted && event.pointerType === 'mouse'
          ? Number(event.target.closest('button')?.dataset.step)
          : null
    },
    true,
  )
}

function measure(reel) {
  const row = reel.getBoundingClientRect()
  const style = getComputedStyle(reel)
  const count = Number(style.getPropertyValue('--count'))
  const pitch = row.width / count
  const offset = Number(style.getPropertyValue('--reel-offset'))
  const mid = row.left + row.width / 2
  const slots = [...reel.querySelectorAll('button[data-step]')].map((button) => {
    const box = button.querySelector('.hero-medallion').getBoundingClientRect()
    const feedback = getComputedStyle(button)
    if (feedback.transform !== 'none' || feedback.filter !== 'none' || button.getAnimations().length)
      throw Error('Unexpected button feedback on slot ' + button.dataset.step)
    return {
      step: Number(button.dataset.step),
      hero: button.dataset.reelHero,
      x: box.left + box.width / 2 - mid,
      visible: box.right > row.left && box.left < row.right && box.width > 0,
    }
  })
  const ring = getComputedStyle(reel, '::after')
  // The fixed ring is absolutely positioned with equal auto margins.
  if (ring.content === 'none' || ring.transform !== 'none' || !(parseFloat(ring.width) > 0))
    throw Error('Missing or transformed carousel ring')
  const margin = (value) => (value === 'auto' ? 0 : parseFloat(value))
  const ringX =
    (parseFloat(ring.left) + margin(ring.marginLeft) - parseFloat(ring.right) - margin(ring.marginRight)) / 2
  return {
    pitch,
    count,
    offset,
    slots,
    ringX,
    mid,
    y: row.top + row.height / 2,
    clip: { x: row.left, y: row.top, width: row.width, height: row.height },
    active: Number(reel.querySelector('[aria-pressed=true]').dataset.step),
    hero: document.querySelector('#menu').dataset.hero,
    pressed: window.pressedStep,
    scrubbing: reel.parentElement.classList.contains('is-scrubbing'),
  }
}

async function checkPress(page, out, prefix, step) {
  const name = prefix + '-step' + step
  const reel = page.locator('.hero-reel')
  const idle = () =>
    page.waitForFunction(() => !document.querySelector('.hero-reel').getAnimations({ subtree: true }).length)
  await idle()
  const start = await reel.evaluate(measure)
  const { mid, pitch, y, clip } = start
  const x = Math.round(mid + step * pitch)
  const max = { center: 0, gap: 0, pressed: 0, fraction: 0, ring: 0 }
  function check(frame, dx, rest = false) {
    const { slots, offset, count } = frame
    assert.equal(frame.scrubbing, !rest && dx !== 0, name + ' drag state')
    const visible = slots.filter((slot) => slot.visible)
    assert(visible.length >= count - 1 && count >= 5, name + ' missing portraits')
    // Include partially clipped buffer portraits even when aria-hidden.
    for (const [i, slot] of visible.entries()) {
      const error = Math.abs(slot.x - (slot.step + offset) * pitch)
      max.center = Math.max(max.center, error)
      if (slot.step === step) max.pressed = Math.max(max.pressed, error)
      if (i) max.gap = Math.max(max.gap, Math.abs(slot.x - visible[i - 1].x - pitch))
    }
    assert(
      visible.some((slot) => slot.step === step),
      name + ' lost pressed slot',
    )
    const center = visible.find((slot) => slot.step === 0)
    assert.equal(frame.active, 0, name)
    assert.equal(center.hero, frame.hero, name)
    // The CSS fraction wraps when the artwork is rebound to a new hero.
    // Predict it from integer mouse coordinates, never the pressed button width.
    const shift = Math.round(-dx / pitch)
    const expected = rest ? 0 : dx + shift * pitch
    max.fraction = Math.max(max.fraction, Math.abs(offset * pitch - expected))
    assert.equal(center.hero, start.slots.find((slot) => slot.step === shift).hero, name + ' preview')
    if (rest) max.ring = Math.max(max.ring, Math.abs(frame.ringX - center.x), Math.abs(center.x))
  }

  check(start, 0, true)
  await page.mouse.move(x, y)
  await page.mouse.down()
  let dx = 0
  try {
    await page.waitForTimeout(230) // Outlast the shared 150 ms button transition.
    const held = await reel.evaluate(measure)
    assert.equal(held.pressed, step, name + ' mouse down')
    check(held, 0)
    const inward = step > 0 ? -1 : 1
    for (const direction of [inward, -inward]) {
      for (const distance of [0.4, 0.6, 1.4, 1.6]) {
        dx = direction * Math.round(distance * pitch)
        assert(x + dx > 0 && x + dx < page.viewportSize().width, name + ' outside viewport')
        await page.mouse.move(x + dx, y)
        check(await reel.evaluate(measure), dx)
        if (direction === inward && distance === 0.4)
          await page.screenshot({ path: join(out, name + '.png'), clip, scale: 'css', timeout: 60000 })
      }
    }
  } finally {
    await page.mouse.up()
  }
  await idle()
  check(await reel.evaluate(measure), dx, true)
  results.push({ name, pitch, max })
  writeFileSync(join(out, engine + '.json'), JSON.stringify(results) + '\n')
}

for (const [width, height] of [
  [390, 844],
  [844, 390],
  [1440, 900],
]) {
  await playTest(
    'hero-carousel',
    async ({ page, ready, out }) => {
      await page.addInitScript(setup)
      for (const style of ['classic', 'prestige']) {
        const prefix = [engine, style, width + 'x' + height].join('-')
        await page.evaluate((style) => {
          localStorage.setItem('milky-install-dismissed', '1')
          localStorage.setItem('milky-honor.preferences.1', JSON.stringify({ hero: 'frog', muted: true }))
          if (style === 'prestige') localStorage.setItem('milky-honor.ui-style.1', style)
          else localStorage.removeItem('milky-honor.ui-style.1')
        }, style)
        await page.reload()
        await ready()
        await page.locator('#menu[data-hero=frog] .hero-reel').waitFor()
        await page.evaluate(() => {
          if (window.homeRenderer) window.homeRenderer.render = () => {}
        })
        assert.deepEqual(
          await page.evaluate(() => [
            innerWidth,
            innerHeight,
            document.documentElement.dataset.uiStyle ?? 'classic',
          ]),
          [width, height, style],
          prefix,
        )
        for (const step of [0, -2, 2]) await checkPress(page, out, prefix, step)
      }
    },
    [width, height],
    webkit,
    accountHost,
    { mouse: width === 1440 },
  )
}

assert.deepEqual(
  results.filter(({ max }) => !Object.values(max).every((error) => error <= tolerance)),
  [],
  'Carousel errors exceed ' + tolerance + ' CSS px',
)
