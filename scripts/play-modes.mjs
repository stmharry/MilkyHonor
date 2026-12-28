// Production build. VIEWS=390x844,852x393 and LANGS=tw,en,cn can narrow or
// expand the default seven captures per viewport. SHOTS sets the output path.
import assert from 'node:assert/strict'
import { MODES } from '../src/sim/types.ts'
import { chooseField, fieldValue, noNative } from './fields.mjs'
import { homeEntry } from './match-hub.mjs'
import { setHomeLanguage, setPlayMode } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'

const webkit = process.env.MOBILE_WEBKIT === '1'
const views = {
  '390x844': 'tw',
  '430x932': 'cn',
  '852x393': 'en',
  '1440x900': 'tw',
}
const locales = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }
const actions = { online: 'queue-aram', solo: 'play', custom: 'create' }
const labels = {
  tw: { online: '開始配對', solo: '開始對戰', custom: '建立房間', party: '組隊' },
  en: { online: 'Find Match', solo: 'Play', custom: 'Create Room', party: 'Party' },
  cn: { online: '开始匹配', solo: '开始对战', custom: '创建房间', party: '组队' },
}
const modesFor = (map) => (map === 'aram' ? ['online', 'solo', 'custom'] : ['solo', 'custom'])

// Measure the whole layout before scrolling. Then bring each target into
// view and hit-test its center, including the first and last rows on phones.
async function checkLayout(hub, name, insets) {
  const issues = await hub.evaluate(async (root, { top, bottom }) => {
    await document.fonts.ready
    const issues = []
    const panel = root.getBoundingClientRect()
    const safe = (r) =>
      r.left >= -0.5 &&
      r.right <= innerWidth + 0.5 &&
      r.top >= top - 0.5 &&
      r.bottom <= innerHeight - bottom + 0.5
    if (!safe(panel)) issues.push(['unsafe panel', panel.toJSON()])
    if (root.scrollWidth > root.clientWidth + 1) issues.push(['horizontal overflow', root.scrollWidth])
    if (root.scrollHeight > root.clientHeight + 1) {
      const style = getComputedStyle(root)
      if (!['auto', 'scroll'].includes(style.overflowY) || !/auto|manipulation|pan-y/.test(style.touchAction))
        issues.push(['cannot pan vertically', style.overflowY, style.touchAction])
      root.scrollTop = root.scrollHeight
      if (root.scrollTop + root.clientHeight < root.scrollHeight - 1) issues.push('cannot reach bottom')
    }
    root.scrollTop = 0
    const visible = (selector) =>
      [...root.querySelectorAll(selector)].filter((el) => el.getClientRects().length)
    const label = (el) => el.dataset.mode || el.dataset.playMode || el.dataset.act || el.name || el.innerText
    const controls = visible('button, h1, .hub-roll')
    const boxes = controls.map((el) => el.getBoundingClientRect())
    for (const [i, a] of boxes.entries()) {
      const el = controls[i]
      if (el.matches('button') && (a.width < 43.9 || a.height < 43.9))
        issues.push(['small target', label(el), a.toJSON()])
      for (let j = 0; j < i; j++) {
        const b = boxes[j]
        if (
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
        )
          issues.push(['overlap', label(el), label(controls[j])])
      }
    }
    for (const el of visible(
      'button, h1, .field-value, .hub-setting > span, [data-difficulty-bonus], .hub-roll',
    )) {
      if (el.clientWidth && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1))
        issues.push(['clipped', label(el), el.clientWidth, el.scrollWidth, el.clientHeight, el.scrollHeight])
    }
    for (const el of controls) {
      el.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      const r = el.getBoundingClientRect()
      if (!safe(r) || r.top < panel.top - 1 || r.bottom > panel.bottom + 1)
        issues.push(['unreachable', label(el), r.toJSON()])
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      if (el.matches('button') && !el.contains(hit)) issues.push(['covered', label(el), hit?.className])
    }
    root.scrollTop = 0
    return issues
  }, insets)
  assert.deepEqual(issues, [], name)
}

async function checkState(hub, map, mode, lang, difficulty) {
  const pressed = (selector, key) =>
    hub
      .locator(selector)
      .evaluateAll(
        (buttons, key) =>
          buttons.map((b) => [b.dataset[key], b.getAttribute('aria-pressed'), !!b.offsetWidth]),
        key,
      )
  assert.deepEqual(
    await pressed('.hub-maps button', 'mode'),
    MODES.map((id) => [id, String(id === map), true]),
  )
  assert.deepEqual(
    await pressed('.ui-segmented[role=group][aria-label] button[data-play-mode]', 'playMode'),
    modesFor(map).map((id) => [id, String(id === mode), true]),
  )
  assert.equal(await hub.locator('[data-act=rooms]').count(), 0)
  assert.equal(await hub.locator('.launch, .ui-btn--hero').count(), 1)
  const launch = hub.locator('.hub-actions .launch.ui-btn--hero')
  assert.equal(await launch.getAttribute('data-act'), actions[mode])
  assert((await launch.isVisible()) && (await launch.isEnabled()))
  const gold = await launch.evaluate((el) => {
    const sample = document.createElement('span')
    sample.style.backgroundImage = 'var(--ui-primary)'
    sample.hidden = true
    el.append(sample)
    const expected = getComputedStyle(sample).backgroundImage
    sample.remove()
    return expected !== 'none' && getComputedStyle(el).backgroundImage === expected
  })
  assert(gold, 'Launch must use the gold --ui-primary fill')
  const text = (button) => button.evaluate((el) => el.textContent.trim())
  assert.equal(await text(launch), labels[lang][mode])
  const online = mode === 'online'
  const party = hub.locator('[data-act=party-aram]')
  assert.equal(await party.count(), Number(online))
  if (online) {
    assert(await hub.locator('.hub-actions .ui-btn--secondary[data-act=party-aram]').isVisible())
    assert.equal(await text(party), labels[lang].party)
  }
  assert.equal(await hub.locator('[data-act=play],[data-act=create],[data-act=queue-aram]').count(), 1)
  const ai = hub.locator('[name=difficulty]')
  assert.equal(await ai.count(), Number(!online))
  assert.equal(await hub.locator('[data-difficulty-bonus]').count(), Number(!online))
  if (!online) {
    assert(await ai.isVisible())
    assert.equal(await fieldValue(ai), difficulty)
    assert(await hub.locator('[data-difficulty-bonus]').isVisible())
  }
  assert(await hub.locator('[name=spell]').isVisible())
  assert.equal(await hub.locator('[name=lane]').isVisible(), map === 'classic')
  for (const key of ['duel-hero', 'opponent'])
    assert.equal(await hub.locator('[name=' + key + ']').isVisible(), map === 'duel')
  assert.equal(await hub.locator('[data-quick-open]').isVisible(), map !== 'aram')
  assert(await hub.locator(map === 'aram' ? '.hub-roll' : '.hub-hero').isVisible())
}

for (const view of process.env.VIEWS?.split(',') ?? Object.keys(views)) {
  assert(Object.hasOwn(views, view), 'Unknown viewport ' + view)
  const size = view.split('x').map(Number)
  const mouse = view === '1440x900'
  const insets = size[0] < size[1] ? { top: 59, bottom: 34 } : { top: 0, bottom: 0 }
  await playTest(
    'play-modes',
    async ({ page, tap, shot }) => {
      await page.evaluate(({ top, bottom }) => {
        const style = document.documentElement.style
        style.setProperty('--safe-top', top + 'px')
        style.setProperty('--safe-bottom', bottom + 'px')
      }, insets)
      const hub = page.locator('.battlefields')
      const focused = async (selector) =>
        assert.equal(
          await page.locator(selector).evaluate((el) => document.activeElement === el),
          true,
          'Expected focus on ' + selector,
        )
      let difficulty = 'normal'
      for (const lang of process.env.LANGS?.split(',') ?? [views[view]]) {
        assert(Object.hasOwn(locales, lang), 'Unknown locale ' + lang)
        if ((await page.locator('html').getAttribute('lang')) !== locales[lang])
          await setHomeLanguage(page, lang)
        await page.locator('html[lang="' + locales[lang] + '"]').waitFor()
        assert(await page.locator('#menu [data-act=rooms]').isVisible())
        assert(await page.locator('#menu [data-act=settings]').isVisible())
        await tap(homeEntry)
        await hub.waitFor()
        await focused('.hub-maps [aria-pressed=true]')
        await noNative(page)
        const art = await hub.locator('.hub-maps .vista img').evaluateAll(async (images) => {
          await Promise.all(images.map((img) => img.decode()))
          return images.map((img) => img.offsetWidth && img.offsetHeight && img.getAttribute('src'))
        })
        assert.deepEqual(
          art,
          MODES.map((map) => './art/' + map + '.webp'),
        )
        for (const [i, map] of MODES.entries()) {
          const card = '.hub-maps [data-mode=' + map + ']'
          await focused(card)
          const modes = modesFor(map)
          // Check defaults before interacting so a helper cannot mask a stale choice.
          await checkState(hub, map, modes[0], lang, difficulty)
          if (map === 'classic') {
            await tap('.hub-head [data-quick-open]')
            await tap('[data-quick-look][open] [data-dismiss]')
            await page.locator('[data-quick-look]').waitFor({ state: 'detached' })
            await focused('.hub-head [data-quick-open]')
            difficulty = difficulty === 'normal' ? 'hard' : 'normal'
            await chooseField(hub.locator('[name=difficulty]'), difficulty)
            await focused('.hub-options [name=difficulty]')
          }
          // Start from Custom so even the default choice requires a real tap or click.
          const custom = '.ui-segmented [data-play-mode=custom]'
          await page.locator(custom).press('Enter')
          await focused(custom)
          // Segment arrows wrap within this group. Map arrows change the battlefield.
          await page.keyboard.press('ArrowRight')
          await focused('[data-play-mode=' + modes[0] + '][aria-pressed=true]')
          await page.keyboard.press('ArrowLeft')
          await focused(custom + '[aria-pressed=true]')
          for (const mode of modes) {
            await setPlayMode(page, mode)
            await focused('[data-play-mode=' + mode + ']')
            await checkState(hub, map, mode, lang, difficulty)
            const name = [webkit ? 'webkit' : 'chromium', view, lang, map, mode].join('-')
            await hub.evaluate((el) => {
              el.scrollTop = 0
            })
            await shot(name)
            await checkLayout(hub, name, insets)
          }
          await page.locator(card).press('ArrowRight')
          await focused('.hub-maps [data-mode=' + MODES[(i + 1) % MODES.length] + ']')
        }
        await page.keyboard.press('Escape')
        await focused(homeEntry)
        await tap('#menu [data-act=settings]')
        await tap('.preferences [data-settings-tab=controls]')
        assert.equal(await fieldValue(page.locator('.preferences [name=difficulty]')), difficulty)
        await tap('.preferences header [data-dismiss]')
        await page.locator('.preferences').waitFor({ state: 'detached' })
      }
    },
    size,
    webkit,
    undefined,
    { mouse },
  )
}
