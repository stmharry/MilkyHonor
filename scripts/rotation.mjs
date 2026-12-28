import assert from 'node:assert/strict'
import { openingGate } from '../src/sim/rules.ts'
import { chooseField } from './fields.mjs'
import { setHomeLanguage, setPlayMode } from './menu-actions.mjs'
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
const exit = '.rotate-plate [data-rotate-exit].ui-action'
const backText = { tw: /回.*(大廳|首頁)/, en: /back to home/i, cn: /回.*(大厅|首页)/ }
const cancelText = { tw: /取消.*(搜尋|配對)/, en: /cancel search/i, cn: /取消.*(搜索|匹配)/ }

export async function rotateCheck(page, lang) {
  const overlay = page.locator('.rotate-view[open]')
  await overlay.waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert.deepEqual(await overlay.locator('h1,p').allTextContents(), copy[lang])
  const action = overlay.locator(exit)
  if (await page.locator('body[data-page=battle]').count()) {
    assert(await overlay.locator('[data-rotate-exit]').isHidden(), 'No exit during a live match')
  } else {
    const queued = await page.locator('body[data-queuing]').count()
    assert(await action.isVisible())
    assert(await action.isEnabled())
    assert.match(await action.innerText(), queued ? cancelText[lang] : backText[lang])
  }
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
    for (const child of el.querySelectorAll('h1,p,svg,[data-rotate-exit]')) {
      const r = child.getBoundingClientRect()
      if (!r.width && !r.height && child.closest('[data-rotate-exit]')) continue
      if (child.matches('[data-rotate-exit]')) {
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        if (r.width < 44 || r.height < 44 || !child.contains(hit)) problems.push(['exit', r.toJSON()])
      }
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
      const home = '#menu [data-act=battlefields]'
      const requests = () => page.evaluate(() => window.requested)
      const unguarded = async (p = page) => {
        assert.equal(await p.locator('.rotate-view[open], [data-rotate]').count(), 0)
      }
      const landscape = async (w = 852, h = 393) => {
        await resize(w, h)
        await guard.waitFor({ state: 'detached' })
        await unguarded()
      }
      const protectedEntry = async (trigger, target, lang) => {
        await unguarded()
        const before = (await requests()).length
        await tap(trigger)
        await page.locator(target).waitFor()
        // No intervening resize. The page transition itself must raise the guard.
        await rotateCheck(page, lang)
        const attempts = (await requests()).slice(before)
        assert(attempts.length && attempts.every((mode) => mode === 'landscape'), trigger)
      }
      const returnHome = async (trigger) => {
        const before = await page.evaluate(() => window.unlocks)
        if (trigger === 'Escape') await page.keyboard.press('Escape')
        else await tap(trigger)
        await page.locator(home).waitFor()
        await guard.waitFor({ state: 'detached' })
        await unguarded()
        assert((await page.evaluate(() => window.unlocks)) > before, 'Home releases the landscape lock')
      }
      await page.addInitScript(() => {
        window.requested = []
        window.unlocks = 0
        Object.defineProperty(navigator, 'standalone', { value: true, configurable: true })
        Object.defineProperty(screen, 'orientation', {
          configurable: true,
          value: {
            lock(mode) {
              window.requested.push(mode)
              if (window.requested.length % 3 === 1) return Promise.resolve()
              if (window.requested.length % 3 === 2) throw new DOMException('Not allowed', 'SecurityError')
              return Promise.reject(new DOMException('Not supported', 'NotSupportedError'))
            },
            unlock() {
              window.unlocks++
            },
          },
        })
        window.AudioContext = class extends window.AudioContext {
          constructor(...args) {
            super(...args)
            window.audio = this
          }
        }
      })
      await page.goto(site)
      await ready()
      await page.locator(home).waitFor()
      await unguarded()
      assert.deepEqual(await requests(), [], 'Installed Home starts upright without a lock request')
      await tap('[data-act=settings]')
      await page.locator('.preferences[open]').waitFor()
      await unguarded()
      await tap('.preferences header [data-dismiss]')
      assert.deepEqual(await requests(), [])
      for (const lang of ['tw', 'en', 'cn']) {
        await landscape()
        await setHomeLanguage(page, lang)
        for (const [w, h] of [
          [393, 852],
          [320, 568],
        ]) {
          await resize(w, h)
          const before = await requests()
          await tap(home)
          await page.locator('.battlefields').waitFor()
          await unguarded()
          await chooseField(page.locator('.hub-options [name=spell]'), w === 393 ? 'heal' : 'flash')
          await shot('battlefields-' + lang + '-' + w)
          await landscape(h, w)
          await page.locator('.battlefields').waitFor()
          await resize(w, h)
          await unguarded()
          await tap('.hub-head [data-act=home]')
          assert.deepEqual(await requests(), before, 'Battlefield setup must not lock orientation')
          await protectedEntry('[data-act=rooms]', '.ml-back', lang)
          await shot(lang + '-' + w)
          const back = await page.locator('.ml-back').boundingBox()
          await page.touchscreen.tap(back.x + back.width / 2, back.y + back.height / 2)
          assert(await guard.isVisible())
          assert(await page.locator('.ml-back').isVisible())
          await returnHome(w === 393 ? exit : 'Escape')
        }
      }
      await resize(393, 852)
      await protectedEntry('[data-act=rooms]', '.ml-back', 'cn')
      await landscape()
      await returnHome('.ml-back')
      await resize(393, 852)
      const beforeRanked = await requests()
      await tap('[data-act=draft]')
      await page.locator('[data-queue-practice]').waitFor()
      await unguarded()
      assert.deepEqual(await requests(), beforeRanked, 'The Ranked Hub supports portrait')
      await protectedEntry('[data-queue-practice]', '.bp[data-phase=ban]', 'cn')
      await returnHome(exit)
      await tap('[data-act=draft]')
      await protectedEntry('[data-queue-practice]', '.bp[data-phase=ban]', 'cn')
      await landscape()
      await returnHome('.bp [data-exit]')

      await resize(393, 852)
      await tap(home)
      await tap('[data-mode=aram]')
      await page.locator('[data-play-mode=online][aria-pressed=true]').waitFor()
      await protectedEntry('[data-act=queue-aram]', 'body[data-queuing] [data-queue-pill]', 'cn')
      const beforeCancel = await page.evaluate(() => window.unlocks)
      await tap(exit)
      await guard.waitFor({ state: 'detached' })
      assert.equal(await page.locator('body[data-queuing], [data-queue-pill]').count(), 0)
      await unguarded()
      assert((await page.evaluate(() => window.unlocks)) > beforeCancel, 'Cancelling releases the lock')
      if (await page.locator(home).isVisible()) await tap(home)
      await page.locator('[data-mode=aram][aria-pressed=true]').waitFor()
      await setPlayMode(page, 'solo')
      await protectedEntry('[data-act=play]', '[data-aram-hero]', 'cn')
      await returnHome(exit)

      const beforeBattle = await requests()
      await tap(home)
      await tap('[data-mode=duel]')
      await setPlayMode(page, 'custom')
      assert.deepEqual(await requests(), beforeBattle)
      const seat = watchSeat(page)
      await protectedEntry('[data-act=create]', '.ml-code b', 'cn')
      await landscape()
      await tap('.ml-battlefield [name=battlefield]')
      await page.locator('.field-popup[open]').waitFor()
      await resize(393, 852)
      await rotateCheck(page, 'cn')
      assert.equal(await page.locator('.field-popup[open]').count(), 0)
      await landscape()
      // Rendering a rotated software frame can take several game seconds.
      // Park the rival at spawn so an unrelated takedown cannot consume
      // the first movement key. Keep the actual clock, gate and orders.
      const beforeLaunch = (await requests()).length
      tick.next = (g) => {
        for (const unit of g.world.roster) if (unit.bot) g.setBot(unit.id, false)
      }
      await tap(button)
      await page.locator('.mh-root').waitFor()
      await ready()
      await until(() => seat.frame?.time > openingGate('duel'), 'gate open', 45)
      assert.equal(await page.locator('body').getAttribute('data-page'), 'battle')
      assert((await requests()).length > beforeLaunch, 'Entering battle requests landscape')
      const game = games.at(-1).g
      const self = game.world.roster.find((u) => u.id === seat.id)
      const count = seat.sockets
      const stick = () => game.orders.order(self).stick
      assert((await requests()).every((mode) => mode === 'landscape'))
      await page.waitForFunction(() => window.audio?.state === 'running')
      await page.evaluate(() => {
        window.keptScene = document.getElementById('scene')
        window.keptGL = window.keptScene.getContext('webgl2')
        window.keptAudio = window.audio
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
      await page.keyboard.press('Escape')
      assert(await guard.isVisible(), 'Escape cannot leave a live match')
      await until(() => !stick(), 'rotation sends neutral')
      const audioTime = await page.evaluate(() => window.keptAudio.currentTime)
      const t = seat.frame.tick
      await shot('mid-match')
      await until(() => seat.frame.tick > t + 8, 'client still receiving frames while upright')
      assert(
        await page.evaluate((start) => window.keptAudio.currentTime > start, audioTime),
        'Audio clock must advance while upright',
      )
      assert.equal(stick(), undefined)
      await landscape()
      await page.evaluate(() => hold('pointerup', 112))
      assert.equal(await page.locator('.mc-stick.mc-drag').count(), 0)
      assert(
        await page.evaluate(() => window.audio === window.keptAudio && window.audio.state === 'running'),
        'Rotation must preserve the running AudioContext',
      )
      assert(
        await page.evaluate(
          () =>
            window.keptScene === document.getElementById('scene') &&
            window.keptGL === window.keptScene.getContext('webgl2') &&
            !window.keptGL.isContextLost(),
        ),
        'Rotation must preserve the canvas and WebGL context',
      )
      assert(self.hp > 0 && self.score.deaths === 0, 'rotation test must keep the local player alive')
      await page.keyboard.down('d')
      await until(() => !!stick(), 'moving again after turn')
      await page.keyboard.up('d')
      await until(() => !stick(), 'new input releases')
      assert.equal(seat.sockets, count)
      assert.deepEqual(seat.issues, [])
      await shot('restored')
      await page.goto(site + '?spectate=1&voice=0')
      await ready()
      await resize(320, 568)
      await page.locator('[data-cast-code],[data-bc-hud]').first().waitFor()
      await unguarded()
      assert.deepEqual(await requests(), [])
      await shot('spectator')
      const desktop = await b.newContext({ viewport: { width: 393, height: 852 }, hasTouch: false })
      try {
        const p = await desktop.newPage()
        watch(p)
        await p.goto(site)
        await ready(p)
        await p.locator('[data-act=settings]').click()
        await unguarded(p)
        const track = await p.locator('.preferences .music-choice').boundingBox()
        const next = await p.locator('.preferences [data-next-track]').boundingBox()
        assert(track && next && track.y + track.height <= next.y)
        assert(
          Math.abs(track.x - next.x) < 1 && Math.abs(track.width - next.width) < 1,
          'The stacked track picker must fill the row above Next Track',
        )
        await shot('narrow-mouse', p)
        await p.locator('.preferences header [data-dismiss]').click()
        await p.locator(home).click()
        await p.locator('.battlefields').waitFor()
        await unguarded(p)
      } finally {
        await desktop.close()
      }
      console.log(
        'Portrait Home and Battlefields, lock and release, sync/async refusal, 3 locales, queue, lobby, drafts, live match, spectator and narrow mouse passed',
      )
    },
    [393, 852],
    mobile,
    makeHost,
  )
}
