// A real touch client and an authoritative LAN seat. Only the test host can
// fund this seat. Watch native scroll events and identical DOM references.
import assert from 'node:assert/strict'
import { playTest } from './play-test.mjs'
import { button, games, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'

await playTest(
  'shop-scroll',
  async ({ page, shot, tap, ready }) => {
    const seat = watchSeat(page)
    await tap('[data-act=rooms]')
    await page.locator('.ml-player input').fill('小小蛙')
    await tap('.ml-arena[data-mode=duel]')
    await tap('.ml-actions .ml-gold')
    await page.locator('.ml-code b').waitFor()
    await tap(button)
    await page.locator('.mh-root').waitFor({ timeout: 50000 })
    await ready()
    const me = games[0].g.world.roster[0]
    tick.next = (g) => {
      me.gold = 32000
      for (const p of g.world.roster) if (p.bot) g.setBot(p.id, false)
    }
    await until(() => seat.frame?.roster.find((u) => u.id === me.id)?.gold > 31000, 'funded test seat')
    await tap('.mh-wallet')
    await tap('[data-group=physical]')
    const grid = page.locator('.mh-shelf')
    const top = () => grid.evaluate((el) => el.scrollTop)
    const settle = () =>
      page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    const start = await grid.evaluate((el) => {
      el.scrollTop = el.scrollHeight
      const buttons = [...el.querySelectorAll('[data-item]')]
      const rail = document.querySelector('.mh-market nav')
      rail.scrollTop = rail.scrollHeight
      window.browse = {
        buttons,
        rail,
        y: el.scrollTop,
        railY: rail.scrollTop,
        jumps: [],
        pageY: window.scrollY,
      }
      el.addEventListener('scroll', () => {
        if (el.scrollTop !== browse.y) browse.jumps.push(el.scrollTop)
      })
      return { y: browse.y, rail: browse.railY, id: buttons.at(-1).dataset.item }
    })
    assert.ok(start.y > 0 && start.rail > 0, JSON.stringify(start))
    const verify = async (label) => {
      await settle()
      const state = await grid.evaluate((el) => {
        const buttons = [...el.querySelectorAll('[data-item]')]
        return {
          y: el.scrollTop,
          rail: browse.rail.scrollTop,
          jumps: browse.jumps,
          linked:
            buttons.length === browse.buttons.length && buttons.every((b, i) => b === browse.buttons[i]),
          page: window.scrollY - browse.pageY,
          modal: document.querySelector('.mh-dialog').scrollTop,
        }
      })
      assert.deepEqual(
        state,
        { y: start.y, rail: start.rail, jumps: [], linked: true, page: 0, modal: 0 },
        label,
      )
    }
    const selected = '[data-item=' + start.id + ']'
    await tap(selected)
    assert.equal(await page.locator(selected).getAttribute('aria-pressed'), 'true')
    await verify('select')
    const detail = page.locator('.mh-details')
    const detailY = await detail.evaluate((el) => ((el.scrollTop = el.scrollHeight), el.scrollTop))
    assert.ok(detailY > 0)
    for (const queued of [true, false, true]) {
      await tap('.mh-order')
      await verify('order ' + queued)
      assert.equal(await page.locator(selected + '[data-queued]').count(), Number(queued))
      assert.equal(await detail.evaluate((el) => el.scrollTop), detailY)
    }
    await shot('ordered')
    await tap('.mh-trade[data-buy=' + start.id + ']')
    await page.locator(selected + '[data-owned]').waitFor()
    await page.locator('[data-cancel-order]').waitFor({ state: 'detached' })
    await verify('purchase')
    assert.equal(await detail.evaluate((el) => el.scrollTop), detailY)
    const slot = '.mh-market footer [data-slot="0"]'
    await page.locator(slot).evaluate((el) => {
      window.browse.slot = el
    })
    await tap(slot)
    await verify('inventory')
    assert.ok(
      await page
        .locator(slot)
        .evaluate((el) => el === browse.slot && el.getAttribute('aria-pressed') === 'true'),
    )
    assert.equal(await detail.evaluate((el) => el.scrollTop), detailY)
    await tap('.mh-trade[data-sell]')
    await page.locator(slot).waitFor({ state: 'detached' })
    await verify('sale')
    await shot('sold')
    await tap('[data-group=parts]')
    await settle()
    assert.equal(await top(), 0)
    assert.equal(await detail.evaluate((el) => el.scrollTop), 0)
    assert.equal(await page.locator('.mh-market nav').evaluate((el) => el.scrollTop), start.rail)
    await tap('[data-group=plan]')
    await grid.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    assert.ok((await top()) > 0)
    await page.locator('.mh-presets [aria-pressed=false]').first().tap()
    assert.equal(await top(), 0)
    assert.deepEqual(seat.issues, [])
    console.log(
      'No jumps, same buttons through select, order, cancel, buy, slot and sell at',
      start,
      'details',
      detailY,
    )
  },
  [568, 320],
  mobile,
  makeHost,
)
