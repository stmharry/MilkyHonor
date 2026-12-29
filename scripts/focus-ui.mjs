// Against dist: node --import tsx scripts/focus-ui.mjs
// MOBILE_WEBKIT=1 selects WebKit. SHOTS overrides the screenshot directory.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, webkit } from 'playwright'
import { accountHost } from './account-host.mjs'
import { browser as chromium, watchBrowser } from './browser.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Focus checks require the local guest fixture')
const out = process.env.SHOTS || 'test-results/focus-ui'
mkdirSync(out, { recursive: true })
const browser =
  process.env.MOBILE_WEBKIT === '1'
    ? await webkit.launch({ executablePath: process.env.WEBKIT })
    : await chromium()
const engine = browser.browserType().name()
const game = accountHost()
const errors = []

// Check the actual focus left by a tap, modal autofocus or dismissal first.
// A map card can also paint a focus frame on its nested image.
function inspect({ heading, controls = [] }) {
  function check(node) {
    const style = getComputedStyle(node)
    if (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) !== 0)
      throw Error(node.outerHTML.slice(0, 120) + ' has outline ' + style.outline)
    if (node.matches('h1:focus, h2:focus') && style.boxShadow !== 'none')
      throw Error('Unexpected focus box on ' + node.textContent + ' ' + style.boxShadow)
  }
  function active() {
    check(document.activeElement)
    const art = document.activeElement.querySelector(':scope > .vista')
    if (art) check(art)
  }
  active()
  if (heading) check(document.querySelector(heading))
  for (const selector of controls) {
    const target = document.querySelector(selector)
    target.focus({ preventScroll: true })
    if (target !== document.activeElement) throw Error('Could not focus ' + selector)
    active()
  }
}

async function exercise(page, touch) {
  const { width, height } = page.viewportSize()
  const prefix = engine + '-' + width + 'x' + height + '-'
  const find = (s) => page.locator(s)
  const hit = (s) => (touch ? find(s).tap() : find(s).click())
  const home = 'body[data-page=home] #menu[data-hero=bean]'
  const shot = (name) => page.screenshot({ path: join(out, prefix + name + '.png'), animations: 'disabled' })
  const ready = async (selector) => {
    await find(selector).waitFor()
    await find('#loading').waitFor({ state: 'hidden', timeout: 60000 })
    await page.evaluate(() => document.fonts.ready)
  }
  const screen = async (name, heading, ...controls) => {
    await ready(heading)
    await page.evaluate(inspect, { heading })
    await shot(name)
    // WebKit can leave a tapped button unfocused. Exercise keyboard modality
    // and focus the specific controls even when Tab skips them on this OS.
    await page.keyboard.press('Tab')
    await page.evaluate(inspect, { controls })
  }
  const dismiss = async (button) => {
    if (button) await hit(button)
    else await page.keyboard.press('Escape')
    await find('dialog[open]').waitFor({ state: 'hidden' })
    await ready(home)
    await page.evaluate(inspect, {})
  }
  const field = async (selector, name) => {
    const input = find(selector)
    const resting = await input.evaluate((el) => getComputedStyle(el).boxShadow)
    await hit(selector)
    await shot(name)
    await page.evaluate(inspect, {})
    const styled = await input.evaluate((el, before) => {
      const style = getComputedStyle(el)
      return (
        el.matches(':focus') &&
        style.borderTopColor === style.caretColor &&
        style.boxShadow !== 'none' &&
        style.boxShadow !== before
      )
    }, resting)
    assert(styled, selector + ' should retain the game’s gold border and focus glow')
  }

  await ready(home)
  await screen('home', '#menu .hero-copy h2', '#menu [data-act=skills]', '#menu [data-act=battlefields]')
  await hit('#menu [data-act=skills]')
  const title = 'dialog.prompt[open] header h2'
  assert.equal(await find(title).innerText(), '奶豆 · 技能')
  assert.equal(await find('dialog[open] .skill-row').count(), 4)
  await screen('skills', title, title, 'dialog.prompt[open] .ui-close')
  await dismiss()

  await hit('#menu [data-act=settings]')
  const account = '.preferences [data-settings-tab=account][aria-selected=true]'
  await find(account).waitFor()
  await screen('settings', title, title, account)
  await field('#prefs-account [data-local-name]', 'nickname')
  await dismiss('.preferences header [data-dismiss]')

  await hit('#menu [data-act=roster]')
  await screen('roster', title, title, '.family [data-card=bean]')
  await dismiss('.family .ui-close')

  await hit('#menu .tools [data-meta=wardrobe]')
  await screen('wardrobe', '.mh-wardrobe header h2', '.mh-wardrobe .ui-close')
  await dismiss('.mh-wardrobe .ui-close')

  await hit('#menu [data-act=battlefields]')
  await screen('battlefields', '.hub-head h1', '.hub-head [data-back]', '.hub-maps [data-mode=classic]')
  await dismiss()

  await hit('#menu [data-act=draft]')
  await screen('ranked', '.rq-hub header h2', '#rq-main', '.rq-hub .ui-close')
  await dismiss()

  await hit('#menu [data-act=rooms]')
  if (width < height) {
    await screen('rotate', '#rotate-title', '#rotate-title', '[data-rotate-exit]')
    await dismiss('[data-rotate-exit]')
  } else {
    await screen('rooms', '.ml-entry .ml-title', '.ml-entry .ml-back')
    await field('.ml-join input', 'room-code')
    await dismiss('.ml-entry .ml-back')
  }
  console.log('Passed UI focus', engine, width, height)
}

try {
  game.server.listen(0, '127.0.0.1')
  await once(game.server, 'listening')
  const site = 'http://127.0.0.1:' + game.server.address().port + '/'
  const origin = new URL(site).origin
  for (const touch of [true, false]) {
    const viewport = touch ? { width: 390, height: 844 } : { width: 1440, height: 900 }
    const context = await browser.newContext({
      ...(touch && engine === 'webkit' ? devices['iPhone 13'] : {}),
      viewport,
      screen: viewport,
      hasTouch: touch,
      isMobile: touch,
      deviceScaleFactor: 1,
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
    })
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    watchBrowser(page, site, errors)
    await context.route(
      (url) => url.origin !== origin,
      (route) => route.abort(),
    )
    await page.addInitScript((mobile) => {
      if (mobile) {
        Object.defineProperty(navigator, 'standalone', { value: true })
        const insets = () => {
          const portrait = innerWidth < innerHeight
          const style = document.documentElement.style
          style.setProperty('--safe-top', portrait ? '59px' : '0px')
          style.setProperty('--safe-bottom', portrait ? '34px' : '21px')
          style.setProperty('--safe-left', portrait ? '0px' : '59px')
          style.setProperty('--safe-right', portrait ? '0px' : '59px')
        }
        document.addEventListener('DOMContentLoaded', insets)
        window.addEventListener('resize', insets)
      }
      localStorage.setItem(
        'milky-honor.preferences.1',
        JSON.stringify({ hero: 'bean', lang: 'tw', mode: 'classic', muted: true, quality: 'battery' }),
      )
    }, touch)
    await page.goto(site)
    await exercise(page, touch)
    if (touch) {
      await page.setViewportSize({ width: 844, height: 390 })
      await exercise(page, touch)
    }
    await context.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await game.close()
}
