// DIST=dist OUT=test-results/before node --import tsx scripts/showcase-pair.mjs
// Repeat against the other build in a separate OUT. MOBILE_WEBKIT=1 selects WebKit.
// Compare matching *.stage.png crops (device pixels). Full PNGs retain the release label.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { devices, webkit } from 'playwright'
import sharp from 'sharp'
import { createGameServer } from '../server/index.ts'
import { defaults, SAVE_KEY } from '../src/meta/profile.ts'
import { browser, watchBrowser } from './browser.mjs'
import { openHub } from './match-hub.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Showcase captures require a loopback build')
const out = resolve(process.env.OUT || 'test-results/showcase-pair')
const mobile = process.env.MOBILE_WEBKIT === '1'
const { version, revision, fingerprint, assets } = JSON.parse(
  readFileSync(join(process.env.DIST || 'dist', 'build.json'), 'utf8'),
)
const model = assets.find((asset) => asset.path === 'models/showcase/rooster.glb')
assert(model, 'Build is missing the Rooster sculpture')
const seed = 2180
const epoch = Date.UTC(2026, 11, 30, 12)
const profile = {
  version: 1,
  coins: 180,
  stars: 0,
  protection: 50,
  history: [],
  owned: ['classic', 'cow'],
  heroes: { rooster: { ...defaults('rooster'), skin: 'cow' } },
}

function install({ key, profile, seed, epoch }) {
  localStorage.setItem(key, JSON.stringify(profile))
  localStorage.setItem('milky-install-dismissed', '1')
  localStorage.setItem(
    'milky-honor.preferences.1',
    JSON.stringify({
      hero: 'rooster',
      mode: 'duel',
      duelOpponent: 'frog',
      lang: 'tw',
      quality: 'detail',
      muted: true,
      seenTips: true,
    }),
  )
  Date.now = () => epoch
  let state = seed
  Math.random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const random = crypto.getRandomValues.bind(crypto)
  crypto.getRandomValues = (a) => (a instanceof Uint32Array && a.length === 1 ? a.fill(seed) : random(a))

  // Keep native paints and async loading alive. The game skips repeated timestamps,
  // so network and shader latency cannot advance the idle pose while we wait.
  const raf = requestAnimationFrame.bind(window)
  let time = 0
  window.requestAnimationFrame = (callback) => raf(() => callback(time))
  const probe = (window.probe = {
    async step(capture = false) {
      await new Promise(raf)
      time += 1000 / 60
      // Sample in the same paint as the game callback, after all its render
      // passes and before the browser discards the WebGL drawing buffer.
      return new Promise((resolve) =>
        raf(() => {
          resolve(capture ? document.getElementById('scene').toDataURL().split(',')[1] : undefined)
        }),
      )
    },
  })
  const tools = (window.__THREE_DEVTOOLS__ = new EventTarget())
  tools.addEventListener('observe', ({ detail: scene }) => {
    if (!scene.isScene) return
    const after = scene.onAfterRender
    scene.onAfterRender = function (renderer, scene, camera) {
      after.apply(this, arguments)
      if (renderer.domElement.id !== 'scene') return
      const page = document.body.dataset.page
      if (page === 'battle' && !renderer.getRenderTarget()) probe.battle = renderer.getContext()
      if (page !== 'home' && page !== 'wardrobe') return
      const actor = scene.getObjectByName('rooster')
      if (actor?.userData.detail !== 'showcase') return
      probe.context ??= renderer.getContext()
      probe.last = { actor, camera, page, time }
    }
  })
}

async function readFrame() {
  const probe = window.probe
  const previous = probe.last
  const png = await probe.step(true)
  const canvas = document.getElementById('scene')
  const gl = canvas.getContext('webgl2')
  const { alpha, antialias, premultipliedAlpha } = gl.getContextAttributes()
  if (!alpha || gl !== probe.context) throw Error('Lost the shared alpha context')
  const { actor, camera, page, time } = probe.last
  if (previous === probe.last || page !== document.body.dataset.page) throw Error('Stale gallery frame')
  const body = actor.getObjectByProperty('isSkinnedMesh', true)
  if (!actor.userData.sculpted || !body.geometry.userData.sculpted || !body.material.normalMap?.image?.width)
    throw Error('Missing fully blended Rooster sculpture')

  // Project the animated body independently of the podium. All rectangles below
  // use top-left device pixels, including the crop used for paired comparisons.
  const p = actor.position.clone()
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  for (let i = 0; i < body.geometry.attributes.position.count; i++) {
    body.getVertexPosition(i, p).applyMatrix4(body.matrixWorld).project(camera)
    const x = ((1 + p.x) * canvas.width) / 2
    const y = ((1 - p.y) * canvas.height) / 2
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x)
    bottom = Math.max(bottom, y)
  }
  const rect = document.getElementById('spot').getBoundingClientRect()
  const px = (v) => Math.round(v * devicePixelRatio)
  const stage = {
    left: px(rect.left),
    top: px(rect.top),
    width: px(rect.right) - px(rect.left),
    height: px(rect.bottom) - px(rect.top),
  }
  return {
    png,
    page,
    time,
    stage,
    hero: { left, top, right, bottom },
    context: { alpha, antialias, premultipliedAlpha },
    actor: actor.name,
    coat: body.material.userData.coatKey,
    yaw: actor.parent.rotation.y,
    viewport: [innerWidth, innerHeight, devicePixelRatio],
    sky: getComputedStyle(document.getElementById('sky')).backgroundImage.includes('/art/cloudrise.webp'),
    afterBattle: probe.battle === gl,
  }
}

async function pixels(png, width, height) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  assert.deepEqual([info.width, info.height, info.channels], [width, height, 4])
  return data
}

// Two controls on the very same frozen frame isolate what the browser actually
// composites. Clear pixels must show the painted sky. The opaque upper body must
// replace that sky even where the CSS artwork underneath is switched off.
function measure({ stage, hero }, width, height, canvas, screen, noArt, noCanvas) {
  let clear = 0,
    solid = 0,
    sky = 0,
    art = 0,
    body = 0,
    visible = 0
  let left = width,
    top = height,
    right = 0,
    bottom = 0
  const delta = (a, i) =>
    Math.max(
      Math.abs(screen[i] - a[i]),
      Math.abs(screen[i + 1] - a[i + 1]),
      Math.abs(screen[i + 2] - a[i + 2]),
    )
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const alpha = canvas[i + 3]
      if (!alpha) {
        clear++
        if (x < stage.left || x >= stage.left + stage.width || y < stage.top || y >= stage.top + stage.height)
          continue
        sky++
        if (delta(noCanvas, i) <= 3 && delta(noArt, i) > 12) art++
        continue
      }
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x + 1)
      bottom = Math.max(bottom, y + 1)
      if (alpha !== 255) continue
      solid++
      if (x < hero.left || x >= hero.right || y < hero.top || y >= hero.top + (hero.bottom - hero.top) * 0.7)
        continue
      body++
      if (delta(noArt, i) <= 3 && delta(noCanvas, i) > 12 && delta(canvas, i) <= 8) visible++
    }
  }
  return {
    clear,
    solid,
    partial: width * height - clear - solid,
    bounds: { left, top, right, bottom },
    sky,
    art,
    body,
    visible,
  }
}

async function run(b, site, view, report) {
  const [w, h, dpr] = view
  const viewport = { width: w, height: h }
  const page = await b.newPage({
    ...(mobile ? devices['iPhone 13'] : {}),
    viewport,
    screen: viewport,
    deviceScaleFactor: dpr,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(60000)
  const errors = []
  watchBrowser(page, site, errors)
  const prefix = [report.engine, w + 'x' + h, dpr + 'x'].join('-')
  const screenshot = (options) => page.screenshot({ scale: 'device', animations: 'disabled', ...options })
  const ready = () => page.locator('#loading').waitFor({ state: 'hidden', timeout: 120000 })
  const home = 'body[data-page=home] #menu[data-hero=rooster] .tools [data-meta=wardrobe]'
  const capture = async (name) => {
    const wardrobe = name === 'wardrobe'
    const target = page.locator(wardrobe ? '.mh-wardrobe [data-look-item=cow][aria-pressed=true]' : home)
    await target.waitFor()
    await ready()
    if (wardrobe) await target.scrollIntoViewIfNeeded()
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.querySelectorAll('.hero-reel img')].map((image) => image.decode()))
      await window.probe.step() // A return from battle starts a fresh model request.
    })
    await page.waitForFunction(() => window.probe.last?.actor.userData.sculpted)
    const { png, ...frame } = await page.evaluate(readFrame)
    const id = prefix + '-' + name
    const canvas = Buffer.from(png, 'base64')
    writeFileSync(join(out, id + '.canvas.png'), canvas)
    const screen = await screenshot({ path: join(out, id + '.png') })
    await sharp(screen)
      .extract(frame.stage)
      .toFile(join(out, id + '.stage.png'))
    const noArt = await screenshot({ style: '#sky { background-image: none !important }' })
    const noCanvas = await screenshot({ style: '#scene { opacity: 0 !important }' })
    const width = w * dpr,
      height = h * dpr
    const samples = await Promise.all([canvas, screen, noArt, noCanvas].map((p) => pixels(p, width, height)))
    const stats = measure(frame, width, height, ...samples)
    report.frames.push({ id, ...frame, stats })
    console.log(id, stats)
    const { hero, stage } = frame
    assert.deepEqual(frame.viewport, view)
    assert.equal(frame.page, wardrobe ? 'wardrobe' : 'home')
    assert.equal(frame.afterBattle, name === 'return')
    assert.equal(frame.coat, 'cow/')
    assert(frame.sky && stats.clear > width * height * 0.55, 'Leaking gallery alpha')
    assert(
      Math.abs(stats.bounds.top - hero.top) < 0.025 * height,
      'Unexpected alpha above or missing on the comb',
    )
    if (!wardrobe) {
      const { left, right, bottom } = stats.bounds
      assert(
        left >= stage.left - 2 &&
          right <= stage.left + stage.width + 2 &&
          bottom <= stage.top + stage.height + 2,
        'Home canvas content escaped the stage',
      )
    }
    assert(
      stats.sky > stage.width * stage.height * 0.1 && stats.art > stats.sky * 0.65,
      'Sky artwork obscured',
    )
    assert(hero.left > 0 && hero.top > 0 && hero.right < width && hero.bottom < height, 'Clipped Rooster')
    assert(
      hero.bottom - hero.top > stage.height * 0.3 && hero.right - hero.left > stage.height * 0.12,
      'Tiny rig',
    )
    assert(stats.body > (hero.right - hero.left) * (hero.bottom - hero.top) * 0.12, 'Missing upper body')
    assert(stats.visible > stats.body * 0.65, 'Rooster missing from the composite')
    assert.deepEqual(errors, [])
    return stats.clear
  }
  try {
    await page.addInitScript(install, { key: SAVE_KEY, profile, seed, epoch })
    await page.goto(site)
    const before = await capture('home')
    await page.locator(home).tap()
    await capture('wardrobe')
    if (w < h) return
    await page.locator('.mh-wardrobe .close').tap()
    await openHub(page, 'duel')
    await page.locator('[data-act=practice]').tap()
    const menu = page.locator('body[data-page=battle] .mh-duel [data-menu]')
    await menu.waitFor()
    await ready()
    await page.evaluate(async () => {
      const probe = window.probe
      probe.battle = undefined
      await probe.step()
      if (probe.battle !== probe.context) throw Error('No live Duel draw on the gallery context')
    })
    await menu.tap()
    await page.locator('.preferences [data-abandon]').tap()
    await page.locator('[data-leave]').tap()
    const after = await capture('return')
    assert(Math.abs(after - before) < w * h * dpr ** 2 * 0.01, 'Home lost transparency across Duel')
  } catch (error) {
    await screenshot({ path: join(out, prefix + '-failed.png') }).catch(() => {})
    throw error
  } finally {
    await page.close()
  }
}

mkdirSync(out, { recursive: true })
const host = createGameServer()
const b = mobile
  ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
  : await browser()
const report = {
  engine: b.browserType().name(),
  browserVersion: b.version(),
  version,
  revision,
  fingerprint,
  model: model.sha256,
  seed,
  epoch,
  frames: [],
  passed: false,
}
try {
  host.server.listen(0, '127.0.0.1')
  await once(host.server, 'listening')
  const site = 'http://127.0.0.1:' + host.server.address().port + '/'
  for (const view of [
    [844, 390, 2],
    [390, 844, 3],
  ])
    await run(b, site, view, report)
  report.passed = true
} finally {
  writeFileSync(join(out, report.engine + '.json'), JSON.stringify(report, null, 2) + '\n')
  await b.close()
  await host.close()
}
