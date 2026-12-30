// Against dist: VIEW=568x320 LANG_ID=en node --import tsx scripts/practice.mjs
// Optional MOBILE_WEBKIT=1 and CAPTURE=/absolute/directory.
import assert from 'node:assert/strict'
import { isAbsolute } from 'node:path'
import { accountHost } from './account-host.mjs'
import { homeEntry, openHub } from './match-hub.mjs'
import { setPlayMode } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'

const { VIEW = '568x320', LANG_ID = 'tw', MOBILE_WEBKIT, CAPTURE } = process.env
const webkit = MOBILE_WEBKIT === '1'
const locales = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }
assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Practice requires the local guest fixture')
assert(['568x320', '852x393', '1280x800'].includes(VIEW), 'Invalid VIEW')
assert(Object.hasOwn(locales, LANG_ID), 'Invalid LANG_ID')
if (CAPTURE) {
  assert(isAbsolute(CAPTURE), 'CAPTURE must be an absolute directory')
  process.env.SHOTS = CAPTURE
}
const run = [webkit ? 'webkit' : 'chromium', VIEW, LANG_ID].join('-')

// Start before launch so a brief gate or tip cannot disappear during loading.
// Keep the live samples even if a software frame outlasts the one-second DPS window.
function observeMatch() {
  const match = document.querySelector('#match')
  const state = { unexpected: [], hit: null, combo: null }
  const observer = new MutationObserver(() => {
    const extra = match.querySelector('[data-opening]:not([hidden]), [data-tip-step]')
    if (extra && !state.unexpected.length) state.unexpected.push(extra.outerHTML.slice(0, 160))
    if (document.body.dataset.page === 'result') state.unexpected.push('Results')
    const clock = match.querySelector('.mh-practice-level time')?.textContent
    if (!clock) return
    const [minutes, seconds] = clock.split(':').map(Number)
    state.time = minutes * 60 + seconds
    const stat = (id) => Number(match.querySelector('[data-practice-stat=' + id + ']')?.textContent || NaN)
    const dps = stat('dps'), total = stat('total'), last = stat('last')
    state.current = { dps, total, last }
    const skill = match.querySelector('.mc-q')
    if (skill?.classList.contains('mc-cooling')) state.cooling = true
    if (dps > 0 && last > 0 && total >= last) {
      const value = match.querySelector('[data-practice-stat=last]')
      state.hit ??= { ...state.current, time: state.time, tone: value.dataset.stat }
      if (total > last) state.combo ??= state.current
    }
    if (match.querySelector('[data-defense="200"][aria-pressed=true]')) state.reset ??= state.current
  })
  observer.observe(match, {
    subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ['data-opening', 'data-tip-step', 'hidden', 'aria-pressed', 'class'],
  })
  observer.observe(document.body, { attributes: true, attributeFilter: ['data-page'] })
  state.stop = () => observer.disconnect()
  return state
}

function layout(view) {
  const issues = []
  if (innerWidth + 'x' + innerHeight !== view) issues.push(['viewport', innerWidth, innerHeight])
  const hud = document.querySelectorAll(
    '.mc-field,.mc-stick,.mc-btn,.mh-map,.mh-wallet,.mh-quick button,.mh-score,.mh-tools button,.mh-statuses,[data-telemetry],[data-lock],[data-signals-toggle]',
  )
  const buttons = []
  const targets = '.mh-practice-level,[data-practice-toggle],[data-practice-meter],[data-practice-panel],[data-practice],[data-defense]'
  for (const el of document.querySelectorAll(targets)) {
    // A short phone may need native scrolling inside the drawer.
    const button = el.matches('button')
    if (button && el.closest('[data-practice-panel]'))
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) continue
    const name = el.outerHTML.slice(0, 90)
    if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)
      issues.push(['outside viewport', name, r.toJSON()])
    if (button && (Math.min(r.width, r.height) < 43.9 ||
        !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))))
      issues.push(['small or covered', name, r.toJSON()])
    for (const other of button ? [...hud, ...buttons] : hud) {
      const b = other.getBoundingClientRect()
      if (!b.width || !b.height) continue
      // The skill arc and stick are circles. Empty corners can safely meet the drawer.
      const x = b.x + b.width / 2, y = b.y + b.height / 2
      const overlap = other.matches('.mc-btn,.mc-stick')
        ? Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)) < b.width / 2 - 0.5
        : Math.max(b.left - r.right, r.left - b.right, b.top - r.bottom, r.top - b.bottom) < -0.5
      if (overlap) issues.push(['overlap', name, other.outerHTML.slice(0, 90)])
    }
    if (button) buttons.push(el)
  }
  return issues
}

await playTest(
  'practice',
  async ({ page, ready, tap, shot }) => {
    page.setDefaultTimeout(30000)
    const capture = (step) => shot(run + '-' + step)
    const toggle = '[data-practice-toggle]'
    const panel = page.locator('[data-practice-panel]')
    const gold = async () => Number(await page.locator('.mh-wallet b').textContent())
    const expand = async (open) => {
      if (await page.locator(toggle).getAttribute('aria-expanded') !== String(open)) await tap(toggle)
      await page.locator(toggle + '[aria-expanded=' + open + ']').waitFor()
      await panel.waitFor({ state: open ? 'visible' : 'hidden' })
    }
    const readLevel = async (expected) => {
      // The level badge opens the scoreboard.
      await tap('.mh-practice-level')
      const level = page.locator('.mh-board .mh-self > div:first-child small')
      if (expected) await level.filter({ hasText: new RegExp('^' + expected + '$') }).waitFor()
      const value = Number(await level.innerText())
      assert(Number.isInteger(value) && value >= 1 && value <= 15, 'Invalid scoreboard level')
      await tap('.mh-dialog [data-close]')
      return value
    }

    await page.evaluate((lang) => {
      localStorage.setItem('milky-honor.preferences.1', JSON.stringify({ lang, muted: true, quality: 'battery', hero: 'frog' }))
    }, LANG_ID)
    await page.reload()
    await ready()
    await page.locator(`html[lang="${locales[LANG_ID]}"] body[data-page=home] ${homeEntry}`).waitFor()
    await openHub(page, 'duel')
    await setPlayMode(page, 'solo')
    await page.locator('[data-act=practice]').waitFor()
    await capture('entry')
    const samples = await page.evaluateHandle(observeMatch)
    await tap('[data-act=practice]')
    await page.locator('.mh-practice').waitFor({ timeout: 60000 })
    await ready()
    await expand(true)
    await page.locator('[data-practice-meter]').waitFor()
    await expand(false)
    await capture('folded')
    assert.deepEqual(await page.evaluate(layout, VIEW), [])
    await expand(true)
    await capture('open')
    assert.deepEqual(await page.evaluate(layout, VIEW), [])
    for (const action of ['gold', 'level', 'max', 'zeroCd', 'dummy', 'reset'])
      assert(await page.locator('[data-practice=' + action + ']').isVisible(), action)
    for (const value of [0, 100, 200])
      assert(await page.locator(`[data-defense="${value}"]`).isVisible(), 'defense ' + value)

    // Allow the idle hero to acquire the nearby dummy if automatic attacks regress.
    await page.waitForFunction((s) => s.time >= 2, samples)
    const empty = { dps: 0, total: 0, last: 0 }
    assert.deepEqual(await samples.evaluate((s) => s.unexpected), [])
    assert.deepEqual(await samples.evaluate((s) => s.current), empty)
    assert.equal(await samples.evaluate((s) => s.hit), null, 'Damage before input')
    if (await page.locator('[data-defense="0"]').isEnabled()) await tap('[data-defense="0"]')
    await tap('.mc-attack')
    await page.waitForFunction((s) => s.hit, samples)
    const first = await samples.evaluate((s) => s.hit)
    assert.equal(first.total, first.last)
    assert.equal(first.tone, 'ad')
    await tap('[data-defense="200"]')
    await page.waitForFunction((s) => s.reset, samples)
    assert.deepEqual(await samples.evaluate((s) => s.reset), empty)

    // Frog's three punches should accumulate after the defense change.
    await samples.evaluate((s) => {
      s.combo = null
      s.cooling = false
    })
    await tap('.mc-q')
    await page.waitForFunction((s) => s.cooling && s.combo, samples)
    await tap('[data-practice=zeroCd]')
    await page.locator('[data-practice=zeroCd][aria-pressed=true]').waitFor()
    await page.locator('.mc-q:not(.mc-cooling)[aria-disabled=false]').waitFor()
    console.log('Basic', first, 'combo', await samples.evaluate((s) => s.combo))
    await page.locator('.mc-attack').hover()
    await page.mouse.down()
    try {
      await page.waitForFunction((s) => s.current.dps > 0, samples)
      await capture('damage')
    } finally {
      await page.mouse.up()
    }
    await tap('[data-practice=dummy]')
    await page.waitForFunction((s) => s.current.total === 0, samples)
    await tap('[data-practice=reset]')
    await tap('[data-practice=zeroCd]')
    await page.locator('[data-practice=zeroCd][aria-pressed=false]').waitFor()

    const level = await readLevel()
    await expand(true)
    await tap('[data-practice=level]')
    await readLevel(level + 1)
    await expand(true)
    await tap('[data-practice=max]')
    await readLevel(15)
    await expand(true)
    const before = await gold()
    await tap('[data-practice=gold]')
    await page.waitForFunction((n) => Number(document.querySelector('.mh-wallet b').textContent) > n, before)
    assert.equal(await gold(), before + 5000)
    await tap('.mh-wallet')
    const buy = '.mh-market .mh-trade[data-buy]:enabled'
    const item = await page.locator(buy).getAttribute('data-buy')
    await tap(buy)
    await page.locator(`.mh-market footer [data-slot="0"][data-equipped="${item}"]`).waitFor()
    assert(await gold() < before + 5000, 'Shop did not debit the purchase')
    await capture('purchase')
    await tap('.mh-dialog [data-close]')
    await tap('.mh-tools [data-menu]')
    await tap('.preferences [data-abandon]')
    const home = page.locator('body[data-page=home] ' + homeEntry)
    await home.or(page.locator('[data-leave]')).waitFor()
    if (await page.locator('[data-leave]').isVisible()) await tap('[data-leave]')
    await home.waitFor()
    await page.locator('.mh-practice').waitFor({ state: 'detached' })
    await samples.evaluate((s) => s.stop())
    assert.deepEqual(await samples.evaluate((s) => s.unexpected), [])
    await samples.dispose()
  },
  VIEW.split('x').map(Number),
  webkit,
  accountHost,
  { mouse: VIEW === '1280x800', softwareCompositing: true },
)
