// Against dist: VIEW=568x320 LANG_ID=en node --import tsx scripts/match-tips.mjs
// Set MOBILE_WEBKIT=1 for WebKit and CAPTURE=/absolute/path to redirect screenshots.
import assert from 'node:assert/strict'
import { isAbsolute } from 'node:path'
import { accountHost } from './account-host.mjs'
import { chooseField, fieldValue, options } from './fields.mjs'
import { openHub } from './match-hub.mjs'
import { openHomeSettings, setPlayMode } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'

const { VIEW: view = '568x320', LANG_ID: lang = 'tw', CAPTURE: capture } = process.env
const webkit = process.env.MOBILE_WEBKIT === '1'
const locales = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }
assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Requires the local guest fixture')
assert(['568x320', '852x393', '1280x800'].includes(view), 'Invalid VIEW')
assert(Object.hasOwn(locales, lang), 'Invalid LANG_ID')
if (capture) {
  assert(isAbsolute(capture), 'CAPTURE must be an absolute directory')
  process.env.SHOTS = capture
}
const run = [webkit ? 'webkit' : 'chromium', view, lang].join('-')
const key = 'milky-honor.preferences.1'

// As in combat-touch, use native Chromium contacts. WebKit exposes only taps,
// so hit-test each down and emulate capture just for these two touch IDs.
async function contacts(page) {
  if (!webkit) {
    const cdp = await page.context().newCDPSession(page)
    const held = new Map()
    return (type, id, point) => {
      if (type === 'up') held.delete(id)
      else held.set(id, { id, ...point })
      return cdp.send('Input.dispatchTouchEvent', {
        type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type],
        touchPoints: type === 'up' && held.size ? [{ id, ...point }] : [...held.values()],
      })
    }
  }
  return (type, id, point) => page.evaluate(({ type, id, point }) => {
    const target = document.querySelector(id === 1 ? '.mc-field' : '.mc-q')
    const hit = type === 'down' ? document.elementFromPoint(point.x, point.y) : target
    if (!target.contains(hit)) throw Error('Intercepted touch ' + id)
    const pointerId = 1000 + id
    const capture = target.setPointerCapture.bind(target)
    target.setPointerCapture = (n) => { if (n !== pointerId) capture(n) }
    try {
      hit.dispatchEvent(new PointerEvent('pointer' + type, {
        pointerId, pointerType: 'touch', isPrimary: id === 1, bubbles: true, cancelable: true,
        clientX: point.x, clientY: point.y, button: type === 'move' ? -1 : 0, buttons: type === 'up' ? 0 : 1,
      }))
    } finally {
      delete target.setPointerCapture
    }
  }, { type, id, point })
}

function bounds(el, view) {
  const r = el.getBoundingClientRect()
  if (innerWidth + 'x' + innerHeight !== view || r.left < -1 || r.top < -1 ||
      r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || el.scrollWidth > el.clientWidth + 1)
    return ['Clipped', el.outerHTML.slice(0, 100), r.toJSON()]
  const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
  if (el.hasAttribute('data-tip-step')) {
    if (el.contains(hit) && !hit.closest('[data-tip-dismiss]')) return ['Tip intercepts play', hit.outerHTML]
  } else if (Math.min(r.width, r.height) < 43.9 || !el.contains(hit)) {
    return ['Small or covered', el.outerHTML.slice(0, 100), r.toJSON()]
  }
  return null
}

await playTest(
  'match-tips',
  async ({ page, ready, tap, shot }) => {
    const panel = page.locator('dialog.preferences[open]')
    const cap = panel.locator('#prefs-display [data-fps-cap][role=combobox]')
    const replay = panel.locator('#prefs-controls button[data-replay-tips]')
    const menu = '.mh-duel [data-menu]'
    const quick = '.mh-quick [data-buy]'
    const tips = page.locator('[data-tip-step]:visible')
    const clock = page.locator('.mh-score time')
    const prefs = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key)
    const check = async (el) => assert.equal(await el.evaluate(bounds, view), null)
    const close = async () => {
      await tap('.preferences footer [data-dismiss]')
      await panel.waitFor({ state: 'detached' })
    }
    const reload = async () => {
      await page.reload()
      await ready()
      await page.locator(`html[lang="${locales[lang]}"] #menu [data-act=settings]`).waitFor()
    }
    const duel = async () => {
      await openHub(page, 'duel')
      await setPlayMode(page, 'solo')
      await tap('.launch[data-act=play]')
      await page.locator(menu).waitFor({ timeout: 60000 })
      await ready()
      await page.locator('[data-opening="0"]').waitFor({ state: 'attached', timeout: 60000 })
      await page.locator(quick).first().waitFor()
    }
    const settings = async (where, from, to) => {
      await tap('.preferences [data-settings-tab=display]')
      assert.deepEqual((await options(cap)).map((o) => o.value).sort(), ['30', '60'])
      assert.equal(await fieldValue(cap), from)
      await chooseField(cap, to)
      await cap.scrollIntoViewIfNeeded()
      await check(cap)
      await shot(run + '-' + where + '-display')
      await tap('.preferences [data-settings-tab=controls]')
      await replay.scrollIntoViewIfNeeded()
      await check(replay)
      await shot(run + '-' + where + '-controls')
    }
    const tip = async (step, name = step) => {
      const pill = page.locator(`[data-tip-step="${step}"]`)
      await pill.waitFor()
      await shot(run + '-' + name)
      assert.equal(await tips.count(), 1)
      assert.match(await pill.innerText(), lang === 'en' ? /[a-z]/i : /\p{Script=Han}/u)
      await check(pill)
      await check(page.locator('[data-tip-dismiss]'))
    }

    // Seed only once. Later reloads read the actual saved preferences.
    await page.evaluate(({ key, lang }) => {
      localStorage.setItem(key, JSON.stringify({ lang, muted: true, quality: 'battery', hero: 'frog', duelOpponent: 'mouse' }))
    }, { key, lang })
    await reload()
    await openHomeSettings(page)
    await settings('home', '60', '30')
    await close()
    const initial = await prefs()
    assert.equal(initial.fpsCap, 30)
    assert.equal(initial.seenTips, false)
    await reload()
    await duel()

    const touch = await contacts(page)
    const center = async (sel) => {
      const r = await page.locator(sel).boundingBox()
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
    }
    const stick = await center('.mc-stick'), q = await center('.mc-q')
    const move = { x: stick.x - 45, y: stick.y }, aim = { x: q.x - 22, y: q.y - 22 }
    const steer = async () => {
      await touch('down', 1, stick)
      await touch('move', 1, move)
      assert((await center('.mc-stick i')).x < stick.x - 12, 'Stick did not move')
    }
    const target = async () => {
      await touch('down', 2, q)
      await touch('move', 2, aim)
      await page.locator('.mc-cancel:not(.mc-over)').waitFor()
      await page.locator('.mc-q.mc-held').waitFor()
    }
    await tip('move')
    await steer()
    await touch('up', 1, move)
    await tip('aim')
    await target()
    await touch('up', 2, aim)
    await page.locator('.mc-q.mc-cooling').waitFor()
    await tip('buy')
    const gold = Number(await page.locator('.mh-wallet b').textContent())
    await tap(quick)
    await page.waitForFunction((before) => Number(document.querySelector('.mh-wallet b').textContent) < before, gold)
    await tips.waitFor({ state: 'hidden' })
    assert.equal((await prefs()).seenTips, true)

    await tap(menu)
    await settings('paused', '30', '60')
    await replay.tap()
    if (await panel.isVisible()) await close()
    await tip('move', 'replay')
    await tap('[data-tip-dismiss]')
    await tips.waitFor({ state: 'hidden' })
    const saved = await prefs()
    assert.equal(saved.seenTips, true)
    assert.equal(saved.fpsCap, 60)

    // A second Duel starts with a fresh Q and no automatic tips.
    await reload()
    await openHomeSettings(page, 'display')
    assert.equal(await fieldValue(cap), '60')
    await close()
    await duel()
    assert.equal(await tips.count(), 0)
    for (const event of ['pageshow', 'visibilitychange']) {
      await steer()
      await target()
      assert(await page.locator('.mc-stick.mc-drag').isVisible(), 'Aim stole movement')
      // Simulate a missed hide or blur. Only the return event can clear both holds.
      await page.evaluate((event) => {
        if (event === 'pageshow') window.dispatchEvent(new PageTransitionEvent(event, { persisted: true }))
        else document.dispatchEvent(new Event(event))
      }, event)
      await page.locator('.mc-cancel').waitFor({ state: 'hidden' })
      await page.locator('.mc-stick.mc-drag').waitFor({ state: 'detached' })
      assert(Math.abs((await center('.mc-stick i')).x - stick.x) < 2, event)
      await touch('up', 2, aim)
      await touch('up', 1, move)
      // Let the simulation consume any stale cast before checking readiness.
      const before = await clock.textContent()
      await page.waitForFunction((t) => document.querySelector('.mh-score time').textContent !== t, before)
      assert.equal(await page.locator('.mc-q.mc-cooling, .mc-q.mc-held').count(), 0, event)
      assert.equal(await page.locator('.mc-q').getAttribute('aria-disabled'), 'false', event)
    }
    assert.equal(await tips.count(), 0)
    await tap('.mc-q')
    await page.locator('.mc-q.mc-cooling').waitFor()

    await tap(menu)
    await tap('.preferences [data-abandon]')
    await tap('[data-leave]')
    await openHomeSettings(page, 'controls')
    await replay.tap()
    if (await panel.isVisible()) await close()
    assert.equal((await prefs()).seenTips, false, 'Home replay should arm the next match')
  },
  view.split('x').map(Number),
  webkit,
  accountHost,
  { softwareCompositing: true },
)
