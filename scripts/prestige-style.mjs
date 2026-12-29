// Run against dist with node --import tsx scripts/prestige-style.mjs.
import assert from 'node:assert/strict'
import { accountHost } from './account-host.mjs'
import { chooseField, fieldValue } from './fields.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE, 'Account fixtures require the loopback server')
const webkit = process.env.MOBILE_WEBKIT === '1'
const engine = webkit ? 'webkit' : 'chromium'

// Keep logout on the fixture host so a worker-controlled reload also sees a guest.
function styleHost() {
  const game = accountHost()
  const { server } = game
  const [serve] = server.listeners('request')
  let signedOut = false
  server.off('request', serve)
  server.on('request', (req, res) => {
    const logout = req.method === 'POST' && req.url === '/auth/logout'
    if (logout) signedOut = true
    else if (!signedOut || req.url !== '/auth/status') return serve.call(server, req, res)
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(logout ? { ok: true } : { enabled: true, user: null }))
  })
  return game
}

await playTest(
  'prestige-style',
  async ({ game, page, context, ready, site, tap, shot }) => {
    const settings = '.utility button[data-act=settings]'
    const queue = page.locator('.entry-rank .rank-queue')
    const picker = page.locator('#prefs-display [data-interface-style]')
    const panel = page.locator('dialog.preferences[open]')
    const account = panel.locator('#prefs-account[data-account-panel]')
    const paint = () => panel.evaluate((el) => getComputedStyle(el).backgroundImage)
    const documentStart = () => page.evaluate(() => performance.timeOrigin)
    const check = async (style, target = page) => {
      const stored = await target.evaluate(() => localStorage.getItem('milky-honor.ui-style.1'))
      assert.equal(stored ?? 'classic', style)
      const applied = await target.locator('html').getAttribute('data-ui-style')
      assert.equal(applied, style === 'classic' ? null : style)
    }
    const display = async (style) => {
      await tap(settings)
      await account.locator('[data-local-name]').waitFor()
      await tap('#tab-display')
      await picker.waitFor()
      assert.equal(await fieldValue(picker), style)
      return documentStart()
    }
    const reload = async (phase, style) => {
      await page.reload()
      await ready()
      await page.locator(settings + '[data-phase=' + phase + ']').waitFor()
      await check(style)
    }

    await page.locator(settings + '[data-phase=guest]').waitFor()
    await check('classic')
    assert.equal(await queue.count(), 0)
    const guest = await display('classic')
    const classic = await paint()
    await shot(engine + '-classic-display')
    await chooseField(picker, 'prestige')
    await check('prestige')
    assert.equal(await documentStart(), guest)
    assert.notEqual(await paint(), classic)
    await shot(engine + '-prestige-display')
    await tap('.preferences header [data-dismiss]')
    await queue.waitFor()
    assert.match(await queue.innerText(), /^3 /)
    await shot(engine + '-prestige-home')

    await reload('guest', 'prestige')
    if (!webkit) {
      await page.waitForFunction(() => !!navigator.serviceWorker.controller)
      await context.setOffline(true)
      const cold = await context.newPage()
      const errors = []
      cold.on('pageerror', (error) => errors.push(error.message))
      cold.on('requestfailed', (request) => {
        const path = new URL(request.url()).pathname
        // Chromium can still report navigator.onLine on a new offline tab.
        // Only the two live account and queue reads may miss their host.
        if (!['/auth/status', '/api/ranked/status'].includes(path)) errors.push(path)
      })
      try {
        const response = await cold.goto(site)
        assert(response.fromServiceWorker())
        await ready(cold)
        await cold.locator('.hero-reel [aria-pressed=true]').waitFor()
        await cold.locator(settings + '[data-phase] .account-gear').waitFor()
        await check('prestige', cold)
        assert.equal(await cold.locator('.rank-queue').count(), 0)
        await shot(engine + '-prestige-offline', cold)
        assert.deepEqual(errors, [])
      } finally {
        await cold.close()
        await context.setOffline(false)
      }
    }
    game.signIn()
    await reload('synced', 'prestige')
    await queue.waitFor()
    await shot(engine + '-prestige-signed-in')
    await tap(settings + '[data-signed-in]')
    await account.waitFor()
    assert.equal(await account.getAttribute('data-phase'), 'synced')
    assert.equal(await account.locator('.account-name').innerText(), 'Mint Leaf')
    assert(await account.locator('[data-account-sync]').isVisible())
    assert(await account.locator('[data-account-state]').isVisible())
    // This fixture predates server-managed handles.
    assert(await account.locator('[data-local-name]').isEditable())
    assert(await account.locator('[data-account-name]').isHidden())
    await account.locator('[data-account-logout]').tap()
    await page.locator(settings + '[data-phase=guest]:not([data-signed-in])').waitFor()
    await account.locator('[data-account-login]').waitFor()
    assert.equal(await account.getAttribute('data-phase'), 'guest')
    assert(await page.locator('.utility .funds').isHidden())
    await check('prestige')
    await tap('.preferences header [data-dismiss]')
    await panel.waitFor({ state: 'hidden' })

    const signedOut = await display('prestige')
    await picker.press('ArrowLeft')
    assert.equal(await fieldValue(picker), 'classic')
    assert(await picker.evaluate((el) => el === document.activeElement))
    await check('classic')
    assert.equal(await queue.count(), 0)
    assert.equal(await documentStart(), signedOut)
    assert.equal(await paint(), classic)
    await reload('guest', 'classic')
  },
  [390, 844],
  webkit,
  styleHost,
)
