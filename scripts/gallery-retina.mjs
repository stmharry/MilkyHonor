// CAPTURE=... [DIST=dist] [MOBILE_WEBKIT=1] node scripts/gallery-retina.mjs
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { devices, webkit } from 'playwright'
import { browser, watchBrowser } from './browser.mjs'

const dist = process.env.DIST || 'dist'
const out = process.env.CAPTURE || 'test-results/gallery-retina'
const { version, revision, fingerprint } = JSON.parse(readFileSync(join(dist, 'build.json')))
const site = new URL('https://www.stmharry.io/MilkyHonor/')
const viewport = { width: 402, height: 874 }
const mobile = process.env.MOBILE_WEBKIT === '1'
mkdirSync(out, { recursive: true })

function install() {
  localStorage.setItem('milky-install-dismissed', '1')
  localStorage.setItem(
    'milky-honor.preferences.1',
    JSON.stringify({
      hero: 'rooster',
      quality: 'auto',
      lang: 'tw',
      muted: true,
      seenTips: true,
    }),
  )
  Date.now = () => Date.UTC(2026, 11, 30, 12)
  let seed = 2180
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32

  // As in showcase-pair, allow browser paints but advance the game only on demand.
  const raf = requestAnimationFrame.bind(window)
  let time = 0
  window.requestAnimationFrame = (callback) => raf(() => callback(time))
  window.step = async () => {
    await new Promise(raf)
    time += 1000 / 60
    await new Promise(raf)
    return time
  }
  const tools = (window.__THREE_DEVTOOLS__ = new EventTarget())
  tools.addEventListener('observe', ({ detail: scene }) => {
    if (!scene.isScene) return
    const after = scene.onAfterRender
    scene.onAfterRender = function (renderer) {
      after.apply(this, arguments)
      const actor = scene.getObjectByName('rooster')
      if (renderer.domElement.id === 'scene' && actor?.userData.detail === 'showcase')
        window.gallery = { actor, renderer, page: document.body.dataset.page, time }
    }
  })
}

async function measure() {
  const tick = await window.step()
  const { actor, renderer, page, time } = window.gallery
  const body = actor.getObjectByProperty('isSkinnedMesh', true)
  if (
    time !== tick ||
    page !== document.body.dataset.page ||
    !actor.userData.sculpted ||
    !body.geometry.userData.sculpted ||
    !body.material.normalMap?.image?.width
  )
    throw Error('Expected a fresh, fully sculpted gallery frame')
  const canvas = renderer.domElement
  const gl = renderer.getContext()
  const { width, height } = canvas
  if (!width || !height || width !== gl.drawingBufferWidth || height !== gl.drawingBufferHeight)
    throw Error('Invalid scene drawing buffer')
  return {
    page,
    hero: actor.name,
    time,
    width,
    height,
    dpr: devicePixelRatio,
    cssWidth: canvas.clientWidth,
    cssHeight: canvas.clientHeight,
  }
}

const b = mobile
  ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
  : await browser()
try {
  const page = await b.newPage({
    ...(mobile ? devices['iPhone 13'] : {}),
    viewport,
    screen: viewport,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(60000)
  const errors = []
  watchBrowser(page, site.href, errors)
  await page.routeWebSocket(/.*/, (socket) => socket.close())
  await page.route(
    (url) => /^https?:$/.test(url.protocol),
    (route) => {
      const url = new URL(route.request().url())
      if (url.href.startsWith(site.href))
        return route.fulfill({ path: join(dist, url.pathname.slice(site.pathname.length) || 'index.html') })
      const headers = {
        'access-control-allow-origin': site.origin,
        'access-control-allow-credentials': 'true',
      }
      const json = url.pathname === '/lan' ? { rooms: [] } : { enabled: false, user: null }
      return route.fulfill({ headers, json })
    },
  )
  await page.addInitScript(install)
  await page.goto(site.href)
  await page.locator('#loading').waitFor({ state: 'hidden' })
  const looks = page.locator('body[data-page=home] #menu[data-hero=rooster] .tools [data-meta=wardrobe]')
  await looks.waitFor()
  const frames = []
  for (const name of ['home', 'wardrobe']) {
    if (name === 'wardrobe') {
      await looks.tap()
      await page.locator('[data-wardrobe-stage]').waitFor()
    }
    await page.locator('#scene').waitFor()
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.querySelectorAll('.hero-reel img')].map((img) => img.decode()))
      await window.step()
    })
    await page.waitForFunction(() => window.gallery?.actor.userData.sculpted)
    const frame = await page.evaluate(measure)
    assert.equal(frame.page, name)
    assert.equal(frame.dpr, 3)
    assert.deepEqual([frame.cssWidth, frame.cssHeight], [402, 874])
    assert.deepEqual([frame.width, frame.height], [1206, 2622])
    const png = await page.screenshot({
      path: join(out, name + '.png'),
      scale: 'device',
      animations: 'disabled',
    })
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1206, 2622])
    assert.deepEqual(errors, [])
    frames.push(frame)
  }
  const report = {
    version,
    revision,
    fingerprint,
    engine: b.browserType().name(),
    quality: 'auto',
    viewport,
    frames,
  }
  writeFileSync(join(out, 'gallery.json'), JSON.stringify(report, null, 2) + '\n')
} finally {
  await b.close()
}
