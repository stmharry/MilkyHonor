// Use a real mouse for the carousel. Both engines must leave full circles at
// either end after vertical wheel events, keyboard wrap and viewport changes.
import assert from 'node:assert/strict'
import { playTest } from './play-test.mjs'

const first = '[data-pick=frog]'
const last = '[data-pick=trickster]'
const rail = '.scrollcast'
function measure() {
  const rect = (el) => el.getBoundingClientRect()
  const get = (s) => rect(document.querySelector(s))
  const track = get('.scrollcast')
  const dots = [...document.querySelectorAll('.scrollcast button')]
  const shown = dots.filter((el) => {
    const r = rect(el)
    return r.left >= track.left && r.right <= track.right
  })
  const state = (el) => {
    const r = rect(el)
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return Math.abs(r.width - r.height) < 0.1 && r.width >= 44 && el.contains(hit)
  }
  const play = get('.playbook')
  const stage = document.querySelector('#spot')
  const r = rect(stage)
  const px = Math.min(r.width / 3.2, r.height / 2.7)
  const radius = px * 2.13 * Number(getComputedStyle(stage).getPropertyValue('--rim-scale') || 1)
  return {
    count: shown.length,
    first: shown.at(0)?.dataset.pick,
    last: shown.at(-1)?.dataset.pick,
    round: shown.every(state),
    copyGap: r.left - get('.hero-copy').right,
    rimGap: play.left - (r.left + r.width / 2 + radius),
    upperGap: get('.hero-copy').top - get('#menu .tools').bottom,
    lowerGap: track.top - get('.hero-copy').bottom,
    toolbarGap: get('.utility').left - get('.brand').right,
    railGap: play.left - get('.cast').right,
  }
}

await playTest(
  'desktop-controls',
  async ({ page, resize, tap, ready }) => {
    page.setDefaultTimeout(45000)
    const check = async (label) => {
      const report = await page.evaluate(measure)
      const w = page.viewportSize().width
      const message = label + ' ' + w + ' ' + JSON.stringify(report)
      assert.equal(report.count, w >= 1680 ? 9 : 7, message)
      assert.equal(report.round, true, message)
      for (const [key, value] of Object.entries(report)) {
        if (key.endsWith('Gap')) assert(value >= 0, message)
      }
      return report
    }
    await tap('[data-lang=en]')
    await tap('[data-mode=classic]')
    await tap(first)
    for (const [w, h] of [
      [1280, 800],
      [1440, 900],
      [1512, 982],
      [1920, 1080],
      [1280, 720],
      [1152, 680],
    ]) {
      await resize(w, h)
      await ready()
      assert.equal((await check('initial')).first, 'frog')
      await page.keyboard.press('ArrowLeft')
      await page.locator(last + '[aria-pressed=true]').waitFor()
      assert.equal((await check('wrap to last')).last, 'trickster')
      await page.keyboard.press('ArrowRight')
      await page.locator(first + '[aria-pressed=true]').waitFor()
      assert.equal((await check('return to first')).first, 'frog')
      console.log(w, h, 'keyboard wrap, target geometry and stage fit')
    }
    await page.locator(rail).hover()
    await page.mouse.wheel(0, 155)
    await page.waitForFunction(() => {
      const el = document.querySelector('.scrollcast')
      return el.scrollLeft > 0 && !el.style.scrollSnapType
    })
    await page.mouse.move(5, 5)
    // Wait for the compositor's snap after a trackpad-style fractional stop.
    await page.waitForFunction(() => {
      const el = document.querySelector('.scrollcast')
      const r = el.getBoundingClientRect()
      return [...el.children].some((b) => {
        const p = b.getBoundingClientRect()
        return Math.abs(p.left + p.right - r.left - r.right) < 2
      })
    })
    assert.notEqual((await check('wheel')).first, 'frog')
    for (const l of ['tw', 'cn', 'en']) {
      await tap('[data-lang=' + l + ']')
      for (const id of ['sigma', 'little', 'powder', 'rooster', 'veil']) {
        await tap('[data-pick=' + id + ']')
        await check(l + ' ' + id)
      }
    }
    console.log('Wheel stops and long names passed in all three languages')
  },
  [1280, 800],
  process.env.MOBILE_WEBKIT === '1',
  undefined,
  { mouse: true },
)
