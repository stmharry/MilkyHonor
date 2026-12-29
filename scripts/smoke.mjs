import { chooseField, fieldValue, options as fieldOptions } from './fields.mjs'
import { selectHomeHero, setHomeLanguage } from './menu-actions.mjs'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { once } from 'node:events'
import { resolve, join } from 'node:path'
import { browser, watchBrowser } from './browser.mjs'
import { createGameServer } from '../server/index.ts'
import { HERO_IDS } from '../src/sim/types.ts'

const out = resolve(process.env.SHOTS || 'test-results/client')
mkdirSync(out, { recursive: true })
const server = process.env.SITE ? null : createGameServer()
if (server) {
  server.server.listen(0, '127.0.0.1')
  await once(server.server, 'listening')
}
const site = process.env.SITE || 'http://127.0.0.1:' + server.server.address().port + '/'
const b = await browser()
try {
  const context = await b.newContext({ viewport: { width: 1440, height: 810 }, hasTouch: true })
  const page = await context.newPage()
  page.setDefaultTimeout(13000)
  const errors = []
  watchBrowser(page, site, errors)
  page.on('response', (res) => {
    if (res.status() >= 400) console.warn(res.status(), res.url())
  })
  const wait = async () => {
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  }
  const shot = async (name) => {
    await wait()
    await page.screenshot({ path: join(out, name + '.png'), animations: 'disabled', timeout: 15000 })
    console.log('Captured', name)
  }
  const tap = (q) => page.locator(q).first().tap({ timeout: 8000 })
  const home = async () => {
    await page.goto(site)
    await page.locator('[data-act=battlefields]').waitFor()
    await page.locator('#loading').waitFor({ state: 'hidden' })
  }
  await home()
  await shot('desktop')
  const difficulty = page.locator('.preferences .game-picker[name=difficulty]')
  const gameplay = async () => {
    assert.equal(await page.locator('#menu [name=difficulty], #menu [data-difficulty-bonus]').count(), 0)
    await tap('[data-act=settings]')
    await page.locator('.preferences[open] #prefs-account [data-local-name]').waitFor()
    await tap('[data-settings-tab=controls]')
  }
  await gameplay()
  assert.deepEqual(
    (await fieldOptions(difficulty)).map(o=>o.value),
    ['novice', 'easy', 'normal', 'hard'],
  )
  assert.equal(await fieldValue(difficulty), 'normal')
  await chooseField(difficulty, 'novice')
  await page.reload()
  await page.locator('#loading').waitFor({ state: 'hidden' })
  await gameplay()
  assert.equal(await fieldValue(difficulty), 'novice')
  await tap('.preferences header [data-dismiss]')
  console.log('Novice order, default and persisted selection passed')
  if (!process.env.NOSW) {
    await page.locator('.release .ready').waitFor({ timeout: 45000 })
    await context.setOffline(true)
    await page.reload()
    await page.locator('[data-act=battlefields]').waitFor()
    assert.ok(await page.evaluate(() => navigator.serviceWorker.controller !== null))
    const { coreTracks, endings } = await import('../src/view/music.ts')
    const ranges = await page.evaluate(
      (ids) =>
        Promise.all(
          ids.map(async (id) => {
            const r = await fetch('./audio/' + id + '.mp3', { headers: { Range: 'bytes=10-39' } })
            return [r.status, (await r.arrayBuffer()).byteLength]
          }),
        ),
      [...coreTracks, ...endings, 'sfx-sprite'],
    )
    for (const range of ranges) assert.deepEqual(range, [206, 30])
    console.log('Offline launch and', ranges.length, 'audio range requests passed')
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('phone-portrait')
  await page.setViewportSize({ width: 844, height: 390 })
  await shot('phone')
  {
    const cards = () => page.locator('.family [data-card]').evaluateAll((a) => a.map((b) => b.dataset.card))
    await tap('[data-act=roster]')
    assert.deepEqual(await cards(), HERO_IDS)
    await shot('heroes')
    await tap('.family [data-filter=farm]')
    assert.deepEqual(await cards(), ['mouse', 'rabbit', 'rooster', 'fish'])
    await tap('.family [data-card=rooster]')
    await tap('[data-act=battlefields]')
    assert.equal(await fieldValue(page.locator('.game-picker[name=lane]')), 'farm')
    await tap('[data-act=home]')
    await shot('rooster')
    await tap('[data-act=roster]')
    await tap('.family [data-filter=jungle]')
    await tap('.family [data-card=sigma]')
    await tap('[data-act=battlefields]')
    assert.equal(await fieldValue(page.locator('.game-picker[name=lane]')), 'jungle')
    await tap('[data-act=home]')
    await shot('sigma')
    const reel = '#menu section.hero-carousel[data-hero-scrub] > .hero-reel'
    const active = page.locator(reel + ' > button[data-step="0"][aria-pressed=true]')
    assert.equal(await active.getAttribute('data-reel-hero'), 'sigma')
    await tap(reel + ' > button[data-step="1"][data-reel-hero=dog]')
    assert.equal(await page.locator('#menu').getAttribute('data-hero'), 'dog')
    assert.equal(await active.getAttribute('data-reel-hero'), 'dog')
  }
  await setHomeLanguage(page, 'en')
  await selectHomeHero(page, 'mouse')
  await shot('phone-en')
  await tap('[data-act=skills]')
  await shot('skill-help')
  await tap('[data-dismiss]')
  await setHomeLanguage(page, 'cn')
  await selectHomeHero(page, 'fish')
  await tap('[data-act=battlefields]')
  await chooseField(page.locator('[name=spell]'), 'heal')
  await tap('[data-act=home]')
  await page.setViewportSize({ width: 568, height: 320 })
  await shot('compact')
  await page.setViewportSize({ width: 844, height: 390 })
  await setHomeLanguage(page, 'tw')
  await selectHomeHero(page, 'frog')
  await tap('[data-act=battlefields]')
  await tap('[data-mode=duel]')
  await tap('[data-act=play]')
  await page.locator('.mh-root').waitFor()
  await page.locator('#loading').waitFor({ state: 'hidden' })
  await shot('duel')
  const wallet = Number(await page.locator('.mh-wallet b').textContent())
  await tap('.mh-quick [data-buy]')
  await page.waitForFunction(
    (w) => Number(document.querySelector('.mh-wallet b').textContent) < w - 80,
    wallet,
  )
  const press = await page.locator('.mc-q').boundingBox()
  const cdp = await context.newCDPSession(page)
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
  const at = { x: press.x + press.width * 0.5, y: press.y + press.height * 0.5, id: 1 }
  await touch('touchStart', [at])
  await page.locator('.mc-cancel').waitFor()
  const cancel = await page.locator('.mc-cancel').boundingBox()
  await touch('touchMove', [{ x: cancel.x + cancel.width * 0.5, y: cancel.y + cancel.height * 0.5, id: 1 }])
  await page.locator('.mc-cancel.mc-over').waitFor()
  await touch('touchEnd', [])
  await page.locator('.mc-cancel').waitFor({ state: 'hidden' })
  assert.equal(await page.locator('.mc-q.mc-cooling').count(), 0)
  await touch('touchStart', [{ x: 105, y: 305, id: 1 }])
  await touch('touchMove', [{ x: 161, y: 296, id: 1 }])
  await page.locator('.mc-stick.mc-drag').waitFor()
  await wait()
  await touch('touchEnd', [])
  await cdp.detach()
  console.log('Quick purchase, pointer drag, mobile aim and cancel passed')
  await tap('.mh-wallet')
  await shot('shop')
  await tap('.mh-dialog [data-close]')
  await page.keyboard.press('Tab')
  await shot('score')
  await page.keyboard.press('Escape')
  // Cast and channel at the fountain before the opponent can stun or interrupt.
  await page.keyboard.down('q')
  await page.mouse.move(522, 188)
  await shot('aim')
  await page.keyboard.up('q')
  await page.waitForFunction(() => document.querySelector('.mc-q.mc-cooling'))
  await page.mouse.click(548, 185, { button: 'right' })
  await page.keyboard.press('b')
  await page.waitForFunction(() => document.querySelector('.mc-recall.mc-cooling'))
  const time = await page.locator('.mh-score time').textContent()
  await page.keyboard.down('d')
  await page.waitForFunction((start) => {
    const seconds = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
    return seconds(document.querySelector('.mh-score time').textContent) - seconds(start) >= 3
  }, time)
  await page.keyboard.up('d')
  await shot('walk')
  await tap('[data-menu]')
  await page.locator('.preferences[open] #prefs-audio').waitFor()
  const identity = '[data-settings-tab=account], #prefs-account, [data-local-name], [data-account-name]'
  assert.equal(await page.locator('.preferences[open]').locator(identity).count(), 0)
  await shot('settings')
  await tap('[data-abandon]')
  await tap('[data-leave]')
  await page.locator('[data-act=battlefields]').waitFor()
  await tap('[data-act=battlefields]')
  {
    await tap('[data-mode=classic]')
    await tap('[data-act=play]')
    await page.locator('.mh-root').waitFor()
    await page.locator('#loading').waitFor({ state: 'hidden' })
    await shot('classic')
    const map = await page.locator('.mh-map canvas').boundingBox()
    await page.mouse.move(map.x + map.width * 0.22, map.y + map.height * 0.73)
    await page.mouse.down()
    await page.mouse.move(map.x + 0.52 * map.width, map.y + 0.47 * map.height, { steps: 3 })
    await shot('peek')
    assert.ok(await page.locator('.mh-map canvas').evaluate((c) => c.hasPointerCapture(1)))
    await page.mouse.up()
    await tap('.mh-score b:first-of-type')
    await page.locator('[data-player]').first().waitFor()
    assert.equal(await page.locator('[data-player]').count(), 10)
    await shot('score-5v5')
    await tap('.mh-dialog [data-close]')
    await page.setViewportSize({ width: 1366, height: 768 })
    await shot('classic-wide')
  }
  assert.deepEqual(errors, [])
  console.log('Passed browser smoke at', site)
} finally {
  await b.close()
  await server?.close()
}
