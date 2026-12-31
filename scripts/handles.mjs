// Run against dist with node --import tsx scripts/handles.mjs.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { webkit } from 'playwright'
import { createGameServer } from '../server/index.ts'
import { initialRanked } from '../server/season.ts'
import { Profile } from '../src/meta/profile.ts'
import { browser } from './browser.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Synthetic sign-in requires loopback')
delete process.env.GOOGLE_CLIENT_ID
delete process.env.GOOGLE_CLIENT_SECRET
delete process.env.AUTH_SESSION_SECRET
const out = process.env.SHOTS || 'test-results/handles'
mkdirSync(out, { recursive: true })
const views = (process.env.VIEWS || '390x844,852x393,1440x900').split(',')
const guest = 'RiverMint'
const race = 'PondFox'
const stale = 'OldReed'
const rename = 'MoonKoi'
const trigger = '#menu .utility [data-act=settings][data-phase]'
const titles = { tw: '帳號與設定', en: 'Account & Settings', cn: '账号与设置' }
const welcome = 'dialog[data-handle-welcome]'
const preferences = 'dialog.preferences[open]'
const panel = '#prefs-account[data-account-panel]'
const field = 'input[data-account-name]'
const random = 'button[data-handle-random]'
const confirm = 'button[data-handle-confirm]'
const feedback = '[data-handle-feedback]'
const endpoint = '/api/account/name'

// Share only the synthetic account across contexts. The guest cache, name
// preferences and login callback all belong to the real browser client.
function account(scenario = 'new') {
  const returning = scenario !== 'new'
  const fresh = new Profile({ getItem: () => null, setItem() {} }).save
  const ranked = initialRanked()
  const checks = []
  const posts = []
  const release = Promise.withResolvers()
  let signedIn = returning
  let handle = null
  let profile = returning ? { ...fresh, coins: 815 } : null
  let revision = returning ? 1 : 0
  let credited = false
  const taken = new Set(returning ? [guest] : [stale])
  async function serve(route, request) {
    const url = new URL(request.url())
    const key = request.method() + ' ' + url.pathname
    const reply = (json, status = 200) => route.fulfill({ json, status })
    const user = { id: (returning ? 'b' : 'a').repeat(24), name: handle ?? 'Mica Moon', picture: '' }
    // An older host omits both fields. A returning player on a current
    // host gets an explicit null handle and still needs the welcome flow.
    const identity = scenario === 'legacy-host' ? { user } : { user, handle, needsHandle: !handle }
    if (key === 'GET /auth/google') {
      signedIn = true
      assert.equal(url.searchParams.get('return'), site)
      return route.continue()
    }
    if (key === 'GET /auth/status') return reply({ enabled: true, ...(signedIn ? identity : { user: null }) })
    if (key === 'GET /api/ranked/status') return reply({ queues: { ranked: 0, aram: 0 }, ranked })
    if (!signedIn) return reply({}, 401)
    if (key === 'GET /api/account/social') {
      assert(handle, 'Social request before claiming a handle')
      return reply({ ok: false, error: 'unavailable' })
    }
    if (key === 'GET /api/profile' || key === 'PUT /api/profile') {
      const first = !profile && request.method() === 'PUT'
      if (request.method() === 'PUT') {
        const data = request.postDataJSON()
        if (data.baseRevision !== revision) return reply({}, 409)
        profile = { ...data.profile, coins: profile?.coins ?? fresh.coins + 300 }
        revision++
      }
      return reply({
        ...identity,
        profile,
        revision,
        updatedAt: revision,
        ...(profile && { welcomeGranted: true, ranked }),
        ...(first && { welcomeCoins: 300 }),
      })
    }
    if (key === 'POST /api/rewards/claim') {
      const { id } = request.postDataJSON()
      assert(!credited && profile && id === 'once-guest-reward-123')
      credited = true
      profile = { ...profile, coins: profile.coins + 100 }
      return reply({
        ...identity,
        profile,
        revision: ++revision,
        updatedAt: revision,
        ranked,
        welcomeGranted: true,
        rewardCoins: 100,
      })
    }
    if (key === 'GET ' + endpoint) {
      const name = url.searchParams.get('value')
      checks.push(name)
      if (name === stale) await release.promise
      if (!name) return reply({ valid: false, available: false, reason: 'invalid' })
      if (taken.has(name)) return reply({ valid: true, available: false, reason: 'taken' })
      return reply({ valid: true, available: true })
    }
    if (key === 'POST ' + endpoint) {
      const data = request.postDataJSON()
      posts.push(data)
      if (!data.name) return reply({ ok: false, error: 'invalid' }, 400)
      if (data.name === race) taken.add(race)
      if (taken.has(data.name)) return reply({ ok: false, error: 'taken' }, 409)
      handle = data.name
      return reply({ handle })
    }
    return reply({}, 404)
  }
  return {
    serve,
    checks,
    posts,
    release,
    get credited() {
      return credited
    },
  }
}

async function target(control) {
  await control.scrollIntoViewIfNeeded()
  const issue = await control.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const tall = innerHeight > innerWidth
    if (
      r.width < 43.9 ||
      r.height < 43.9 ||
      r.left < -0.1 ||
      r.right > innerWidth + 0.1 ||
      r.top < (tall ? 58.9 : -0.1) ||
      r.bottom > innerHeight - (tall ? 33.9 : -0.1) ||
      !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    )
      return r.toJSON()
  })
  assert.equal(issue, undefined, control + ' unreachable ' + JSON.stringify(issue))
}

async function device(view, cloud, scenario) {
  const [width, height] = view.split('x').map(Number)
  assert(width && height)
  const mouse = width >= 1152
  const lang = width < height ? 'tw' : mouse ? 'en' : 'cn'
  const context = await engine.newContext({
    viewport: { width, height },
    hasTouch: !mouse,
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(18_000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (entry) => {
    if (entry.type() !== 'error') return
    // The browser reports a failed resource even when the UI handles the race.
    if (entry.location().url === origin + endpoint && /Failed to load resource: .*409/.test(entry.text()))
      return
    errors.push(entry.location().url + ' ' + entry.text())
  })
  const shot = (name) =>
    page.screenshot({
      path: join(out, [view, lang, name].join('-') + '.png'),
      animations: 'disabled',
      timeout: 60_000,
    })
  const hit = (el) => (mouse ? el.click() : el.tap())
  const home = page.locator(trigger)
  const dialog = page.locator(welcome)
  const prefs = page.locator(preferences)
  const settings = prefs.locator(panel)
  const local = settings.locator('input[data-local-name][maxlength="14"]')
  const open = async (phase = 'synced') => {
    await hit(home)
    await prefs.getByRole('heading', { name: titles[lang], exact: true }).waitFor()
    await prefs.locator('[data-settings-tab=account][aria-selected=true]').waitFor()
    await prefs.locator(panel + '[data-phase=' + phase + ']').waitFor()
    assert.equal(await page.locator('dialog[open]').count(), 1)
    assert.equal(await page.locator('dialog.account-panel').count(), 0)
  }
  const close = async () => {
    await hit(prefs.locator('header [data-dismiss]'))
    await prefs.waitFor({ state: 'hidden' })
  }
  const ready = async () => {
    await page.locator('#loading').waitFor({ state: 'hidden', timeout: 60_000 })
    await page.locator(trigger + '[data-signed-in][data-phase=synced]').waitFor()
    await page.evaluate(() => document.fonts.ready)
  }
  const badge = async (name) => {
    await page.waitForFunction(
      (name) => JSON.parse(localStorage.getItem('milky-honor.preferences.1'))?.name === name,
      name,
    )
    await page.locator(trigger + '[data-signed-in][data-phase=synced]').waitFor()
    for (const part of ['.account-avatar', '.account-status', '.account-gear'])
      await home.locator(part).waitFor()
    assert((await home.getAttribute('aria-label')).includes(name))
    assert.equal(await page.locator('#menu .funds span').innerText(), cloud.credited ? '580' : '480')
    assert(await dialog.isHidden())
  }
  const editor = async (root, name) => {
    await root.locator(feedback + '[data-state=available]').waitFor()
    assert.equal(await root.locator(field).inputValue(), name)
    assert(cloud.checks.includes(name), 'Missing availability check for ' + name)
    assert(await root.locator(confirm).isEnabled())
    for (const selector of [field, random, confirm]) await target(root.locator(selector))
  }
  const checked = (name) =>
    page.waitForResponse((res) => {
      const url = new URL(res.url())
      return (
        url.pathname === endpoint &&
        res.request().method() === 'GET' &&
        (!name || url.searchParams.get('value') === name)
      )
    })
  async function run() {
    await context.route(
      (url) => url.origin !== origin || /^\/(auth|api)\//.test(url.pathname),
      (route, request) =>
        new URL(request.url()).origin === origin ? cloud.serve(route, request) : route.abort(),
    )
    await page.addInitScript(
      ({ lang, guest }) => {
        if (location.hash === '#auth=done' && lang !== 'en') {
          sessionStorage.setItem(
            'honor-of-milky.rewards.v1',
            JSON.stringify({
              id: 'once-guest-reward-123',
              at: Date.now(),
              seconds: 60,
              mode: 'duel',
              hero: 'frog',
              won: true,
            }),
          )
        }
        const key = 'milky-honor.preferences.1'
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ lang, muted: true, name: guest }))
        document.addEventListener('DOMContentLoaded', () => {
          if (innerHeight <= innerWidth) return
          document.documentElement.style.setProperty('--safe-top', '59px')
          document.documentElement.style.setProperty('--safe-bottom', '34px')
        })
      },
      { lang, guest },
    )
    await page.goto(site)
    if (scenario === 'new') {
      await page.locator('#loading').waitFor({ state: 'hidden', timeout: 60_000 })
      await open('guest')
      assert.equal(await local.inputValue(), guest)
      assert(await local.isEditable())
      assert(await settings.locator(field).isHidden())
      await Promise.all([
        page.waitForRequest(site + 'api/profile', { timeout: 60_000 }),
        hit(settings.locator('[data-account-login]')),
      ])
    }
    await ready()
    if (scenario === 'legacy-host') {
      assert(await dialog.isHidden())
      await open()
      assert(await settings.locator(field).isHidden())
      assert(await local.isEditable())
      assert.equal(await local.inputValue(), guest)
      await target(local)
      await local.fill(rename)
      await close()
      await page.reload()
      await ready()
      await open()
      assert.equal(await local.inputValue(), rename)
      assert.deepEqual(cloud.checks, [])
      assert.deepEqual(cloud.posts, [])
      await shot('legacy-host')
      return
    }
    if (scenario === 'second') {
      await badge(rename)
      await target(home)
      await open()
      assert(await local.isHidden())
      assert.equal(await settings.locator(field).inputValue(), rename)
      await shot('second-device')
      return
    }
    await dialog.waitFor()
    assert(await prefs.isHidden())
    if (scenario === 'legacy') {
      await editor(dialog, 'Mica')
      assert(cloud.checks.includes(guest))
      assert.doesNotMatch(await dialog.innerText(), /300/)
      assert.equal(await page.locator('#menu .funds span').innerText(), '815')
      assert.deepEqual(cloud.posts, [])
      await shot('legacy')
      return
    }
    await editor(dialog, guest)
    assert.match(await dialog.innerText(), /[+\uff0b]\s*300/)
    const credit = dialog.locator('[data-handle-reward-coins]')
    if (lang === 'en') assert(await credit.isHidden())
    else {
      await credit.waitFor()
      assert.match(await credit.innerText(), /[+＋]\s*100/)
      assert(cloud.credited)
    }
    await shot('welcome')

    // Let the newer answer win before releasing an obsolete "taken".
    const input = dialog.locator(field)
    const [obsolete] = await Promise.all([
      page.waitForRequest((req) => new URL(req.url()).searchParams.get('value') === stale),
      input.fill(stale),
    ])
    await dialog.locator(feedback + '[data-state=pending]').waitFor()
    assert(await dialog.locator(confirm).isDisabled())
    await Promise.all([checked(race), input.fill(race)])
    await editor(dialog, race)
    cloud.release.resolve()
    const late = await obsolete.response()
    if (late) await late.finished() // Aborting the obsolete request is fine too.
    await shot('available')
    assert(await dialog.locator(feedback + '[data-state=available]').isVisible())
    assert(await dialog.locator(confirm).isEnabled())
    assert.deepEqual(cloud.posts, [])
    const [conflict] = await Promise.all([
      page.waitForResponse((res) => res.url() === origin + endpoint && res.request().method() === 'POST'),
      hit(dialog.locator(confirm)),
    ])
    assert.equal(conflict.status(), 409)
    const taken = dialog.locator(feedback + '[data-state=taken]')
    await taken.waitFor()
    assert((await taken.innerText()).trim())
    assert.equal(await input.inputValue(), race)
    assert(await dialog.locator(confirm).isDisabled())
    await shot('taken')
    const before = cloud.checks.length
    await Promise.all([checked(), hit(dialog.locator(random))])
    await dialog.locator(feedback + '[data-state=available]').waitFor()
    const rolled = await input.inputValue()
    assert(rolled && rolled !== race && cloud.checks.slice(before).includes(rolled))
    await editor(dialog, rolled)
    assert.deepEqual(cloud.posts, [{ name: race }])
    await shot('random')
    await hit(dialog.locator(confirm))
    await dialog.waitFor({ state: 'hidden' })
    await badge(rolled)
    assert(await prefs.isHidden())
    await target(home)
    await shot('claimed')
    await open()
    assert(await local.isHidden())
    const edit = settings.locator(field)
    assert.equal(await edit.inputValue(), rolled)
    // Enter may commit an IME candidate. It must not submit the name.
    await edit.focus()
    await edit.evaluate((input, value) => {
      input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
      input.value = value
      input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, data: value }))
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true }))
    }, rename)
    assert(await settings.locator(confirm).isDisabled())
    assert.equal(await edit.inputValue(), rename)
    await Promise.all([checked(rename), edit.dispatchEvent('compositionend', { data: rename })])
    await edit.blur()
    await editor(settings, rename)
    await hit(prefs.locator('[data-settings-tab=audio]'))
    await settings.waitFor({ state: 'hidden' })
    await hit(prefs.locator('[data-settings-tab=account]'))
    await editor(settings, rename)
    for (const selector of ['[data-account-sync]', '[data-account-logout]']) {
      const control = settings.locator(selector)
      await target(control)
      assert(await control.evaluate((el) => el.scrollWidth <= el.clientWidth))
    }
    await target(settings.locator(confirm))
    await shot('rename')
    await badge(rolled)
    assert.deepEqual(cloud.posts, [{ name: race }, { name: rolled }])
    await hit(settings.locator(confirm))
    await badge(rename)
    await close()
    await page.reload()
    await ready()
    await badge(rename)
    await target(home)
    await shot('reloaded')
    assert.deepEqual(cloud.posts, [{ name: race }, { name: rolled }, { name: rename }])
  }

  try {
    await run()
    assert.deepEqual(errors, [])
  } catch (error) {
    await shot(scenario + '-failed').catch(() => {})
    throw error
  } finally {
    cloud.release.resolve()
    await context.close()
  }
}

const host = createGameServer()
const engine = process.env.MOBILE_WEBKIT === '1'
  ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
  : await browser({ softwareCompositing: true })
console.log(engine.browserType().name(), engine.version())
host.server.listen(0, '127.0.0.1')
await once(host.server, 'listening')
const origin = 'http://127.0.0.1:' + host.server.address().port
const site = origin + '/'
// WebKit cannot fulfill an intercepted request with a redirect. Let the
// loopback host send the actual sign-in callback in both engines.
const [serve] = host.server.listeners('request')
host.server.off('request', serve)
host.server.on('request', (req, res) => {
  if (req.method === 'GET' && new URL(req.url, site).pathname === '/auth/google')
    return res.writeHead(302, { location: site + '#auth=done', 'cache-control': 'no-store' }).end()
  return serve(req, res)
})
try {
  for (const view of views) {
    const cloud = account()
    await device(view, cloud, 'new')
    if (view === views[0]) {
      await device(view, cloud, 'second')
      assert.equal(cloud.posts.length, 3)
      for (const scenario of ['legacy', 'legacy-host']) await device(view, account(scenario), scenario)
    }
    console.log('Passed handles', view)
  }
} finally {
  await engine.close()
  await host.close()
}
