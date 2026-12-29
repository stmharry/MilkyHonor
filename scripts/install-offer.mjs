import assert from 'node:assert/strict'
import { closeHub, homeEntry } from './match-hub.mjs'
import { setHomeLanguage } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE, 'Install events are for the loopback fixture only')
const ios = process.env.MOBILE_WEBKIT === '1'
const dismissed = 'milky-install-dismissed'
const banner = '[data-install-banner]'
const action = banner + ' [data-install-action]'
const dismiss = banner + ' [data-install-dismiss]'
const settings = '#prefs-display [data-install-settings]'
const guide = 'dialog[data-install-guide]:modal'
const close = guide + ' [data-install-close]'

// Keep userChoice pending until the application actually calls prompt().
async function offer(page, outcome) {
  const state = await page.evaluateHandle((outcome) => {
    const state = { calls: 0 }
    const { promise, resolve } = Promise.withResolvers()
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      platforms: ['web'],
      userChoice: promise,
      prompt() {
        state.calls++
        resolve({ platform: 'web', outcome })
        return promise
      },
    })
    state.cancelled = !window.dispatchEvent(event)
    return state
  }, outcome)
  const check = async (calls) => assert.deepEqual(await state.jsonValue(), { calls, cancelled: true })
  await check(0)
  return check
}

async function box(page, selector) {
  const el = page.locator(selector)
  await el.waitFor()
  const { rect, overflow } = await el.evaluate((node) => ({
    rect: node.getBoundingClientRect().toJSON(),
    overflow: Math.max(node.scrollWidth - node.clientWidth, node.scrollHeight - node.clientHeight),
  }))
  const { width, height } = page.viewportSize()
  assert(rect.width >= 44 && rect.height >= 44, selector + ' too small ' + JSON.stringify(rect))
  assert(rect.left >= 0 && rect.top >= 0 && rect.right <= width && rect.bottom <= height, selector + ' off screen')
  assert(overflow <= 1, selector + ' overflow by ' + overflow)
  return rect
}

async function layout({ page, shot }, label = '', { side = 0, top = 0, bottom = 0 } = {}) {
  await page.evaluate((insets) => {
    for (const [edge, value] of Object.entries(insets))
      document.documentElement.style.setProperty('--safe-' + edge, value + 'px')
  }, { left: side, right: side, top, bottom })
  await page.locator(banner).waitFor()
  await page.waitForFunction(() => !document.querySelector('button:active'))
  await shot((ios ? 'ios-' : 'chromium-') + page.viewportSize().width + label)
  assert.equal(await page.locator('body[data-rotate], .rotate-view[open]').count(), 0)
  assert(
    await page.evaluate(() => {
      const root = document.documentElement
      return root.scrollWidth <= innerWidth + 1 && root.scrollHeight <= innerHeight + 1
    }),
    'Home overflows viewport',
  )
  const b = await box(page, banner)
  const { width, height } = page.viewportSize()
  assert(
    b.left >= side && b.right <= width - side && b.top >= top && b.bottom <= height - bottom,
    'Offer outside safe area',
  )
  await box(page, action)
  await box(page, dismiss)
  if (width <= height) {
    // The portrait header may wrap across rows. Inspect its visible controls
    // individually, including both buttons on the offer.
    const conflicts = await page.locator(banner).evaluate((offer) => {
      const issues = []
      for (const el of offer.querySelectorAll('button')) {
        const r = el.getBoundingClientRect()
        if (!el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
          issues.push('Covered ' + el.dataset.act)
      }
      const b = offer.getBoundingClientRect()
      const neighbors =
        '#spot, #menu :is(.home-head > .brand, .tools button, .utility button, .hero-carousel[data-hero-scrub], .hero-copy)'
      for (const el of document.querySelectorAll(neighbors)) {
        const r = el.getBoundingClientRect()
        if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue
        if (r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top)
          issues.push('Overlaps ' + (el.dataset.act || el.className || el.innerText))
      }
      return issues
    })
    assert.deepEqual(conflicts, [])
    return
  }
  assert(b.bottom < 0.24 * height, 'Offer obstructs hero stage')
  for (const name of ['.home-head > .brand', '.tools', '.utility']) {
    const h = await page.locator('#menu ' + name).boundingBox()
    assert(h, 'Missing ' + name)
    const gap = Math.max(h.x - b.right, b.left - h.x - h.width, h.y - b.bottom, b.top - h.y - h.height)
    assert(gap >= (name === '.utility' ? 0 : 14), name + ' clearance ' + gap)
  }
}

async function displaySettings({ page, tap }) {
  await tap('[data-act=settings]')
  await tap('[data-settings-tab=display]')
  await page.locator('#prefs-display').waitFor()
  await page.locator(banner).waitFor({ state: 'hidden' })
}

async function instructions({ page, tap, shot }, source, name) {
  await tap(source)
  await page.locator(guide).waitFor()
  await page.locator(banner).waitFor({ state: 'hidden' })
  assert.equal(await page.locator('.rotate-view[open]').count(), 0)
  assert.equal(await page.locator(guide + ' li:visible').count(), 2)
  await shot(name)
  await box(page, guide)
  await box(page, close)
  await tap(close)
  await page.locator('[data-install-guide]').waitFor({ state: 'hidden' })
}

await playTest(
  'install-offer',
  async (ui) => {
    const { page, tap, resize, ready, shot } = ui
    const hidden = () => page.locator(banner).waitFor({ state: 'hidden' })
    const reload = async () => {
      await page.reload({ timeout: 60000 })
      await ready()
      await page.locator(homeEntry).waitFor()
    }
    const first = ios ? null : await offer(page, 'dismissed')
    await layout(ui)
    await layout(ui, '-insets', { side: 50 })
    await resize(393, 852)
    await layout(ui, '-insets', { top: 59, bottom: 34 })
    if (ios) await instructions(ui, action, 'ios-guide-portrait')
    else await first(0)
    await layout(ui)
    await resize(568, 320)
    await setHomeLanguage(page, 'cn')
    await page.locator('html[lang=zh-Hans]').waitFor()
    await layout(ui)
    assert.match(await page.locator(action).innerText(), ios ? /怎么装/ : /安装/)
    await resize(852, 393)
    await tap(homeEntry)
    await page.locator('.battlefields').waitFor()
    await hidden()
    await closeHub(page)
    await resize(844, 390)
    await setHomeLanguage(page, 'en')
    await layout(ui)
    await displaySettings(ui)
    await tap('.preferences header [data-dismiss]')
    await page.locator(banner).waitFor()

    if (ios) {
      await instructions(ui, action, 'ios-guide')
      await tap(dismiss)
      await hidden()
      await reload()
    } else {
      await first(0)
      await tap(action)
      await hidden()
      await displaySettings(ui)
      assert(await page.locator(settings + ':enabled').isHidden(), 'Dismissed prompt is still available')
      await first(1)
      // Start a fresh eligibility cycle independent of the native dismissal.
      await page.evaluate((key) => localStorage.removeItem(key), dismissed)
      await reload()
      const unused = await offer(page, 'accepted')
      await resize(393, 852)
      await tap(dismiss)
      await hidden()
      await unused(0)
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), dismissed), '1')
      await reload()
    }

    const again = ios ? null : await offer(page, 'accepted')
    await hidden()
    await displaySettings(ui)
    await page.locator(settings).scrollIntoViewIfNeeded()
    await shot(ios ? 'ios-settings' : 'chromium-settings')
    await box(page, settings)
    if (ios) {
      await instructions(ui, settings, 'ios-settings-guide')
      await page.addInitScript((key) => {
        localStorage.removeItem(key)
        Object.defineProperty(navigator, 'standalone', { value: true })
      }, dismissed)
      await resize(393, 852)
      await reload()
      assert.equal(await page.locator('.rotate-view[open]').count(), 0)
      await hidden()
      await displaySettings(ui)
      assert(await page.locator(settings).isHidden())
    } else {
      await again(0)
      await tap(settings)
      if (await page.locator('.preferences[open]').isVisible()) await tap('.preferences header [data-dismiss]')
      await hidden()
      await displaySettings(ui)
      assert(await page.locator(settings).isHidden(), 'Accepted prompt is still available')
      await again(1)
    }
  },
  [852, 393],
  ios,
)

if (!ios)
  await playTest(
    'install-offer',
    async (ui) => {
      const { page, shot } = ui
      await page.locator(homeEntry).waitFor()
      assert(await page.locator(banner).isHidden())
      await shot('desktop-unsupported')
      const unused = await offer(page, 'accepted')
      await layout(ui)
      await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')))
      await page.locator(banner).waitFor({ state: 'hidden' })
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), dismissed), '1')
      await displaySettings(ui)
      assert(await page.locator(settings).isHidden())
      await unused(0)
    },
    [1440, 900],
    false,
    undefined,
    { mouse: true },
  )
