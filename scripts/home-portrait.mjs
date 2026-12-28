// Exercise a release build with an iPhone-sized viewport, insets and local
// account fixtures. No external login, install prompt or player data required.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createGameServer } from '../server/index.ts'
import { playTest } from './play-test.mjs'
import { chooseField } from './fields.mjs'
import { rotateCheck } from './rotation.mjs'

if (process.env.SITE) throw Error('Local fixtures only')
const mobileWebKit = process.env.MOBILE_WEBKIT === '1'
const home = 'body[data-page=home] .scrollcast'
const brand = '奶蛙榮耀 · Honor of Naiwa'
const account = '[data-account-chip]'
const offer = '[data-install-banner]'
const selectors = [
  '.brand',
  '.funds',
  account,
  '[data-act=sound]',
  '[data-act=settings]',
  '[data-act=help]',
  '[name=home-language]',
  '.moves button',
  '.hero-build',
  '.gallery',
  '[data-step="-1"]',
  '[data-step="1"]',
  ...['rank', 'prep', 'wardrobe'].map((key) => '.tools [data-meta=' + key + ']'),
  '.entry-battle',
  '.entry-rank',
  '[data-act=rooms]',
  '[data-act=spectate]',
]

// Supply the same guest on both navigations, including requests issued
// during reload or by a page already controlled by the offline worker.
function guestHost() {
  const game = createGameServer()
  const { server } = game
  const [serve] = server.listeners('request')
  const fixtures = new Map([
    ['/auth/status', { enabled: true, user: null }],
    ['/api/ranked/status', { queues: { ranked: 3, aram: 2 } }],
    [
      '/api/ranked/leaderboard',
      {
        season: 1,
        top: Array.from({ length: 50 }, (_, i) => ({
          position: i + 1,
          name: i ? 'Player ' + (i + 1) : 'Mint Leaf',
          avatar: 'frog',
          stars: 50 - i,
          wins: 70 - i,
          losses: 10,
          mvps: 5,
        })),
      },
    ],
  ])
  server.off('request', serve)
  server.on('request', (req, res) => {
    const data = fixtures.get(req.url)
    if (req.method !== 'GET' || !data) return serve.call(server, req, res)
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  })
  return game
}

async function checkControls(page, list, width, height) {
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
      a.top >= 58.9 && a.left >= -0.1 && a.right <= width + 0.1 && a.bottom <= height - 33.9,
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
}

await playTest(
  'home-portrait',
  async ({ page, ready, resize, tap, out }) => {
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
        const root = document.querySelector('dialog[open]') || document.querySelector('#menu')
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
    await visible(account)
    assert.equal(await page.title(), brand)
    assert.equal(await find('.brand').getAttribute('aria-label'), brand)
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
    await checkControls(page, [...selectors, '[data-install-action]', '[data-install-dismiss]'], 390, 844)
    await tap('[data-install-dismiss]')
    await gone(offer)
    await shot('browser-home')
    await checkControls(page, selectors, 390, 844)
    for (const installed of [false, true]) {
      const prefix = installed ? 'app-' : 'browser-'
      if (installed) {
        await page.evaluate(() => {
          localStorage.removeItem('milky-install-dismissed')
          sessionStorage.setItem('installed', '1')
        })
        await page.reload()
        await ready()
        await visible(account)
        assert.equal(await find(offer).count(), 0)
        await shot('app-home')
        await checkControls(page, selectors, 390, 844)
      }
      await tap(account)
      await visible('[data-account-login]')
      await shot(prefix + 'account')
      assert((await find('.account-panel').innerText()).includes('Honor of Naiwa'))
      await close('dialog.account-panel')
      await tap('#menu [data-act=settings]')
      await visible('.preferences[open]')
      await shot(prefix + 'settings')
      await tap('[data-settings-tab=controls]')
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
      await tap('#menu [data-act=' + action + ']')
      await visible('.prompt[open]')
      await shot('app-' + action)
      if (action === 'help') await checkScroll('.prompt > section')
      await close('.prompt')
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
      await chooseField(find('[name=home-language]'), lang)
      await visible(home)
      await checkControls(page, selectors, 390, 844)
      if (lang !== 'tw') await shot('app-' + lang)
    }
    await resize(430, 932)
    await shot('app-large')
    await checkControls(page, selectors, 430, 932)
    await resize(390, 844)
    await tap('.entry-battle')
    await rotateCheck(page, 'tw')
    await resize(844, 390)
    await gone('.rotate-view')
    await visible('.battlefields')
    await tap('.hub-head [data-act=home]')
    await visible(home)
    await shot('landscape')
    // An active guest search follows the player back to Home. Cancelling
    // restores upright browsing without needing to change the route.
    await tap('.entry-battle')
    await tap('[data-mode=aram]')
    await tap('[data-act=queue-aram]')
    await visible('[data-queue-pill]')
    if (await find('.battlefields').isVisible()) await tap('.hub-head [data-act=home]')
    await visible(home)
    await resize(390, 844)
    await rotateCheck(page, 'tw')
    await resize(844, 390)
    await gone('.rotate-view')
    await tap('[data-queue-cancel]')
    await gone('[data-queue-pill]')
    await resize(390, 844)
    await shot('queue-cancelled')
  },
  [390, 844],
  mobileWebKit,
  guestHost,
)
