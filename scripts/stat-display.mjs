// Drive a real room through the shipped pages. Only this fixture controls the
// budget and loadout. The UI receives the ordinary authoritative snapshots.
import assert from 'node:assert/strict'
import { heroes } from '../src/sim/heroes.ts'
import { refresh } from '../src/sim/units.ts'
import { hostRoom } from './match-hub.mjs'
import { selectHomeHero, setHomeLanguage } from './menu-actions.mjs'
import { button, games, holdDuel, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'
import { playTest } from './play-test.mjs'

const mouse = process.env.MOUSE === '1'
const lang = process.env.STAT_LANG ?? 'tw'
const info = '.mh-info-stats',
  mini = '.mh-mini-stats',
  shop = '.mh-shop-stats'
const cell = (root, stat) => root + ' [data-live-stat="' + stat + '"]'
const value = (root, stat) => cell(root, stat) + ' .mh-stat-value'
const close = '.mh-dialog [data-close]'
const hasteTitle = lang === 'en' ? /Skill Haste/i : /技能急速/
const flatBadge = /[−-]\s*1\.5\s*(?:s|秒)/

async function checkHaste(page, root, points) {
  const stat = page.locator(cell(root, 'haste'))
  await stat.waitFor()
  assert.match(await stat.getAttribute('title'), hasteTitle)
  assert.equal(await stat.getAttribute('data-stat'), 'haste')
  assert.equal(await stat.locator('.mh-stat-value').innerText(), String(points))
}

async function checkGrid(page, selector) {
  const result = await page.locator(selector).evaluate((root) => {
    const body = root.getBoundingClientRect()
    const rows = new Set(),
      cols = new Set(),
      issues = []
    if (body.left < 0 || body.right > innerWidth + 1 || body.top < -1 || body.bottom > innerHeight + 1)
      issues.push('viewport')
    for (const cell of root.querySelectorAll('.mh-stat-grid .mh-live-cell')) {
      const r = cell.getBoundingClientRect()
      rows.add(r.top)
      cols.add(r.left)
      if (cell.scrollWidth > cell.clientWidth + 1) issues.push(cell.dataset.liveStat)
    }
    if (root.matches('.mh-mini-stats')) {
      for (const e of document.querySelectorAll(
        '.mc-stick,.mc-btn,.mh-map,.mh-wallet,.mh-quick button,.mh-tools button,.mh-pings,[data-signals-toggle],[data-chat],.mh-locks button,.ma-live',
      )) {
        const r = e.getBoundingClientRect()
        if (
          Math.min(body.right, r.right) - Math.max(body.left, r.left) > 0.5 &&
          Math.min(body.bottom, r.bottom) - Math.max(body.top, r.top) > 0.5
        )
          issues.push(e.outerHTML.slice(0, 75))
      }
    }
    return { rows: rows.size, cols: cols.size, issues, width: body.width }
  })
  console.log(selector, page.viewportSize(), result)
  assert.deepEqual(result.issues, [])
  assert.equal(result.rows, 2)
  assert.equal(result.cols, 4)
}

async function checkScroll(page, selector, vertical = false) {
  const result = await page.locator(selector).evaluate((el) => {
    const initial = el.scrollTop
    el.scrollTop = el.scrollHeight
    const bottom = el.scrollTop
    el.scrollTop = initial
    return {
      extraWidth: el.scrollWidth - el.clientWidth,
      bottom,
      height: el.clientHeight,
    }
  })
  console.log(selector, result)
  assert(result.height > 0 && result.extraWidth <= 2, selector + ' fits horizontally')
  if (vertical) assert(result.bottom > 0, selector + ' scrolls to the end')
}

async function checkStrip(page, expected = 6) {
  const result = await page.locator(shop).evaluate((strip) => {
    const outer = strip.getBoundingClientRect()
    const issues = []
    let changes = 0
    for (const el of strip.querySelectorAll('[data-live-stat]')) {
      const r = el.getBoundingClientRect()
      if (!r.width) continue
      if (el.scrollWidth > el.clientWidth + 2 || r.height > strip.clientHeight + 1) {
        issues.push([el.dataset.liveStat, el.scrollWidth, r.width, r.height, strip.clientHeight])
      }
      if (!el.querySelector('.mh-stat-delta').hidden) {
        changes++
        if (r.left < outer.left - 1 || r.right > outer.right + 1)
          issues.push([el.dataset.liveStat, 'cut off'])
      }
    }
    return { changes, issues, overflow: strip.scrollWidth - strip.clientWidth }
  })
  console.log('Shop preview', result)
  assert.equal(result.changes, expected)
  assert.deepEqual(result.issues, [])
  if (result.overflow > 2) {
    if (mouse) await page.locator(shop).dispatchEvent('wheel', { deltaY: 100 })
    else
      await page.locator(shop).evaluate((el) => {
        el.scrollLeft = el.scrollWidth
      })
    await page.waitForFunction((q) => document.querySelector(q).scrollLeft > 1, shop)
    await page.locator(shop).evaluate((el) => {
      el.scrollLeft = 0
    })
  }
}

async function colors(page, selector) {
  const issues = await page.locator(selector).evaluateAll((els) => {
    const bad = []
    const probe = document.createElement('span')
    document.body.append(probe)
    for (const el of els) {
      const key = el.dataset.stat
      probe.style.color = 'var(--ui-stat-' + key + ')'
      if (getComputedStyle(el).color !== getComputedStyle(probe).color)
        bad.push([key, el.className, getComputedStyle(el).color])
    }
    probe.remove()
    return els.length ? bad : ['empty']
  })
  assert.deepEqual(issues, [], selector)
}

await playTest(
  'stat-display',
  async ({ page, shot, tap, ready, resize, resizeForPlay }) => {
    page.setDefaultTimeout(30000)
    const seat = watchSeat(page)
    const sheet = page.locator(mini)
    const waitText = (selector, text) =>
      page.waitForFunction(([q, v]) => document.querySelector(q)?.textContent === v, [selector, String(text)])
    await setHomeLanguage(page, lang)
    await selectHomeHero(page, 'soy')
    await tap('#menu [data-act=skills]')
    await page.locator('dialog.prompt[open] .skill-row').first().waitFor()
    assert.equal(await page.locator('.skill-row small [data-stat=mp]').count(), 3)
    for (const key of ['ap', 'armor', 'hp'])
      assert(await page.locator('.skill-row p [data-stat=' + key + ']').count(), key)
    await colors(page, '.skill-row .ui-stat-text')
    await checkScroll(page, 'dialog.prompt[open] > section')
    await shot('skills')
    await tap('dialog.prompt[open] [data-dismiss]')
    await tap('#menu .tools [data-meta=prep]')
    await tap('.mh-prep [data-gear=siphon]')
    await page.locator('.mh-prep .detail .ui-stat-chip[data-stat=vamp]').first().waitFor()
    assert.equal(await page.locator('.mh-prep .detail .ui-stat-chip').count(), 6)
    await checkScroll(page, '.mh-prep .detail .scroll')
    await colors(page, '.mh-prep .detail .ui-stat-chip, .mh-prep .detail .ui-stat-text')
    await shot('loadout')
    await tap('.mh-prep .close')
    if (!mouse) await resize(852, 393)
    await hostRoom(page, 'duel', 'Bean')
    await page.locator('.ml-code b').waitFor()
    await tap(button)
    await page.locator('.mh-root').waitFor({ timeout: 60000 })
    await ready()
    const me = games[0].g.world.roster[0]
    const current = () => seat.frame?.roster.find((u) => u.id === me.id)
    tick.next = (g) => {
      holdDuel(g)
      // Keep ambient XP from crossing a level boundary on a slow renderer.
      const advance = g.step
      g.step = () => {
        me.xp = 0
        advance()
      }
      me.gold = 32000
      me.runes = me.runes.filter((r) => r !== 'haste')
      me.items = ['cleaver', 'knife', 'knife', 'knife', 'timer']
      refresh(me)
    }
    await until(() => current()?.items.includes('timer') && current().gold > 31000, 'funded seat')
    const base = me.stats.ad
    assert.equal(await sheet.count(), 0)

    if (mouse) {
      await page.evaluate(() => {
        const input = document.createElement('input')
        input.id = 'text-fixture'
        document.body.append(input)
        input.focus()
      })
      await page.keyboard.press('c')
      assert.equal(await page.locator('#text-fixture').inputValue(), 'c')
      await page.locator('#text-fixture').evaluate((input) => input.remove())
      await page.keyboard.press('Control+c')
      assert.equal(await sheet.count(), 0)
      await page.keyboard.down('c')
      await page.keyboard.down('c')
      await page.keyboard.up('c')
      await sheet.waitFor()
      for (const [w, h] of [
        [1152, 680],
        [1440, 900],
        [1280, 800],
      ]) {
        await resize(w, h)
        await checkGrid(page, mini)
      }
      await resize(1050, 734)
      assert(!(await sheet.isVisible()))
      await resize(1280, 800)
      await sheet.waitFor()
      await checkHaste(page, mini, 8)
      await shot('compact')
      await page.keyboard.press('c')
      assert.equal(await sheet.count(), 0)
      await page.keyboard.press('c')
      await waitText(value(mini, 'ad'), base)
    } else {
      await page.keyboard.press('c')
      assert.equal(await sheet.count(), 0)
    }

    await tap('.mh-wallet')
    await page.locator(shop).waitFor()
    assert(!(await sheet.isVisible()))
    await tap('[data-attr=ad]')
    await colors(page, '.mh-shelf .mh-stat[data-stat=ad], [data-attr=ad] .ui-stat-icon')
    await tap('[data-attr=ad]')
    await tap('[data-group=physical]')
    await tap('.mh-shelf [data-item=siphon]')
    await page.locator('.mh-details .ui-stat-chip[data-stat=vamp]').first().waitFor()
    await colors(page, '.mh-details .ui-stat-chip, .mh-details .ui-stat-text, .mh-shop-stats .mh-live-cell')
    await checkScroll(page, '.mh-details', !mouse)
    await shot('shop')
    await checkStrip(page)
    if (!mouse) {
      await resizeForPlay(393, 852)
      await resize(568, 320)
      await checkScroll(page, '.mh-details', true)
      await checkScroll(page, '.mh-shelf', true)
      await shot('small-shop')
      await checkStrip(page)
    }
    await tap('.mh-shelf [data-item=glaive]')
    await waitText(cell(shop, 'ad') + ' .mh-stat-delta', '+18')
    await waitText(value(shop, 'ad'), base)
    assert.equal(await page.locator(shop + ' .mh-stat-delta:visible').count(), 1)
    await tap('.mh-trade')
    await until(() => current()?.items.includes('glaive'), 'purchase')
    assert.equal(me.stats.ad, base + 18)
    await waitText(value(shop, 'ad'), base + 18)

    // Chalice grants 35 points but consumes the Timer's 8.
    await tap('[data-attr=haste]')
    const chalice = '.mh-shelf [data-item=chalice]'
    await waitText(chalice + ' .mh-stat[data-stat=haste]', '+35')
    await tap(chalice)
    const delta = cell(shop, 'haste') + ' .mh-stat-delta'
    await page.locator(delta).waitFor()
    await waitText(delta, '+27')
    const flatDelta = cell(shop, 'flatCdr') + ' .mh-stat-delta'
    await waitText(flatDelta, '−0.5s')
    assert.equal(await page.locator(flatDelta + '.mh-loss').count(), 0)
    await checkHaste(page, shop, 8)
    await checkStrip(page, 4)
    await shot('haste-shop')
    await tap('.mh-trade')
    await until(() => current()?.items.includes('chalice'), 'Chalice upgrade')
    assert(!current().items.includes('timer'))
    await waitText(value(shop, 'haste'), 35)
    await waitText(value(shop, 'flatCdr'), '−0.5s')
    assert.equal(await page.locator(flatDelta + ':visible').count(), 0)
    await tap(close)
    if (mouse) {
      await waitText(value(mini, 'ad'), base + 18)
      await waitText(value(mini, 'haste'), 35)
      await checkHaste(page, mini, 35)
    }

    await tap('[data-open=skills]')
    await page.locator(info).waitFor()
    await waitText(value(info, 'ad'), base + 18)
    assert.equal(await page.locator('.mh-skills small [data-stat=mp]').count(), 3)
    await colors(page, '.mh-info-stats .mh-live-cell, .mh-skills .ui-stat-text')
    await checkGrid(page, info)
    const initial = await page.locator(info).elementHandle()
    // Exercise an ARAM loadout on the quiet fixture seat without a second room.
    // 35 + 30 + 10 gear, 40 + 35 augments. Q-only and R-only haste stay off the sheet.
    tick.next = () => {
      me.items = [...me.items, 'heart', 'kettle']
      me.hats = 0
      me.augments = ['breadQ', 'micro', 'overdrive', 'overclock']
      refresh(me)
    }
    await until(() => current()?.augments?.includes('overclock'), 'stacked haste')
    assert.equal(current().stats.haste, 150)
    assert.equal(current().stats.flatCdr, 1.5)
    const haste = page.locator(cell(info, 'haste'))
    await haste.locator('.mh-stat-value').filter({ hasText: '150' }).waitFor()
    assert.match(await haste.getAttribute('title'), hasteTitle)
    assert.match(await haste.innerText(), /60(?:\.0)?\s*%/)
    const stats = await page.locator(info).innerText()
    // Bread Q and Overdrive change the live skill rows, not global Haste.
    const expected = heroes[me.hero].skills.map(({ cd }, i) => {
      const divisor = [3.5, 2.5, 3][i]
      const floor = i === 2 ? Math.min(2, Math.max(1.5, cd / 10)) : 0.35
      return Number(Math.max(floor, cd / divisor - (i === 2 ? 0 : 1.5)).toFixed(2)) + 's'
    })
    assert.deepEqual(await page.locator('.mh-skills [data-skill-cd]').allTextContents(), expected)
    assert.match(stats, flatBadge)
    assert.match(stats, /Q\s*[/／]\s*E/)
    await checkGrid(page, info)
    await shot('haste-info')
    tick.next = () => {
      delete me.hats
      delete me.augments
      me.items = ['siphon', 'void', 'hammer', 'grip', 'drinker', 'cauldron']
      refresh(me)
    }
    await until(() => current()?.items.includes('siphon'), 'new loadout')
    await waitText(value(info, 'ad'), me.stats.ad)
    assert(await initial.evaluate((el) => el === document.querySelector('.mh-info-stats')))
    assert.doesNotMatch(await page.locator(info).innerText(), flatBadge)
    for (const key of ['lifesteal', 'spellVamp']) {
      assert.match(await page.locator(cell(info, key)).textContent(), /%\s*\/\s*55%/)
    }
    await checkGrid(page, info)
    await checkScroll(page, '.mh-skills', !mouse)
    await shot('info')
    if (!mouse) {
      await resize(852, 393)
      await checkGrid(page, info)
      await shot('wide-info')
    }
    await tap(close)
    if (mouse) {
      await waitText(value(mini, 'ad'), me.stats.ad)
      await checkGrid(page, mini)
      await page.keyboard.press('c')
    }
    assert.equal(await sheet.count(), 0)
    console.log('Verified', lang, mouse ? 'mouse' : 'touch', 'purchase', base, '+18', 'live', me.stats.ad)
    if (mouse) {
      // Hovering a full-slot swap quotes the actual transaction without mutating the seat.
      tick.next = () => {
        me.items = ['chalice', 'glaive', 'bun', 'bun', 'bun', 'bun']
        refresh(me)
      }
      await until(() => current()?.items[0] === 'chalice', 'swap loadout')
      await tap('.mh-wallet')
      await waitText(value(shop, 'haste'), 35)
      await tap('.mh-market footer [data-slot="0"]')
      await page.locator('[data-swap=preserve]').hover()
      await waitText(delta, '−20')
      await waitText(flatDelta, '+0.5s')
      assert.equal(await page.locator(flatDelta + '.mh-loss').count(), 1)
      await page.locator('[data-swap=shell]').hover()
      await waitText(delta, '−35')
      assert.equal(me.items[0], 'chalice')
      await tap('[data-swap=shell]')
      await until(() => current()?.items[0] === 'shell', 'confirmed swap')
      await waitText(value(shop, 'haste'), 0)
      assert.equal(current().stats.flatCdr, 0)
      await tap(close)
    }
  },
  mouse ? [1280, 800] : [390, 844],
  mobile,
  makeHost,
  { mouse },
)
