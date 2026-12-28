import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Accounts } from '../server/accounts.ts'
import { Profile, SAVE_KEY, prices } from '../src/meta/profile.ts'
import { setHomeLanguage } from './menu-actions.mjs'
import { until } from './party-engine.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE, 'Account fixtures require the loopback server')
const chip = '[data-account-chip]'
const settings = '[data-account-settings]'
const panel = '[data-account-panel]'
const login = '[data-account-login]'
const sync = '[data-account-sync]'
const logout = '[data-account-logout]'
const name = '[data-account-name]'
const player = { id: 'a'.repeat(24), name: 'Mica Moon', picture: 'https://lh3.googleusercontent.com/a/mock' }
const grant = 'x'.repeat(43)
const bearer = grant + '.' + 'y'.repeat(43)

// Check the whole target as well as its hit point. A successful Playwright
// click alone can miss a partially covered or off-screen button.
async function checkTarget(page, selector, neighbors) {
  const target = page.locator(selector)
  await target.waitFor()
  await target.scrollIntoViewIfNeeded()
  const issues = await target.evaluate((node, neighbors) => {
    const r = node.getBoundingClientRect()
    const issues = []
    if (r.width < 44 || r.height < 44) issues.push('smaller than 44px')
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) issues.push('off screen')
    if (!node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
      issues.push('covered')
    for (const other of document.querySelectorAll(neighbors)) {
      if (node.contains(other) || !other.checkVisibility({ visibilityProperty: true })) continue
      const o = other.getBoundingClientRect()
      if (o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top)
        issues.push('overlaps ' + other.outerHTML.split('>')[0])
    }
    return issues
  }, neighbors)
  assert.deepEqual(issues, [], selector + ' ' + issues.join(', '))
}

for (const mouse of [false, true]) {
  const dir = mkdtempSync(join(tmpdir(), 'account-'))
  const accounts = new Accounts(dir)
  await playTest(
    'account',
    async ({ page, context, site, ready, tap, shot }) => {
      const capture = (label) => shot((mouse ? 'desktop-' : 'mobile-') + label)
      const guest = {
        ...new Profile({ getItem: () => null, setItem() {} }).save,
        coins: 4200,
        stars: 14,
        owned: ['classic', 'peach'],
      }
      let enabled = false
      let user = null
      function signedIn() {
        if (!user) return { user: null }
        const handle = accounts.handleFor(user.id) ?? null
        return { user: { ...user, name: handle ?? user.name }, handle, needsHandle: !handle }
      }
      let cloud = { profile: null, revision: 0, updatedAt: 0 }
      let hold
      let challenge
      const requests = []
      const origin = new URL(site).origin
      await context.route(
        (url) =>
          url.origin !== origin || url.pathname.startsWith('/auth/') || url.pathname.startsWith('/api/'),
        async (route, request) => {
          const url = new URL(request.url())
          if (url.href === player.picture)
            return route.fulfill({
              contentType: 'image/webp',
              body: readFileSync('public/portraits/frog.webp'),
            })
          const key = request.method() + ' ' + url.pathname
          requests.push(key)
          if (url.origin === origin && key === 'GET /auth/google') {
            assert.equal(url.searchParams.get('return'), site)
            assert.equal(url.searchParams.get('standalone'), mouse ? null : '1')
            challenge = url.searchParams.get('challenge')
            if (mouse) user = player
            else assert.match(challenge, /^[\w-]{43}$/)
            // Simulate the provider's final redirect. No cookie is available
            // to the touch client, even after navigating back to the game.
            return route.fulfill({
              status: 302,
              headers: { location: site + '#auth=' + (mouse ? 'done' : grant) },
            })
          }
          if (url.origin !== origin || (url.search && key !== 'GET /api/account/name')) return route.abort()
          const headers = await request.allHeaders()
          if (request.method() !== 'GET') assert.equal(headers.origin, origin)
          if (key === 'POST /auth/exchange') {
            const { code, verifier } = request.postDataJSON()
            assert.equal(code, grant)
            assert.equal(createHash('sha256').update(verifier).digest('base64url'), challenge)
            user = player
            return route.fulfill({ json: { ...signedIn(), token: bearer } })
          }
          if (key === 'GET /auth/status') return route.fulfill({ json: { enabled, ...signedIn() } })
          if (key === 'GET /api/ranked/status') {
            const ranked = user && (await accounts.read(user.id)).ranked
            return route.fulfill({ json: { queues: { ranked: 3, aram: 2 }, ...(ranked && { ranked }) } })
          }
          if (key === 'GET /api/ranked/leaderboard')
            return route.fulfill({ json: await accounts.leaderboard(user?.id) })
          if (!user) return route.abort()
          assert.equal(headers['x-milky-account'], user.id)
          assert.equal(headers.authorization, mouse ? undefined : 'Bearer ' + bearer)
          if (key === 'GET /api/account/name')
            return route.fulfill({ json: await accounts.checkHandle(user.id, url.searchParams.get('value')) })
          if (key === 'POST /api/account/name') {
            const { name } = request.postDataJSON()
            const result = await accounts.claimHandle(user.id, name)
            assert.equal(result.handle, name)
            cloud = await accounts.read(user.id)
            return route.fulfill({ json: result })
          }
          if (key === 'POST /auth/logout') {
            user = null
            return route.fulfill({ json: { ok: true } })
          }
          if (key === 'GET /api/profile') {
            await hold?.promise
            cloud = await accounts.read(user.id)
          } else if (key === 'PUT /api/profile' || key === 'POST /api/profile/migrate') {
            const { profile, baseRevision } = request.postDataJSON()
            cloud = await accounts.write(user.id, profile, baseRevision, key.startsWith('POST'))
          } else if (key === 'POST /api/wardrobe/unlock') {
            const { hero, look, baseRevision } = request.postDataJSON()
            cloud = await accounts.unlock(user.id, hero, look, baseRevision)
          } else return route.abort()
          return route.fulfill({ status: cloud.conflict ? 409 : 200, json: { ...signedIn(), ...cloud } })
        },
      )
      const installed = async () => {
        await ready()
        await page.locator('#menu [data-act=settings]').waitFor()
        await page.evaluate(() => {
          const event = new Event('beforeinstallprompt', { cancelable: true })
          window.dispatchEvent(Object.assign(event, { prompt() {} }))
        })
        await page.locator('[data-install-banner]').waitFor()
      }
      const boot = async () => {
        await Promise.all([page.waitForResponse(site + 'auth/status'), page.reload({ timeout: 60000 })])
        await installed()
      }
      const home = async (label) => {
        await page.locator(chip).waitFor()
        await capture(label)
        const neighbors =
          '#menu :is(.brand, .tools, .hero-copy, .hero-carousel[data-hero-scrub], .playbook, .utility button, [data-account-chip], [data-install-banner])'
        await checkTarget(page, chip, neighbors)
        await checkTarget(page, '[data-install-banner]', neighbors)
        await checkTarget(page, '#menu [data-act=settings]', neighbors)
      }
      const openSettings = async () => {
        await tap('#menu [data-act=settings]')
        await tap('[data-settings-tab=controls]')
        await page.locator('[data-install-settings]').waitFor()
      }
      const branding = async () => {
        const emblem = page.locator(panel + ' img[src$="app-192.png"]:visible').first()
        await emblem.waitFor()
        await emblem.evaluate((img) => img.decode())
        assert.match(await page.locator(panel).innerText(), /奶蛙榮耀\s*·\s*Honor of Naiwa/i)
      }
      const actions = panel + ' :is(button, input, a, img[src$="app-192.png"])'
      const close = async () => {
        await page.keyboard.press('Escape')
        await page.locator(panel).waitFor({ state: 'hidden' })
      }

      await page.evaluate(([key, save]) => localStorage.setItem(key, JSON.stringify(save)), [SAVE_KEY, guest])
      await boot()
      assert(await page.locator(chip).isHidden())
      await openSettings()
      assert(await page.locator(settings).isHidden())
      await tap('.preferences header [data-dismiss]')
      assert.deepEqual(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), SAVE_KEY), guest)

      enabled = true
      if (mouse) await setHomeLanguage(page, 'en')
      await boot()
      await home('guest')
      await tap(chip)
      await branding()
      await checkTarget(page, login, actions)
      assert.match(await page.locator(login).innerText(), /Google/)
      assert(await page.locator(login).isEnabled())
      await page.locator(panel + ' a[href$="/privacy"]').waitFor()
      if (mouse) {
        const summary = await page.locator(panel).innerText()
        for (const topic of [/coin/i, /rank/i, /skin|look/i, /loadout|build/i]) assert.match(summary, topic)
      }
      await capture('sign-in')
      assert(
        requests.every((key) => key === 'GET /auth/status'),
        'Guest requested account data',
      )

      if (!mouse) await page.evaluate(() => Object.defineProperty(navigator, 'standalone', { value: true }))
      hold = Promise.withResolvers()
      try {
        await Promise.all([page.waitForRequest(site + 'api/profile', { timeout: 60000 }), tap(login)])
        await ready()
        await page.locator(chip + '[data-phase=syncing]').waitFor()
        assert(await page.locator(panel).isHidden())
        assert.equal(page.url(), site)
        assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('x'.repeat(43))), false)
        await capture('callback')
      } finally {
        hold.resolve()
      }
      await until(() => cloud.revision > 0, 'First sign-in uploads guest progress')
      const welcome = page.locator('dialog[data-handle-welcome]')
      await welcome.waitFor()
      await welcome.locator('[data-handle-feedback][data-state=available]').waitFor()
      assert.equal(await welcome.locator(name).inputValue(), 'Mica')
      await welcome.locator(name).fill('MoonReed')
      await tap('dialog[data-handle-welcome] [data-handle-confirm]:enabled')
      await welcome.waitFor({ state: 'hidden' })
      await page.locator(chip + '[data-phase=synced]').waitFor()
      await installed()
      assert(requests.includes('GET /api/profile'))
      assert(requests.includes('POST /api/profile/migrate'))
      assert.deepEqual(cloud.profile, { ...guest, coins: 480 })
      assert.equal(cloud.welcomeGranted, true)
      await page.locator(chip + ' .account-status').waitFor()
      await page.locator(chip + ' img').evaluate((img) => img.decode())
      await home('signed-in')
      await openSettings()
      await page.locator(settings).scrollIntoViewIfNeeded()
      await capture('settings')
      await checkTarget(page, settings, '.preferences :is(button, input)')
      await tap(settings)
      await branding()
      assert((await page.locator(panel).innerText()).includes('MoonReed'))
      assert(!(await page.locator(panel).innerText()).includes(player.name))
      for (const selector of [name, sync, logout]) await checkTarget(page, selector, actions)
      await capture('account')
      const field = page.locator(name)
      assert.equal(await field.inputValue(), 'MoonReed')
      await field.fill('Mint Leaf')
      await field.blur()
      await tap(panel + ' [data-handle-confirm]:enabled')
      await page.waitForFunction(
        () =>
          JSON.parse(localStorage.getItem('milky-honor.preferences.1'))?.name === 'Mint Leaf' &&
          localStorage.getItem('honor-of-milky.nickname') === 'Mint Leaf',
      )

      await page.locator(chip + '[data-phase=synced]').waitFor()

      // Change another device's save and hold the manual pull for a stable capture.
      await accounts.write(player.id, { ...guest, stars: 17 }, cloud.revision)
      cloud = await accounts.settle(player.id, {
        id: 'mock-ranked-round-1',
        hero: 'frog',
        name: 'Mint Leaf',
        won: true,
        ranked: true,
        afk: false,
        underdog: false,
        opponentMmr: 1000,
        medal: 'MVP',
      })
      hold = Promise.withResolvers()
      try {
        const pull = page.waitForRequest(
          (req) => req.url() === site + 'api/profile' && req.method() === 'GET',
        )
        await Promise.all([pull, tap(sync)])
        await branding()
        await capture('syncing')
      } finally {
        hold.resolve()
      }
      await page.waitForFunction(() => document.querySelector('#menu .funds')?.textContent.trim() === '580')
      await close()
      await tap('.preferences header [data-dismiss]')
      await page.locator('[data-install-banner]').waitFor()
      assert.match(await page.locator('#menu .rank-level').innerText(), /1★/)
      await tap('#menu [data-act=draft]')
      await page.locator('[data-queue-find]:enabled').waitFor()
      await tap('[data-queue-humans]')
      await capture('ranked')
      await tap('[data-queue-leaderboard]')
      await page.locator('#rq-ladder').getByText('Mint Leaf', { exact: true }).first().waitFor()
      await capture('ladder')
      await page.keyboard.press('Escape')
      await tap('#menu .tools [data-meta=wardrobe]')
      await tap('[data-look-item=mint]')
      await tap('[data-look-apply]')
      await until(() => cloud.profile.heroes.frog?.skin === 'mint', 'Wardrobe changes sync automatically')
      assert(requests.includes('POST /api/wardrobe/unlock'))
      assert.equal(cloud.profile.coins, 580 - prices.mint)
      assert.equal(cloud.profile.stars, 17)
      await tap('.mh-wardrobe .close')
      await tap(chip)
      assert.equal(await field.inputValue(), 'Mint Leaf')
      await tap(logout)
      await until(() => !user, 'Sign out revokes the session')
      await page.locator(login + ':visible, body:not(:has([data-account-panel][open])) ' + chip).waitFor()
      if (await page.locator(panel).isHidden()) await tap(chip)
      await page.locator(login).waitFor()
      assert(await page.locator(logout).isHidden())
      assert.deepEqual(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), SAVE_KEY), guest)
      assert.equal(await page.evaluate(() => JSON.stringify(sessionStorage).includes('x'.repeat(43))), false)
      await close()
      assert.equal(
        await page
          .locator('#menu .funds')
          .textContent()
          .then((s) => s.trim()),
        '4200',
      )
      const privacy = await page.goto(site + 'privacy')
      assert.equal(privacy.status(), 200)
      await page.locator('main img').evaluate((img) => img.decode())
      assert(
        await page.evaluate(async () => (await document.fonts.load('16px Cloudrise', '隱私權政策')).length),
      )
      assert.match(await page.locator('main').innerText(), /Privacy Policy/i)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width)
      await capture('privacy')
    },
    mouse ? [1440, 900] : [852, 393],
    false,
    undefined,
    { mouse },
  ).finally(() => rmSync(dir, { recursive: true, force: true }))
}
