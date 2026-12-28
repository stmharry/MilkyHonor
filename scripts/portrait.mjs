// Run after npm run build with node --import tsx scripts/portrait.mjs.
// Set MOBILE_WEBKIT=1 to run the same stage checks in iPhone emulation.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'
import { browser as chromium, watchBrowser } from './browser.mjs'
import { fixture } from './fixture.mjs'
import { devices, webkit } from 'playwright'
import { createGameServer } from '../server/index.ts'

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
  await page.locator(`.scrollcast [data-pick="${id}"][aria-pressed=true]`).waitFor()
  await page.waitForFunction((id) => window.stage?.id === id && !window.stage.dirty, id)
  const { actor, pedestal, spot, header, rails, details, title, moves } = await page.evaluate(async () => {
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
      header: visible(
        '#menu :is(.brand, .install-space button, [data-account-chip], .funds, [name=home-language], [data-act=sound], [data-act=help], [data-act=settings])',
      ),
      rails: visible('#menu .pad-badge'),
      details: visible('#menu .hero-copy > *, #menu .cast, #menu .playbook'),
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

async function swipe(page, selector, from, to) {
  const box = await page.locator(selector).boundingBox()
  const y = box.y + box.height / 2
  const start = box.x + box.width * from
  const end = box.x + box.width * to
  // Playwright exposes native swipes via Chromium CDP. WebKit supports
  // touchscreen taps on the rail and a captured mouse drag on the stage.
  if (mobileWebKit) {
    await page.mouse.move(start, y)
    await page.mouse.down()
    await page.mouse.move(end, y, { steps: 6 })
    await page.mouse.up()
    return
  }
  const touch = await page.context().newCDPSession(page)
  const send = (type, x) =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y, id: 1 }] })
  try {
    await send('touchStart', start)
    for (let i = 1; i <= 6; i++) await send('touchMove', start + ((end - start) * i) / 6)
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
  await page.locator('body[data-page=home] .scrollcast').waitFor()
  assert.equal(await page.locator('.rotate-view[open]').count(), 0)
  const { size, insets, buffer, portraits } = await page.evaluate(async () => {
    await Promise.all([...document.querySelectorAll('.scrollcast img')].map((img) => img.decode()))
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
      portraits: [...document.querySelectorAll('.scrollcast [data-pick]')].map((el) => ({
        id: el.dataset.pick,
        width: el.offsetWidth,
        height: el.offsetHeight,
      })),
    }
  })
  assert.deepEqual(size, [width, height, width, height, 0, 0, width, height])
  assert.deepEqual(insets, [top, bottom])
  assert.ok(Math.abs(buffer[0] / buffer[1] - width / height) < 0.001)
  assert.equal(new Set(portraits.map((p) => p.id)).size, 18)
  for (const p of portraits) {
    assert.ok(
      p.width >= 44 && p.width === p.height && p.width === portraits[0].width,
      p.id + ' portrait size',
    )
  }
  // Veil is the tallest standing rig. Include the short and wide-name cases.
  for (const id of ['frog', 'sigma', 'little', 'veil']) {
    if (id !== 'frog') {
      const portrait = page.locator(`.scrollcast [data-pick="${id}"]`)
      await portrait.evaluate((el) =>
        el.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'center' }),
      )
      await portrait.tap()
    }
    await checkStage(page, width, height, id)
    const name = `${browser.browserType().name()}-${width}-${id}.png`
    await page.screenshot({ path: join(out, name), scale: 'css' })
    if (id === 'frog') {
      const yaw = await page.evaluate(() => window.stage.yaw)
      await swipe(page, '#spot', 0.35, 0.65)
      // Let the fling settle. A second contact during a native swipe can
      // stop kinetic scrolling and consume the tap before click delivery.
      await page.waitForFunction(
        (yaw) =>
          !window.stage.pointer && window.stage.yaw > yaw + 0.5 && Math.abs(window.stage.throwSpeed) < 0.1,
        yaw,
      )
      await checkStage(page, width, height, id)
    }
  }
  if (!mobileWebKit) {
    const left = await page.locator('.scrollcast').evaluate((el) => el.scrollLeft)
    await swipe(page, '.scrollcast', 0.15, 0.85)
    await page.waitForFunction((left) => document.querySelector('.scrollcast').scrollLeft < left - 20, left)
    assert.equal(await page.evaluate(() => window.stage.id), 'veil', 'swiping the rail selected a hero')
  }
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
