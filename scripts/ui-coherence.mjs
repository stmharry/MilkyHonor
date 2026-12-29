// Use the actual app, release styles and synthetic accounts. Only the fixture
// can mount a queue row without a search, or settle a match on demand. Live
// queues, draft turns and the rotation cover have separate end-to-end checks.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'
import { devices, webkit } from 'playwright'
import { accountHost } from './account-host.mjs'
import { browser as chromium, watchBrowser } from './browser.mjs'
import { fixture } from './fixture.mjs'
import { setPlayMode } from './menu-actions.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Use loopback for synthetic player data')
const mobile = process.env.MOBILE_WEBKIT === '1'
const engine = mobile ? 'webkit' : 'chromium'
const out = process.env.SHOTS || 'test-results/coherence/' + engine
mkdirSync(out, { recursive: true })
const bundle = await build({
  stdin: {
    contents: `
      import { queuePill } from './src/ui/queue-pill.ts'
      import { portrait } from './src/ui/words.ts'
      import { Profile } from './src/meta/profile.ts'
      import { Panels } from './src/meta/panels.ts'
      import { HERO_IDS } from './src/sim/types.ts'
      import { prefs } from './src/prefs.ts'
      import { Showcase } from './src/view/showcase.ts'
      import './src/main.ts'
      // Wardrobe needs a newly framed hero before the previous screen is uncovered.
      const draw = Showcase.prototype.draw
      Showcase.prototype.draw = function (dt) {
        draw.call(this, dt)
        if (document.body.dataset.page === 'wardrobe' && this.onScreen && !this.dirty &&
            !document.getElementById('loading').hidden) window.wardrobeReadyUnderCover = true
      }
      window.showSearchRow = (mode = 'aram') => {
        const pill = queuePill({lang:prefs.lang, cancel:() => pill.dispose()})
        pill.update({type:'queue:waiting', mode, count:3, elapsedMs:8500})
      }
      window.showReceipt = (practice) => {
        const p = new Profile({getItem:()=>null, setItem(){}})
        const roster = HERO_IDS.slice(0,10).map((hero,i) => ({
          id:i+1, kind:'hero', hero, team:i<5 ? 0 : 1, bot:i>0,
          score:{kills:i<5 ? 3 : 2, deaths:i<5 ? 2 : 3, assists:i, damage:6500-240*i,
            taken:2350+90*i, earned:8800-84*i, towers:i*70, healed:i*40, lastHits:21-i},
        }))
        const mode = practice ? 'classic' : 'aram'
        const receipt = p.finish({mode, time:428, kills:[15,10], winner:0, roster}, 1, practice)
        const close = () => panel.dispose()
        const panel = new Panels(document.getElementById('panels'), p, () => prefs.lang, portrait,
          () => {}, 'result', roster[0].hero, close, receipt, close, mode, undefined, undefined, !practice)
        panel.mount()
      }
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  write: false,
  loader: { '.css': 'empty' },
  define: {
    'import.meta.env.PROD': 'false',
    __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json')).version),
  },
})
const views = (process.env.VIEWS || '390x844,430x932,852x393,1440x900').split(',').map((v) => {
  const [width, height] = v.split('x').map(Number)
  assert(width && height)
  return { width, height }
})
const languages = (process.env.LANGS || 'tw,en,cn').split(',')
const copy = {
  tw: ['帳號與設定', '配對中 · 大亂鬥', '排位練習', '再次配對', '請先重連'],
  en: ['Account & Settings', 'Finding · ARAM', 'Ranked practice', 'Queue again', 'Rejoin active match'],
  cn: ['账号与设置', '匹配中 · 大乱斗', '排位练习', '再次匹配', '请先重连'],
}
const errors = []
const browser = mobile ? await webkit.launch({ executablePath: process.env.WEBKIT }) : await chromium()
console.log(engine, browser.version(), languages, views)
async function review(lang, sizes, mouse) {
  const host = accountHost()
  host.server.listen(0, '127.0.0.1')
  await once(host.server, 'listening')
  const site = 'http://127.0.0.1:' + host.server.address().port + '/'
  const context = await browser.newContext({
    ...(mobile && !mouse ? devices['iPhone 13'] : {}),
    screen: sizes[0],
    viewport: sizes[0],
    hasTouch: !mouse,
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(16_000)
  watchBrowser(page, site, errors)
  const locate = (s) => page.locator(s)
  const hit = (s) => (mouse ? locate(s).click() : locate(s).tap())
  const capture = async (name, ready) => {
    await locate(ready).first().waitFor()
    await locate('#loading').waitFor({ state: 'hidden' })
    if (name === 'wardrobe')
      assert(await page.evaluate(() => window.wardrobeReadyUnderCover), 'Wardrobe uncovered the Home camera')
    for (const { width, height } of sizes) {
      const key = [engine, lang, width + 'x' + height, name].join('-')
      await page.setViewportSize({ width, height })
      const issues = await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const issues = []
        const root = document.querySelector('dialog[open]') || document.querySelector('#menu')
        const tall = innerWidth < innerHeight
        const bounds = root.getBoundingClientRect()
        if (root.scrollWidth > root.clientWidth + 1)
          issues.push(['overflow', root.scrollWidth, root.clientWidth])
        if (
          root.tagName === 'DIALOG' &&
          (bounds.left < -1 ||
            bounds.right > innerWidth + 1 ||
            bounds.top < (tall ? 58 : -1) ||
            bounds.bottom > innerHeight - (tall ? 33 : -1))
        )
          issues.push(['outside safe area', bounds.toJSON()])
        const visible = (q) => [...root.querySelectorAll(q)].filter((el) => el.getClientRects().length)
        const heroes = visible('.ui-btn--hero')
        if (heroes.length > 1) issues.push(['multiple launch actions', heroes.map((el) => el.textContent)])
        const bars = visible(
          '.utility, [data-install-banner], [data-queue-pill], #menu .tools, .home-head > .brand',
        )
        for (let i = 0; i < bars.length; i++) {
          const r = bars[i].getBoundingClientRect()
          for (const el of bars.slice(i + 1)) {
            const s = el.getBoundingClientRect()
            if (
              Math.min(r.right, s.right) - Math.max(r.left, s.left) > 1 &&
              Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 1
            )
              issues.push([
                'header collision',
                bars[i].className || bars[i].outerHTML.slice(0, 32),
                el.className || el.outerHTML.slice(0, 32),
              ])
          }
        }
        for (const el of visible(
          '[data-locale] .field-value, [data-play-mode], .rank-level, .entry-copy > span:not(.rank-protection), [data-queue-pill] strong, .ui-close, .ui-google-btn, .ui-btn--hero, .ui-btn--secondary, [data-rematch], [data-back]',
        )) {
          const tag = el.textContent.trim().slice(0, 35) || el.className
          if (
            el.clientWidth &&
            (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
          )
            issues.push(['clipped', tag, el.clientWidth, el.scrollWidth, el.clientHeight, el.scrollHeight])
          if (el.tagName !== 'BUTTON') continue
          // On short phones, settings cards scroll under fixed tabs and a footer.
          const pane = el.closest('.pref-pane')
          const before = pane?.scrollTop
          if (pane) el.scrollIntoView({ block: 'nearest', behavior: 'instant' })
          const r = el.getBoundingClientRect()
          const area = pane?.getBoundingClientRect()
          if (
            r.width < 43.9 ||
            r.height < 43.9 ||
            r.left < -0.2 ||
            r.right > innerWidth + 0.2 ||
            r.top < (tall ? 58.8 : -0.2) ||
            r.bottom > innerHeight - (tall ? 33.8 : -0.2) ||
            (area && (r.top < area.top - 1 || r.bottom > area.bottom + 1)) ||
            (pane && !el.disabled && !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
          )
            issues.push(['target', tag, r.toJSON()])
          if (pane) pane.scrollTop = before
        }
        return issues
      })
      await page.screenshot({ path: join(out, key + '.png'), animations: 'disabled', timeout: 45_000 })
      console.log('Captured', key)
      if (issues.length) {
        console.error('Layout', key, JSON.stringify(issues))
        errors.push([key, issues])
      }
    }
  }
  const dialog = async (action, name, ready) => {
    await hit(action)
    await capture(name, ready)
    await hit('dialog[open] header .ui-close')
    await locate('dialog[open]').waitFor({ state: 'hidden' })
  }
  try {
    await fixture(page, bundle)
    await page.addInitScript((lang) => {
      localStorage.setItem('milky-honor.preferences.1', JSON.stringify({ hero: 'frog', muted: true, lang }))
      document.addEventListener('DOMContentLoaded', () => {
        const sync = () => {
          const style = document.documentElement.style
          style.setProperty('--safe-top', innerWidth < innerHeight ? '59px' : '0px')
          style.setProperty('--safe-bottom', innerWidth < innerHeight ? '34px' : '0px')
        }
        sync()
        window.addEventListener('resize', sync)
      })
    }, lang)
    await page.goto(site)
    await locate('#loading').waitFor({ state: 'hidden', timeout: 60_000 })
    const settings = '.utility button[data-act=settings]'
    await locate(settings + '[data-phase=guest]').waitFor()
    assert.equal(await locate(settings).getAttribute('aria-label'), copy[lang][0])
    assert(await locate('.utility .funds').isHidden())
    assert(await locate(settings + ' .account-gear').isVisible())
    assert(await locate(settings + ' .account-status').isHidden())
    assert(await locate(settings + ' .account-avatar').isHidden())
    await page.evaluate(() =>
      window.dispatchEvent(
        Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
          platforms: ['web'],
          prompt: async () => {},
          userChoice: new Promise(() => {}),
        }),
      ),
    )
    await capture('install', '[data-install-banner]')
    await page.evaluate(() => window.showSearchRow())
    await capture('queued', '[data-queue-pill]')
    assert(await locate('[data-install-banner]').isHidden())
    assert.equal(await locate('[data-queue-pill] strong').textContent(), copy[lang][1])
    await hit('[data-queue-cancel]')
    await hit('[data-install-dismiss]')
    await capture('home', '.entry-rank [data-unranked]')
    await locate('.entry-rank .rank-queue').waitFor()
    assert(await locate('.rank-level').isHidden())
    await hit(settings)
    await capture(
      'account',
      '.preferences[open] #prefs-account[data-account-panel][data-phase=guest] [data-account-login]',
    )
    assert.equal(await locate('dialog[open]').count(), 1)
    assert.equal(await locate('.preferences header h2').innerText(), copy[lang][0])
    const tabs = locate('.preferences nav [data-settings-tab]')
    assert.deepEqual(await tabs.evaluateAll((list) => list.map((tab) => tab.dataset.settingsTab)), [
      'account', 'audio', 'display', 'controls',
    ])
    assert.equal(await tabs.first().getAttribute('aria-selected'), 'true')
    await hit('[data-settings-tab=audio]')
    await capture('settings', '.preferences #prefs-audio')
    await hit('[data-settings-tab=display]')
    await capture('settings-display', '.preferences [data-locale]')
    await hit('.preferences header [data-dismiss]')
    await locate('.preferences[open]').waitFor({ state: 'hidden' })
    await dialog('.tools [data-meta=wardrobe]', 'wardrobe', '[data-wardrobe-pose]')
    await dialog('.tools [data-meta=prep]', 'loadout', '.mh-prep')
    await dialog('.tools [data-meta=rank]', 'history', '.mh-rank')
    await dialog('.entry-rank', 'ranked-guest', '[data-queue-login]')
    await hit('.entry-battle')
    const checkMode = async (mode) => {
      const action = { solo: 'play', custom: 'create', online: 'queue-aram' }[mode]
      const selected = locate('.hub-options [data-play-mode][aria-pressed=true]')
      assert.equal(await selected.getAttribute('data-play-mode'), mode)
      assert.equal(await locate('.battlefields .launch').count(), 1)
      assert.equal(await locate('.battlefields .launch.ui-btn--hero').getAttribute('data-act'), action)
      assert.equal(await locate('.hub-options [name=difficulty]').isVisible(), mode !== 'online')
      assert.equal(await locate('.hub-actions [data-act=party-aram]').isVisible(), mode === 'online')
      assert.equal(await locate('.battlefields [data-act=rooms]').count(), 0)
    }
    for (const mode of ['duel', 'classic', 'aram']) {
      await hit('[data-mode=' + mode + ']')
      await capture('battlefield-' + mode, '[data-mode=' + mode + '][aria-pressed=true]')
      // This fixture hosts an enabled ARAM queue, including for guests.
      await checkMode(mode === 'aram' ? 'online' : 'solo')
      await setPlayMode(page, 'custom')
      await checkMode('custom')
      if (mode === 'aram') {
        await setPlayMode(page, 'solo')
        await checkMode('solo')
      }
    }
    await hit('.hub-head [data-act=home]')
    await page.evaluate(() => window.showReceipt(true))
    await capture('result-practice', '.mh-result [data-claim-reward]')
    assert((await locate('.mh-result').innerText()).includes(copy[lang][2]))
    assert.equal(await locate('.mh-result .ui-close').count(), 0)
    await hit('[data-back]')
    host.signIn()
    await page.reload()
    await locate('#loading').waitFor({ state: 'hidden', timeout: 60_000 })
    await capture('signed-in', settings + '[data-phase=synced][data-signed-in]')
    for (const part of ['.account-gear', '.account-avatar', '.account-status'])
      assert(await locate(settings + ' ' + part).isVisible(), part)
    assert(await locate('.funds').isVisible())
    assert.equal(await locate('.funds span').innerText(), '4200')
    await page.evaluate(() => window.showSearchRow('ranked'))
    await capture('signed-queued', '[data-queue-pill]')
    await hit('[data-queue-cancel]')
    await dialog('.entry-rank', 'ranked-signed', '[data-queue-find]:enabled')
    await page.evaluate(() => window.showReceipt(false))
    await capture('result-online', '.mh-result [data-rematch]')
    assert((await locate('[data-rematch]').innerText()).includes(copy[lang][3]))
    await hit('[data-back]')
    host.activeMatch(true)
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await capture('rejoin', '.entry-rank:disabled')
    assert((await locate('.entry-rank').innerText()).includes(copy[lang][4]))
    host.setRankedCount(0)
    host.activeMatch(false)
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await locate('.entry-rank:enabled .rank-protection').waitFor()
    assert(await locate('.entry-rank .rank-level').isVisible())
    assert.equal(await locate('.rank-queue').count(), 0)
    assert.equal(await locate('[data-queue-resume]').count(), 0)
  } catch (error) {
    await page.screenshot({ path: join(out, engine + '-' + lang + '-failed.png') }).catch(() => {})
    throw error
  } finally {
    await context.close()
    await host.close()
  }
}
try {
  for (const lang of languages)
    for (const mouse of [false, true]) {
      const sizes = views.filter(({ width }) => width >= 1152 === mouse)
      if (sizes.length) await review(lang, sizes, mouse)
    }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
