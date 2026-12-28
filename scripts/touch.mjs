// Exercise a real built match and real Chromium touch contacts. No test-only
// input path or player state is compiled into the game.
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { createGameServer } from '../server/index.ts'
import { browser } from './browser.mjs'

const out = process.env.SHOTS || 'test-results/touch'
mkdirSync(out, { recursive: true })
const game = process.env.SITE ? null : createGameServer()
if (game) {
  game.server.listen(0, '127.0.0.1')
  await once(game.server, 'listening')
}
const b = await browser()
try {
  const context = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(18000)
  await page.addInitScript(() => {
    // Read the self marker painted on the actual minimap, in world coordinates.
    const original = CanvasRenderingContext2D.prototype.arc
    window.trail = []
    CanvasRenderingContext2D.prototype.arc = function (x, z, r, ...args) {
      if (
        this.canvas.closest('.mh-map') &&
        Math.abs(r - (this.canvas.closest('.mh-duel') ? 4.8 * 0.63 : 4.8)) < 0.0001
      )
        window.trail.push(x)
      return original.call(this, x, z, r, ...args)
    }
    window.contacts = []
    for (const name of ['pointerdown', 'pointerup', 'pointercancel']) {
      window.addEventListener(
        name,
        (e) => {
          if (e.pointerType === 'touch') window.contacts.push([name, e.pointerId, e.target.className])
        },
        true,
      )
    }
  })
  await page.goto(process.env.SITE || 'http://127.0.0.1:' + game.server.address().port + '/')
  const tap = async (sel) => page.locator(sel).first().tap()
  const shot = async (file) => {
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    await page.screenshot({ path: join(out, file + '.png'), animations: 'disabled' })
  }
  await page.locator('#loading').waitFor({ state: 'hidden' })
  assert.equal(await page.locator('meta[name=viewport]').getAttribute('content'),
    'width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover')
  for (const mode of ['duel', 'classic']) {
    await page.evaluate(() => {
      window.trail.length = 0
    })
    await tap('[data-act=battlefields]')
    await tap('[data-mode=' + mode + ']')
    await tap('[data-act=play]')
    await page.locator('.mh-quick [data-buy]').first().waitFor()
    await page.locator('#loading').waitFor({ state: 'hidden' })
    const rects = () =>
      page.evaluate(() => {
        const get = (sel) => document.querySelector(sel)
        // Measure the worst case even though opponents are concealed at spawn.
        const row = get('.mh-locks')
        const ghosts = []
        while (row.childElementCount < 5) {
          const copy = document.createElement('button')
          row.append(copy)
          ghosts.push(copy)
        }
        const regions = [
          'mh-quick',
          'mh-wallet',
          'mh-locks',
          'mh-tools',
          'mc-fan',
          'mc-field',
          'mh-map',
          'mh-score',
        ]
        const bounds = Object.fromEntries(
          regions.map((id) => [
            id,
            get('.' + id)
              .getBoundingClientRect()
              .toJSON(),
          ]),
        )
        const collisions = []
        regions.forEach((id, i) => {
          const a = bounds[id]
          if (
            a.left < -0.1 ||
            a.top < -0.1 ||
            a.right > innerWidth + 0.1 ||
            a.bottom > innerHeight + 0.1 ||
            a.height <= 0
          )
            collisions.push([id, 'outside'])
          for (const other of regions.slice(i + 1)) {
            const b = bounds[other]
            if (a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom)
              collisions.push([id, other])
          }
        })
        for (const selector of ['.mh-score', '.mh-locks button', '.mh-tools button', '[data-signals-toggle]']) {
          // The audio unlock button is hidden while the device is running.
          const targets = document.querySelectorAll(selector + ':not([hidden])')
          if (!targets.length) collisions.push([selector, 'missing'])
          for (const target of targets) {
            const rect = target.getBoundingClientRect()
            if (Math.min(rect.width, rect.height) < 43.5) collisions.push([selector, 'small', rect.width, rect.height])
          }
        }
        for (const button of document.querySelectorAll('.mc-btn:not([hidden])')) {
          const r = button.getBoundingClientRect()
          if (!r.width) continue
          if (Math.min(r.width, r.height) < 43.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)
            collisions.push([button.className, 'wheel bounds', r.toJSON()])
          // Square bounds of adjacent circular targets may overlap at the
          // corners. Hit-test the center and the usable arc of each circle.
          for (const [x,y] of [[0,0], [.39,0], [-.39,0], [0,.39], [0,-.39]]) {
            const hit = document.elementFromPoint(r.x + (.5+x)*r.width, r.y + (.5+y)*r.height)
            if (!button.contains(hit)) collisions.push([button.className, x, y, hit?.className])
          }
        }
        ghosts.forEach((el) => el.remove())
        return { bounds, collisions }
      })
    for (const [width, height] of [
      [480, 270],
      [568, 320],
      [640, 360],
      [667, 375],
      [812, 375],
      [852, 393],
      [932, 430],
      [1024, 768],
      [1440, 810],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height })
      if ([568, 1440, 844].includes(width)) await shot(mode + '-' + width)
      const { bounds, collisions } = await rects()
      assert.deepEqual(collisions, [], width + 'x' + height + JSON.stringify(collisions))
      const quick = bounds['mh-quick'],
        wallet = bounds['mh-wallet']
      for (const box of [quick, wallet]) {
        assert.ok(box.right <= width * 0.4, 'left thumb rail')
        assert.ok(box.top >= bounds['mh-map'].bottom + 3, 'below minimap')
        assert.ok(box.bottom <= bounds['mc-field'].top - 3, 'above joystick capture area')
      }
      assert.ok(quick.height >= (width < 520 ? 48 : 54) && wallet.height >= 44, 'large hit targets')
      const offer = await page
        .locator('.mh-quick [data-buy]')
        .first()
        .evaluate((el) => {
          const r = el.getBoundingClientRect(),
            style = getComputedStyle(el)
          return {
            width: r.width,
            height: r.height,
            action: style.touchAction,
            transform: style.transform,
            box: style.width,
          }
        })
      assert.ok(
        offer.width >= (width < 520 ? 48 : 54) && offer.height >= (width < 520 ? 48 : 54) && offer.action === 'none',
        mode + ' ' + width + 'x' + height + ' ' + JSON.stringify(offer),
      )
      console.log(
        width + 'x' + height,
        'no collisions with five locks. Quick buy at',
        Math.round(bounds['mh-quick'].left),
        Math.round(bounds['mh-quick'].top),
      )
    }
    const cdp = await context.newCDPSession(page)
    const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    const one = { x: 98, y: 310, id: 1 }
    const moving = { x: 156, y: 310, id: 1 }
    const quick = page.locator('.mh-quick [data-buy]').first()
    const { x, y, width, height } = await quick.boundingBox()
    const two = { x: x + width / 2, y: y + height / 2, id: 2 }
    const money = async () => Number(await page.locator('.mh-wallet b').textContent())
    const before = await money(),
      cost = Number(await quick.locator('span').textContent())
    const begin = await page.evaluate(() => {
      window.contacts.length = 0
      window.slot = document.querySelector('.mh-quick button')
      return window.trail.at(-1)
    })
    await touch('touchStart', [one])
    await touch('touchMove', [moving])
    await page.waitForFunction((x) => window.trail.at(-1) > x + 0.55, begin)
    const mid = await page.evaluate(() => window.trail.at(-1))
    await touch('touchStart', [moving, two])
    // Gold must change BEFORE the second contact lifts. A click-only solution fails here.
    await page.waitForFunction(
      (max) => +document.querySelector('.mh-wallet b').textContent <= max,
      before - cost + 28,
    )
    assert.ok((await money()) >= before - cost)
    assert.equal(await page.locator('.mc-stick.mc-drag').count(), 1)
    await touch('touchEnd', [two])
    await touch('touchMove', [{ ...moving, x: 163 }])
    await page.waitForFunction((x) => window.trail.at(-1) > x + 1.1, mid)
    const result = await page.evaluate(() => ({
      x: window.trail.at(-1),
      events: window.contacts,
      slotSame: window.slot === document.querySelector('.mh-quick button'),
      held: !!document.querySelector('.mc-stick.mc-drag'),
    }))
    assert.ok(result.held && result.slotSame)
    assert.deepEqual(
      result.events.map((e) => e[0]),
      ['pointerdown', 'pointerdown', 'pointerup'],
    )
    assert.equal(result.events[1][1], result.events[2][1])
    assert.notEqual(result.events[0][1], result.events[1][1])
    await shot('moving-purchase-' + mode)
    const second = async (selector) => {
      const r = await page.locator(selector).boundingBox()
      const point = { x: r.x + r.width / 2, y: r.y + r.height / 2, id: 2 }
      await touch('touchStart', [{ ...moving, x: 163 }, point])
      await touch('touchEnd', [point])
    }
    await second('.mh-wallet')
    await page.locator('.mh-market').waitFor()
    assert.equal(
      await page.locator('.mh-market [data-group][aria-pressed=true]').getAttribute('data-group'),
      'plan',
    )
    const shopAt = await page.evaluate(() => window.trail.at(-1))
    await touch('touchMove', [{ ...moving, x: 174 }])
    await page.waitForFunction((x) => window.trail.at(-1) > x + 0.5, shopAt)
    assert.equal(await page.locator('.mc-stick.mc-drag').count(), 1)
    await second('.mh-dialog [data-close]')
    await page.locator('.mh-market').waitFor({ state: 'detached' })
    assert.equal(await page.locator('.mc-stick.mc-drag').count(), 1)
    await second('.mc-q')
    await page.locator('.mc-q.mc-cooling').waitFor()
    assert.equal(await page.locator('.mc-stick.mc-drag').count(), 1)
    await touch('touchEnd', [])
    await page.locator('.mc-stick.mc-drag').waitFor({ state: 'hidden' })
    await tap('.mh-wallet')
    await page.locator('.mh-market').waitFor()
    assert.equal(
      await page.locator('.mh-market [data-group][aria-pressed=true]').getAttribute('data-group'),
      'plan',
    )
    assert.equal(await page.locator('.mh-market footer [data-slot]').count(), 1)
    await tap('.mh-dialog [data-close]')
    await page.locator('.mh-wallet').focus()
    await page.keyboard.press('Enter')
    await page.locator('.mh-market').waitFor()
    assert.equal(
      await page.locator('.mh-market [data-group][aria-pressed=true]').getAttribute('data-group'),
      'plan',
    )
    assert.deepEqual(errors, [])
    await tap('.mh-dialog [data-close]')
    await tap('[data-menu]')
    await tap('[data-abandon]')
    await tap('[data-leave]')
    await page.locator('[data-act=battlefields]').waitFor()
    await cdp.detach()
    console.log(
      mode,
      'Purchased once on contact. Joystick remained held, player x',
      begin,
      mid,
      result.x,
      'holding through the open shop and keyboard activation passed',
    )
  }
} finally {
  await b.close()
  await game?.close()
}
