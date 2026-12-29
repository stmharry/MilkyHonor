// Run against dist with node --import tsx scripts/hero-carousel.mjs.
// VIEWS=390x844,430x932,844x390,568x320,1200x720,1440x900 LANGS=tw,en,cn for the full matrix.
// MOBILE_WEBKIT=1 selects WebKit. SHOTS overrides test-results/hero-carousel.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tr } from '../src/i18n.ts'
import { heroes } from '../src/sim/heroes.ts'
import { HERO_IDS } from '../src/sim/types.ts'
import { accountHost } from './account-host.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Carousel checks require a local build')
const webkit = process.env.MOBILE_WEBKIT === '1'
const engine = webkit ? 'webkit' : 'chromium'
const views = (process.env.VIEWS || '390x844,844x390,1440x900').split(',')
const languages = (process.env.LANGS || 'tw').split(',')
const codes = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }
for (const lang of languages) assert(Object.hasOwn(codes, lang), 'Unknown language ' + lang)
const results = []
const tolerance = 0.1

function setup() {
  // Only the reel is captured. Skip subsequent software 3D draws without
  // pausing the page clock, pointer events, CSS transitions or snap animation.
  const devtools = (window.__THREE_DEVTOOLS__ = new EventTarget())
  devtools.addEventListener('observe', ({ detail }) => {
    if (detail.isWebGLRenderer) window.homeRenderer = detail
  })
  window.addEventListener(
    'pointerdown',
    (event) => {
      window.pressedStep =
        event.isTrusted && event.pointerType === 'mouse'
          ? Number(event.target.closest('button')?.dataset.step)
          : null
    },
    true,
  )
}

function measure(reel) {
  const row = reel.getBoundingClientRect()
  const style = getComputedStyle(reel)
  const count = Number(style.getPropertyValue('--count'))
  const pitch = row.width / count
  const offset = Number(style.getPropertyValue('--reel-offset'))
  const mid = row.left + row.width / 2
  const slots = [...reel.querySelectorAll('button[data-step]')].map((button) => {
    const medal = button.querySelector('.hero-medallion')
    const box = medal.getBoundingClientRect()
    const feedback = getComputedStyle(button)
    if (feedback.transform !== 'none' || feedback.filter !== 'none' || button.getAnimations().length)
      throw Error('Unexpected button feedback on slot ' + button.dataset.step)
    return {
      step: Number(button.dataset.step),
      hero: button.dataset.reelHero,
      x: box.left + box.width / 2 - mid,
      width: box.width,
      scale: new DOMMatrixReadOnly(getComputedStyle(medal).transform).a,
      visible: box.right > row.left && box.left < row.right && box.width > 0,
    }
  })
  const ring = getComputedStyle(reel, '::after')
  // The fixed ring is absolutely positioned with equal auto margins.
  if (ring.content === 'none' || ring.transform !== 'none' || !(parseFloat(ring.width) > 0))
    throw Error('Missing or transformed carousel ring')
  const margin = (value) => (value === 'auto' ? 0 : parseFloat(value))
  const ringX =
    (parseFloat(ring.left) + margin(ring.marginLeft) - parseFloat(ring.right) - margin(ring.marginRight)) / 2
  return {
    pitch,
    count,
    offset,
    slots,
    ringX,
    ringWidth: parseFloat(ring.width),
    mid,
    y: row.top + row.height / 2,
    clip: { x: row.left, y: row.top, width: row.width, height: row.height },
    active: [...reel.querySelectorAll('[aria-pressed=true]')].map((button) => Number(button.dataset.step)),
    hero: document.querySelector('#menu').dataset.hero,
    title: document.querySelector('.hero-copy h2').textContent,
    saved: JSON.parse(localStorage.getItem('milky-honor.preferences.1')).hero,
    pressed: window.pressedStep,
    scrubbing: reel.parentElement.classList.contains('is-scrubbing'),
  }
}

function layout() {
  const rect = (selector) => document.querySelector(selector).getBoundingClientRect().toJSON()
  return {
    viewport: [innerWidth, innerHeight, document.documentElement.lang],
    stage: rect('#spot'),
    reel: rect('.hero-reel'),
    battle: rect('.playbook .entry-battle'),
    ranked: rect('.playbook .entry-rank'),
  }
}

async function idle(page) {
  await page.waitForFunction(
    () => !document.querySelector('.hero-reel').getAnimations({ subtree: true }).length,
  )
}

async function checkPress(page, out, prefix, lang, step) {
  const name = prefix + '-step' + step
  const reel = page.locator('.hero-reel')
  await idle(page)
  const start = await reel.evaluate(measure)
  const { mid, pitch, y, clip } = start
  const x = Math.round(mid + step * pitch)
  const initial = HERO_IDS.indexOf(start.hero)
  assert(initial >= 0, name + ' unknown hero')
  const heroAt = (delta) => HERO_IDS[(initial + delta + HERO_IDS.length) % HERO_IDS.length]
  const max = { center: 0, gap: 0, pressed: 0, fraction: 0, ring: 0 }
  function check(frame, dx, rest = false) {
    const { slots, offset, count } = frame
    assert.equal(frame.scrubbing, !rest && dx !== 0, name + ' drag state')
    // Predict the wrap from the roster independently of the initial artwork.
    const shift = Math.round(-dx / pitch)
    assert.deepEqual(frame.active, [0], name + ' active slot')
    assert.equal(frame.hero, heroAt(shift), name + ' preview')
    assert.equal(frame.title, tr(lang, heroes[frame.hero].name), name + ' title')
    assert.equal(frame.saved, rest ? frame.hero : start.hero, name + ' saved selection')
    const visible = slots.filter((slot) => slot.visible)
    assert(visible.length >= count - 1 && count >= 5, name + ' missing portraits')
    // Include partially clipped buffer portraits even when aria-hidden.
    for (const [i, slot] of visible.entries()) {
      assert.equal(slot.hero, heroAt(shift + slot.step), name + ' slot ' + slot.step)
      const error = Math.abs(slot.x - (slot.step + offset) * pitch)
      max.center = Math.max(max.center, error)
      if (slot.step === step) max.pressed = Math.max(max.pressed, error)
      if (i) max.gap = Math.max(max.gap, Math.abs(slot.x - visible[i - 1].x - pitch))
    }
    assert(
      visible.some((slot) => slot.step === step),
      name + ' lost pressed slot',
    )
    const center = visible.find((slot) => slot.step === 0)
    // The CSS fraction wraps when the artwork is rebound to a new hero.
    // Predict it from integer mouse coordinates, never the pressed button width.
    const expected = rest ? 0 : dx + shift * pitch
    max.fraction = Math.max(max.fraction, Math.abs(offset * pitch - expected))
    assert(
      center?.scale > 1 && visible.every((slot) => slot === center || slot.width < center.width),
      name + ' missing active portrait emphasis',
    )
    if (rest) {
      max.ring = Math.max(
        max.ring,
        Math.abs(frame.ringX - center.x),
        Math.abs(center.x),
        Math.abs(frame.ringWidth - center.width),
      )
    }
  }

  check(start, 0, true)
  await page.mouse.move(x, y)
  await page.mouse.down()
  let dx = 0
  try {
    await page.waitForTimeout(230) // Outlast the shared 150 ms button transition.
    const held = await reel.evaluate(measure)
    assert.equal(held.pressed, step, name + ' mouse down')
    check(held, 0)
    const inward = step > 0 ? -1 : 1
    for (const direction of [inward, -inward]) {
      for (const distance of [0.4, 0.6, 1.4, 1.6]) {
        dx = direction * Math.round(distance * pitch)
        assert(x + dx > 0 && x + dx < page.viewportSize().width, name + ' outside viewport')
        await page.mouse.move(x + dx, y)
        check(await reel.evaluate(measure), dx)
        if (direction === inward && distance === 0.4)
          await page.screenshot({ path: join(out, name + '.png'), clip, scale: 'css', timeout: 60000 })
      }
    }
  } finally {
    await page.mouse.up()
  }
  await idle(page)
  check(await reel.evaluate(measure), dx, true)
  results.push({ name, pitch, max })
  writeFileSync(join(out, engine + '.json'), JSON.stringify(results) + '\n')
}

for (const view of views) {
  assert.match(view, /^[1-9]\d*x[1-9]\d*$/)
  const [width, height] = view.split('x').map(Number)
  await playTest(
    'hero-carousel',
    async ({ page, ready, out, tap }) => {
      await page.addInitScript(setup)
      for (const lang of languages) {
        const prefix = [engine, lang, view].join('-')
        await page.evaluate((lang) => {
          localStorage.setItem('milky-install-dismissed', '1')
          localStorage.setItem('milky-honor.preferences.1', JSON.stringify({ hero: 'frog', muted: true, lang }))
        }, lang)
        await page.reload()
        await ready()
        await page.locator('#menu[data-hero=frog] .hero-reel').waitFor()
        await page.evaluate(() => {
          if (window.homeRenderer) window.homeRenderer.render = () => {}
        })
        const { viewport, stage, reel, battle, ranked } = await page.evaluate(layout)
        assert.deepEqual(viewport, [width, height, codes[lang]], prefix)
        const center = (r) => r.left + r.width / 2
        assert(Math.abs(center(stage) - center(reel)) <= 1, prefix + ' stage alignment')
        if (height > width) {
          assert(battle.right <= ranked.left && Math.abs(battle.top - ranked.top) <= 1, prefix + ' dock row')
          assert(reel.bottom <= battle.top, prefix + ' dock overlaps portraits')
        } else {
          assert(
            battle.bottom <= ranked.top && Math.abs(center(battle) - center(ranked)) <= 1,
            prefix + ' dock column',
          )
          assert(
            stage.width > battle.width && Math.max(stage.right, reel.right) <= battle.left,
            prefix + ' stage and right dock',
          )
        }
        for (const [step, id] of [
          [-1, 'mai'],
          [1, 'frog'],
        ]) {
          await tap(`.hero-reel [data-step="${step}"]`)
          await page.locator(`#menu[data-hero="${id}"]`).waitFor()
          await idle(page)
          const frame = await page.locator('.hero-reel').evaluate(measure)
          assert.equal(frame.title, tr(lang, heroes[id].name), prefix + ' wrap title')
          assert.equal(frame.saved, id, prefix + ' saved wrap')
          assert.equal(frame.slots.find((slot) => slot.step === 0).hero, id, prefix + ' center')
        }
        const first = results.length
        for (const step of [0, -2, 2]) await checkPress(page, out, prefix, lang, step)
        const error = Math.max(...results.slice(first).flatMap(({ max }) => Object.values(max)))
        console.log(prefix, { stageWidth: stage.width, dockWidth: battle.width, maxErrorCssPx: error })
      }
    },
    [width, height],
    webkit,
    accountHost,
    { mouse: width >= 1152 && height >= 680, softwareCompositing: true },
  )
}

assert.deepEqual(
  results.filter(({ max }) => !Object.values(max).every((error) => error <= tolerance)),
  [],
  'Carousel errors exceed ' + tolerance + ' CSS px',
)
