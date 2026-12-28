import { hostRoom } from './match-hub.mjs'
import { setHomeLanguage } from './menu-actions.mjs'
// The shop runs in a real room. The fixture supplies only the starting
// budget, a quiet opponent and device samples.
import assert from 'node:assert/strict'
import { playTest } from './play-test.mjs'
import { button, games, holdDuel, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'
import { combinedFace, installPads } from './pad-fixture.mjs'
import { attributes, matching, stat } from '../src/ui/hud/attributes.ts'

await playTest(
  'attributes',
  async ({ page, shot, tap, ready, resizeForPlay: resize }) => {
    page.setDefaultTimeout(36000)
    const seat = watchSeat(page)
    const lang = process.env.SHOP_LANG ?? 'en'
    await setHomeLanguage(page, lang)
    await hostRoom(page, 'duel', '稽核員')
    await page.locator('.ml-code b').waitFor()
    await tap(button)
    await page.locator('.mh-root').waitFor({ timeout: 50000 })
    await ready()
    const me = games[0].g.world.roster[0]
    tick.next = (g) => {
      me.gold = 32000
      holdDuel(g)
    }
    await until(() => seat.frame?.roster.find((u) => u.id === me.id)?.gold > 31000, 'funded')
    await tap('.mh-wallet')
    const btn = (a) => '[data-attr="' + a + '"]'
    const grid = page.locator('.mh-shelf')
    const settle = () =>
      page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      )
    const check = async (...attrs) => {
      const list = matching(attrs)
      const actual = await grid
        .locator('[data-item]')
        .evaluateAll((els) =>
          els.map((el) => [el.dataset.item, el.querySelector('.mh-stat')?.textContent]),
        )
      assert.deepEqual(
        actual,
        list.map((i) => [i.id, stat(i, attrs.at(-1))]),
      )
      assert.equal(await page.locator('[data-attr][aria-pressed=true]').count(), attrs.length)
      assert.equal(await page.locator('[data-sort]').getAttribute('data-attr'), attrs.at(-1))
    }
    const reset = async () => {
      await tap(btn('clear'))
      await page.locator('[data-group=plan][aria-pressed=true]').waitFor()
      assert.equal(await grid.locator('.mh-stat').count(), 0)
    }
    for (const attr of attributes) {
      await tap(btn(attr))
      await check(attr)
      await tap(btn(attr))
      await page.locator('[data-group=plan][aria-pressed=true]').waitFor()
    }
    await tap('[data-group=defense]')
    await tap(btn('vamp'))
    await check('vamp')
    await tap(btn('ap'))
    await check('vamp', 'ap')
    await tap('[data-group=plan]')
    assert.equal(await page.locator('[data-attr][aria-pressed=true]').count(), 0)
    await tap(btn('vamp'))
    await check('vamp')
    assert(await page.locator(btn('speed')).isDisabled())
    for (const [w, h] of [
      [320, 568],
      [393, 852],
      [480, 270],
      [568, 320],
      [852, 393],
      [1440, 900],
    ]) {
      await resize(w, h)
      await settle()
      await page.locator(btn('vamp')).scrollIntoViewIfNeeded()
      const info = await page.evaluate(() => {
        const dialog = document.querySelector('.mh-dialog'),
          strip = document.querySelector('.mh-attributes')
        const close = dialog.querySelector('[data-close]').getBoundingClientRect(),
          bar = strip.getBoundingClientRect(),
          box = dialog.getBoundingClientRect()
        const failures = []
        for (const el of strip.querySelectorAll('button')) {
          const r = el.getBoundingClientRect()
          if (r.width < 43.88 || r.height < 43.88) failures.push(el.dataset.attr + ' size')
          if (
            r.left >= bar.left - 0.1 &&
            r.right <= bar.right + 0.1 &&
            !el.contains(document.elementFromPoint(r.x + r.width * 0.5, r.y + r.height * 0.5))
          )
            failures.push(el.dataset.attr + ' hit')
        }
        if (
          bar.left < box.left ||
          bar.right > close.left + 0.5 ||
          bar.top < box.top - 0.5 ||
          bar.bottom > document.querySelector('.mh-market').getBoundingClientRect().top + 0.5
        )
          failures.push('filter row')
        if (
          box.top < -1 ||
          box.bottom > innerHeight + 1 ||
          box.left < -1 ||
          box.right > innerWidth + 1 ||
          dialog.scrollTop ||
          dialog.scrollLeft
        )
          failures.push('outer clipping')
        if (
          document.querySelector('.mh-shelf').scrollWidth >
          document.querySelector('.mh-shelf').clientWidth + 1
        )
          failures.push('card clips')
        return failures
      })
      await shot('vamp-' + w)
      assert.deepEqual(info, [], w + ' geometry ' + info.join(', '))
    }
    await resize(568, 320)
    await settle()
    await tap(btn('hp'))
    await check('vamp', 'hp')
    await shot('combined')
    await tap(btn('hp'))
    await check('vamp')
    const { id, y } = await grid.evaluate((el) => {
      el.scrollTop = el.scrollHeight
      const nodes = [...el.querySelectorAll('[data-item]')]
      window.attrBrowse = { nodes, top: el.scrollTop, jumps: [] }
      el.addEventListener('scroll', () => {
        if (el.scrollTop !== attrBrowse.top) attrBrowse.jumps.push(el.scrollTop)
      })
      return { id: nodes.at(-1).dataset.item, y: el.scrollTop }
    })
    assert(y > 0)
    const stable = async (label) => {
      await settle()
      assert.deepEqual(
        await grid.evaluate((el) => [
          el.scrollTop,
          attrBrowse.jumps,
          [...el.querySelectorAll('[data-item]')].every((n, i) => n === attrBrowse.nodes[i]),
        ]),
        [y, [], true],
        label,
      )
    }
    const item = '[data-item=' + id + ']'
    await tap(item)
    await stable('select')
    await tap('.mh-order')
    await page.locator(item + '[data-queued]').waitFor()
    await stable('preorder')
    const second = await grid.locator('[data-item]').nth(-2).getAttribute('data-item')
    await tap('[data-item=' + second + ']')
    await tap('.mh-order')
    await page.locator('[data-cancel-order=' + second + ']').waitFor()
    await stable('queue the second item')
    const checkQueue = async () => {
      const issues = await page.evaluate(() => {
        const chip = document.querySelector('.mh-attributes').getBoundingClientRect()
        const cancel = [...document.querySelectorAll('[data-cancel-order]')]
        const close = document.querySelector('.mh-dialog [data-close]').getBoundingClientRect()
        const errors = []
        if (chip.right > close.left + 1 || chip.width < 88) errors.push('filter width')
        for (const el of cancel) {
          const r = el.getBoundingClientRect()
          if (
            r.right > chip.left ||
            r.left < 0 ||
            r.width < 43.9 ||
            r.height < 43.9 ||
            !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          )
            errors.push(el.dataset.cancelOrder)
        }
        return errors
      })
      assert.deepEqual(issues, [])
    }
    await checkQueue()
    await shot('two-orders')
    await tap('[data-cancel-order=' + second + ']')
    await stable('remove the second item')
    await tap(item)
    await tap('.mh-trade[data-buy=' + id + ']')
    await page.locator(item + '[data-owned]').waitFor()
    await stable('purchase')
    await tap('.mh-market footer [data-slot="0"]')
    await stable('slot')
    await tap('.mh-trade[data-sell]')
    await page.locator(item + '[data-owned]').waitFor({ state: 'detached' })
    await stable('sell')
    for (const offer of ['drinker', 'cauldron']) {
      await tap('[data-item=' + offer + ']')
      await tap('.mh-order')
    }
    for (const [w, h] of [
      [320, 568],
      [393, 852],
      [852, 393],
    ]) {
      await resize(w, h)
      await settle()
      await checkQueue()
      await shot('two-orders-' + w)
      await tap(btn('ad'))
      await tap(btn('ad'))
      await check('vamp')
    }
    await tap('[data-cancel-order=drinker]')
    await tap('[data-cancel-order=cauldron]')
    await reset()
    await page.evaluate(installPads)
    await page.evaluate(() => window.plug(['Joy-Con (L/R)']))
    await page.locator('.mh-root .pad-badge').waitFor({ state: 'attached' })
    const { A, B, X, Y } = await combinedFace(page)
    const press = (key) => page.evaluate((k) => window.stroke(k), key)
    const focused = (selector) => page.locator(selector + '[data-pad-focus]').waitFor()
    await focused('[data-item]')
    await press(12)
    await focused(btn('vamp'))
    await resize(667, 375)
    await settle()
    const inView = async (key) => {
      await focused(btn(key))
      await settle()
      const chip = page.locator(btn(key))
      assert.equal(await chip.locator('kbd').textContent(), 'A')
      assert.equal(await page.locator('.mh-shop-actions kbd').count(), 0)
      assert(
        await chip.evaluate((el) => {
          const strip = el.parentElement.getBoundingClientRect()
          const r = el.getBoundingClientRect()
          return r.left >= strip.left - 1 && r.right <= strip.right + 1
        }),
        key + ' must be fully visible after moving or toggling',
      )
    }
    await press(14)
    await inView('speed')
    await press(A)
    await check('speed')
    await inView('speed')
    await page.waitForFunction(() => !document.getElementById('toast')?.textContent)
    await shot('pad-narrow')
    await press(A)
    await inView('speed')
    await press(15)
    await inView('vamp')
    await resize(568, 320)
    await settle()
    await press(A)
    await check('vamp')
    await press(15)
    await focused(btn('ad'))
    await press(A)
    await check('vamp', 'ad')
    await page.waitForFunction(() => !document.getElementById('toast')?.textContent)
    await shot('pad-attributes')
    await press(13)
    const firstMatch = '[data-item=' + matching(['vamp', 'ad'])[0].id + ']'
    await focused(firstMatch)
    assert.equal(await page.locator('.mh-attributes kbd').count(), 0)
    assert.equal(await page.locator('.mh-order kbd').textContent(), 'X')
    assert.equal(await page.locator('.mh-trade kbd').textContent(), 'A')
    await press(X)
    await page.locator(firstMatch + '[data-queued]').waitFor()
    await press(Y)
    await press(5)
    assert.equal(await page.locator('[data-attr][aria-pressed=true]').count(), 0)
    await press(B)
    await page.locator('.mh-dialog').waitFor({ state: 'hidden' })
    assert.equal(me.items.length, 0)
    assert.deepEqual(seat.issues, [])
    console.log(
      'All 10 attributes, intersections, zero-jump select/order/buy/sell, 6 sizes and controller filtering passed.',
    )
  },
  [852, 393],
  mobile,
  makeHost,
)
