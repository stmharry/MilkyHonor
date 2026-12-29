// Run against dist with node --import tsx scripts/combat-touch.mjs.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, webkit } from 'playwright'
import { createGameServer } from '../server/index.ts'
import { browser, watchBrowser } from './browser.mjs'
import { openHub } from './match-hub.mjs'
import { setPlayMode } from './menu-actions.mjs'

const mobile = process.env.MOBILE_WEBKIT === '1'
const controlScale = process.env.CONTROL_SCALE ?? 'standard'
const joystickMode = process.env.CONTROL_MODE ?? 'floating'
const aimCancelMode = process.env.CONTROL_CANCEL ?? (joystickMode === 'fixed' ? 'distance' : 'button')
const lang = process.env.CONTROL_LANG ?? 'tw'
assert(['compact', 'standard', 'large'].includes(controlScale), 'Invalid CONTROL_SCALE')
assert(['floating', 'fixed'].includes(joystickMode), 'Invalid CONTROL_MODE')
assert(['button', 'distance'].includes(aimCancelMode), 'Invalid CONTROL_CANCEL')
assert(['tw', 'en', 'cn'].includes(lang), 'Invalid CONTROL_LANG')
const run = [mobile ? 'webkit' : 'chromium', controlScale, joystickMode, aimCancelMode, lang].join('-')
const out = process.env.SHOTS || 'test-results/combat-touch'
mkdirSync(out, { recursive: true })

function layout({ width, height, side, bottom }) {
  const issues = []
  if (innerWidth !== width || innerHeight !== height) issues.push(['viewport', innerWidth, innerHeight])
  const rect = (selector) => document.querySelector(selector).getBoundingClientRect()
  const obstacles = ['.mh-map', '.mh-score', '.mh-wallet', '.mh-quick'].map((sel) => [sel, rect(sel)])
  const field = document.querySelector('.mc-field')
  const travel = rect('.mc-travel'), idle = rect('.mc-stick')
  if (idle.left < travel.left - .5 || idle.top < travel.top - .5 ||
      idle.right > travel.right + .5 || idle.bottom > travel.bottom + .5)
    issues.push(['resting stick cannot stay centered on press', idle.toJSON(), travel.toJSON()])
  const buttons = [...document.querySelectorAll('.mc-btn:not([hidden])')]
  for (const key of ['attack', 'last', 'push', 'q', 'e', 'r', 'recall', 'heal', 'spell'])
    if (!buttons.some((b) => b.dataset.command === key)) issues.push(['missing', key])

  // Adjacent circular buttons can share corners of their bounding boxes.
  const circles = []
  for (const el of [...buttons, document.querySelector('.mc-stick')]) {
    const name = el.dataset.command || 'stick'
    const r = el.getBoundingClientRect()
    const x = r.left + r.width / 2, y = r.top + r.height / 2
    const radius = Math.min(r.width, r.height) / 2
    if (radius < 22 || r.left < side - 0.5 || r.top < -0.5 ||
        r.right > width - side + 0.5 || r.bottom > height - bottom + 0.5)
      issues.push([name, 'small or clipped', r.toJSON()])
    const hit = document.elementFromPoint(x, y)
    if (!(name === 'stick' ? field : el).contains(hit)) issues.push([name, 'covered', hit?.className])
    for (const [sel, box] of obstacles) {
      const dx = Math.max(box.left - x, 0, x - box.right)
      const dy = Math.max(box.top - y, 0, y - box.bottom)
      if (Math.hypot(dx, dy) < radius - 0.5) issues.push([name, 'overlaps', sel])
    }
    for (const other of circles)
      if (Math.hypot(x - other.x, y - other.y) < radius + other.radius - 0.5)
        issues.push([name, 'overlaps', other.name])
    circles.push({ name, x, y, radius })
  }
  return { issues, q: rect('.mc-q').width, stick: rect('.mc-stick').width }
}

async function contacts(page) {
  if (!mobile) {
    const cdp = await page.context().newCDPSession(page)
    const held = new Map()
    return (type, id, point) => {
      const finger = { ...point, id }
      held.set(id, finger)
      if (type === 'up') held.delete(id)
      const touchPoints = type === 'up' && held.size ? [finger] : [...held.values()]
      return cdp.send('Input.dispatchTouchEvent', {
        type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type], touchPoints,
      })
    }
  }
  // WebKit only exposes single taps. Hit-test both starts, then model capture
  // for these two synthetic IDs only. The final cast uses a native tap.
  return (type, id, point) => page.evaluate(({ type, id, point }) => {
    const target = document.querySelector(id === 1 ? '.mc-field' : '.mc-q')
    const hit = type === 'down' ? document.elementFromPoint(point.x, point.y) : target
    if (!target.contains(hit)) throw new Error('Intercepted pointer ' + id)
    const pointerId = 1000 + id
    const capture = target.setPointerCapture
    target.setPointerCapture = function (n) {
      if (n !== pointerId) capture.call(this, n)
    }
    try {
      hit.dispatchEvent(new PointerEvent('pointer' + type, {
        pointerType: 'touch', pointerId, isPrimary: id === 1, bubbles: true, cancelable: true,
        clientX: point.x, clientY: point.y, button: type === 'move' ? -1 : 0, buttons: type === 'up' ? 0 : 1,
      }))
    } finally {
      delete target.setPointerCapture
    }
  }, { type, id, point })
}

async function gesture(page, shot) {
  const touch = await contacts(page)
  const center = async (selector) => {
    const { x, y, width, height } = await page.locator(selector).boundingBox()
    return { x: x + width / 2, y: y + height / 2 }
  }
  const near = (a, b) => assert(Math.hypot(a.x - b.x, a.y - b.y) < 2, JSON.stringify({ actual: a, expected: b }))
  const rest = await center('.mc-stick')
  const start = { x: rest.x + 18, y: rest.y }
  const origin = joystickMode === 'fixed' ? rest : start
  await touch('down', 1, start)
  await page.locator('.mc-stick.mc-drag').waitFor()
  near(await center('.mc-stick'), origin)
  // Stay by the friendly fountain while the second thumb aims. A long
  // software-rendered capture must not walk the player into enemy range.
  await touch('move', 1, { x: origin.x - 55, y: origin.y })
  const q = await center('.mc-q')
  await touch('down', 2, q)
  await page.locator('.mc-cancel').waitFor()
  assert.equal(await page.locator('.mc-limit').isVisible(), aimCancelMode === 'distance')
  await touch('move', 2, { x: q.x - 22, y: q.y - 22 })
  assert.equal(await page.locator('.mc-cancel.mc-over').count(), 0)
  assert((await center('.mc-stick i')).x < origin.x - 15, 'aim stole movement')

  const { width, height } = page.viewportSize()
  const dx = width / 2 - q.x, dy = height / 2 - q.y
  const scale = 200 / Math.hypot(dx, dy)
  let cancel = { x: q.x + dx * scale, y: q.y + dy * scale }
  await touch('move', 2, cancel)
  if (aimCancelMode === 'button') {
    assert.equal(await page.locator('.mc-cancel.mc-over').count(), 0, 'distance cancelled in button mode')
    cancel = await center('.mc-cancel')
    await touch('move', 2, cancel)
  }
  await page.locator('.mc-cancel.mc-over').waitFor()
  if (aimCancelMode === 'distance') {
    assert(await page.locator('.mc-cancel strong').isVisible())
    await touch('move', 2, q)
    assert.equal(await page.locator('.mc-cancel.mc-over').count(), 0, 'returning inside should disarm cancel')
    await touch('move', 2, cancel)
    await page.locator('.mc-cancel.mc-over').waitFor()
  }
  await touch('move', 1, { x: origin.x, y: origin.y - 40 })
  assert((await center('.mc-stick i')).y < origin.y - 15, 'stick stopped while aiming')
  assert(await page.locator('.mc-cancel.mc-over').isVisible(), 'movement stole aim')
  await shot('852x393-cancel')
  await touch('up', 2, cancel)
  await page.locator('.mc-cancel').waitFor({ state: 'hidden' })
  assert(await page.locator('.mc-stick.mc-drag').isVisible(), 'cancel released both pointers')
  await touch('up', 1, { x: origin.x, y: origin.y - 40 })
  await page.locator('.mc-stick.mc-drag').waitFor({ state: 'detached' })
  near(await center('.mc-stick'), rest)
  near(await center('.mc-stick i'), rest)

  // Let the solo simulation consume any mistakenly submitted cast.
  const clock = await page.locator('.mh-score time').textContent()
  await page.waitForFunction((t) => document.querySelector('.mh-score time').textContent !== t, clock)
  assert.equal(await page.locator('.mc-q.mc-cooling, .mc-q.mc-held').count(), 0)
  assert.equal(await page.locator('.mc-q').getAttribute('aria-disabled'), 'false', 'Q must be ready before the tap')
  await page.locator('.mc-q').tap()
  await page.locator('.mc-q.mc-cooling').waitFor()
  await page.locator('.mc-q.mc-held').waitFor({ state: 'detached' })
  assert(await page.locator('.mc-cancel').isHidden())
}

const game = createGameServer()
game.server.listen(0, '127.0.0.1')
await once(game.server, 'listening')
const site = 'http://127.0.0.1:' + game.server.address().port + '/'
let host
try {
  host = mobile ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() }) : await browser()
  const viewport = { width: 568, height: 320 }
  const page = await host.newPage({
    ...(mobile ? devices['iPhone 13'] : {}), viewport, screen: viewport, hasTouch: true, deviceScaleFactor: 1,
  })
  page.setDefaultTimeout(18000)
  const errors = []
  watchBrowser(page, site, errors)
  const shot = (name) => page.screenshot({ path: join(out, run + '-' + name + '.png'), animations: 'disabled', timeout: 60000 })
  await page.addInitScript((prefs) => {
    const key = 'milky-honor.preferences.1'
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) || '{}'), ...prefs }))
  }, { lang, controlScale, joystickMode, aimCancelMode, mode: 'duel', hero: 'frog', duelOpponent: 'mouse', muted: true, quality: 'battery' })
  await page.goto(site)
  const ready = () => page.locator('#loading').waitFor({ state: 'hidden', timeout: 60000 })
  await ready()
  await openHub(page, 'duel')
  await setPlayMode(page, 'solo')
  await page.locator('.launch[data-act=play]').tap()
  await page.locator('.mh-duel .mh-quick [data-buy]').first().waitFor({ timeout: 60000 })
  await ready()
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.locator('html').getAttribute('lang'), { tw: 'zh-Hant', cn: 'zh-Hans', en: 'en' }[lang])
  const match = page.locator('#match')
  assert.equal(await match.getAttribute('data-control-scale'), controlScale)
  assert.equal(await match.getAttribute('data-joystick-mode'), joystickMode)
  assert.equal(await match.getAttribute('data-aim-cancel-mode'), aimCancelMode)

  for (const [width, height, side, bottom] of [[568, 320, 0, 0], [852, 393, 59, 21], [1024, 768, 0, 0]]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(({ side, bottom }) => {
      const style = document.documentElement.style
      for (const edge of ['left', 'right']) style.setProperty('--safe-' + edge, side + 'px')
      style.setProperty('--safe-bottom', bottom + 'px')
      return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    }, { side, bottom })
    const size = width + 'x' + height
    await shot(size)
    const result = await page.evaluate(layout, { width, height, side, bottom })
    console.log(run, size, result)
    assert.deepEqual(result.issues, [])
    if (width === 852) {
      await page.locator('[data-opening="0"]').waitFor({ state: 'attached', timeout: 60000 })
      await gesture(page, shot)
      const spring = () => page.locator('.mc-q .mc-face,.mc-attack .mc-face,.mc-cancel').evaluateAll(
        (els) => els.map((el) => getComputedStyle(el).transitionProperty.includes('scale')),
      )
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      assert.deepEqual(await spring(), [true, true, true])
      await page.emulateMedia({ reducedMotion: 'reduce' })
      assert.deepEqual(await spring(), [false, false, false])
    }
  }
  assert.deepEqual(errors, [])
  console.log('Passed', run, 'captures in', out)
} finally {
  await host?.close()
  await game.close()
}
