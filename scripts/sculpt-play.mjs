// Run against dist with node --import tsx scripts/sculpt-play.mjs.
// MOBILE_WEBKIT=1 checks both flows in WebKit. SHOTS sets the capture directory.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { devices, webkit } from 'playwright'
import { createGameServer } from '../server/index.ts'
import { HERO_IDS } from '../src/sim/types.ts'
import { browser, reloadOffline, watchBrowser } from './browser.mjs'
import { chooseField } from './fields.mjs'
import { openHub } from './match-hub.mjs'
import { selectHomeHero } from './menu-actions.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Sculpt smoke requires a local build')
const mobile = process.env.MOBILE_WEBKIT === '1'
const out = resolve(process.env.SHOTS || 'test-results/sculpt-play')
const { assets } = JSON.parse(readFileSync(join(process.env.DIST || 'dist', 'build.json'), 'utf8'))
const modelPath = (hero) => 'models/showcase/' + hero + '.glb'
const inventory = new Map(assets.map((asset) => [asset.path, asset]))
const models = HERO_IDS.filter((id) => inventory.has(modelPath(id)))
assert.deepEqual(models, HERO_IDS, 'Build must include the entire gallery')
for (const id of models) {
  const model = inventory.get(modelPath(id))
  assert.equal(model.optional, true, model.path + ' must be on demand')
  assert.match(model.sha256, /^[a-f0-9]{64}$/)
}
const [first, second, opponent, late, damaged] = models

// Observe the program used for each draw on the shared canvas. Compiling a
// shader alone doesn't show a hero, and a cached program can leak into play
// without another compile. Ignore unskinned scenery like the empty podium.
function observe(hero) {
  const key = 'milky-honor.preferences.1'
  if (!localStorage.getItem(key))
    localStorage.setItem(key, JSON.stringify({ hero, muted: true, mode: 'duel' }))
  localStorage.setItem('milky-install-dismissed', '1')
  const gl = WebGL2RenderingContext.prototype
  const shaders = new WeakMap()
  const programs = new WeakMap()
  const active = new WeakMap()
  const { shaderSource, attachShader, useProgram } = gl
  gl.shaderSource = function (shader, source) {
    if (/^\s*#define\s+MH_SCULPTED\b/m.test(source)) shaders.set(shader, 'sculpt')
    else if (/^\s*#define\s+USE_SKINNING\b/m.test(source)) shaders.set(shader, 'rig')
    return shaderSource.call(this, shader, source)
  }
  gl.attachShader = function (program, shader) {
    if (shaders.has(shader) && programs.get(program) !== 'sculpt') programs.set(program, shaders.get(shader))
    return attachShader.call(this, program, shader)
  }
  gl.useProgram = function (program) {
    active.set(this, programs.get(program))
    return useProgram.call(this, program)
  }
  window.draws = { sculpt: 0, rig: 0 }
  for (const method of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const draw = gl[method]
    gl[method] = function (...args) {
      const kind = active.get(this)
      if (kind && this.canvas.id === 'scene' && args[method.startsWith('drawElements') ? 1 : 2] > 0)
        window.draws[kind]++
      return draw.apply(this, args)
    }
  }
}

const ready = (page) => page.locator('#loading').waitFor({ state: 'hidden', timeout: 60000 })
const reset = (page) =>
  page.evaluate(() => {
    window.draws = { sculpt: 0, rig: 0 }
  })
const painted = (page, kind) => page.waitForFunction((key) => window.draws[key] > 0, kind)
async function shot(page, name) {
  const file = join(out, (mobile ? 'webkit-' : 'chromium-') + name + '.png')
  await page.screenshot({ path: file, animations: 'disabled', timeout: 60000 })
  const draws = await page.evaluate(() => window.draws)
  console.log(file, draws)
  return draws
}

async function online(page, site, errors) {
  const good = site + modelPath(first)
  const missing = site + modelPath(second)
  const slow = site + modelPath(late)
  const corrupt = site + modelPath(damaged)
  const requests = []
  page.on('request', (request) => {
    if (/\.glb(?:[?#]|$)/i.test(request.url())) requests.push(request.url())
  })
  page.on('pageerror', (error) => errors.push(error.stack || error.message))
  page.on('console', (entry) => {
    if (entry.type() !== 'error') return
    if (entry.location().url === missing && /^Failed to load resource: .*\b404\b/.test(entry.text())) return
    errors.push(entry.location().url + ' ' + entry.text())
  })

  // Hold the first real response until Home has dismissed the loading cover
  // and displayed a skinned actor. No other portrait should fetch a model.
  const gate = Promise.withResolvers()
  await page.route(good, (route) => gate.promise.then(() => route.continue()), { times: 1 })
  await page.route(missing, (route) => route.fulfill({ status: 404, body: '' }))
  await page.route(corrupt, (route) =>
    route.fulfill({
      body: Buffer.alloc(inventory.get(modelPath(damaged)).bytes),
      contentType: 'model/gltf-binary',
    }),
  )
  try {
    await Promise.all([page.waitForRequest(good), page.goto(site, { waitUntil: 'domcontentloaded' })])
    await ready(page)
    await page.locator('#menu[data-hero="' + first + '"]').waitFor()
    await painted(page, 'rig')
    assert.equal((await shot(page, 'pending')).sculpt, 0)
    assert.deepEqual(requests, [good])
  } finally {
    gate.resolve()
  }
  await painted(page, 'sculpt')
  await page.locator('#spot').tap()
  await reset(page)
  await painted(page, 'sculpt')
  await shot(page, 'home')
  await page.locator('#menu .tools [data-meta=wardrobe]').tap()
  await page.locator('[data-wardrobe-stage]').waitFor()
  await ready(page)
  await reset(page)
  await painted(page, 'sculpt')
  await shot(page, 'wardrobe')
  await page.locator('.mh-wardrobe .close').tap()
  await page.locator('#menu [data-act=roster]').waitFor()
  assert(
    requests.every((url) => url === good),
    'Unexpected model before switching heroes: ' + requests,
  )

  // A stale, successful download must never replace the actor selected
  // since its request began, even if fetch ignores the abort signal.
  const lateGate = Promise.withResolvers()
  await page.route(slow, (route) => lateGate.promise.then(() => route.continue().catch(() => {})))
  await Promise.all([page.waitForRequest(slow), selectHomeHero(page, late)])
  const [failure] = await Promise.all([page.waitForResponse(missing), selectHomeHero(page, second)])
  lateGate.resolve()
  // The loader returns on the status alone. An intercepted 404 with no
  // response body doesn't reliably emit a second completion in Chromium.
  assert.equal(failure.status(), 404)
  await reset(page)
  await page.locator('#spot').tap()
  await painted(page, 'rig')
  assert.equal((await shot(page, 'fallback')).sculpt, 0, 'Previous sculpture survived failed selection')

  await Promise.all([page.waitForResponse(corrupt), selectHomeHero(page, damaged)])
  await reset(page)
  await painted(page, 'rig')
  assert.equal((await shot(page, 'corrupt')).sculpt, 0, 'Bad digest reached the shader')

  // Bring the successful model back before leaving the gallery. Use a cold
  // opponent so accidental per-roster downloads cannot hide behind a cache.
  await selectHomeHero(page, first)
  await painted(page, 'sculpt')
  const before = requests.slice()
  assert(
    before.every((url) => [good, missing, slow, corrupt].includes(url)),
    'Unexpected GLB requests: ' + before,
  )
  await openHub(page, 'duel')
  await reset(page)
  if (opponent) await chooseField(page.locator('.hub-options [name=opponent]'), opponent)
  await page.locator('.battlefields [data-act=play]').tap()
  await page.locator('body[data-page=battle] .mh-root').waitFor({ timeout: 60000 })
  await ready(page)
  await page.evaluate(() => {
    window.draws.rig = 0
  })
  await painted(page, 'rig')
  assert.equal((await shot(page, 'duel')).sculpt, 0, 'Duel drew a showcase model')
  assert.deepEqual(requests, before, 'Duel requested a showcase model')
  console.log('Menu requests', requests)
}

async function offline(page, site, errors) {
  watchBrowser(page, site, errors)
  page.on('requestfailed', (request) => {
    console.log('Network failure', request.url(), request.failure()?.errorText)
  })
  await page.goto(site)
  await ready(page)
  if (!(await page.evaluate(() => !!navigator.serviceWorker))) {
    console.log('No service worker API, skipping offline revisit')
    return
  }
  await page.locator('.release .ready').waitFor({ timeout: 60000 })
  await page.waitForFunction(async (url) => !!(await caches.match(url)), site + modelPath(first))
  const url = site + modelPath(second)
  assert.equal(
    await page.evaluate(async (url) => !!(await caches.match(url)), url),
    false,
    'Eager GLB install',
  )
  await selectHomeHero(page, second)
  await reset(page)
  await painted(page, 'sculpt')
  await page.waitForFunction(async (url) => !!(await caches.match(url)), url)
  const digest = await page.evaluate(async (url) => {
    const bytes = await (await caches.match(url)).arrayBuffer()
    const hash = await crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
  }, url)
  assert.equal(digest, inventory.get(modelPath(second)).sha256)

  // Chromium's worker can have its own network connection. Take the origin
  // down too so a fresh download cannot make this pass.
  await host.close()
  const navigation = await reloadOffline(page, () => ready(page))
  assert(navigation.fromServiceWorker(), 'Offline navigation missed the production worker')
  await page.locator('#menu[data-hero="' + second + '"]').waitFor()
  await painted(page, 'sculpt')
  await shot(page, 'offline')
  console.log('Offline revisit', modelPath(second), digest)
  const unvisited = site + modelPath(opponent)
  assert.equal(await page.evaluate(async (url) => !!(await caches.match(url)), unvisited), false)
  await selectHomeHero(page, opponent)
  await reset(page)
  await painted(page, 'rig')
  await page.locator('#spot').tap()
  assert.equal((await shot(page, 'unvisited')).sculpt, 0, 'Cold offline selection lost its fallback')
  await selectHomeHero(page, first)
  await painted(page, 'sculpt')
  console.log('Reused pre-claim model after offline fallback')
}

mkdirSync(out, { recursive: true })
const host = createGameServer()
const b = mobile
  ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
  : await browser()
try {
  host.server.listen(0, '127.0.0.1')
  await once(host.server, 'listening')
  const site = 'http://127.0.0.1:' + host.server.address().port + '/'
  const viewport = { width: 852, height: 393 }
  for (const check of [online, offline]) {
    const page = await b.newPage({
      ...(mobile ? { ...devices['iPhone 13'], screen: viewport } : {}),
      viewport,
      deviceScaleFactor: 1,
      hasTouch: true,
      serviceWorkers: check === online ? 'block' : 'allow',
    })
    page.setDefaultTimeout(30000)
    const errors = []
    try {
      page.on('console', (entry) => {
        if (
          entry.type() === 'warning' &&
          /WebGL.*(?:INVALID_|shader error|link failed|context lost)/i.test(entry.text())
        )
          errors.push(entry.text())
      })
      await page.addInitScript(observe, first)
      await check(page, site, errors)
      assert.deepEqual(errors, [])
    } catch (error) {
      console.error(errors)
      await shot(page, 'failed').catch(() => {})
      throw error
    } finally {
      await page.close()
    }
  }
  console.log('Passed sculpt-play', b.browserType().name(), b.version())
} finally {
  await b.close()
  if (host.server.listening) await host.close()
}
