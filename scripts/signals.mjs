import assert from 'node:assert/strict'
import { setHomeLanguage } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'
import { signalWords } from '../src/sim/signals.ts'

const mobile = process.env.MOBILE_WEBKIT === '1'
const locale = process.env.LOCALE || 'tw'
const language = ['tw', 'en', 'cn'].indexOf(locale)
assert.ok(language >= 0)
const word = (key) => signalWords[key][language]
const toggle = '[data-signals-toggle]'
const ping = (id) => '[data-signal=' + id + ']'
const message = (id) => '[data-team-signal=' + id + ']'

function center(box, id = 2) {
  return { x: box.x + box.width * 0.5, y: box.y + box.height * 0.5, id }
}
async function controls(page) {
  const issues = await page.evaluate(() => {
    const root = document.querySelector('.mh-locks')
    const ghosts = []
    while (root.childElementCount < 5) {
      const btn = document.createElement('button')
      ghosts.push(btn)
      root.append(btn)
    }
    const errors = []
    const overlap = (a, b) =>
      Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 &&
      Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1
    const rect = (el) => el.getBoundingClientRect()
    const all = Array.from(document.querySelectorAll('.mh-signals button')).filter((el) => rect(el).width)
    for (const button of all) {
      const id = button.dataset.signal ?? button.getAttribute('aria-label') ?? button.textContent
      const box = rect(button)
      if (
        box.left < -0.5 ||
        box.top < -0.5 ||
        box.right > innerWidth + 0.5 ||
        box.bottom > innerHeight + 0.5 ||
        box.height < 31
      )
        errors.push([id, 'bounds', box.toJSON()])
      if (button.scrollWidth > button.clientWidth + 1 || button.scrollHeight > button.clientHeight + 1)
        errors.push([
          id,
          'text',
          button.scrollWidth,
          button.clientWidth,
          button.scrollHeight,
          button.clientHeight,
        ])
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      if (!button.contains(hit)) errors.push([id, 'blocked', hit?.className])
      const neighbors = [
        ...document.querySelectorAll(
          '.mc-btn,.mh-tools button,.mh-locks button,.mh-score,.mh-map,.mh-quick button,.mh-wallet',
        ),
        ...all,
      ]
      for (const other of neighbors) {
        if (other !== button && overlap(box, rect(other)))
          errors.push([id, other.className || other.textContent || 'lock'])
      }
    }
    const score = rect(document.querySelector('.mh-score'))
    for (const near of document.querySelectorAll(
      '.mh-map,.mh-tools button,.mh-timers span,.mh-statuses span',
    )) {
      if (overlap(score, rect(near))) errors.push(['score', near.className || near.textContent])
    }
    for (const el of ghosts) el.remove()
    return errors
  })
  if (issues.length) console.log('Layout issue', page.viewportSize(), issues)
  assert.deepEqual(issues, [])
}
await playTest(
  mobile ? 'signals-webkit' : 'signals',
  async ({ page, context, tap, shot, resizeForPlay: resize }) => {
    if (language) await setHomeLanguage(page, locale)
    await tap('[data-act=battlefields]')
    await tap('[data-mode=classic]')
    await tap('.launch[data-act=play]')
    await page.locator('.mh-classic').waitFor()
    await page.locator('#loading').waitFor({ state: 'hidden' })
    await page.evaluate((words) => {
      const original = CanvasRenderingContext2D.prototype.fillText
      window.spoken = []
      CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
        if (this.canvas.id === 'field-ink' && words.includes(text)) window.spoken.push(text)
        return original.call(this, text, ...args)
      }
      window.calls = []
      new MutationObserver(() => {
        const entry = document.querySelector('[data-team-signal]')
        if (entry) window.calls.push(entry.dataset.teamSignal)
      }).observe(document.querySelector('.mh-feed'), { childList: true })
    }, ['nice', 'gather', 'retreat', 'missing', 'wait'].map(word))
    const sent = async (id) => page.waitForFunction((id) => window.calls.includes(id), id)
    const seen = async (copy) => page.waitForFunction((text) => window.spoken.includes(text), copy)
    await shot('ready')
    await tap(toggle)
    await page.locator(ping('gather')).waitFor()
    await shot('pings')
    await controls(page)
    await tap('[data-emotes]')
    await page.locator(ping('nice')).waitFor()
    await shot('wheel')
    await controls(page)
    // Wait for the team to fan out. A full fountain can intentionally
    // suppress the speech bubble when all three placements cover a bar.
    await page.waitForFunction(() => {
      const [m, s] = document.querySelector('.mh-score time').textContent.split(':').map(Number)
      return m * 60 + s >= 15
    }, undefined, { timeout: 60000 })
    await tap(ping('nice'))
    await sent('nice')
    await seen(word('nice'))
    await shot('emote')
    await tap(toggle)
    await tap(ping('gather'))
    await sent('gather')
    await seen(word('gather'))
    await shot('gather')
    const map = await page.locator('.mh-map canvas').boundingBox()
    await page.mouse.move(map.x + 12, map.y + 12)
    await page.mouse.down()
    await page.mouse.move(map.x + map.width / 2, map.y + map.height / 2, { steps: 3 })
    await page.mouse.up()
    assert.equal(await page.evaluate(() => window.calls.includes('beacon')), false)
    await page.locator('.mh-map canvas').tap()
    await sent('beacon')
    await shot('beacon')
    if (!mobile) {
      // Drag from the collapsed tab onto a call while holding the stick with another finger.
      const cdp = await context.newCDPSession(page)
      const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
      const one = { x: 98, y: 310, id: 1 }
      const moving = { ...one, x: 152 }
      const second = await page.locator(toggle).boundingBox()
      await touch('touchStart', [one])
      await touch('touchMove', [moving])
      await page.locator('.mc-stick.mc-drag').waitFor()
      await touch('touchStart', [moving, center(second)])
      await page.locator(ping('retreat')).waitFor()
      const choice = center(await page.locator(ping('retreat')).boundingBox())
      await touch('touchMove', [moving, choice])
      await touch('touchEnd', [choice])
      await sent('retreat')
      await seen(word('retreat'))
      assert.equal(await page.locator('.mc-stick.mc-drag').count(), 1)
      await shot('retreat-moving')
      await touch('touchEnd', [])
      await page.locator('.mc-stick.mc-drag').waitFor({ state: 'hidden' })
      await page.keyboard.press('p')
      await page.locator(ping('gather')).waitFor()
      assert.equal(await page.evaluate(() => document.activeElement?.dataset.signal), 'gather')
      await page.keyboard.press('ArrowRight')
      assert.equal(await page.evaluate(() => document.activeElement?.dataset.signal), 'retreat')
      await page.keyboard.press('Escape')
      await page.locator(ping('gather')).waitFor({ state: 'hidden' })
      assert.equal(await page.locator('dialog[open]').count(), 0)
      await touch('touchStart', [center(second, 1)])
      await touch('touchCancel', [])
      await page.locator(ping('gather')).waitFor({ state: 'hidden' })
    }
    console.log('Callouts, world labels, map tap versus drag and input checks passed')
    for (const [w, h] of [
      [480, 270],
      [568, 320],
      [667, 375],
      [932, 430],
      [1024, 768],
      [1440, 810],
      [320, 568],
      [390, 844],
      [844, 390],
    ]) {
      await resize(w, h)
      // resizeForPlay exercises the rotation guard, then returns to landscape.
      await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [Math.max(w, h), Math.min(w, h)])
      await page.locator(toggle + '[aria-expanded=false]').waitFor()
      await tap(toggle)
      await page.locator(ping('tyrant')).waitFor()
      if ([480, 568, 320, 390, 1440].includes(w)) await shot('quick-' + w)
      await controls(page)
      await tap('[data-emotes]')
      await page.locator(ping('ult')).waitFor()
      if ([480, 568, 320, 390, 1440].includes(w)) await shot('wheel-' + w)
      await controls(page)
      await tap(toggle)
    }
    await tap('[data-menu]')
    await tap('[data-abandon]')
    await tap('[data-leave]')
    await tap('[data-act=battlefields]')
    await tap('[data-mode=duel]')
    await tap('.launch[data-act=play]')
    await page.locator('.mh-duel').waitFor()
    await page.locator('#loading').waitFor({ state: 'hidden' })
    await tap(toggle)
    await page.locator(ping('missing')).waitFor()
    assert.equal(await page.locator('[data-signal=tyrant],[data-signal=overlord]').count(), 0)
    await shot('duel')
    await tap(ping('missing'))
    await page.locator(message('missing')).waitFor()
  },
  [844, 390],
  mobile,
)
