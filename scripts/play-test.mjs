import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { createGameServer } from '../server/index.ts'
import { browser, watchBrowser } from './browser.mjs'
import { devices, webkit } from 'playwright'

// Ranked setup is a Home dialog. An active search or ready check can
// follow the player into Home, Looks or Loadouts without changing the page.
export function needsLandscape(page) {
  return page.evaluate(() =>
    ['lobby', 'draft', 'aram-draft', 'battle'].includes(document.body.dataset.page) ||
    document.body.hasAttribute('data-queuing'),
  )
}

// Drive the production bundle on a loopback-only ephemeral origin, or the
// actual Pages site via SITE. No hidden controls in the shipped client.
export async function playTest(
  label,
  run,
  size = [844, 390],
  mobileWebKit = false,
  makeHost = createGameServer,
  { mouse = false, softwareCompositing = false, skipBoot = false } = {},
) {
  const out = resolve(process.env.SHOTS || 'test-results/' + label)
  mkdirSync(out, { recursive: true })
  const game = process.env.SITE ? null : makeHost()
  if (game) {
    game.server.listen(0, '127.0.0.1')
    await once(game.server, 'listening')
  }
  const site = process.env.SITE || 'http://127.0.0.1:' + game.server.address().port + '/'
  const launch = () => mobileWebKit
    ? webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
    : browser({ softwareCompositing })
  const b = await launch().catch(async (error) => {
    await game?.close()
    throw error
  })
  const browsers = [b]
  try {
    console.log(
      label,
      b.browserType().name(),
      b.version(),
      mouse ? 'desktop mouse' : mobileWebKit ? 'iPhone 13 emulation' : 'touch viewport',
    )
    const newContext = async (width, height, { separateDevice = false } = {}) => {
      // Keep independent player and TV devices on separate GL queues. A full
      // desktop SwiftShader frame can otherwise starve the second context.
      const host = separateDevice ? await launch() : b
      if (host !== b) browsers.push(host)
      const viewport = { width, height }
      return host.newContext({
        ...(mobileWebKit && !mouse ? { ...devices['iPhone 13'], screen: viewport } : {}),
        viewport,
        hasTouch: !mouse,
        acceptDownloads: true,
      })
    }
    const context = await newContext(...size)
    const page = await context.newPage()
    page.setDefaultTimeout(18000)
    const errors = []
    const watch = (p) => watchBrowser(p, site, errors)
    watch(page)
    const ready = async (p = page) => {
      // A cold software WebGL context stages both shadow variants for ten
      // public seats on the loading screen. Keep the shorter interaction
      // deadline for actual player input and every countdown assertion.
      await p.locator('#loading').waitFor({ state: 'hidden', timeout: 60000 })
      await p.evaluate(() => document.fonts.ready)
    }
    const settle = (p) =>
      p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    const shot = async (name, p = page) => {
      await settle(p)
      // Software WebGL can take longer to drain a desktop frame after rotating
      // two live views. Keep interaction deadlines separate from capture time.
      await p.screenshot({ path: join(out, name + '.png'), animations: 'disabled', timeout: 60000 })
      console.log('Captured', name)
    }
    const tap = (q, i = 0, p = page) => {
      const target = p.locator(q).nth(i)
      return mouse ? target.click() : target.tap()
    }
    const resize = (width, height) => page.setViewportSize({ width, height })
    // Some scenarios turn on Home before entering Battlefields. Check the
    // current screen upright, then restore landscape for the upcoming play.
    const resizeForPlay = async (width, height) => {
      await resize(width, height)
      if (width > height || mouse) return
      const guard = page.locator('.rotate-view[open]')
      if (await needsLandscape(page)) await guard.waitFor()
      else {
        await settle(page)
        assert.equal(await page.locator('body[data-rotate], .rotate-view[open]').count(), 0)
      }
      await resize(height, width)
      await guard.waitFor({ state: 'detached' })
    }
    const actions = { resizeForPlay, page, context, newContext, site, tap, watch, shot, resize, ready, b, game, out }
    // An instrumented test may need to install its entry before the first
    // navigation, without warming a second app, worker or WebGL context.
    if (!skipBoot) {
      await page.goto(site)
      await ready()
    }
    try {
      await run(actions)
    } catch (error) {
      await shot('failed').catch(() => {})
      throw error
    }
    assert.deepEqual(errors, [])
    console.log('Passed', label, 'at', site)
  } finally {
    try {
      await Promise.all(browsers.map((host) => host.close()))
    } finally {
      await game?.close()
    }
  }
}
