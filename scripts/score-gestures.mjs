import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createHost } from '../server/http.ts'
import { Game } from '../src/sim/game.ts'
import { boosted } from '../src/sim/boost.ts'
import { itemList } from '../src/sim/items.ts'
import { playTest } from './play-test.mjs'

if (process.env.SITE || process.env.ROOM_SERVER) throw Error('Requires a test-owned loopback server')
const mobile = process.env.MOBILE_WEBKIT === '1'
let game
function makeHost() {
  return createHost(
    resolve(process.env.DIST || 'dist'),
    (options) => {
      game = new Game(options)
      return game
    },
    new Set(itemList.map((item) => item.id)),
  )
}

await playTest(
  'score-gestures',
  async ({ page, tap, ready }) => {
    const brand = '.brand'
    const clock = '.mh-score time'
    const board = page.locator('.mh-board')
    const check = async (selector, expected) =>
      assert.equal(await page.locator(selector).evaluate((el) => el.classList.contains('is-armed')), expected)
    const cdp = mobile ? null : await page.context().newCDPSession(page)
    const press = async (selector, count, withMouse = false, lastSelector) => {
      const box = await page.locator(selector).boundingBox()
      assert.ok(box && box.width > 0 && box.height > 0)
      const last = lastSelector ? await page.locator(lastSelector).boundingBox() : box
      assert.ok(last && last.width > 0 && last.height > 0)
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      // Send a real burst within the gesture window even on a busy GPU.
      // Waiting for a paint between every pair can take several seconds.
      if (cdp && count > 1) {
        const sent = []
        for (let i = 0; i < count; i++) {
          const hit = i === count - 1 ? last : box
          const point = { x: hit.x + hit.width / 2, y: hit.y + hit.height / 2 }
          const mouse = { ...point, button: 'left', clickCount: 1 }
          sent.push(
            withMouse
              ? cdp.send('Input.dispatchMouseEvent', { ...mouse, type: 'mousePressed', buttons: 1 })
              : cdp.send('Input.dispatchTouchEvent', {
                  type: 'touchStart',
                  touchPoints: [{ ...point, id: 1 }],
                }),
          )
          await delay(25)
          sent.push(
            withMouse
              ? cdp.send('Input.dispatchMouseEvent', { ...mouse, type: 'mouseReleased', buttons: 0 })
              : cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
          )
          await delay(65)
        }
        await Promise.all(sent)
        return
      }
      for (let i = 0; i < count; i++) {
        if (lastSelector && i === count - 1)
          await page.touchscreen.tap(last.x + last.width / 2, last.y + last.height / 2)
        else if (withMouse) await page.mouse.click(x, y)
        else await page.touchscreen.tap(x, y)
      }
    }
    const verifyHost = async (enabled) => {
      const deadline = Date.now() + 3000
      while (Date.now() < deadline && boosted(game.world.roster[0]) !== enabled) await delay(35)
      assert.equal(boosted(game.world.roster[0]), enabled)
      assert.equal(game.world.roster.slice(1).some(boosted), false)
    }
    const flipClock = async (was, mouse = false) => {
      // Check the first four taps at dispatch time, before the next can land.
      await page.evaluate(() => {
        window.clockChecks = []
        function observe(e) {
          if (!e.target.matches('.mh-score time')) return
          window.clockChecks.push({
            trusted: e.isTrusted,
            stamp: e.timeStamp,
            on: e.target.classList.contains('is-armed'),
            score: !!document.querySelector('.mh-board')?.getClientRects().length,
          })
          if (window.clockChecks.length === 5) document.removeEventListener('pointerdown', observe)
        }
        document.addEventListener('pointerdown', observe)
      })
      await press(clock, 5, mouse)
      const checks = await page.evaluate(() => window.clockChecks)
      assert.equal(checks.length, 5, JSON.stringify(checks))
      assert(
        checks.every((t) => t.trusted && !t.score),
        JSON.stringify(checks),
      )
      assert(checks[4].stamp - checks[0].stamp <= 2000, JSON.stringify(checks))
      assert.deepEqual(
        checks.map((t) => t.on),
        [was, was, was, was, !was],
      )
      await check(clock, !was)
      assert.equal(await board.isVisible(), false)
    }
    await page.locator('.release i.ready').waitFor()
    await check('.release i', false)
    const zoom = () => page.evaluate(() => window.visualViewport?.scale ?? 1)
    const initialScale = await zoom()
    const manipulation = async (q) =>
      assert.equal(await page.locator(q).evaluate((el) => getComputedStyle(el).touchAction), 'manipulation')
    await press('.release', 7)
    await check('.release i', false)
    assert(await page.locator('[data-act=play]').isVisible())
    await manipulation(brand)
    await page.evaluate(() => {
      window.logoChecks = []
      document.addEventListener('pointerdown', function observe(e) {
        if (!e.target.closest('.brand')) return
        window.logoChecks.push(
          e.isTrusted && document.querySelector('.release i').classList.contains('is-armed'),
        )
        if (window.logoChecks.length === 5) document.removeEventListener('pointerdown', observe)
      })
    })
    await press(brand, 5, false, '.brand span')
    assert.deepEqual(await page.evaluate(() => window.logoChecks), [false, false, false, false, true])
    await check('.release i', true)
    assert.equal(await zoom(), initialScale)
    assert(await page.locator('[data-act=play]').isVisible())
    assert.equal(await page.locator('.mh-root').count(), 0)
    await page.reload()
    await ready()
    await check('.release i', true)
    await press(brand, 5, !mobile)
    await check('.release i', false)
    await press(brand, 5)
    await check('.release i', true)
    await tap('[data-mode=duel]')
    await tap('[data-act=play]')
    await page.locator(clock).waitFor({ timeout: 35000 })
    await ready()
    await check(clock, true)
    await manipulation(clock)
    await flipClock(true)
    for (const target of ['b:first-of-type', 'b:last-of-type', 'span']) {
      await tap('.mh-score ' + target)
      await board.waitFor()
      await tap('.mh-dialog [data-close]')
      await board.waitFor({ state: 'hidden' })
    }
    await flipClock(false, !mobile)
    await tap('[data-menu]')
    await tap('[data-abandon]')
    await tap('[data-leave]')
    await page.locator(brand).waitFor()
    await check('.release i', true)
    await tap('[data-act=rooms]')
    await page.locator('.ml-player input').fill('星光')
    await tap('.ml-arena', 0)
    await tap('.ml-actions .ml-gold')
    await page.locator('.ml-code b').waitFor()
    await tap('.ml-foot .ml-gold:enabled')
    await page.locator(clock).waitFor({ timeout: 35000 })
    await ready()
    await verifyHost(true)
    await flipClock(true)
    await verifyHost(false)
    await flipClock(false)
    await verifyHost(true)
    console.log('Five logo taps, reload, solo and LAN, live switches, both scores and swords verified.')
  },
  [844, 390],
  mobile,
  makeHost,
)
