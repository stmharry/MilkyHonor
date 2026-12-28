// Authoritative loopback game, production clients. Drive the rule through
// combat and a hidden rival's public scoreboard, without debug hooks in build.
import { strict as assert } from 'node:assert'
import { setHomeLanguage } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'
import { button, games, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'
import { hostRoom } from './match-hub.mjs'
import { shutdownBounty } from '../src/sim/bounty.ts'

const lang = process.env.BOUNTY_LANG || 'tw'
const mode = process.env.MODE === 'aram' ? 'aram' : 'classic'
const mouse = process.env.MOUSE === '1'
const widths = mouse
  ? [
      [1280, 800],
      [1920, 1080],
    ]
  : [
      [852, 393],
      [568, 320],
      [1024, 768],
    ]
const announcement = { tw: '終結賞金', en: 'Shutdown', cn: '终结赏金' }[lang]
assert.ok(announcement)
const player = '[data-player]'
const observer = '[data-bc-hero]'
const getBadge = async (page, selector, id, value) => {
  await page.waitForFunction(
    ({ selector, id, value }) => {
      const button = [...document.querySelectorAll(selector)].find(
        (x) => Number(x.dataset.player || x.dataset.bcHero) === id,
      )
      if (!button) return false
      const hit = button.innerText.match(/\+\s*(120|160|200)\b/)
      return Number(hit?.[1] ?? 0) === value
    },
    { selector, id, value },
  )
}

await playTest(
  'bounties',
  async ({ page, tap, ready, site, resize, shot, newContext, watch }) => {
    page.setDefaultTimeout(60000)
    const seat = watchSeat(page)
    await setHomeLanguage(page, lang)
    await hostRoom(page, mode, '雲上月光 Nova')
    const code = await page.locator('.ml-code b').innerText()
    if (mouse) await tap('.ml-red .ml-seat')
    // The five-on-five rosters must remain separate and stable through the test.
    tick.next = (g) => {
      for (const u of g.world.roster) if (u.bot) g.setBot(u.id, false)
      const step = g.step
      g.step = () => {
        for (const u of g.world.units) if (u.kind === 'crystal' || u.kind === 'tower') u.hp = u.stats.hp
        for (const u of g.world.roster) if (u.hp <= 0) u.deadUntil = g.world.time + 24
        step()
      }
    }
    await tap(button)
    if (mode === 'aram') {
      await page.locator('[data-aram-hero]').waitFor()
      await tap(button)
    }
    await page.locator('.mh-root').waitFor()
    await ready()
    const game = games.at(-1).g
    const own = game.world.roster.find((u) => u.id === seat.id)
    const rival = game.world.roster.find((u) => u.team !== own.team)
    const read = () => seat.frame?.roster.find((u) => u.id === rival.id)
    const streaks = new Map()
    tick.next = (g) => {
      let i = 0
      for (const u of g.world.roster) {
        const streak = u === rival ? 2 : u === own ? 0 : 3 + (i++ % 4)
        u.state.streak = streak
        streaks.set(u.id, streak)
        if (mode === 'aram') u.hats = 35
      }
      g.world.kills[own.team] = 5
    }
    await until(() => read()?.state.streak === 2, 'hidden public streak', 25)
    assert.equal(read().x, -1)
    assert.equal(read().z, -1)
    assert(!seat.frame.units.some((u) => u.id === rival.id))
    await tap('.mh-score b:first-of-type')
    await page.locator('.mh-board').waitFor()
    assert.equal(await page.locator(player).count(), 10)
    const rows = await page.locator(player).elementHandles()
    const meters = await page.locator('[data-balance]').elementHandles()
    const other = await newContext(852, 393, { separateDevice: true })
    try {
      await other.addInitScript(
        (lang) => localStorage.setItem('milky-honor.preferences.1', JSON.stringify({ lang })),
        lang,
      )
      const tv = await other.newPage()
      tv.setDefaultTimeout(60000)
      watch(tv)
      await tv.goto(new URL('?spectate=1&room=' + code + '&voice=0', site).href)
      await ready(tv)
      await tv.locator(observer).first().waitFor()
      assert.equal(await tv.locator(observer).count(), 10)
      const slots = await tv.locator(observer).elementHandles()
      const check = async () => {
        await Promise.all([
          getBadge(page, player, rival.id, shutdownBounty(streaks.get(rival.id))),
          getBadge(tv, observer, rival.id, shutdownBounty(streaks.get(rival.id))),
        ])
      }
      await check()
      for (const streak of [3, 4, 5, 9]) {
        tick.next = () => {
          rival.state.streak = streak
        }
        await until(() => read()?.state.streak === streak, 'broadcast streak ' + streak)
        streaks.set(rival.id, streak)
        await check()
      }
      for (const [p, q] of [
        [page, player],
        [tv, observer],
      ]) {
        const current = await p
          .locator(q)
          .evaluateAll((rows) =>
            rows.map((row) => [
              Number(row.dataset.player || row.dataset.bcHero),
              Number(row.innerText.match(/\+\s*(120|160|200)\b/)?.[1] || 0),
            ]),
          )
        for (const [id, value] of current) assert.equal(value, shutdownBounty(streaks.get(id)))
      }
      for (const [w, h] of widths) {
        await resize(w, h)
        await getBadge(page, player, rival.id, 200)
        await shot('board-' + w)
      }
      // Keep the peer online at phone size while capturing the large view.
      // Both software rasterizers draw continuously on the same CPU budget.
      await resize(852, 393)
      for (const [w, h] of [
        [1600, 900],
        [852, 393],
        [568, 320],
      ]) {
        await tv.setViewportSize({ width: w, height: h })
        await shot('booth-' + w, tv)
      }
      for (const handle of [...rows, ...meters, ...slots])
        assert(await handle.evaluate((el) => el.isConnected), 'An update replaced a live row or meter')
      await resize(...widths[0])
      await tap('.mh-dialog [data-close]')
      // The streak reward belongs to the takedown event, even after the
      // scoreboard has already reset the victim to zero.
      tick.next = (g) => g.down(rival, own)
      await until(() => read()?.hp === 0 && !read().state.streak, 'streak cleared on death')
      await page
        .locator('.mh-announcement')
        .filter({ hasText: new RegExp(announcement + '\\s*\\+200') })
        .waitFor()
      await shot('shutdown')
      await tap('.mh-score b:first-of-type')
      streaks.set(rival.id, 0)
      await check()
      await shot('cleared')
      await resize(852, 393)
      await tv.setViewportSize({ width: 1600, height: 900 })
      await check()
      await shot('tv-cleared', tv)
      assert.deepEqual(seat.issues, [])
    } finally {
      await other.close()
    }
  },
  widths[0],
  mobile,
  makeHost,
  { mouse },
)
