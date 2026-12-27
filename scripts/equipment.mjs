import { hostRoom } from './match-hub.mjs'
// Exercise the production HUD through the same WebSocket orders as a phone.
// Only the loopback test host supplies gold for a late-game inventory.
import { strict as assert } from 'node:assert'
import { setTimeout as pause } from 'node:timers/promises'
import { openingGate } from '../src/sim/rules.ts'
import { buildPresets, items } from '../src/sim/items.ts'
import { SAVE_KEY } from '../src/meta/profile.ts'
import { playTest } from './play-test.mjs'
import { button, games, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'

const plans = buildPresets('frog', 'duel')
const personal = ['grip', 'axe', 'chin', 'sky', 'double', 'glaive']
const previous = {
  version: 1, coins: 264, stars: 31, protection: 50, owned: ['classic', 'shades'],
  heroes: { frog: { skin: 'classic', accessory: 'shades', runes: ['magic', 'speed', 'guard'], build: personal } },
  history: [],
}

await playTest('equipment', async ({ context, page, shot, tap, ready, resizeForPlay: resize }) => {
  const pick = (i) => '[data-preset="' + i + '"]'
  const shelf = () => page.locator('.mh-shelf [data-item]').evaluateAll(els => els.map(b => b.dataset.item))
  const home = () => page.locator('.hero-build [data-plan]').evaluateAll(els => els.map(b => b.dataset.plan))
  const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), SAVE_KEY)
  const assertLayout = async (shop = false) => {
    const layout = await page.evaluate((market) => {
      const pane = document.querySelector(market ? '.mh-dialog' : '.mh-prep')
      const rect = pane.getBoundingClientRect()
      const overflow = [...pane.querySelectorAll('.mh-market,.mh-shelf,.mh-details,.mh-presets,.mh-swaps,.build-picker,.catalog,.six,footer')]
        .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
        .map(el => [el.className || el.tagName, el.scrollWidth, el.clientWidth])
      if (market) {
        const balance = pane.querySelector('footer strong span')
        const range = document.createRange()
        range.selectNodeContents(balance)
        const digits = range.getBoundingClientRect()
        const slots = pane.querySelector('footer div').getBoundingClientRect()
        if (digits.height > parseFloat(getComputedStyle(balance).lineHeight) + 2 ||
            (digits.right > slots.left + .5 && digits.bottom > slots.top + .5))
          overflow.push(['gold', balance.textContent, digits.width, digits.height])
      }
      return {
        width: innerWidth, height: innerHeight,
        outside: document.documentElement.scrollWidth - innerWidth,
        left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, overflow,
      }
    }, shop)
    const { width, height, outside, left, right, top, bottom, overflow } = layout
    assert.ok(left >= -1 && right <= width + 1 && top >= -1 && bottom <= height + 1 && outside <= 1, JSON.stringify(layout))
    if (shop) {
      assert.ok(left < width * .08, JSON.stringify(layout))
      assert.ok(right - left >= Math.min(930, width * .88), JSON.stringify(layout))
      assert.ok(bottom - top >= Math.min(675, height * (width > height ? .88 : .79)), JSON.stringify(layout))
    }
    assert.deepEqual(overflow, [], JSON.stringify(layout))
    console.log('Fits', width, height, shop ? 'shop' : 'prep')
  }
  const scroll = async () => {
    const grid = page.locator('.mh-shelf')
    const box = await grid.boundingBox()
    const state = () => grid.evaluate(el => ({
      pos: el.scrollTop, max: el.scrollHeight - el.clientHeight,
      width: el.clientWidth, y: getComputedStyle(el).overflowY, touch: getComputedStyle(el).touchAction,
    }))
    const before = await state()
    assert.ok(before.max > 1 && ['scroll', 'auto'].includes(before.y) && before.touch.includes('pan-y'), JSON.stringify(before))
    const x = box.x + box.width * .55, y = box.y + box.height * .8
    if (!mobile) {
      const cdp = await context.newCDPSession(page)
      try {
        const move = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x, y, id: 7 }] : [] })
        await move('touchStart', y)
        for (let i = 1; i <= 7; i++) {
          await move('touchMove', y - box.height * i * .085)
          await pause(32)
        }
        await move('touchEnd')
      } finally { await cdp.detach() }
    } else {
      // Playwright mobile WebKit exposes taps, but neither drag nor wheel.
      // Exercise its native scroll container, then tap the now-visible gear.
      await grid.evaluate(el => el.scrollBy({ top: el.scrollHeight, behavior: 'smooth' }))
    }
    await page.waitForFunction(() => document.querySelector('.mh-shelf').scrollTop > 5, undefined, { timeout: 6500 })
    console.log('Scrolled', mobile ? 'smooth scroll and touch taps' : 'finger swipe', (await state()).pos)
  }
  await page.evaluate(([key, value]) => localStorage.setItem(key, JSON.stringify(value)), [SAVE_KEY, previous])
  await page.reload()
  await ready()
  const language = process.env.GEAR_LANG || 'tw'
  await tap('[data-lang=' + language + ']')
  await tap('[data-act=battlefields]')
  await tap('[data-mode=duel]')
  await tap('[data-act=home]')
  assert.deepEqual(await home(), personal)
  await tap('.hero-build')
  await page.locator('.mh-prep').waitFor()
  assert.equal(await page.locator('.build-picker button').count(), 5)
  assert.equal(await page.locator(pick(-1)).getAttribute('aria-pressed'), 'true')
  for (const [w, h, i] of [[844, 390, 0], [852, 393, 3], [568, 320, 2], [390, 844, 1], [393, 852, 3], [320, 568, -1]]) {
    await resize(w, h)
    await tap('.mh-prep ' + pick(i))
    await page.locator(pick(i) + '[aria-pressed=true]').waitFor()
    await assertLayout()
    assert.deepEqual((await saved()).heroes.frog.build, personal)
    if (i === 3) assert.deepEqual(await page.locator('.six [data-slot-id]').evaluateAll(els => els.map(b => b.dataset.slotId)), plans[3].build)
    await shot('prep-' + w)
  }
  await resize(844, 390)
  await tap('.mh-prep ' + pick(3))
  await tap('.mh-prep .close')
  assert.deepEqual(await home(), plans[3].build)
  await page.reload()
  await ready()
  assert.deepEqual(await home(), plans[3].build)
  await tap('.hero-build')
  await tap('.mh-prep ' + pick(-1))
  await tap('.mh-prep .close')
  assert.deepEqual(await saved(), previous)
  assert.deepEqual(await home(), personal)
  const seat = watchSeat(page)
  await hostRoom(page, 'duel', '晨風')
  await page.locator('.ml-code b').waitFor()
  tick.next = g => {
    // A long device sweep can outlast the Duel. Keep both structures up
    // throughout, including while a slow device captures the swap buttons.
    for (const p of g.world.roster) if (p.bot) g.setBot(p.id, false)
    const advance = g.step
    g.step = () => {
      for (const u of g.world.units)
        if (u.kind === 'tower' || u.kind === 'crystal') u.hp = u.stats.hp
      advance()
    }
  }
  await tap(button)
  await page.locator('.mh-root').waitFor({ timeout: 50000 })
  await ready()
  const game = games[0].g
  const me = game.world.roster[0]
  assert.equal(me.hero, 'frog')
  assert.deepEqual(me.build, personal)
  const actual = () => seat.frame?.roster.find(u => u.id === me.id)
  await until(() => actual() && seat.frame.time > openingGate('duel'), 'simulation started', 30)
  await tap('.mh-wallet')
  await page.locator('.mh-market').waitFor()
  assert.deepEqual(await shelf(), personal)
  await tap(pick(2))
  assert.deepEqual(await shelf(), plans[2].build)
  await tap('[data-item=punish]')
  await tap('.mh-order')
  await page.locator('[data-cancel-order=punish]').waitFor()
  await tap(pick(1))
  assert.deepEqual(await shelf(), plans[1].build)
  await page.locator('.mh-quick [data-order=punish]').first().waitFor({ state: 'attached' })
  await tap('[data-cancel-order=punish]')
  await tap('.mh-dialog [data-close]')
  await tap('.mh-wallet')
  assert.deepEqual(await shelf(), plans[1].build)
  assert.deepEqual(me.build, personal)
  for (const [w, h, group, count] of [[844,390,'physical',20],[390,844,'magic',17],[568,320,'physical',20],[320,568,'defense',13]]) {
    await resize(w, h)
    await tap('[data-group=' + group + ']')
    const ids = await shelf()
    assert.equal(ids.length, count)
    await assertLayout(true)
    await scroll()
    const id = ids.at(-1)
    await tap('.mh-shelf [data-item=' + id + ']')
    await page.locator('.mh-trade[data-buy=' + id + ']').waitFor()
    await assertLayout(true)
    if (w === 390 || w === 844) await shot('shelf-' + w)
  }
  await resize(844, 390)
  await tap('[data-group=plan]')
  await tap(pick(2))
  const build = plans[2].build
  tick.next = () => {
    me.gold = 32000
  }
  await until(() => actual().gold > 31000, 'funded the test seat')
  for (const [i, id] of build.entries()) {
    await tap('.mh-shelf [data-item=' + id + ']')
    await tap('.mh-trade[data-buy=' + id + ']:enabled')
    await until(() => actual().items.length === i + 1 && actual().items[i] === id, 'bought ' + id)
    await page.locator('footer [data-slot="' + i + '"]').waitFor()
  }
  assert.deepEqual(actual().items, build)
  await shot('full-six')
  for (const [w, h, id] of [[844,390,'preserve'],[390,844,'shell'],[568,320,'bloodrage'],[320,568,'stasis']]) {
    await resize(w, h)
    await tap('.mh-market footer [data-slot="5"]')
    await page.locator('.mh-swaps').waitFor()
    assert.equal(await page.locator('[data-swap]').count(), 4)
    const old = me.items[5]
    const cost = items[id].price - Math.floor(items[old].price * .6)
    const dest = '[data-swap=' + id + ']'
    assert.equal(await page.locator(dest).getAttribute('data-cost'), String(cost))
    await assertLayout(true)
    const safe = await page.locator('.mh-details').evaluate(panel => {
      const frame = panel.getBoundingClientRect()
      return [...panel.querySelectorAll('[data-swap]')].every(b => {
        const rect = b.getBoundingClientRect()
        return rect.top >= frame.top - 1 && rect.bottom <= frame.bottom + 1
      })
    })
    assert.ok(safe, 'All four replacement buttons should fit at ' + w + 'x' + h + ' in ' + language)
    const blocked = await page.locator('.mh-market').evaluate(market =>
      [...market.querySelectorAll('footer [data-slot], [data-swap]:enabled, .mh-trade')]
        .filter(b => {
          const r = b.getBoundingClientRect()
          return Math.min(r.width, r.height) < 43.88 ||
            !b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        }).map(b => b.outerHTML.slice(0, 85)))
    assert.deepEqual(blocked, [], 'Swap controls and inventory must remain tappable at ' + w + 'x' + h + ': ' + blocked)
    await shot('trade-' + w)
    await tap(dest)
    await until(() => actual().items[5] === id, 'swapped ' + old + ' for ' + id)
    await page.locator('.mh-swaps').waitFor({ state: 'detached' })
    assert.equal(actual().items.length, 6)
    assert.deepEqual(me.items, [...build.slice(0, 5), id])
    if (id === 'bloodrage') {
      await tap('.mh-market footer [data-slot="1"]')
      assert.ok(await page.locator('[data-swap=stasis]').isDisabled())
      await tap('.mh-dialog [data-close]')
      await tap('.mc-active')
      await until(() => !!actual().buffs.bloodrage, 'active works immediately after closing the shop')
      await tap('.mh-wallet')
    }
  }
  assert.deepEqual(await saved(), previous)
  assert.deepEqual(me.build, personal)
  assert.deepEqual(seat.issues, [])
  console.log('v1 save retained, selection, pre-order, LAN six purchases, four atomic swaps and active use all passed')
}, [844, 390], mobile, makeHost)
