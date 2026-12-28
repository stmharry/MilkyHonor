// Run after npm run build with node --import tsx scripts/portrait.mjs.
// Set MOBILE_WEBKIT=1 to run the same stage checks in iPhone emulation.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'
import { browser as chromium, watchBrowser } from './browser.mjs'
import { fixture } from './fixture.mjs'
import { selectHomeHero } from './menu-actions.mjs'
import { devices, webkit } from 'playwright'
import { createGameServer } from '../server/index.ts'
import { HERO_IDS } from '../src/sim/types.ts'

if (process.env.SITE) throw Error('Portrait instrumentation is for local tests only')
const out = process.env.SHOTS || 'test-results/portrait'
mkdirSync(out, { recursive: true })
const mobileWebKit = process.env.MOBILE_WEBKIT === '1'
const top = 59,
  bottom = 34

// Keep the release CSS, markup and all art. Expose projected bounds only in
// this test entry. getVertexPosition includes the current skinned pose.
const bundle = await build({
  stdin: {
    contents: `
      import { Vector3 } from 'three'
      import { Showcase } from './src/view/showcase.ts'
      const draw = Showcase.prototype.draw
      Showcase.prototype.draw = function (dt) {
        draw.call(this, dt)
        window.stage = this
      }
      window.projectStage = () => {
        const { camera, surface, heroGroup, dais } = window.stage
        const rect = surface.gl.domElement.getBoundingClientRect()
        function project(root) {
          const v = new Vector3()
          let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
          root.traverseVisible(mesh => {
            if (!mesh.isMesh) return
            for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
              mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).project(camera)
              const x = rect.left + (v.x + 1) * rect.width / 2
              const y = rect.top + (1 - v.y) * rect.height / 2
              left = Math.min(left, x)
              right = Math.max(right, x)
              top = Math.min(top, y)
              bottom = Math.max(bottom, y)
            }
          })
          return { left, right, top, bottom }
        }
        return { actor: project(heroGroup), pedestal: project(dais.root) }
      }
      await import('./src/main.ts')
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  write: false,
  loader: { '.css': 'empty' },
  define: {
    'import.meta.env.PROD': 'false',
    __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json')).version),
  },
})

function inside(box, outer, label) {
  assert.ok(box.left < box.right && box.top < box.bottom, label + ' is empty')
  assert.ok(
    box.left >= outer.left - 0.5 &&
      box.right <= outer.right + 0.5 &&
      box.top >= outer.top - 0.5 &&
      box.bottom <= outer.bottom + 0.5,
    label + ' spills outside ' + JSON.stringify({ box, outer }),
  )
}

async function checkStage(page, width, height, id) {
  await page.locator(`#menu[data-hero="${id}"]`).waitFor()
  await page.waitForFunction((id) => window.stage?.id === id && !window.stage.dirty, id)
  const { actor, pedestal, spot, carousel, header, rails, details, title, moves } = await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    const rect = (el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect()
      return { left, right, top, bottom }
    }
    // The header may use display:contents, with controls outside the nav box.
    const visible = (selector) =>
      [...document.querySelectorAll(selector)].filter((el) => el.offsetWidth && el.offsetHeight).map(rect)
    return {
      ...window.projectStage(),
      spot: rect(document.querySelector('#spot')),
      carousel: rect(document.querySelector('.hero-carousel')),
      header: visible(
        '#menu :is(.home-head > .brand, .tools button, .install-space button, [data-account-chip], .funds, [data-act=sound], [data-act=settings])',
      ),
      rails: visible('#menu .pad-badge'),
      details: visible('#menu .hero-copy, #menu .playbook'),
      title: visible('#menu .hero-copy h2'),
      moves: visible('#menu .moves .medallion'),
    }
  })
  const label = width + ' ' + id
  assert.ok(header.length, label + ' missing header')
  assert.equal(moves.length, 4, label + ' skills')
  assert.equal(title.length, 1, label + ' missing title')
  const available = {
    left: 0,
    right: width,
    top: Math.max(...header.map((box) => box.bottom)),
    bottom: Math.min(...[...details, ...title, ...moves].map((box) => box.top)),
  }
  console.log(label, { available, spot, actor, pedestal })
  inside(available, { left: 0, right: width, top, bottom: height - bottom }, label + ' stage area')
  inside(spot, available, label + ' #spot')
  for (const edge of ['left', 'right', 'top', 'bottom'])
    assert.ok(Math.abs(spot[edge] - carousel[edge]) <= 1, label + ' carousel misaligned at ' + edge)
  for (const box of rails) {
    assert.ok(
      box.bottom <= spot.top || box.top >= spot.bottom || box.right <= spot.left || box.left >= spot.right,
      label + ' drag area obstructed',
    )
  }
  inside(actor, spot, label + ' hero')
  inside(pedestal, spot, label + ' pedestal')

  const centerX = width / 2
  const centerY = (available.top + available.bottom) / 2
  const room = available.bottom - available.top
  assert.ok(Math.abs((spot.left + spot.right) / 2 - centerX) <= 2, label + ' #spot off center')
  assert.ok(Math.abs((spot.top + spot.bottom) / 2 - centerY) <= room * 0.05, label + ' #spot too high or low')
  // The circular rim stays centered even when a pose extends an arm or tail.
  // Compare the full silhouette with the free space, independently of #spot.
  const middle = (actor.top + pedestal.bottom) / 2
  const rim = pedestal.right - pedestal.left
  assert.ok(Math.abs((pedestal.left + pedestal.right) / 2 - centerX) <= 2, label + ' rim off center')
  assert.ok(Math.abs((actor.left + actor.right) / 2 - centerX) <= rim * 0.2, label + ' hero off center')
  assert.ok(
    Math.abs(middle - (spot.top + spot.bottom) / 2) <= (spot.bottom - spot.top) * 0.1,
    label + ' pose off center',
  )
  assert.ok(Math.abs(middle - centerY) <= room * 0.1, label + ' stage too high or low')
  assert.ok(pedestal.bottom - actor.top >= room * 0.65, label + ' stage too small')
  assert.ok(actor.top < pedestal.top && actor.bottom < pedestal.bottom, label + ' hero misplaced')
}

async function swipe(page, selector, from, to, held) {
  const box = await page.locator(selector).boundingBox()
  const y = box.y + box.height / 2
  const start = box.x + box.width * from
  const end = box.x + box.width * to
  // Playwright exposes native swipes via Chromium CDP. WebKit supports
  // touchscreen taps and a captured mouse drag on the stage.
  if (mobileWebKit) {
    await page.mouse.move(start, y)
    await page.mouse.down()
    await page.mouse.move(end, y, { steps: 6 })
    await held?.()
    await page.mouse.up()
    return
  }
  const touch = await page.context().newCDPSession(page)
  const send = (type, x) =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y, id: 1 }] })
  try {
    await send('touchStart', start)
    for (let i = 1; i <= 6; i++) await send('touchMove', start + ((end - start) * i) / 6)
    await held?.()
    await send('touchEnd')
  } finally {
    await touch.detach()
  }
}

async function portrait(browser, site, width, height) {
  const viewport = { width, height }
  const context = await browser.newContext({
    ...(mobileWebKit ? devices['iPhone 14 Pro'] : { hasTouch: true, isMobile: true }),
    viewport,
    screen: viewport,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  const errors = []
  watchBrowser(page, site, errors)
  // Keep the production HTML and the browser's real layout and visual viewports.
  // Only supply the standalone flag and safe-area values missing in emulation.
  await fixture(page, bundle, (css) =>
    css
      .replace(/env\(safe-area-inset-top(?:,[^)]*)?\)/g, top + 'px')
      .replace(/env\(safe-area-inset-bottom(?:,[^)]*)?\)/g, bottom + 'px'),
  )
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true })
    localStorage.setItem(
      'milky-honor.preferences.1',
      JSON.stringify({ hero: 'frog', mode: 'classic', muted: true }),
    )
  })
  await page.goto(site)
  await page.locator('#loading').waitFor({ state: 'hidden', timeout: 60000 })
  await page.locator('body[data-page=home] #menu[data-hero=frog] .hero-carousel').waitFor()
  assert.equal(await page.locator('.rotate-view[open]').count(), 0)
  const { size, insets, buffer, previews } = await page.evaluate(async () => {
    await Promise.all([...document.querySelectorAll('.hero-peek img')].map((img) => img.decode()))
    const css = getComputedStyle(document.documentElement)
    const canvas = document.querySelector('#scene')
    const rect = canvas.getBoundingClientRect()
    return {
      size: [
        innerWidth,
        innerHeight,
        visualViewport.width,
        visualViewport.height,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
      ],
      insets: ['--safe-top', '--safe-bottom'].map((key) => parseFloat(css.getPropertyValue(key))),
      buffer: [canvas.width, canvas.height],
      previews: [...document.querySelectorAll('.hero-peek')].map((el) => ({
        step: Number(el.dataset.step),
        width: el.offsetWidth,
        height: el.offsetHeight,
        image: el.querySelector('img').getBoundingClientRect().toJSON(),
      })),
    }
  })
  assert.deepEqual(size, [width, height, width, height, 0, 0, width, height])
  assert.deepEqual(insets, [top, bottom])
  assert.ok(Math.abs(buffer[0] / buffer[1] - width / height) < 0.001)
  assert.deepEqual(previews.map((p) => p.step).sort(), [-1, 1])
  for (const { width, height, image } of previews) {
    assert.ok(width >= 44 && height >= 44, 'Undersize hero preview button')
    assert.ok(image.width > 0 && Math.abs(image.width - image.height) <= 1, 'Distorted hero preview')
    assert.ok(Math.abs(image.width - previews[0].image.width) <= 1, 'Unequal hero previews')
  }
  // Veil is the tallest standing rig. Include the short and wide-name cases.
  for (const id of ['frog', 'sigma', 'little', 'veil']) {
    if (id !== 'frog') await selectHomeHero(page, id)
    await checkStage(page, width, height, id)
    const name = `${browser.browserType().name()}-${width}-${id}.png`
    await page.screenshot({ path: join(out, name), scale: 'css' })
    if (id === 'frog') {
      // The center of the model must still rotate independently of the
      // scrub target along the bottom of the carousel.
      const yaw = await page.evaluate(() => window.stage.yaw)
      await swipe(page, '#spot', 0.35, 0.65)
      await page.waitForFunction(
        (yaw) =>
          !window.stage.pointer && window.stage.yaw > yaw + 0.5 && Math.abs(window.stage.throwSpeed) < 0.1,
        yaw,
      )
      await checkStage(page, width, height, id)
    }
  }
  // The strip remains mounted at zero opacity to measure the swipe pitch.
  const strip = page.locator('.scrollcast')
  const waitForStrip = (opacity) =>
    page.waitForFunction((value) => getComputedStyle(document.querySelector('.scrollcast')).opacity === value, opacity)
  await waitForStrip('0')
  const title = page.locator('.hero-copy h2')
  let preview
  await swipe(page, '[data-hero-scrub]', 0.68, 0.32, async () => {
    await waitForStrip('1')
    const box = await strip.boundingBox()
    assert(
      box && box.x >= -1 && box.y >= top - 1 && box.x + box.width <= width + 1 && box.y + box.height <= height - bottom + 1,
      'Swipe strip outside insets',
    )
    const portraits = await strip.locator('img').evaluateAll(async (images) => {
      await Promise.all(images.map((image) => image.decode()))
      return images.map((image) => {
        const { width, height } = image.getBoundingClientRect()
        return { src: image.currentSrc, width, height }
      })
    })
    assert.equal(portraits.length, HERO_IDS.length)
    assert.equal(new Set(portraits.map((p) => p.src)).size, HERO_IDS.length)
    for (const p of portraits)
      assert(
        p.width > 0 && Math.abs(p.width - p.height) <= 1 && Math.abs(p.width - portraits[0].width) <= 1,
        'Swipe portrait ' + p.src,
      )
    preview = await strip.locator('b').innerText()
    assert.notEqual(preview, await title.innerText(), 'A horizontal swipe should preview another hero')
    assert.equal(await page.locator('#menu').getAttribute('data-hero'), 'veil', 'Selection changed before release')
  })
  await waitForStrip('0')
  await page.waitForFunction(() => {
    const id = document.querySelector('#menu').dataset.hero
    return id && id !== 'veil' && id === window.stage.id && !window.stage.dirty
  })
  assert.equal(await title.innerText(), preview, 'Release should select the previewed hero')
  assert.deepEqual(errors, [])
  await context.close()
}

const browser = mobileWebKit
  ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
  : await chromium()
const game = createGameServer()
try {
  game.server.listen(0, '127.0.0.1')
  await once(game.server, 'listening')
  const site = 'http://127.0.0.1:' + game.server.address().port + '/'
  await portrait(browser, site, 390, 844)
  await portrait(browser, site, 430, 932)
  console.log('Passed', browser.browserType().name(), 'standalone portrait stage checks in', out)
} finally {
  await browser.close()
  await game.close()
}
