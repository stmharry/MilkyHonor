import assert from 'node:assert/strict'
import { openingGate } from '../src/sim/rules.ts'
import { playTest } from './play-test.mjs'
import { button, games, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'

const copy = {
  tw: ['請將裝置轉為橫向', '若畫面沒有自動旋轉，請先關閉控制中心的「直向鎖定」。'],
  en: [
    'Rotate your device to landscape',
    "If it doesn't rotate, turn off Orientation Lock in Control Center.",
  ],
  cn: ['请将设备转为横向', '若画面没有自动旋转，请先关闭控制中心的「竖排方向锁定」。'],
}

export async function rotateCheck(page, lang) {
  const overlay = page.locator('.rotate-view[open]')
  await overlay.waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert.deepEqual(await overlay.locator('h1,p').allTextContents(), copy[lang])
  const errors = await overlay.evaluate((el) => {
    const problems = []
    const box = el.getBoundingClientRect()
    if (
      box.x !== 0 ||
      box.y !== 0 ||
      Math.abs(box.width - innerWidth) > 1 ||
      Math.abs(box.height - innerHeight) > 1
    )
      problems.push(['coverage', box.toJSON(), innerWidth, innerHeight])
    if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
      problems.push('overflow')
    const style = getComputedStyle(el)
    for (const child of el.querySelectorAll('h1,p,svg')) {
      const r = child.getBoundingClientRect()
      if (
        r.top < parseFloat(style.paddingTop) - 1 ||
        r.left < parseFloat(style.paddingLeft) - 1 ||
        r.bottom > box.bottom - parseFloat(style.paddingBottom) + 1 ||
        r.right > box.right - parseFloat(style.paddingRight) + 1 ||
        child.scrollWidth > child.clientWidth + 1
      )
        problems.push([child.tagName, r.toJSON()])
    }
    for (const [x, y] of [
      [2, 2],
      [0.5 * innerWidth, 0.5 * innerHeight],
      [innerWidth - 2, innerHeight - 2],
    ]) {
      if (!el.contains(document.elementFromPoint(x, y))) problems.push(['uncovered', x, y])
    }
    return problems
  })
  assert.deepEqual(errors, [])
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  await playTest(
    'rotation',
    async ({ page, resize, ready, tap, site, shot, b, watch }) => {
      const guard = page.locator('.rotate-view[open]')
      const landscape = async (w = 852, h = 393) => {
        await resize(w, h)
        await guard.waitFor({ state: 'detached' })
        assert.equal(await page.locator('[data-rotate]').count(), 0)
      }
      await page.addInitScript(() => {
        window.requested = []
        Object.defineProperty(navigator, 'standalone', { value: true, configurable: true })
        Object.defineProperty(screen, 'orientation', {
          configurable: true,
          value: {
            lock(mode) {
              window.requested.push(mode)
              if (window.requested.length % 2 === 0) throw new DOMException('Not allowed', 'SecurityError')
              return Promise.reject(new DOMException('Not supported', 'NotSupportedError'))
            },
          },
        })
      })
      await page.goto(site)
      await ready()
      assert.deepEqual(await page.evaluate(() => window.requested), ['landscape'])
      for (const lang of ['tw', 'en', 'cn']) {
        await tap('[data-lang=' + lang + ']')
        for (const [w, h] of [
          [393, 852],
          [320, 568],
        ]) {
          await resize(w, h)
          await rotateCheck(page, lang)
          await shot(lang + '-' + w)
          const play = await page.locator('[data-act=battlefields]').boundingBox()
          await page.touchscreen.tap(play.x + play.width / 2, play.y + play.height / 2)
          await page.keyboard.press('Escape')
          assert(await guard.isVisible())
          assert(await page.locator('#menu [data-act=battlefields]').isVisible())
          await landscape(h, w)
          await tap('[data-act=settings]')
          await tap('[data-track-mode]')
          await page.locator('.field-popup[open]').waitFor()
          await resize(w, h)
          await rotateCheck(page, lang)
          assert.equal(await page.locator('.field-popup[open]').count(), 0)
          await landscape(h, w)
          await tap('.preferences header [data-dismiss]')
        }
        await landscape()
      }
      const seat = watchSeat(page)
      await tap('[data-act=battlefields]')
      await tap('[data-mode=duel]')
      const beforeCreate = await page.evaluate(() => window.requested.length)
      await tap('[data-act=create]')
      await page.locator('.ml-code b').waitFor()
      assert.deepEqual(await page.evaluate(n => window.requested.slice(n), beforeCreate), ['landscape'])
      // Rendering a rotated software frame can take several game seconds.
      // Park the rival at spawn so an unrelated takedown cannot consume
      // the first movement key. Keep the actual clock, gate and orders.
      tick.next = (g) => {
        for (const unit of g.world.roster) if (unit.bot) g.setBot(unit.id, false)
      }
      await tap(button)
      await page.locator('.mh-root').waitFor()
      await ready()
      await until(() => seat.frame?.time > openingGate('duel'), 'gate open', 45)
      const game = games.at(-1).g
      const self = game.world.roster.find((u) => u.id === seat.id)
      const count = seat.sockets
      const stick = () => game.orders.order(self).stick
      assert((await page.evaluate(() => window.requested)).length >= 3)
      await page.evaluate(() => {
        window.keptScene = document.getElementById('scene')
        const field = document.querySelector('.mc-field')
        const r = field.getBoundingClientRect()
        const capture = field.setPointerCapture.bind(field)
        field.setPointerCapture = (id) => {
          if (id !== 1007) capture(id)
        }
        window.hold = (name, x) =>
          field.dispatchEvent(
            new PointerEvent(name, {
              pointerId: 1007,
              pointerType: 'touch',
              button: 0,
              buttons: name === 'pointerup' ? 0 : 1,
              clientX: r.left + x,
              clientY: r.top + r.height * 0.58,
              cancelable: true,
              bubbles: true,
            }),
          )
        hold('pointerdown', 50)
        hold('pointermove', 112)
      })
      await until(() => !!stick(), 'server sees movement')
      await resize(393, 852)
      await rotateCheck(page, 'cn')
      await until(() => !stick(), 'rotation sends neutral')
      const t = game.world.tick
      await shot('mid-match')
      await until(() => game.world.tick > t + 8, 'room still stepping while upright')
      assert.equal(stick(), undefined)
      await landscape()
      await page.evaluate(() => hold('pointerup', 112))
      assert.equal(await page.locator('.mc-stick.mc-drag').count(), 0)
      assert(await page.evaluate(() => window.keptScene === document.getElementById('scene')))
      assert(self.hp > 0 && self.score.deaths === 0, 'rotation test must keep the local player alive')
      await page.keyboard.down('d')
      await until(() => !!stick(), 'moving again after turn')
      await page.keyboard.up('d')
      await until(() => !stick(), 'new input releases')
      assert.equal(seat.sockets, count)
      await shot('restored')
      await page.goto(site + '?spectate=1&voice=0')
      await ready()
      await resize(320, 568)
      await page.locator('[data-cast-code],[data-bc-hud]').first().waitFor()
      assert.equal(await guard.count(), 0)
      await shot('spectator')
      const desktop = await b.newContext({ viewport: { width: 393, height: 852 }, hasTouch: false })
      try {
        const p = await desktop.newPage()
        watch(p)
        await p.goto(site)
        await ready(p)
        await p.locator('[data-act=settings]').click()
        assert.equal(await p.locator('.rotate-view[open]').count(), 0)
        const track = await p.locator('.preferences .music-choice').boundingBox()
        const next = await p.locator('.preferences [data-next-track]').boundingBox()
        assert(track && next && track.y + track.height <= next.y)
        assert(
          Math.abs(track.x - next.x) < 1 && Math.abs(track.width - next.width) < 1,
          'The stacked track picker must fill the row above Next Track',
        )
        await shot('narrow-mouse', p)
      } finally {
        await desktop.close()
      }
      console.log(
        'Landscape lock invocation, sync/async refusal, 3 locales, modal priority, WebSocket movement reset, spectator and narrow mouse passed',
      )
    },
    [852, 393],
    mobile,
    makeHost,
  )
}
