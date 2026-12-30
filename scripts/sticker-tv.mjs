// Real room, desktop client and a separate spectator. Slow the test-owned
// simulation during the pop so two software WebGL processes can capture it.
import assert from 'node:assert/strict'
import { isAbsolute } from 'node:path'
import { hostRoom } from './match-hub.mjs'
import { button, games, holdDuel, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'
import { playTest } from './play-test.mjs'
import { stickerArt } from '../src/ui/sticker-art.ts'

const { LANG_ID: lang = 'tw', CAPTURE: capture } = process.env
assert(['tw', 'en', 'cn'].includes(lang))
if (capture) {
  assert(isAbsolute(capture))
  process.env.SHOTS = capture
}
const label = 'sticker-tv-' + (mobile ? 'webkit' : 'chromium') + '-' + lang
const prepare = (context) =>
  context.addInitScript(
    ({ lang, art }) => {
      localStorage.setItem(
        'milky-honor.preferences.1',
        JSON.stringify({ lang, muted: true, quality: 'battery' }),
      )
      const original = CanvasRenderingContext2D.prototype.drawImage
      window.pops = []
      CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
        const result = original.call(this, image, ...args)
        if (this.canvas.id === 'field-ink' && image instanceof HTMLImageElement && image.src === art) {
          const m = this.getTransform()
          const x = m.e / this.canvas.width,
            y = m.f / this.canvas.height
          window.pops.push({
            x,
            y,
            alpha: this.globalAlpha,
            scale: m.a,
            at: performance.now(),
          })
        }
        return result
      }
    },
    {
      lang,
      art: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(stickerArt('gg', 192)),
    },
  )

await playTest(
  label,
  async ({ page, context, tap, ready, site, shot, newContext, watch }) => {
    page.setDefaultTimeout(60000)
    const seat = watchSeat(page)
    await prepare(context)
    await page.goto(site)
    await ready()
    await hostRoom(page, 'duel', 'Nova')
    const code = await page.locator('.ml-code b').innerText()
    let capturePop = false
    tick.next = (g) => {
      holdDuel(g)
      const step = g.step
      let wait = 0
      g.step = () => {
        const pop = g.world.events.find((e) => e.type === 'sticker')
        // Keep advancing and sending fresh snapshots, even during slow capture.
        if (capturePop && pop && g.world.time - pop.time >= 0.5 && ++wait % 24) return
        step()
      }
    }
    await tap(button)
    await page.locator('.mh-root [data-sticker-toggle]:enabled').waitFor()
    await ready()
    const g = games.at(-1).g
    const other = await newContext(1280, 800, { separateDevice: true })
    try {
      await prepare(other)
      const tv = await other.newPage()
      tv.setDefaultTimeout(60000)
      watch(tv)
      await tv.goto(new URL('?spectate=1&room=' + code + '&voice=0', site).href)
      await ready(tv)
      await tv.locator('[data-bc-hero="' + seat.id + '"]').click()
      await until(() => seat.frame?.time > 4, 'duel gate did not open', 35)
      await tv.locator('#field-ink').waitFor()
      assert.equal(await tv.locator('[data-sticker-toggle]').count(), 0)
      await page.bringToFront()
      await page.keyboard.press('t')
      await page.locator('[data-sticker=gg]').waitFor()
      capturePop = true
      await page.keyboard.press('4')
      await until(
        () => seat.frame?.events.some((e) => e.type === 'sticker' && e.source === seat.id && e.tag === 'gg'),
        'server did not echo GG',
      )
      assert.equal(g.world.events.filter((e) => e.type === 'sticker').length, 1)
      for (const [browser, who] of [
        [page, 'player'],
        [tv, 'tv'],
      ]) {
        await browser.waitForFunction(() => window.pops.length >= 2 && window.pops.at(-1).alpha > 0.95)
        const pop = await browser.evaluate(() => window.pops.at(-1))
        assert(
          pop.x > 0.03 && pop.x < 0.97 && pop.y > 0.03 && pop.y < 0.8 && pop.scale > 0,
          JSON.stringify(pop),
        )
        await shot(label + '-' + who, browser)
      }
      capturePop = false
      await until(
        () => !seat.frame.events.some((e) => e.type === 'sticker'),
        'expired sticker in player frame',
      )
      for (const browser of [page, tv]) {
        await browser.waitForFunction(() => performance.now() - window.pops.at(-1).at > 550)
        assert(await browser.evaluate(() => window.pops.some((p) => p.alpha > 0.95)))
      }
      if (lang === 'en') {
        // Reproduce the tightest banner and nameplate arrangement at first blood.
        await tv.close()
        await page.setViewportSize({ width: 568, height: 320 })
        await page.evaluate(() => {
          window.pops.length = 0
        })
        capturePop = true
        tick.next = (game) => {
          const sender = game.get(seat.id)
          game.down(
            game.world.roster.find((u) => u.team !== sender.team),
            sender,
          )
        }
        await page.locator('.mh-announcement > div').first().waitFor()
        await page.waitForFunction(() => window.pops.length > 1, undefined, {
          timeout: 7000,
        })
        for (const [width, height] of [
          [568, 320],
          [852, 393],
        ]) {
          await page.setViewportSize({ width, height })
          await shot(label + '-first-' + width)
          const covered = await page.evaluate(() => {
            const pop = window.pops.at(-1)
            const cx = pop.x * innerWidth, cy = pop.y * innerHeight
            const hud = document.querySelectorAll(
              '.mh-announcement > div, .mh-quick button:not([hidden]), .mh-wallet, .mh-feed > div, .mh-timers span',
            )
            return Array.from(hud).filter(node => {
              const r = node.getBoundingClientRect()
              return cx + 21 > r.left && cx - 21 < r.right && cy + 21 > r.top && cy - 21 < r.bottom
            }).map(node => node.parentElement.className)
          })
          assert.deepEqual(covered, [], 'First-blood sticker obscured at ' + width)
        }
        capturePop = false
      }
      assert.deepEqual(seat.issues, [])
      console.log('Desktop T → 4, authoritative GG, hero-locked TV and expiry passed', label)
    } finally {
      await other.close()
    }
  },
  [1280, 800],
  mobile,
  makeHost,
  { mouse: true, skipBoot: true },
)
