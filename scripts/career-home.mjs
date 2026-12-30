// One production-client case per invocation. Add MOBILE_WEBKIT=1 for WebKit.
// LANG_ID=en VIEW=568x320 CAPTURE=/absolute/folder node --import tsx scripts/career-home.mjs
import assert from 'node:assert/strict'
import { isAbsolute } from 'node:path'
import { dailyMissions, utcDay } from '../src/career.ts'
import { tr } from '../src/i18n.ts'
import { heroes } from '../src/sim/heroes.ts'
import { HERO_IDS } from '../src/sim/types.ts'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Guest career fixtures require a local build')
const { LANG_ID: lang = 'tw', VIEW: view = '390x844', CAPTURE: capture } = process.env
const locales = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }
assert(Object.hasOwn(locales, lang), 'Unknown language ' + lang)
assert(['390x844', '568x320', '852x393', '1280x800'].includes(view), 'Unknown viewport ' + view)
const size = view.split('x').map(Number)
const webkit = process.env.MOBILE_WEBKIT === '1'
const prefix = [webkit ? 'webkit' : 'chromium', view, lang].join('-')
if (capture) {
  assert(isAbsolute(capture), 'CAPTURE must be an absolute directory')
  process.env.SHOTS = capture
}

const key = 'honor-of-milky.guest-career.v1'
const settings = '.utility button[data-act=settings][data-phase=guest]'
const dialog = 'dialog.preferences[open]'
const pane = dialog + ' #prefs-account[data-phase=guest]'
const panel = pane + ' [data-career-panel]'
const crest = '[data-home-mastery] .mastery-crest[data-mastery-level]'
const controls = [
  '.home-head .brand',
  '.utility [data-act=sound]',
  settings,
  '.tools [data-meta=rank]',
  '.tools [data-meta=prep]',
  '.tools [data-meta=wardrobe]',
  '#spot',
  '.hero-copy [data-act=roster]',
  '.hero-copy [data-act=skills]',
  '.hero-reel [data-step="0"]',
  '.hero-reel [data-step="1"]',
  '.playbook .entry-battle',
  '.playbook .entry-rank',
  '.entry-party [data-act=rooms]',
  '.entry-party [data-act=spectate]',
]

// A successful tap alone can hide a clipped target or a neighbour underneath.
function geometry({ targets, row, pane, hero, name, crest }) {
  const issues = []
  const element = (selector) => {
    const node = document.querySelector(selector)
    if (!node) throw Error('Missing ' + selector)
    return node
  }
  const rect = (selector) => element(selector).getBoundingClientRect()
  const style = getComputedStyle(document.documentElement)
  const inset = (edge) => parseFloat(style.getPropertyValue('--safe-' + edge)) || 0
  const screen = {
    left: inset('left'),
    top: inset('top'),
    right: innerWidth - inset('right'),
    bottom: innerHeight - inset('bottom'),
  }
  const inside = (a, b) =>
    a.width > 0 && a.height > 0 && a.left >= b.left - 0.5 && a.right <= b.right + 0.5 &&
    a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5
  const gap = (a, b) => Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom)
  const boxes = new Map()
  for (const selector of targets) {
    const node = element(selector)
    const box = node.getBoundingClientRect()
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    if (Math.min(box.width, box.height) < 43.8 || !inside(box, screen) || !node.contains(hit))
      issues.push(['unsafe or covered target', selector, box.toJSON(), hit?.tagName])
    for (const [other, bounds] of boxes)
      if (gap(box, bounds) < -0.5) issues.push(['overlap', selector, other])
    boxes.set(selector, box)
  }
  if (row) {
    const scroll = element(pane)
    const area = rect(pane)
    const css = getComputedStyle(scroll)
    if (!['auto', 'scroll'].includes(css.overflowY) || css.touchAction === 'none')
      issues.push(['blocked Account scroll', css.overflowY, css.touchAction])
    if (!inside(area, screen) || !inside(rect(row), area))
      issues.push(['clipped row', row, rect(row).toJSON(), area.toJSON()])
    for (const node of [scroll, ...scroll.querySelectorAll('[data-career-panel], [data-career-panel] *')])
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 1)
        issues.push(['horizontal overflow', node.outerHTML.slice(0, 90), node.scrollWidth, node.clientWidth])
    return issues
  }

  const strip = rect('.hero-copy')
  const title = element('.hero-copy h2')
  const role = rect('.hero-role')
  const roster = rect('.hero-copy [data-act=roster]')
  const reel = rect('.hero-reel')
  const selected = element('.hero-reel [aria-pressed=true]')
  if (!title.innerText.includes(name) || selected.dataset.reelHero !== hero)
    issues.push(['wrong selection', hero, title.innerText, selected.dataset.reelHero])
  if (element('.hero-copy .moves').querySelectorAll('.medallion').length !== 4) issues.push('skill count')
  if (!inside(strip, screen) || rect('#spot').bottom > strip.top + 0.5 || strip.bottom > reel.top + 0.5)
    issues.push(['stage or reel overlap', strip.toJSON(), reel.toJSON()])
  if (innerWidth > innerHeight) {
    const logo = rect('.home-head .brand')
    const tools = rect('.home-head .tools')
    if (Math.min(gap(logo, tools), gap(logo, strip), gap(tools, strip)) < 12)
      issues.push('header clearance')
  }
  const badge = document.querySelector(crest)
  for (const selector of ['.hero-copy h2', '.hero-role', ...(badge ? [crest] : [])]) {
    const node = element(selector)
    const box = rect(selector)
    if (!inside(box, strip) || gap(box, roster) < -0.5 || node.scrollWidth > node.clientWidth + 1)
      issues.push(['clipped nameplate', selector, box.toJSON(), strip.toJSON()])
  }
  if (gap(title.getBoundingClientRect(), role) < -0.5) issues.push('name overlaps role')
  if (badge) {
    // The crest may be inside the heading. Measure only the actual name text.
    const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    while (walker.nextNode()) {
      const text = walker.currentNode
      if (!text.data.trim() || badge.contains(text)) continue
      range.selectNodeContents(text)
      if (gap(range.getBoundingClientRect(), rect(crest)) < -0.5) issues.push('crest overlaps name')
    }
  }
  if (!inside(rect('[data-daily-ready]'), screen)) issues.push('daily indicator outside viewport')
  return issues
}

await playTest(
  'career-home',
  async ({ page, site, ready, tap, shot }) => {
    const day = utcDay(Date.now())
    const missions = dailyMissions(day)
    assert.equal(missions.length, 3)
    const progress = Object.fromEntries(missions.map(({ id, target }) => [id, target]))
    const mastery = { frog: 360, cat: 1500, mai: 50 }
    const career = { mastery, daily: { day, firstWin: true, progress, claimed: [] } }
    await page.addInitScript(
      ({ key, career, lang }) => {
        const prefs = 'milky-honor.preferences.1'
        if (localStorage.getItem(prefs) !== null) return
        localStorage.setItem(prefs, JSON.stringify({ lang, hero: 'frog', muted: true, quality: 'battery' }))
        localStorage.setItem(key, JSON.stringify(career))
      },
      { key, career, lang },
    )
    const find = (selector) => page.locator(selector)
    const capture = (state) => shot(prefix + '-' + state)
    const check = async (label, args) =>
      assert.deepEqual(await page.evaluate(geometry, args), [], prefix + ' ' + label)
    const home = async (hero) => {
      await find('body[data-page=home] #menu[data-hero="' + hero + '"]').waitFor()
      await find(settings).waitFor()
      await find('[data-daily-ready]').waitFor()
      await page.waitForFunction(() => !document.querySelector('.hero-reel').getAnimations().length)
      if (mastery[hero]) await find(crest).waitFor()
      await check(hero, { targets: controls, hero, name: tr(lang, heroes[hero].name), crest })
      if (mastery[hero]) return find(crest).getAttribute('data-mastery-level')
    }
    await page.goto(site)
    await ready()
    assert.deepEqual(
      await page.evaluate(() => [innerWidth, innerHeight, document.documentElement.lang]),
      [...size, locales[lang]],
    )
    const levels = {}
    for (const hero of HERO_IDS) {
      if (hero !== 'frog') await tap('.hero-reel [data-step="1"]')
      levels[hero] = await home(hero)
      if (hero === 'frog') await capture('home')
    }
    assert.notEqual(levels.cat, levels.mai, 'Crest did not change with mastery')
    await tap('.hero-reel [data-step="1"]')
    assert.equal(await home('frog'), levels.frog)

    const mission = (id) => panel + ' button[data-mission="' + id + '"]'
    const leaderboard = ['cat', 'frog', 'mai']
    const account = async () => {
      await tap(settings)
      await find(dialog + ' [data-settings-tab=account][aria-selected=true]').waitFor()
      await find(panel).waitFor()
      await page.evaluate(() => document.fonts.ready)
      assert.equal(await find(panel + ' button[data-mission]').count(), 3)
      assert.deepEqual(
        await find(panel + ' [data-mastered-hero]').evaluateAll((rows) =>
          rows.map((row) => row.dataset.masteredHero),
        ),
        leaderboard,
      )
    }
    const reveal = async (row, actionable = false) => {
      await find(row).evaluate((node) => node.scrollIntoView({ block: 'center', inline: 'nearest' }))
      const targets = [
        dialog + ' header [data-dismiss]',
        dialog + ' footer [data-dismiss]',
        dialog + ' [data-settings-tab=account]',
      ]
      if (actionable) targets.push(row)
      await check(row, { pane, row, targets })
    }
    await account()
    for (const { id } of missions) {
      await reveal(mission(id), true)
      assert(await find(mission(id)).isEnabled(), 'Unclaimable goal ' + id)
      if (id === missions[1].id) await capture('missions')
    }
    for (const hero of leaderboard) {
      await reveal(panel + ' [data-mastered-hero="' + hero + '"]')
      if (hero === leaderboard[1]) await capture('top-heroes')
    }

    const claimed = missions[0].id
    const saved = async () => {
      const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key)
      assert.deepEqual(stored.daily, { ...career.daily, claimed: [claimed] })
      for (const hero of Object.keys(mastery)) assert.equal(stored.mastery[hero], mastery[hero])
      for (const { id } of missions) assert.equal(await find(mission(id)).isDisabled(), id === claimed, id)
    }
    await reveal(mission(claimed), true)
    await tap(mission(claimed))
    await page.waitForFunction(
      ({ key, claimed }) => JSON.parse(localStorage.getItem(key))?.daily.claimed.includes(claimed),
      { key, claimed },
    )
    await saved()
    await page.reload()
    await ready()
    assert.equal(await home('frog'), levels.frog)
    await account()
    await saved()
    await reveal(mission(claimed))
    await capture('saved')
  },
  size,
  webkit,
  undefined,
  { mouse: size[0] >= 1200, softwareCompositing: true, skipBoot: true },
)
