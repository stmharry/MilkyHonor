// Run against dist with node --import tsx scripts/control-setup.mjs.
// Narrow a run with CONTROL_LANG=en CONTROL_SIZE=568x320. MOUSE=1 and MOBILE_WEBKIT=1 are independent.
import assert from 'node:assert/strict'
import { accountHost } from './account-host.mjs'
import { chooseField, fieldValue, options } from './fields.mjs'
import { openHub } from './match-hub.mjs'
import { openHomeSettings, setHomeLanguage, setPlayMode } from './menu-actions.mjs'
import { joyCon } from './pad-fixture.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Control setup requires the local guest fixture')
const webkit = process.env.MOBILE_WEBKIT === '1'
const mouse = process.env.MOUSE === '1'
const locales = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }
const langs = process.env.CONTROL_LANG ? [process.env.CONTROL_LANG] : Object.keys(locales)
const views = ['568x320', '852x393', '1024x768', '1280x800']
const sizes = process.env.CONTROL_SIZE
  ? [process.env.CONTROL_SIZE]
  : mouse ? views.slice(-1) : views.slice(0, 3)
for (const lang of langs) assert(Object.hasOwn(locales, lang), 'Unknown language ' + lang)
for (const size of sizes) assert(views.includes(size), 'Unknown viewport ' + size)
const viewport = (size) => size.split('x').map(Number)

const fields = {
  'target-priority': {
    values: ['lowestPct', 'lowestHp', 'nearest'], initial: 'lowestPct', home: 'lowestHp', paused: 'nearest',
  },
  'joystick-mode': { values: ['floating', 'fixed'], initial: 'floating', home: 'fixed', paused: 'floating' },
  'control-scale': {
    values: ['compact', 'standard', 'large'], initial: 'standard', home: 'large', paused: 'compact',
  },
  'aim-cancel-mode': { values: ['button', 'distance'], initial: 'button', home: 'distance', paused: 'button' },
}
const selector = (key) => `#prefs-controls button.game-picker[role=combobox][data-${key}]`

// Keep the first real paint per view and all warm-up draws. Repeated software
// WebGL frames behind the dialog can starve the gamepad and browser input.
function limitDraws() {
  const inspector = (window.__THREE_DEVTOOLS__ = new EventTarget())
  inspector.addEventListener('observe', ({ detail: renderer }) => {
    if (!renderer.isWebGLRenderer) return
    const draw = renderer.render.bind(renderer)
    let previous
    renderer.render = (...args) => {
      if (renderer.getRenderTarget()) return draw(...args)
      const canvas = renderer.domElement
      const view = document.body.dataset.page
      const live = (view === 'home' || view === 'battle') && document.querySelector('#loading').hidden
      const size = live && [view, canvas.width, canvas.height].join()
      if (size && size === previous) return
      previous = size
      return draw(...args)
    }
  })
}

function layout(panel, size) {
  const issues = []
  const pane = panel.querySelector('#prefs-controls')
  const area = pane.getBoundingClientRect()
  if (innerWidth + 'x' + innerHeight !== size) issues.push('Wrong viewport')
  for (const el of [panel, pane, ...pane.querySelectorAll('.pref-card, label, .game-picker, .field-value')]) {
    if (el.scrollWidth > el.clientWidth + 1)
      issues.push(['Overflow', el.outerHTML.slice(0, 90), el.scrollWidth, el.clientWidth])
  }
  for (const el of pane.querySelectorAll('.game-picker')) {
    el.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    const r = el.getBoundingClientRect()
    if (
      Math.min(r.width, r.height) < 43.9 ||
      r.left < Math.max(0, area.left) - 1 ||
      r.right > Math.min(innerWidth, area.right) + 1 ||
      r.top < Math.max(0, area.top) - 1 ||
      r.bottom > Math.min(innerHeight, area.bottom) + 1 ||
      !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    )
      issues.push(['Small, clipped or covered', el.getAttribute('aria-label'), r.toJSON()])
  }
  return issues
}

await playTest(
  'control-setup',
  async ({ page, tap, ready, resize, shot }) => {
    await page.addInitScript(limitDraws)
    // Exercise the app's real page transitions without requiring the host
    // browser to grant power-management privileges.
    await page.addInitScript(() => {
      const calls = (window.screenLockEvents = [])
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: {
          async request(kind) {
            calls.push(kind)
            return {
              released: false,
              async release() { this.released = true; calls.push('release') },
            }
          },
        },
      })
    })
    const screenLocks = () => page.evaluate(() => window.screenLockEvents)
    const panel = page.locator('dialog.preferences[open]')
    const field = (key) => panel.locator(selector(key))
    const menu = '.mh-duel [data-menu]'
    const clock = page.locator('.mh-score time')
    const reload = async () => {
      await page.reload()
      await ready()
      await page.locator('body[data-page=home] #menu [data-act=settings]').waitFor()
    }
    const close = async () => {
      await tap('.preferences footer [data-dismiss]')
      await panel.waitFor({ state: 'detached' })
    }
    const pause = async () => {
      await tap(menu)
      await tap('.preferences [data-settings-tab=controls]')
      await panel.locator('#prefs-controls').waitFor()
      assert.equal(await panel.locator('[data-settings-tab=account]').count(), 0)
    }
    const live = (key, value) =>
      page.locator(`#match[data-${key}="${value}"]`).waitFor({ state: 'attached' })
    const check = async (lang, stage) => {
      assert.equal(await page.locator('html').getAttribute('lang'), locales[lang])
      assert(await panel.locator('[data-settings-tab=controls][aria-selected=true]').isVisible())
      for (const [key, spec] of Object.entries(fields)) {
        const trigger = field(key)
        const choices = await options(trigger)
        assert.deepEqual(choices.map((c) => c.value), spec.values, key)
        const labels = choices.map((c) => c.label.trim())
        assert(labels.every(Boolean) && new Set(labels).size === choices.length, key)
        const script = lang === 'en' ? /[a-z]/i : /\p{Script=Han}/u
        assert.match(await trigger.getAttribute('aria-label'), script, key)
        assert.match(labels.join(' '), script, key)
        assert.equal(await fieldValue(trigger), spec[stage], key)
        const label = choices.find((c) => c.value === spec[stage]).label
        assert.equal(await trigger.locator('.field-value').textContent(), label, key)
      }
    }
    const capture = async (lang, stage) => {
      for (const size of sizes) {
        await resize(...viewport(size))
        const name = [webkit ? 'webkit' : 'chromium', mouse ? 'mouse' : 'touch', lang, size, stage].join('-')
        const anchor = field(stage === 'home' ? 'target-priority' : 'aim-cancel-mode')
        await anchor.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
        await shot(name)
        assert.deepEqual(await panel.evaluate(layout, size), [], name)
      }
      await resize(...viewport(sizes[0]))
    }

    for (const lang of langs) {
      // playTest owns a fresh browser context. Seed only once per language,
      // never on the reloads that verify the player's saved selections.
      await page.evaluate(() => {
        localStorage.setItem('milky-honor.preferences.1', JSON.stringify({ quality: 'battery', muted: true }))
      })
      await reload()
      await setHomeLanguage(page, lang)
      const pad = await joyCon(page)
      await openHomeSettings(page, 'controls')
      await check(lang, 'initial')
      await pad.move(selector('target-priority'))
      await pad.press(15) // D-pad right
      assert.equal(await fieldValue(field('target-priority')), fields['target-priority'].home)
      await chooseField(field('joystick-mode'), fields['joystick-mode'].home)
      await field('control-scale').press('ArrowRight')
      await chooseField(field('aim-cancel-mode'), fields['aim-cancel-mode'].home)
      await check(lang, 'home')
      await close()
      await reload()
      await openHomeSettings(page, 'controls')
      await check(lang, 'home')
      await capture(lang, 'home')
      await close()
      assert.deepEqual(await screenLocks(), [])

      await openHub(page, 'duel')
      await setPlayMode(page, 'solo')
      await tap('.launch[data-act=play]')
      await page.locator(menu).waitFor({ timeout: 60000 })
      await ready()
      for (const [key, spec] of Object.entries(fields)) await live(key, spec.home)
      await pause()
      const paused = await clock.textContent()
      await check(lang, 'home')
      for (const [key, spec] of Object.entries(fields)) {
        await chooseField(field(key), spec.paused)
        await live(key, spec.paused)
      }
      await capture(lang, 'paused')
      assert.equal(await clock.textContent(), paused)
      assert.deepEqual(await screenLocks(), ['screen'])
      await close()
      await page.waitForFunction((t) => document.querySelector('.mh-score time')?.textContent !== t, paused)
      await pause()
      await check(lang, 'paused')
      for (const [key, spec] of Object.entries(fields)) await live(key, spec.paused)
      await tap('.preferences [data-abandon]')
      await tap('[data-leave]')
      await page.locator('body[data-page=home] #menu [data-act=settings]').waitFor()
      assert.deepEqual(await screenLocks(), ['screen', 'release'])
      await reload()
      await openHomeSettings(page, 'controls')
      await check(lang, 'paused')
      await close()
    }
  },
  viewport(sizes[0]),
  webkit,
  accountHost,
  { mouse, softwareCompositing: true },
)
