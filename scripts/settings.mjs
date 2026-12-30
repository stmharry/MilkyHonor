// Real controls on a loopback origin. Only the provider and the cloud account
// are fixtures. Each login navigates away and returns through #auth=done.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { initialRanked } from '../server/season.ts'
import { Profile } from '../src/meta/profile.ts'
import { accountHost } from './account-host.mjs'
import { chooseField, fieldValue, options } from './fields.mjs'
import { setHomeLanguage } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Only run the account fixture on loopback')
const webkit = process.env.MOBILE_WEBKIT === '1'
const engine = webkit ? 'webkit' : 'chromium'
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const labels = {
  tw: ['帳號與設定', '帳號', '音訊', '顯示', '操作'],
  en: ['Account & Settings', 'Account', 'Audio', 'Display', 'Controls'],
  cn: ['账号与设置', '账号', '音频', '显示', '操作'],
}
const langs = process.env.LANGS?.split(',') ?? Object.keys(labels)
const views = ['390x844', '430x932', '844x390', '568x320', '1200x720', '1440x900']
const sizes = process.env.VIEWS?.split(',') ?? views
for (const size of sizes) assert(views.includes(size), size)
for (const lang of langs) assert(labels[lang], lang)

function setup() {
  const key = 'milky-honor.preferences.1'
  if (!sessionStorage.getItem('prepared')) {
    localStorage.setItem(key, JSON.stringify({ quality: 'battery', muted: true }))
    sessionStorage.setItem('prepared', '1')
  }
  // One real Home paint per canvas size is enough to check the DOM overlays.
  // Leave the game clock, resize, input and all browser focus events running.
  const inspector = (window.__THREE_DEVTOOLS__ = new EventTarget())
  inspector.addEventListener('observe', ({ detail: renderer }) => {
    if (!renderer.isWebGLRenderer) return
    const draw = renderer.render.bind(renderer)
    let size
    let count = 0
    renderer.render = (...args) => {
      const canvas = renderer.domElement
      const next = [
        canvas.width,
        canvas.height,
        document.querySelector('#loading')?.hidden,
        document.querySelector('#menu')?.dataset.hero,
      ].join()
      if (size !== next) {
        size = next
        count = 0
      }
      if (document.body?.dataset.page !== 'home' || renderer.getRenderTarget() || count++ < 3) draw(...args)
    }
  })
}

async function mockLogin(context, site, { server }) {
  let active = false
  let name = 'Mint Leaf'
  const user = {
    id: 'b'.repeat(24),
    picture: 'https://lh3.googleusercontent.com/a/mock',
  }
  const ranked = initialRanked()
  const save = new Profile({ getItem: () => null, setItem() {} }).save
  let profile = { ...save, coins: 123456 }
  let revision = 1
  const identity = () => ({
    user: { ...user, name },
    handle: name,
    needsHandle: false,
  })
  // Service-worker-controlled WebKit pages can bypass Playwright request
  // interception after a redirect. Resolve just the fixture portrait locally
  // before WebKit could send its fictitious path to the real photo provider.
  if (webkit) {
    await context.addInitScript((picture) => {
      const image = HTMLImageElement.prototype
      const src = Object.getOwnPropertyDescriptor(image, 'src')
      Object.defineProperty(image, 'src', {
        ...src,
        set(value) {
          src.set.call(this, value === picture ? './portraits/frog.webp' : value)
        },
      })
    }, user.picture)
  } else {
    await context.route(user.picture, (route) =>
      route.fulfill({ contentType: 'image/webp', body: readFileSync('public/portraits/frog.webp') }),
    )
  }
  // Keep identity and profile on the loopback server across the round trip,
  // including the real 302 response back to the application.
  const [serve] = server.listeners('request')
  server.off('request', serve)
  server.on('request', async (req, res) => {
    const url = new URL(req.url, site)
    const key = req.method + ' ' + url.pathname
    if (key === 'GET /auth/google') {
      assert.equal(url.searchParams.get('return'), site)
      active = true
      return res
        .writeHead(302, {
          location: site + '#auth=done',
          'cache-control': 'no-store',
        })
        .end()
    }
    const reply = (json, status = 200) => {
      res.writeHead(status, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      })
      res.end(JSON.stringify(json))
    }
    if (key === 'GET /auth/status')
      return reply({
        enabled: true,
        ...(active ? identity() : { user: null }),
      })
    if (key === 'GET /api/ranked/status')
      return reply({
        queues: { ranked: 1, aram: 2 },
        ...(active && { ranked }),
      })
    if (!['/api/account/name', '/api/account/social', '/api/profile', '/auth/logout'].includes(url.pathname))
      return serve.call(server, req, res)
    if (!active) return reply({}, 401)
    if (key === 'GET /api/account/social') {
      assert.equal(req.headers['x-milky-account'], user.id)
      return reply({
        ok: true,
        state: {
          revision: 1,
          friends: [],
          incoming: ['RiverMint'],
          outgoing: [],
          received: [],
          sent: [],
          invites: [],
          destination: null,
          claimsLeft: 5,
          giftsLeft: 5,
        },
      })
    }
    if (key === 'GET /api/account/name') return reply({ valid: true, available: true })
    if (key === 'POST /auth/logout') {
      active = false
      return reply({ ok: true })
    }
    if (key === 'POST /api/account/name' || key === 'PUT /api/profile') {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const body = JSON.parse(Buffer.concat(chunks).toString())
      if (key === 'POST /api/account/name') {
        name = body.name
        return reply({ handle: name })
      }
      profile = body.profile
      revision++
    } else if (key !== 'GET /api/profile') return reply({}, 405)
    reply({
      ...identity(),
      profile,
      revision,
      updatedAt: 1700000000000,
      ranked,
      welcomeGranted: true,
    })
  })
}

function header(menu, { signed, title }) {
  const issues = []
  const seen = (el) => el.getClientRects().length > 0
  const buttons = [...menu.querySelectorAll('.utility button')].filter(seen)
  const settings = menu.querySelector('.utility [data-act=settings]')
  const acts = buttons.map((el) => el.dataset.act ?? 'coins')
  if (acts.join() !== (signed ? 'coins,sound,social,settings' : 'sound,social,settings')) issues.push(acts)
  const name = settings.getAttribute('aria-label')
  if (signed ? !name.startsWith(title + ' · ') : name !== title) issues.push(name)
  for (const css of ['.account-avatar', '.account-status', '.account-gear']) {
    const part = settings.querySelector(css)
    if (seen(part) !== (signed || css === '.account-gear')) issues.push(css)
    const box = part.getBoundingClientRect()
    if (seen(part) && box.width < (css === '.account-status' ? 7 : 14)) issues.push([css, box.width])
  }
  const targets = [...menu.querySelectorAll('.brand,.tools,[data-install-banner],.utility button')].filter(
    seen,
  )
  targets.forEach((el, i) => {
    const r = el.getBoundingClientRect()
    if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)
      issues.push(['Off screen', el.className, r.toJSON()])
    if (
      buttons.includes(el) &&
      (Math.min(r.width, r.height) < 43.9 ||
        !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
    )
      issues.push(['Unreachable', el.outerHTML.slice(0, 80), r.toJSON()])
    for (const other of targets.slice(i + 1)) {
      const b = other.getBoundingClientRect()
      if (
        Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 &&
        Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 1
      )
        issues.push(['Overlap', el.className, other.className])
    }
  })
  return issues
}

function geometry(panel, { tab, copy }) {
  const issues = []
  const nav = panel.querySelector('nav')
  const rail = innerWidth >= 520 && innerWidth > innerHeight
  const selected = nav.querySelector('[aria-selected=true]')
  if (selected?.dataset.settingsTab !== tab) issues.push('Wrong active tab')
  if (nav.getAttribute('aria-orientation') !== (rail ? 'vertical' : 'horizontal')) issues.push('Orientation')
  const pane = panel.querySelector('.pref-pane:not([hidden])')
  if (pane.id !== 'prefs-' + tab) issues.push(pane.id)
  if (tab === 'display') {
    const fields = [
      '[data-quality][role=combobox]',
      '[data-fps-cap][role=combobox]',
      '[data-show-fps][role=switch]',
      '[data-locale][role=combobox]',
      '[data-install-settings]',
    ]
    if (document.fullscreenEnabled) fields.push('[data-full]')
    if (pane.querySelectorAll('button,input,select,[role=slider]').length !== fields.length)
      issues.push('Unexpected Display controls')
    for (const selector of fields)
      if (!pane.querySelector(selector)?.getClientRects().length)
        issues.push(['Missing control', selector])
  }
  const buttons = [...nav.children]
  const actual = [panel.querySelector('h2'), ...buttons].map((el) => el.textContent.trim())
  if (actual.join() !== copy.join()) issues.push(actual)
  if (document.querySelectorAll('dialog[open]').length !== 1) issues.push('Unexpected dialog')
  const cards = [...pane.querySelectorAll('.pref-card')].filter((el) => el.getClientRects().length)
  if (cards.length < 2) issues.push('Missing group')
  const area = pane.getBoundingClientRect()
  const side = nav.getBoundingClientRect()
  if (rail ? side.right > area.left + 1 : side.bottom > area.top + 1) issues.push('Tab overlap')
  for (const el of [
    panel,
    pane,
    nav,
    ...cards,
    ...buttons,
    ...pane.querySelectorAll('button,.field-value,label'),
  ]) {
    if (el.scrollWidth > el.clientWidth + 1)
      issues.push(['Width', el.className, el.scrollWidth, el.clientWidth])
    if (el.getClientRects().length && parseFloat(getComputedStyle(el).fontSize) < 12)
      issues.push(el.className)
  }
  for (const el of panel.querySelectorAll('button,input,a,[role=slider]')) {
    if (!el.getClientRects().length) continue
    if (pane.contains(el)) el.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    const r = el.getBoundingClientRect()
    const center = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    if (
      Math.min(r.width, r.height) < 43.9 ||
      r.top < -1 ||
      r.bottom > innerHeight + 1 ||
      (pane.contains(el) && (r.top < area.top - 1 || r.bottom > area.bottom + 1)) ||
      (!el.disabled && !el.contains(center))
    )
      issues.push(['Hit area', el.outerHTML.slice(0, 100), r.toJSON(), center?.className])
  }
  pane.scrollTop = 0
  return issues
}

for (const mouse of [false, true]) {
  const selected = sizes.filter((size) => ['1200x720', '1440x900'].includes(size) === mouse)
  if (!selected.length) continue
  await playTest(
    'settings',
    async ({ page, context, site, ready, resize, tap, shot, game }) => {
      await mockLogin(context, site, game)
      await page.addInitScript(setup)
      await page.reload()
      await ready()
      const panel = page.locator('dialog.preferences[open]')
      const button = '#menu .utility [data-act=settings]'
      const account = panel.locator('#prefs-account')
      const tab = (id) => tap('[data-settings-tab=' + id + ']')
      const close = async () => {
        await tap('.preferences footer [data-dismiss]')
        await panel.waitFor({ state: 'detached' })
      }
      const open = async () => {
        await tap(button)
        await account.waitFor()
        assert.equal(
          await page.locator('[data-account-settings],[data-account-chip],.account-panel').count(),
          0,
        )
        assert((await account.locator('.account-version').innerText()).includes('v' + version))
        assert.equal(
          await account.locator('a').getAttribute('href'),
          'https://honor-of-naiwa.stmharry.io/privacy',
        )
      }
      const offer = () =>
        page.evaluate(() => {
          const event = new Event('beforeinstallprompt', { cancelable: true })
          window.dispatchEvent(Object.assign(event, { prompt() {} }))
        })
      let serial = 0
      for (const lang of langs) {
        await setHomeLanguage(page, lang)
        const copy = labels[lang]
        for (const size of selected) {
          await resize(...size.split('x').map(Number))
          await offer()
          const check = async (id, label = id) => {
            const slug = [engine, lang, size, label].join('-')
            assert.deepEqual(await panel.evaluate(geometry, { tab: id, copy }), [], slug)
            await shot(slug)
          }
          const home = async (signed) => {
            const slug = [engine, lang, size, signed ? 'player' : 'guest'].join('-')
            await page.locator(button + (signed ? '[data-phase=synced]' : '[data-phase=guest]')).waitFor()
            if (signed) await page.locator(button + ' img').evaluate((el) => el.decode())
            await shot(slug)
            assert.deepEqual(
              await page.locator('#menu').evaluate(header, { signed, title: copy[0] }),
              [],
              slug,
            )
            await open()
          }
          const guest = 'Local' + ++serial
          await home(false)
          const local = account.locator('[data-local-name]')
          await local.fill(guest)
          await check('account', 'local')
          await tab('audio')
          assert.equal((await options(panel.locator('[data-track-mode]'))).length, 15)
          assert.equal(await panel.locator('[role=slider]').count(), 2)
          assert.equal(await panel.locator('#prefs-audio [role=switch]').count(), 2)
          await check('audio')
          await tab('controls')
          assert.equal(await panel.locator('#prefs-controls input').count(), 0)
          assert(await panel.locator('[name=difficulty]').isVisible())
          await check('controls')
          await tab('display')
          await check('display')
          const display = panel.locator('#prefs-display')
          const quality = display.locator('[data-quality]')
          const locale = display.locator('[data-locale]')
          const values = async (picker) => (await options(picker)).map((option) => option.value)
          assert.deepEqual(await values(quality), ['auto', 'detail', 'battery'])
          assert.deepEqual(await values(locale), ['tw', 'en', 'cn'])
          assert.equal(await fieldValue(locale), lang)
          assert.equal(await fieldValue(quality), 'battery')
          await quality.press('ArrowLeft')
          assert.equal(await fieldValue(quality), 'detail')
          await chooseField(quality, 'battery')
          assert(await quality.evaluate((el) => el === document.activeElement))
          await tab('account')
          assert.equal(await local.inputValue(), guest)
          await tap('[data-account-login]')
          // A returning player lands in the single Settings dialog without a second tap.
          await panel
            .locator('#prefs-account[data-phase=synced] [data-account-name]')
            .waitFor({ timeout: 60000 })
          await ready()
          assert.equal(await page.locator('dialog[open]').count(), 1)
          await close()
          await offer()
          await home(true)
          const handle = account.locator('[data-account-name]')
          const name = 'Jade' + ++serial
          await handle.fill(name)
          await tab('audio')
          await tab('account')
          assert.equal(await handle.inputValue(), name)
          await account.locator('[data-handle-feedback][data-state=available]').waitFor()
          await tap('#prefs-account [data-handle-confirm]')
          await page.locator(button + '[data-phase=synced][aria-label*="' + name + '"]').waitFor()
          assert.equal(await account.locator('.account-name').textContent(), name)
          await check('account', 'handle')
          await tap('[data-account-logout]')
          await local.waitFor()
          assert.equal(await local.inputValue(), guest)
          await close()
        }
      }
    },
    selected[0].split('x').map(Number),
    webkit,
    accountHost,
    { mouse, softwareCompositing: true },
  )
}
