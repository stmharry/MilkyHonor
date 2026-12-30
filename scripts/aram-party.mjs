import { hostRoom, seedGuestName } from './match-hub.mjs'
import { strict as assert } from 'node:assert'
import { openingGate } from '../src/sim/rules.ts'
import { refresh } from '../src/sim/units.ts'
import { playTest } from './play-test.mjs'
import { button, games, makeHost, mobile, tap, tick, unique, until, watchSeat } from './party-engine.mjs'

const current = (s) => s.room.members.find((m) => m.key === s.key)
const hand = '[data-aram-hero]'
const die = '[data-aram-reroll]'
async function readyPlayers(host, guest) {
  await tap(guest.page, button)
  await until(() => host.room.members[1].ready, 'guest ready')
  await tap(host.page, button)
}
async function fits(page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert(width <= 1, 'room exceeds viewport by ' + width)
}
await playTest(
  'aram-party',
  async ({ page, shot, watch, ready, resize, newContext, site }) => {
    // Two simultaneous software renderers can take several frames to
    // acknowledge a touch even after the server has received the order.
    page.setDefaultTimeout(45000)
    const host = watchSeat(page)
    await hostRoom(page, 'aram', '藍羽')
    const code = await page.locator('.ml-code b').innerText()
    const other = await newContext(390, 844, { separateDevice: true })
    try {
      const guest = await other.newPage()
      guest.setDefaultTimeout(45000)
      watch(guest)
      const mate = watchSeat(guest)
      const invite = new URL(site)
      invite.searchParams.set('room', code)
      await guest.addInitScript(seedGuestName, '白羽')
      await guest.goto(invite.href)
      await ready(guest)
      // An invitation lands directly in the lobby, including before joining.
      const guard = guest.locator('.rotate-view[open]')
      const resumeLandscape = async () => {
        await guest.setViewportSize({ width: 844, height: 390 })
        await guard.waitFor({ state: 'detached' })
      }
      await guest.locator('body[data-page=lobby] [data-room-name]').waitFor()
      await guard.waitFor()
      await resumeLandscape()
      assert.equal(await guest.locator('[data-room-name]').innerText(), '白羽')
      await tap(guest, '.ml-join button')
      await guest.locator('.ml-seat.ml-mine').waitFor()
      if (current(mate).team !== 0) await tap(guest, '.ml-blue .ml-seat:enabled')
      await until(() => host.room.members[1]?.team === 0, 'allies')
      const keys = unique(host.room)
      assert.equal(keys.size, 2)
      assert.equal(await page.locator('[data-party-draft]').count(), 0)
      assert.equal(await page.locator('[data-aram-deal]').count(), 1)
      await shot('seats')
      await readyPlayers(host, mate)
      await Promise.all([page, guest].map((p) => p.locator(hand).waitFor()))
      const original = current(host).hero
      const their = current(mate).hero
      for (const p of [page, guest]) {
        assert.equal(await p.locator('[data-aram-ally]').count(), 4)
        assert.equal(await p.locator('.ml-red [data-aram-ally]').count(), 0)
        await fits(p)
      }
      await tap(page, die)
      await until(() => mate.room.aram.bench.includes(original), 'shared bench')
      await tap(guest, '[data-aram-bench="' + original + '"]')
      await until(
        () => current(mate).hero === original && host.room.aram.bench.includes(their),
        'seat exchange',
      )
      assert.equal(mate.room.aram.dice, 2)
      await tap(page, die)
      await page.locator(die + ':disabled').waitFor()
      for (const remaining of [1, 0]) {
        await tap(guest, die)
        await until(() => mate.room.aram.dice === remaining, 'guest roll')
      }
      await guest.locator(die + ':disabled').waitFor()
      await until(() => host.room.aram.bench.length === 4, 'bench loaded')
      assert.deepEqual(host.room.aram, mate.room.aram)
      await tap(page, '[data-aram-bench="' + original + '"]')
      await until(() => current(host).hero === original && current(host).build?.length, 'original + loadout')
      await shot('hands')
      const guestHero = current(mate).hero
      await guest.setViewportSize({ width: 390, height: 844 })
      await guard.waitFor()
      await shot('portrait', guest)
      await resumeLandscape()
      assert.equal(await guest.locator(hand).getAttribute('data-aram-hero'), guestHero)
      await resize(568, 320)
      await fits(page)
      await tap(page, '[data-aram-skills]')
      await tap(page, 'dialog[open] [data-dismiss]')
      await tap(page, '[data-aram-prep]')
      await tap(page, '.mh-prep header .close')
      await page.locator('.ml-spell').nth(3).tap()
      await until(() => current(host).spell === 'heal', 'spell')
      await shot('short')
      await resize(844, 390)
      const expected = [current(host).hero, current(mate).hero]
      await readyPlayers(host, mate)
      await Promise.all(
        [page, guest].map(async (p) => {
          await p.locator('.mh-aram').waitFor({ timeout: 60000 })
          await ready(p)
        }),
      )
      const g = games[0].g
      assert.equal(g.world.roster.filter((u) => u.bot).length, 8)
      assert.deepEqual(
        g.world.roster.slice(0, 2).map((u) => u.hero),
        expected,
      )
      assert.equal(g.world.roster[0].spell, 'heal')
      await until(() => host.frame.time > openingGate('aram'), 'gate', 40)
      tick.next = (game) => {
        const victim = game.world.roster[0]
        game.down(
          victim,
          game.world.roster.find((u) => u.team === 1),
        )
        // Keep this simulated death through both purchases, independent of
        // how fast each browser renders. The revive below releases it.
        const advance = game.step
        game.step = () => {
          if (victim.hp <= 0 && victim.deadUntil > game.world.time)
            victim.deadUntil = Math.max(victim.deadUntil, game.world.time + 6)
          else game.step = advance
          advance()
        }
      }
      await page.locator('#mh-shop-window[data-window=dead]').waitFor()
      await tap(page, '.mh-quick [data-buy]')
      await until(() => g.world.roster[0].items.length, 'buy while down')
      await shot('dead')
      // Only the loopback host supplies the late-game inventory. Both
      // browsers observe the transaction and the shop closing on departure.
      tick.next = (game) => {
        const u = game.world.roster[0]
        u.items = ['grip', 'axe', 'dawnlight', 'shadow', 'phoenix', 'empty']
        u.state.shellUses = 2
        u.gold = 5400
        refresh(u)
      }
      const held = (seat) => seat.frame.roster.find((u) => u.id === host.id)?.items[5]
      await until(() => held(host) === 'empty', 'spent shell snapshot')
      await tap(page, '.mh-wallet')
      await tap(page, '.mh-market footer [data-slot="5"]')
      assert.ok(await page.locator('[data-swap=shell]').isDisabled())
      await tap(page, '[data-swap=preserve]:enabled')
      await until(() => held(host) === 'preserve' && held(mate) === 'preserve', 'shared purchase during death')
      await page.locator('.mh-swaps').waitFor({ state: 'detached' })
      await tap(page, '.mh-market footer [data-slot="5"]')
      await page.locator('[data-swap=stasis]:enabled').waitFor()
      tick.next = (game) => (game.world.roster[0].deadUntil = game.world.time)
      await page.locator('#mh-shop-window[data-window=base]').waitFor()
      tick.next = (game) => {
        const u = game.world.roster[0]
        u.x += u.team === 0 ? 10 : -10
      }
      await page.locator('#mh-shop-window[data-window=locked]').waitFor()
      await page.locator('[data-swap=stasis]:disabled').waitFor()
      assert.equal(await page.locator('[data-swap]:enabled').count(), 0)
      assert.ok(await page.locator('.mh-trade').isDisabled())
      await shot('trade-locked')
      await tap(page, '.mh-dialog [data-close]')
      tick.next = (game) =>
        game.down(
          game.world.units.find((u) => u.kind === 'crystal' && u.team === 1),
          game.world.roster[0],
        )
      await Promise.all(
        [page, guest].map(async (p) => {
          await p.locator('[data-outcome=win] [data-continue]').tap({ timeout: 65000 })
          await p.locator('[data-rematch]').waitFor()
        }),
      )
      const list = await (await fetch(new URL('/history', site))).json()
      assert.equal(list.matches[0].mode, 'aram')
      const report = await (await fetch(new URL('/history?id=' + list.matches[0].id, site))).json()
      assert.equal(report.players.length, 10)
      assert.equal(report.players.filter((p) => p.human).length, 2)
      assert(report.players.every((p) => Number.isInteger(p.earned)))
      const board = await (await fetch(new URL('/leaderboard', site))).json()
      assert.deepEqual(new Set(board.players.map((p) => p.name)), new Set(['藍羽', '白羽']))
      await tap(guest, '[data-rematch]')
      await until(() => mate.room.round === 2, 'guest return')
      await tap(page, '[data-rematch]')
      await until(() => host.room.round === 2 && !mate.room.members[0].pending, 'host return')
      assert.equal(host.room.code, code)
      assert.deepEqual(unique(host.room), keys)
      assert(!host.room.aram && !mate.room.aram)
      await tap(guest, '.ml-red .ml-seat:enabled')
      await until(() => host.room.members[1].team === 1, 'switch teams')
      await readyPlayers(host, mate)
      await until(() => host.room.aram && mate.room.aram, 'new hands')
      assert.equal(host.room.aram.dice, 2)
      assert.equal(mate.room.aram.dice, 2)
      await tap(page, die)
      await until(() => host.room.aram.bench.length === 1, 'solo swap')
      assert.deepEqual(mate.room.aram.bench, [])
      await readyPlayers(host, mate)
      await until(() => games.length === 2 && mate.rounds.length === 2, 'second round', 50)
      assert.equal(games[1].g.world.roster.filter((u) => u.bot).length, 8)
      assert.deepEqual(host.issues, [])
      assert.deepEqual(mate.issues, [])
      console.log(
        'Two touch clients, shared dice bench, death purchase and swap, shop lock, archive, side switch and 8-bot rematch passed.',
      )
    } finally {
      await other.close()
    }
  },
  [844, 390],
  mobile,
  makeHost,
)
