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
import { heroes } from '../src/sim/heroes.ts'
import { HERO_IDS } from '../src/sim/types.ts'

if (process.env.SITE) throw Error('Portrait instrumentation is for local tests only')
const out = process.env.SHOTS || 'test-results/portrait'
mkdirSync(out, { recursive: true })
const mobileWebKit = process.env.MOBILE_WEBKIT === '1'
const carouselSelector = 'section.hero-carousel[data-hero-scrub]'
const top = 59,
  bottom = 34

// Keep the release CSS, markup and all art. Expose projected bounds only in
// this test entry. getVertexPosition includes the current skinned pose.
const bundle = await build({
  stdin: {
    contents: `
      import { Vector3 } from 'three'
      import { Showcase } from './src/view/showcase.ts'
      import { prefs } from './src/prefs.ts'
      window.selectedHero = () => prefs.hero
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
        '#menu :is(.home-head > .brand, .tools button, .install-space button, .funds, [data-act=sound], .utility button[data-act=settings][data-phase])',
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
  assert.equal(details.length, 2, label + ' missing nameplate or dock')
  assert.equal(title.length, 1, label + ' missing title')
  const available = {
    left: 0,
    right: width,
    top: Math.max(...header.map((box) => box.bottom)),
    bottom: details[0].top,
  }
  console.log(label, { available, spot, actor, pedestal })
  inside(available, { left: 0, right: width, top, bottom: height - bottom }, label + ' stage area')
  inside(spot, available, label + ' #spot')
  inside(
    carousel,
    {
      left: 0,
      right: width,
      top: Math.max(...[details[0], ...title, ...moves].map((box) => box.bottom)),
      bottom: details[1].top,
    },
    label + ' reel',
  )
  assert.ok(Math.abs(carousel.left + carousel.right - width) <= 2, label + ' reel off center')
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

async function swipe(page, selector, from, to, { held, cancel, restored } = {}) {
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
    if (cancel === 'vertical') {
      await page.mouse.move(end, y - 2 * Math.abs(end - start), { steps: 4 })
      await restored()
    }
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
    if (cancel === 'vertical') {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: end, y: y - 2 * Math.abs(end - start), id: 1 }],
      })
    } else if (cancel === 'second') {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [
          { x: end, y, id: 1 },
          { x: start, y, id: 2 },
        ],
      })
    }
    if (cancel) await restored()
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
  await page.route(site + 'auth/status', (route) => route.fulfill({ json: { enabled: false, user: null } }))
  await page.goto(site)
  await page.locator('#loading').waitFor({ state: 'hidden', timeout: 60000 })
  const carousel = page.locator(carouselSelector)
  await page.locator('body[data-page=home] #menu[data-hero=frog] ' + carouselSelector).waitFor()
  assert.equal(await page.locator('.rotate-view[open]').count(), 0)
  const { size, insets, buffer } = await page.evaluate(() => {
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
    }
  })
  assert.deepEqual(size, [width, height, width, height, 0, 0, width, height])
  assert.deepEqual(insets, [top, bottom])
  assert.ok(Math.abs(buffer[0] / buffer[1] - width / height) < 0.001)
  // Veil is the tallest standing rig. Include the short and wide-name cases.
  for (const id of ['frog', 'sigma', 'little', 'veil']) {
    if (id !== 'frog') await selectHomeHero(page, id)
    await checkStage(page, width, height, id)
    const name = `${browser.browserType().name()}-${width}-${id}.png`
    await page.screenshot({ path: join(out, name), scale: 'css' })
    if (id === 'frog') {
      // Spinning the model must leave the reel below it alone.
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
  // Drag exactly one measured slot so the preview is deterministic across sizes.
  const { frame, clipped, faded, portraits } = await carousel.evaluate(async (root) => {
    const buttons = [...root.querySelectorAll(':scope > .hero-reel > button[data-step][data-reel-hero]')]
    await Promise.all(buttons.map((el) => el.querySelector('img').decode()))
    const css = getComputedStyle(root)
    return {
      frame: root.getBoundingClientRect().toJSON(),
      clipped: ['clip', 'hidden'].includes(css.overflowX),
      faded: [
        getComputedStyle(root.querySelector('.hero-reel')).maskImage,
        css.maskImage,
        css.webkitMaskImage,
        getComputedStyle(root, '::before').backgroundImage,
        getComputedStyle(root, '::after').backgroundImage,
      ].some((image) => image?.includes('gradient')),
      portraits: buttons.map((el) => ({
        step: Number(el.dataset.step),
        button: el.getBoundingClientRect().toJSON(),
        image: el.querySelector('.hero-medallion > img').getBoundingClientRect().toJSON(),
      })),
    }
  })
  assert(clipped && faded, 'Reel should clip and fade at the edges')
  const slots = new Map(portraits.map((p) => [p.step, p]))
  assert.equal(slots.size, portraits.length, 'Duplicate reel slots')
  assert([-1, 0, 1].every((step) => slots.has(step)), 'Missing central reel slots')
  for (const { step, button, image } of portraits) {
    assert(button.width >= 44 && button.height >= 44, 'Undersized reel button ' + step)
    assert(image.width > 0 && Math.abs(image.width - image.height) <= 1, 'Distorted portrait ' + step)
    if (Math.abs(step) <= 1) inside(button, frame, 'Reel slot ' + step)
    if (step > 0 && slots.has(-step))
      assert(Math.abs(image.width - slots.get(-step).image.width) <= 1, 'Asymmetric portraits at ' + step)
    if (step !== 0) {
      const inner = slots.get(step - Math.sign(step))
      assert(inner && inner.image.width >= image.width - 0.5, 'Unexpected portrait scale at ' + step)
    }
  }
  const centerX = (step) => {
    const { left, right } = slots.get(step).button
    return (left + right) / 2
  }
  const pitch = centerX(1) - centerX(0)
  assert(pitch >= 44 && Math.abs(centerX(0) - centerX(-1) - pitch) <= 1, 'Uneven reel spacing')
  assert(slots.get(0).image.width > slots.get(1).image.width, 'Center should be larger')
  const from = (centerX(0) - frame.left) / frame.width
  const to = from - pitch / frame.width
  const expected = HERO_IDS[HERO_IDS.indexOf('veil') + 1]
  const checkSelection = async (shown, selected) => {
    // The compositor can coalesce native touch moves until the next frame.
    await page.locator(`#menu[data-hero="${shown}"]`).waitFor({ timeout: 5000 })
    const state = await carousel.evaluate((root) => {
      const track = root.querySelector('.hero-reel')
      const active = track.querySelector('button[data-step="0"][aria-pressed=true]')
      return {
        shown: document.querySelector('#menu').dataset.hero,
        title: document.querySelector('.hero-copy h2').innerText,
        pressed: active?.dataset.reelHero,
        selected: window.selectedHero(),
        saved: JSON.parse(localStorage.getItem('milky-honor.preferences.1')).hero,
        visible: [root, track, active, active?.querySelector('.hero-medallion')].every(
          (el) => el && getComputedStyle(el).visibility === 'visible' && Number(getComputedStyle(el).opacity) > 0,
        ),
      }
    })
    assert.deepEqual(state, {
      shown,
      title: heroes[shown].name[0],
      pressed: shown,
      selected,
      saved: selected,
      visible: true,
    })
  }
  const centerSlot = await carousel.locator('button[data-step="0"]').elementHandle()
  const held = async () => {
    await checkSelection(expected, 'veil')
    assert(
      await centerSlot.evaluate((el) => el.isConnected && el.dataset.step === '0'),
      'Drag replaced the center slot',
    )
  }
  const restored = () => checkSelection('veil', 'veil')
  await restored()
  // Chromium can add a native second contact while the first is still down.
  for (const cancel of mobileWebKit ? ['vertical'] : ['vertical', 'second']) {
    await swipe(page, carouselSelector, from, to, { held, cancel, restored })
    await restored()
  }
  await swipe(page, carouselSelector, from, to, { held })
  await checkSelection(expected, expected)
  await checkStage(page, width, height, expected)
  // A seated dog's cloak used to pierce the plinth from behind. A frame
  // reaches farthest on a diagonal, especially when its wearer salutes.
  for (const [id, back, yaw] of [
    ['dog', 'cape', Math.PI],
    ['mai', 'cape', Math.PI],
    ['little', 'frame', Math.PI / 4],
    ['rooster', 'frame', -Math.PI / 4],
  ]) {
    await selectHomeHero(page, id)
    await page.evaluate(([hero, back, angle]) => {
      const stage = window.stage
      stage.show(hero, { back })
      stage.yaw = angle
      if (!stage.actor.root.getObjectByName(back)) throw Error('Missing ' + back)
      if (back === 'frame') stage.salute()
    }, [id, back, yaw])
    await checkStage(page, width, height, id)
  }
  // A local-only host still offers nickname editing in Account & Settings.
  await page.locator('.utility button[data-act=settings][data-phase=guest]').tap()
  const account = page.locator('.preferences[open] #prefs-account[data-account-panel][data-phase=guest]')
  await account.locator('[data-local-name]').waitFor()
  assert(await account.locator('[data-local-name]').isEditable())
  assert(await account.locator('[data-account-login]').isHidden())
  await page.locator('.preferences header [data-dismiss]').tap()
  await page.locator('.preferences[open]').waitFor({ state: 'hidden' })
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
