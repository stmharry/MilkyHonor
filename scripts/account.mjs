import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Accounts } from '../server/accounts.ts'
import { FIRST_WIN_COINS } from '../src/career.ts'
import { Profile, SAVE_KEY, prices } from '../src/meta/profile.ts'
import { setHomeLanguage } from './menu-actions.mjs'
import { until } from './party-engine.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Account fixtures require the loopback server')
delete process.env.GOOGLE_CLIENT_ID
delete process.env.GOOGLE_CLIENT_SECRET
delete process.env.AUTH_SESSION_SECRET
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const settings = '#menu .utility [data-act=settings][data-phase]'
const preferences = 'dialog.preferences[open]'
const panel = preferences + ' #prefs-account[data-account-panel]'
const login = panel + ' [data-account-login]'
const sync = panel + ' [data-account-sync]'
const logout = panel + ' [data-account-logout]'
const name = panel + ' [data-account-name]'
const local = panel + ' input[data-local-name][maxlength="14"]'
const guestName = 'RiverMint'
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
      const localName = page.locator(local)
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
            if (!user) {
              assert.equal(headers['x-milky-account'], undefined)
              assert.equal(headers.authorization, undefined)
              assert.equal(headers.cookie, undefined)
            }
            const ranked = user && (await accounts.read(user.id)).ranked
            return route.fulfill({ json: { queues: { ranked: 3, aram: 2 }, ...(ranked && { ranked }) } })
          }
          if (key === 'GET /api/ranked/leaderboard')
            return route.fulfill({ json: await accounts.leaderboard(user?.id) })
          if (!user) return route.abort()
          assert.equal(headers['x-milky-account'], user.id)
          assert.equal(headers.authorization, mouse ? undefined : 'Bearer ' + bearer)
          if (key === 'GET /api/account/social') {
            assert(accounts.handleFor(user.id), 'Social request before claiming a handle')
            return route.fulfill({ json: { ok: false, error: 'unavailable' } })
          }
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
        await page.locator(settings).waitFor()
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
        await page.locator(settings).waitFor()
        const buttons = await page
          .locator('#menu .utility button:visible')
          .evaluateAll((buttons) =>
            buttons.map((button) => (button.matches('.funds') ? 'funds' : button.dataset.act)),
          )
        const actions = ['sound', 'social', 'settings']
        assert.deepEqual(buttons, user ? ['funds', ...actions] : actions)
        assert.equal(await page.locator('[data-account-chip], [data-account-settings]').count(), 0)
        assert.equal(await page.locator(settings + '[data-signed-in]').count(), user ? 1 : 0)
        if (user) {
          for (const part of ['.account-avatar', '.account-status', '.account-gear'])
            await page.locator(settings + ' ' + part).waitFor()
        } else {
          assert(await page.locator(settings + ' .account-status').isHidden())
          assert(await page.locator(settings + ' .account-avatar').isHidden())
        }
        await capture(label)
        const neighbors =
          '#menu :is(.brand, .tools, .hero-copy, .hero-carousel[data-hero-scrub], .playbook, .utility button, [data-install-banner])'
        await checkTarget(page, '#menu .utility [data-act=sound]', neighbors)
        await checkTarget(page, '#menu .utility [data-act=social]', neighbors)
        await checkTarget(page, '[data-install-banner]', neighbors)
        await checkTarget(page, settings, neighbors)
      }
      const accountPane = async (phase) => {
        await page.locator(panel + '[data-phase=' + phase + ']').waitFor()
        await page.locator(preferences + ' [data-settings-tab=account][aria-selected=true]').waitFor()
        assert.equal(await page.locator('dialog[open]').count(), 1)
        assert.equal(await page.locator('.account-panel, [data-account-settings]').count(), 0)
        await page.locator(panel + ' a[href$="/privacy"]').waitFor()
        assert((await page.locator(panel).innerText()).includes(version))
      }
      const openSettings = async () => {
        await tap(settings)
        await accountPane(user ? 'synced' : 'guest')
        for (const tab of ['audio', 'display', 'controls'])
          await page.locator(preferences + ' [data-settings-tab=' + tab + ']').waitFor()
        assert.equal(await page.locator('#prefs-controls input[maxlength]').count(), 0)
      }
      const actions = panel + ' :is(button, input, a)'
      const close = async (area = 'header') => {
        await tap(preferences + ' ' + area + ' [data-dismiss]')
        await page.locator(preferences).waitFor({ state: 'hidden' })
      }
      const roomName = async (expected) => {
        await tap('#menu [data-act=rooms]')
        await page.locator('.ml-entry .ml-join input').waitFor()
        assert.equal(await page.locator('.ml-entry :is(.ml-player, [data-room-name], [data-room-claim])').count(), 0)
        assert.equal(await page.locator('.ml-entry input').count(), 1)
        await tap('.ml-entry .ml-back')
        await page.locator(settings).waitFor()
        await openSettings()
        assert.equal(await (user ? page.locator(name) : localName).inputValue(), expected)
        await close()
      }

      await page.evaluate(([key, save]) => localStorage.setItem(key, JSON.stringify(save)), [SAVE_KEY, guest])
      await boot()
      await home('auth-disabled')
      await openSettings()
      assert(await page.locator(login + ':enabled').isHidden())
      await localName.waitFor()
      assert(await localName.isEditable())
      assert(await page.locator(name).isHidden())
      await localName.fill('River')
      await tap(preferences + ' [data-settings-tab=display]')
      await page.locator('[data-install-settings]').waitFor()
      await tap(preferences + ' [data-settings-tab=account]')
      await localName.waitFor()
      assert.equal(await localName.inputValue(), 'River')
      await close('footer')
      await page.waitForFunction(
        () => JSON.parse(localStorage.getItem('milky-honor.preferences.1'))?.name === 'River',
      )
      assert.deepEqual(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), SAVE_KEY), guest)

      enabled = true
      if (mouse) await setHomeLanguage(page, 'en')
      await boot()
      await home('guest')
      await openSettings()
      await checkTarget(page, local, actions)
      assert.equal(await localName.inputValue(), 'River')
      assert(await localName.isEditable())
      assert(await page.locator(name).isHidden())
      await localName.focus()
      await localName.selectText()
      await page.keyboard.insertText(guestName)
      await localName.blur()
      assert.equal(await localName.inputValue(), guestName)
      await checkTarget(page, login, actions)
      assert.match(await page.locator(login).innerText(), /Google/)
      assert(await page.locator(login).isEnabled())
      await capture('sign-in')
      assert(
        requests.every((key) => key === 'GET /auth/status' || key === 'GET /api/ranked/status'),
        'Guest requested private account data',
      )

      if (!mouse) await page.evaluate(() => Object.defineProperty(navigator, 'standalone', { value: true }))
      hold = Promise.withResolvers()
      try {
        await Promise.all([page.waitForRequest(site + 'api/profile', { timeout: 60000 }), tap(login)])
        await ready()
        await page.locator(settings + '[data-phase=syncing]').waitFor()
        assert(await page.locator(preferences).isHidden())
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
      const suggestion = welcome.locator('[data-account-name]')
      assert.equal(await suggestion.inputValue(), guestName)
      await suggestion.fill('MoonReed')
      await tap('dialog[data-handle-welcome] [data-handle-confirm]:enabled')
      await welcome.waitFor({ state: 'hidden' })
      await page.locator(settings + '[data-phase=synced]').waitFor()
      await installed()
      assert(requests.includes('GET /api/profile'))
      assert(requests.includes('POST /api/profile/migrate'))
      assert.deepEqual(cloud.profile, { ...guest, coins: 480 })
      assert.equal(cloud.welcomeGranted, true)
      await page.locator(settings + ' .account-avatar img').evaluate((img) => img.decode())
      await home('signed-in')
      await openSettings()
      assert(await localName.isHidden())
      const state = page.locator(panel + ' [data-account-state]')
      assert((await state.innerText()).trim())
      await capture('settings')
      assert(!(await page.locator(panel).innerText()).includes(player.name))
      for (const selector of [name, sync, logout]) await checkTarget(page, selector, actions)
      await capture('account')
      const field = page.locator(name)
      assert.equal(await field.inputValue(), 'MoonReed')
      await field.fill('Mint Leaf')
      await field.blur()
      await tap(panel + ' [data-handle-confirm]:enabled')
      await page.waitForFunction(
        () => JSON.parse(localStorage.getItem('milky-honor.preferences.1'))?.name === 'Mint Leaf',
      )

      await page.locator(settings + '[data-phase=synced]').waitFor()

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
        await accountPane('syncing')
        assert(await page.locator(sync).isDisabled())
        assert.match(await state.innerText(), /同步中|正在同步|Syncing/i)
        await capture('syncing')
      } finally {
        hold.resolve()
      }
      const balance = 480 + 100 + FIRST_WIN_COINS
      assert.equal(cloud.profile.coins, balance)
      await page.waitForFunction(
        (coins) => document.querySelector('#menu .funds')?.textContent.trim() === String(coins),
        balance,
      )
      await accountPane('synced')
      await close()
      await roomName('Mint Leaf')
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
      assert.equal(cloud.profile.coins, balance - prices.mint)
      assert.equal(cloud.profile.stars, 17)
      await tap('.mh-wardrobe .close')
      await openSettings()
      assert.equal(await field.inputValue(), 'Mint Leaf')
      await tap(logout)
      await until(() => !user, 'Sign out revokes the session')
      await page.locator(settings + '[data-phase=guest]:not([data-signed-in])').waitFor()
      if (await page.locator(preferences).isHidden()) await openSettings()
      await accountPane('guest')
      await page.locator(login).waitFor()
      assert(await page.locator(logout).isHidden())
      assert(await page.locator(sync).isHidden())
      assert(await page.locator(name).isHidden())
      await localName.waitFor()
      assert.equal(await localName.inputValue(), guestName)
      assert.deepEqual(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), SAVE_KEY), guest)
      assert.equal(await page.evaluate(() => JSON.stringify(sessionStorage).includes('x'.repeat(43))), false)
      await close()
      await roomName(guestName)
      assert(await page.locator('#menu .funds').isHidden())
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
