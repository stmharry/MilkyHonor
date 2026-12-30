// Exercise a release build with an iPhone-sized viewport, insets and local
// account fixtures. No external login, install prompt or player data required.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { accountHost, holdGuestSearch } from './account-host.mjs'
import { playTest } from './play-test.mjs'
import { chooseField } from './fields.mjs'
import { openFieldGuide, setHomeLanguage, setPlayMode } from './menu-actions.mjs'
import { rotateCheck } from './rotation.mjs'

if (process.env.SITE) throw Error('Local fixtures only')
const mobileWebKit = process.env.MOBILE_WEBKIT === '1'
const home = 'body[data-page=home] #menu[data-hero] section.hero-carousel[data-hero-scrub]'
const brand = '奶蛙榮耀 · Honor of Naiwa'
const settings = '.utility button[data-act=settings]'
const offer = '[data-install-banner]'
const accountTitle = { tw: '帳號與設定', en: 'Account & Settings', cn: '账号与设置' }
const signIn = { tw: /登入/, en: /sign in/i, cn: /登录/ }
const aram = { tw: /大亂鬥|ARAM/, en: /ARAM/, cn: /大乱斗|ARAM/ }
const modeControls = {
  classic: ['[data-quick-open]', '.hub-hero', '[name=lane]'],
  duel: ['[data-quick-open]', '.hub-hero', '[name=duel-hero]', '[name=opponent]'],
  aram: [],
}
const entries = ['.entry-battle', '.entry-rank', '[data-act=rooms]', '[data-act=spectate]']
const selectors = [
  '.home-head > .brand',
  '.hero-copy .moves [data-act=skills]',
  '.hero-copy .gallery[data-act=roster]',
  ...[-1, 0, 1].map((step) => `.hero-reel > button[data-reel-hero][data-step="${step}"]`),
  ...['rank', 'prep', 'wardrobe'].map((key) => '.tools [data-meta=' + key + ']'),
  ...entries,
]

async function checkControls(page, list) {
  const { width, height } = page.viewportSize()
  const top = height > width ? 59 : 0
  const bottom = height > width ? 34 : 0
  const boxes = await page.evaluate(
    (selectors) =>
      selectors.map((selector) => {
        const el = document.querySelector(selector)
        if (!el) throw Error(selector)
        const { left, top, right, bottom, width, height } = el.getBoundingClientRect()
        const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
        return { selector, left, top, right, bottom, width, height, hit: el.contains(hit) }
      }),
    list,
  )
  for (const [index, a] of boxes.entries()) {
    assert(a.width >= 43.99 && a.height >= 43.99, 'Undersize ' + JSON.stringify(a))
    assert(
      a.top >= top - 0.1 && a.left >= -0.1 && a.right <= width + 0.1 && a.bottom <= height - bottom + 0.1,
      'Outside insets ' + JSON.stringify(a),
    )
    assert(a.hit, 'Covered ' + JSON.stringify(a))
    for (const b of boxes.slice(0, index)) {
      const overlap =
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.1 &&
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.1
      assert(!overlap, 'Overlap ' + JSON.stringify([a, b]))
    }
  }
  return boxes
}

async function checkEnglishPicker(page) {
  await page.locator(settings).tap()
  await page.locator('[data-settings-tab=display]').tap()
  const value = page.locator('#prefs-display [data-locale] .field-value')
  assert.equal(await value.innerText(), 'English')
  assert(
    await value.evaluate((el) => {
      const r = el.getBoundingClientRect()
      const button = el.closest('button').getBoundingClientRect()
      return (
        el.clientWidth > 0 &&
        el.scrollWidth <= el.clientWidth + 1 &&
        r.left >= button.left &&
        r.right <= button.right
      )
    }),
    'Clipped English picker label',
  )
  await page.locator('.preferences header [data-dismiss]').tap()
  await page.locator('.preferences[open]').waitFor({ state: 'hidden' })
}

async function checkHome(page, lang, { signedIn = false, install = false } = {}) {
  const buttons = ['.utility [data-act=sound]', '.utility button[data-act=social]', settings]
  if (signedIn) buttons.unshift('.utility .funds')
  assert.equal(await page.locator('.utility button:not(.pad-badge):visible').count(), buttons.length)
  const controls = [...buttons, ...selectors]
  if (install) controls.push('[data-install-action]', '[data-install-dismiss]')
  const boxes = await checkControls(page, controls)
  const [spot, reel, copy, dock] = await page.evaluate(
    (selectors) => selectors.map((s) => document.querySelector(s).getBoundingClientRect().toJSON()),
    ['#spot', home, '.hero-copy', '.playbook'],
  )
  assert(
    spot.height > 0 && reel.height >= 52 && spot.bottom <= copy.top + 0.5 && copy.bottom <= reel.top + 0.5,
    'Expected stage, nameplate and reel in order ' + JSON.stringify({ spot, reel, copy }),
  )
  const { width, height } = page.viewportSize()
  const portrait = width < height
  if (portrait) {
    assert(reel.bottom <= dock.top + 0.5 && dock.bottom <= height - 34 + 0.5, 'Dock outside portrait track')
    assert(dock.height <= 130.5, 'Oversized portrait dock ' + dock.height)
  } else {
    assert(Math.max(spot.right, reel.right, copy.right) <= dock.left + 0.5, 'Dock overlaps hero controls')
  }
  for (let i = 1; i < buttons.length; i++) {
    const a = boxes[i - 1]
    const b = boxes[i]
    assert(
      a.right <= b.left && Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) <= 1,
      'Utility order ' + JSON.stringify([a, b]),
    )
  }
  const [battle, ranked, rooms, watch] = entries.map((selector) => boxes.find((box) => box.selector === selector))
  if (portrait) {
    assert(
      Math.abs(battle.top - ranked.top) <= 1 &&
        Math.abs(battle.width - ranked.width) <= 1 &&
        Math.abs(battle.height - ranked.height) <= 1 &&
        battle.right <= ranked.left + 0.1,
      'Battle and Ranked must be equal cards side by side',
    )
  } else {
    assert(
      battle.bottom <= ranked.top + 0.1 && Math.abs(battle.left - ranked.left) <= 1,
      'Battle and Ranked must stack on the right',
    )
  }
  assert(
    Math.max(battle.bottom, ranked.bottom) <= Math.min(rooms.top, watch.top) + 0.1 &&
      Math.abs(rooms.top - watch.top) <= 1 &&
      rooms.right <= watch.left + 0.1,
    'Join and Watch must share a row below the cards',
  )
  const button = page.locator(settings)
  assert.equal(await button.getAttribute('data-phase'), signedIn ? 'synced' : 'guest')
  assert.equal(await button.evaluate((el) => el.hasAttribute('data-signed-in')), signedIn)
  assert(await button.locator('.account-gear').isVisible())
  for (const part of ['.account-avatar', '.account-status'])
    assert.equal(await button.locator(part).isVisible(), signedIn, part)
  if (signedIn) {
    assert.equal(await page.locator('.funds span').innerText(), '4200')
  } else {
    assert(await page.locator('.utility .funds').isHidden())
    assert.equal(await button.getAttribute('aria-label'), accountTitle[lang])
    const rank = await page.locator('.entry-rank').innerText()
    assert.match(rank, /S1/)
    assert.match(rank, signIn[lang])
  }
  assert.match(await page.locator('.entry-battle').innerText(), aram[lang])
}

await playTest(
  'home-portrait',
  async ({ page, ready, resize, tap, out, game }) => {
    // Exercise the guest sign-in label when there's no live queue to display.
    game.setRankedCount(0)
    await holdGuestSearch(page)
    const find = (s) => page.locator(s)
    const visible = (s) => find(s).first().waitFor()
    const gone = (s) => find(s).first().waitFor({ state: 'hidden' })
    const shot = async (name) => {
      await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      })
      assert.equal(await find('body[data-rotate],.rotate-view[open]').count(), 0, name)
      await page.screenshot({
        path: join(out, name + '.png'),
        animations: 'disabled',
        scale: 'css',
        timeout: 60000,
      })
      console.log('Captured', name)
      const issues = await page.evaluate(() => {
        const issues = []
        if (document.documentElement.scrollWidth > innerWidth) issues.push('document overflow')
        const root = [...document.querySelectorAll('dialog[open]')].at(-1) || document.querySelector('#menu')
        const rect = root.getBoundingClientRect()
        if (root.scrollWidth > root.clientWidth + 1) issues.push('root overflow')
        if (
          root.tagName === 'DIALOG' &&
          (rect.top < 58.9 ||
            rect.bottom > innerHeight - 33.9 ||
            rect.left < -0.1 ||
            rect.right > innerWidth + 0.1)
        )
          issues.push([root.className, rect.toJSON()])
        for (const el of root.querySelectorAll(
          'header:not(.brand), .surface, .hero-copy, .tools, .playbook, .boutique, .guide, .skill-row',
        )) {
          if (el.clientWidth && el.scrollWidth > el.clientWidth + 1)
            issues.push([el.className, el.clientWidth, el.scrollWidth])
        }
        return issues
      })
      assert.deepEqual(issues, [], name)
    }
    const checkScroll = async (selector) => {
      const scrollable = await find(selector).evaluate((el) => {
        const style = getComputedStyle(el)
        el.scrollTop = el.scrollHeight
        const reached = el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1
        el.scrollTop = 0
        return reached && ['scroll', 'auto'].includes(style.overflowY) && style.touchAction !== 'none'
      })
      assert(scrollable, selector + ' cannot scroll to its last row')
    }
    const close = async (root) => {
      await tap(root + ' header :is(.close,[data-dismiss])')
      await gone(root)
      await visible(home)
    }
    const openAccount = async (lang) => {
      await tap(settings)
      const panel = find('.preferences[open] #prefs-account[data-account-panel][data-phase=guest]')
      await panel.locator('[data-account-login]').waitFor()
      assert.equal(await find('dialog[open]').count(), 1)
      assert.equal(await find('.preferences header h2').innerText(), accountTitle[lang])
      assert.equal(await find('.preferences nav [data-settings-tab=account]').getAttribute('aria-selected'), 'true')
      assert(await panel.locator('[data-local-name]').isEditable())
      assert(await panel.locator('[data-account-name]').isHidden())
    }
    const checkHeader = async (selector) => {
      const { width, height } = page.viewportSize()
      const box = await find(selector).boundingBox()
      assert(box && box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height)
      for (const neighbor of ['.brand', '.tools', '.utility']) {
        const b = await find('.home-head ' + neighbor).boundingBox()
        assert(b, 'Missing ' + neighbor)
        const gapX = Math.max(b.x - box.x - box.width, box.x - b.x - b.width)
        const gapY = Math.max(b.y - box.y - box.height, box.y - b.y - b.height)
        assert(Math.max(gapX, gapY) >= -0.1, selector + ' overlaps ' + neighbor)
      }
    }
    await page.addInitScript(() => {
      if (sessionStorage.getItem('installed')) Object.defineProperty(navigator, 'standalone', { value: true })
      localStorage.setItem(
        'milky-honor.preferences.1',
        JSON.stringify({ hero: 'frog', muted: true, lang: 'tw' }),
      )
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.documentElement.style
        const sync = () => {
          style.setProperty('--safe-top', innerHeight > innerWidth ? '59px' : '0px')
          style.setProperty('--safe-bottom', innerHeight > innerWidth ? '34px' : '0px')
        }
        sync()
        window.addEventListener('resize', sync)
      })
    })
    await page.reload()
    await ready()
    await visible(settings + '[data-phase=guest]')
    assert.equal(await page.title(), brand)
    assert.equal(await find('.home-head > .brand').getAttribute('aria-label'), brand)
    if (!mobileWebKit)
      await page.evaluate(() =>
        window.dispatchEvent(
          Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
            platforms: ['web'],
            userChoice: new Promise(() => {}),
            prompt: async () => {},
          }),
        ),
      )
    await visible(offer)
    await shot('browser-install')
    await checkHome(page, 'tw', { install: true })
    await setHomeLanguage(page, 'en')
    await checkHome(page, 'en', { install: true })
    await checkEnglishPicker(page)
    await resize(844, 390)
    await shot('browser-install-landscape')
    await checkHeader(offer)
    await checkHome(page, 'en', { install: true })
    // Keep the install invitation available when the queue moves back to Home.
    await tap('.entry-battle')
    await tap('[data-mode=aram]')
    await setPlayMode(page, 'online')
    await tap('.launch[data-act=queue-aram]')
    await visible('[data-queue-pill]')
    if (await find('.battlefields').isVisible()) await tap('.hub-head [data-act=home]')
    await visible(home)
    await visible('.home-head [data-queue-pill]')
    await gone(offer)
    await checkHeader('[data-queue-pill]')
    await checkControls(page, ['[data-queue-cancel]'])
    await resize(390, 844)
    await rotateCheck(page, 'en')
    await tap('.rotate-plate [data-rotate-exit]')
    await gone('[data-queue-pill]')
    await gone('body[data-queuing]')
    await visible(offer)
    await shot('queue-cancelled')
    await checkHome(page, 'en', { install: true })
    await setHomeLanguage(page, 'tw')
    await tap('[data-install-dismiss]')
    await gone(offer)
    await shot('browser-home')
    await checkHome(page, 'tw')
    for (const installed of [false, true]) {
      const prefix = installed ? 'app-' : 'browser-'
      if (installed) {
        await page.evaluate(() => {
          localStorage.removeItem('milky-install-dismissed')
          sessionStorage.setItem('installed', '1')
        })
        await page.reload()
        await ready()
        await visible(settings + '[data-phase=guest]')
        assert.equal(await find(offer).count(), 0)
        await shot('app-home')
        await checkHome(page, 'tw')
      }
      await openAccount('tw')
      await shot(prefix + 'account')
      await tap('[data-settings-tab=audio]')
      await visible('#prefs-audio')
      await shot(prefix + 'settings')
      await tap('[data-settings-tab=controls]')
      await visible('#prefs-controls')
      assert.equal(await find('#prefs-controls input').count(), 0)
      await shot(prefix + 'controls')
      await close('.preferences')
      await tap('.tools [data-meta=wardrobe]')
      await visible('[data-look-apply]')
      await shot(prefix + 'wardrobe')
      const drag = await find('[data-wardrobe-stage]').boundingBox()
      const spot = await find('#spot').boundingBox()
      const slots = await find('[data-look-slot]').first().boundingBox()
      assert(drag && spot && slots && drag.height > 150 && drag.y + drag.height <= slots.y + 1)
      for (const key of ['x', 'y', 'width', 'height'])
        assert(Math.abs(spot[key] - drag[key]) < 2, JSON.stringify({ drag, spot }))
      if (installed) await checkScroll('.mh-wardrobe .boutique')
      await tap('[data-wardrobe-pose]')
      await tap('[data-look-slot=face]')
      await tap('[data-look-item=shades]')
      await shot(prefix + 'try-on')
      await close('.mh-meta')
    }
    for (const action of ['skills', 'help', 'roster']) {
      if (action === 'help') await openFieldGuide(page)
      else await tap('#menu [data-act=' + action + ']')
      const dialog = '.prompt[open]:not(.preferences)'
      await visible(dialog)
      await shot('app-' + action)
      if (action === 'help') await checkScroll(dialog + ' > section')
      await close(dialog)
      if (action === 'help') await close('.preferences')
    }
    for (const tab of ['prep', 'rank']) {
      await tap('#menu .tools [data-meta=' + tab + ']')
      await visible('.mh-meta[open]')
      await shot('app-' + tab)
      if (tab === 'prep') {
        await checkScroll('.mh-prep .catalog')
        await tap('.mh-meta .tabs button', 1)
        await shot('app-arcana')
      }
      await close('.mh-meta')
    }
    await tap('#menu [data-act=draft]')
    await visible('[data-queue-practice]')
    await visible('[data-queue-login]')
    await shot('app-ranked')
    await tap('[data-queue-leaderboard]')
    await page.getByText('Mint Leaf', { exact: true }).first().waitFor()
    await shot('app-leaderboard')
    const list = find('.ladder-scroll')
    assert(
      await list.evaluate((el) => {
        el.scrollTop = el.scrollHeight
        return el.scrollTop > 0 && ['auto', 'scroll'].includes(getComputedStyle(el).overflowY)
      }),
    )
    await shot('app-ladder-last')
    await close('.rq-hub')
    for (const lang of ['en', 'cn', 'tw']) {
      await setHomeLanguage(page, lang)
      await visible(home)
      await checkHome(page, lang)
      if (lang !== 'tw') {
        await shot('app-' + lang)
        await openAccount(lang)
        await close('.preferences')
      }
    }
    await resize(430, 932)
    await shot('app-large')
    await checkHome(page, 'tw')
    await resize(390, 844)
    await tap('.entry-battle')
    await visible('.battlefields')
    for (const [mode, extra] of Object.entries(modeControls)) {
      await tap('[data-mode=' + mode + ']')
      await visible('[data-mode=' + mode + '][aria-pressed=true]')
      await shot('app-battlefields-' + mode)
      const modes = mode === 'aram' ? ['online', 'solo', 'custom'] : ['solo', 'custom']
      const launch = { online: 'queue-aram', solo: 'play', custom: 'create' }
      assert.equal(await find('.battlefields [data-act=rooms]').count(), 0)
      assert.equal(await find('.hub-options [data-play-mode]').count(), modes.length)
      for (const choice of modes) {
        // Check the default before switching to the other launch actions.
        if (choice !== modes[0]) await setPlayMode(page, choice)
        const active = find('.hub-options [data-play-mode][aria-pressed=true]')
        assert.equal(await active.getAttribute('data-play-mode'), choice)
        assert.equal(await find('.battlefields .launch').getAttribute('data-act'), launch[choice])
        assert.equal(await find('.battlefields [name=difficulty]').isVisible(), choice !== 'online')
        assert.equal(await find('.battlefields [data-act=party-aram]').isVisible(), choice === 'online')
        const controls = [
          '[data-act=home]',
          ...Object.keys(modeControls).map((key) => '[data-mode=' + key + ']'),
          ...modes.map((key) => '.hub-options [data-play-mode=' + key + ']'),
          '[name=spell]',
          choice === 'online' ? '[data-act=party-aram]' : '[name=difficulty]',
          '.launch',
          ...extra,
        ]
        await checkControls(page, controls.map((s) => '.battlefields ' + s))
      }
      await setPlayMode(page, modes[0])
      if (mode === 'classic') {
        await chooseField(find('.hub-options [name=lane]'), 'jungle')
        await chooseField(find('.hub-options [name=difficulty]'), 'hard')
      } else if (mode === 'duel') await chooseField(find('.hub-options [name=opponent]'), 'veil')
      else await visible('.hub-roll')
    }
    await resize(844, 390)
    await visible('.battlefields')
    await tap('.hub-head [data-act=home]')
    await visible(home)
    await shot('landscape')
    await checkHome(page, 'tw')
    // The ordinary landscape Cancel action remains available after rotation.
    await resize(390, 844)
    await tap('.entry-battle')
    await tap('[data-mode=aram]')
    await setPlayMode(page, 'online')
    await tap('.launch[data-act=queue-aram]')
    await visible('[data-queue-pill]')
    await rotateCheck(page, 'tw')
    await resize(844, 390)
    await gone('.rotate-view')
    await tap('[data-queue-cancel]')
    await gone('[data-queue-pill]')
    if (await find('.battlefields').isVisible()) await tap('.hub-head [data-act=home]')
    await visible(home)
    await resize(390, 844)
    await shot('app-queue-cancelled')
    await checkHome(page, 'tw')
    const snapshot = game.signIn()
    snapshot.handle = snapshot.user.name
    snapshot.needsHandle = false
    // Intercept at the host so the installed WebKit page gets the same reply.
    const { server } = game
    const [serve] = server.listeners('request')
    server.off('request', serve)
    server.on('request', (req, res) => {
      if (req.method !== 'GET' || req.url !== '/api/account/social') return serve.call(server, req, res)
      assert.equal(req.headers['x-milky-account'], snapshot.user.id)
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify({ ok: false, error: 'unavailable' }))
    })
    await page.reload()
    await ready()
    await visible(settings + '[data-phase=synced]')
    await setHomeLanguage(page, 'en')
    await shot('app-signed-in')
    await checkHome(page, 'en', { signedIn: true })
    await tap(settings)
    const managed = find('.preferences[open] #prefs-account[data-account-panel][data-phase=synced]')
    await managed.locator('[data-account-name]').waitFor()
    assert.equal(await managed.locator('[data-account-name]').inputValue(), snapshot.handle)
    assert(await managed.locator('[data-local-name]').isHidden())
    assert(await managed.locator('[data-account-login]').isHidden())
    await shot('app-signed-in-account')
    await close('.preferences')
  },
  [390, 844],
  mobileWebKit,
  accountHost,
)
