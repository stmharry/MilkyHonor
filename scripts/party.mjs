import { hostRoom, seedGuestName } from './match-hub.mjs'
import { setHomeLanguage } from './menu-actions.mjs'
import { chooseField, options as fieldOptions } from './fields.mjs'
import { strict as assert } from 'node:assert'
import { openingGate } from '../src/sim/rules.ts'
import { playTest } from './play-test.mjs'
import { button, games, makeHost, mobile, tap, tick, unique, until, watchSeat } from './party-engine.mjs'

await playTest(
  'party',
  async ({ page, shot, watch, ready, resizeForPlay, resize, newContext, site }) => {
    const host = watchSeat(page)
    const tiers = ['novice', 'easy', 'normal', 'hard']
    const tierSummary = async (p, tier) => {
      const item = p.locator('[data-difficulty-bonus]:visible')
      await item.waitFor()
      const words = await item.innerText()
      for (const token of {
        novice: ['+20%', '−20%'],
        easy: ['+10%', '−10%'],
        normal: ['100%'],
        hard: ['+15%', '+10%'],
      }[tier])
        assert(words.includes(token), words)
      assert((await item.getAttribute('title'))?.length > 15)
      const rect = await item.boundingBox()
      const { width, height } = p.viewportSize()
      assert(
        rect.x >= 0 &&
          rect.x + rect.width <= width + 0.5 &&
          rect.y >= 0 &&
          rect.y + rect.height <= height + 0.5,
        JSON.stringify(rect),
      )
    }
    const menu = page.locator('.preferences .game-picker[name=difficulty]')
    for (const [mode, locale, size] of [
      ['duel', 'en', [568, 320]],
      ['classic', 'cn', [320, 568]],
      ['classic', 'tw', [844, 390]],
    ]) {
      await resizeForPlay(...size)
      await setHomeLanguage(page, locale)
      await tap(page, '[data-act=battlefields]')
      await tap(page, '[data-mode=' + mode + ']')
      await tap(page, '[data-act=home]')
      await tap(page, '[data-act=settings]')
      await tap(page, '[data-settings-tab=controls]')
      assert.deepEqual((await fieldOptions(menu)).map(o=>o.value), tiers)
      for (const t of tiers) {
        await chooseField(menu, t)
        await tierSummary(page, t)
        assert.equal(
          await page.evaluate(() => JSON.parse(localStorage.getItem('milky-honor.preferences.1')).difficulty),
          t,
        )
      }
      await shot('difficulty-' + mode + '-' + locale)
      await tap(page, '.preferences header [data-dismiss]')
    }
    await hostRoom(page, 'classic', '小綠')
    const code = await page.locator('.ml-code b').innerText()
    assert.deepEqual(
      await page.locator('[data-tier]').evaluateAll((items) => items.map((i) => i.dataset.tier)),
      tiers,
    )
    await tap(page, '[data-tier=easy]')
    await until(() => host.room?.rules?.difficulty === 'easy', 'Easy room')
    await tierSummary(page, 'easy')
    await tap(page, '[data-tier="novice"]')
    await until(() => host.room?.rules?.difficulty === 'novice', 'Novice room')
    await tap(page, '[data-party-draft]')
    await until(() => host.room?.rules?.draft && host.room.rules.difficulty === 'novice', 'Host settings')
    const other = await newContext(844, 390, { separateDevice: true })
    try {
      const guest = await other.newPage()
      guest.setDefaultTimeout(22000)
      watch(guest)
      const red = watchSeat(guest)
      const players = [host, red]
      const invite = new URL(site)
      invite.searchParams.set('room', code)
      await guest.addInitScript(seedGuestName, '阿紅')
      await guest.goto(invite.href)
      await ready(guest)
      await tap(guest, '.ml-join button')
      await guest.locator('.ml-seat.ml-mine').waitFor()
      await tap(guest, '.ml-red .ml-seat')
      await until(() => host.room.members[1]?.team === 1, 'guest team')
      const keys = unique(host.room)
      assert.equal(keys.size, 2)
      assert.ok(red.room.rules.draft)
      assert.equal(await guest.locator('[data-tier]').count(), 0)
      await tierSummary(guest, 'novice')
      await tap(guest, button)
      await page.locator(button).waitFor()
      await shot('lobby')
      for (const [w, h] of [
        [568, 320],
        [320, 568],
      ]) {
        await resize(w, h)
        await tierSummary(page, 'novice')
        await shot('lobby-' + w)
      }
      await resize(390, 844)
      await shot('lobby-portrait')
      await resize(844, 390)
      await tap(page, button)
      await until(() => host.room.draft?.stage === 'ban', 'turn start')
      const turns = []
      while (host.room.draft.stage !== 'locked') {
        const { turn, key, stage } = host.room.draft
        const active = players.find((s) => s.key === key)
        assert(active)
        const p = active.page
        await p.locator('[data-draft-hero]:not([data-unavailable])').first().waitFor()
        const id = stage === 'ban' ? (active === host ? 'tea' : 'fish') : active === host ? 'frog' : 'mouse'
        if (!turn) {
          await tierSummary(p, 'novice')
          await shot('ban', p)
        }
        if (stage === 'pick' && !turns.includes('pick')) await shot('pick', p)
        await tap(p, '[data-draft-hero=' + id + ']:not([data-unavailable])')
        assert.equal(host.room.draft.turn, turn)
        await tap(p, '[data-draft-confirm]:enabled')
        turns.push(stage)
        await until(() => host.room.draft.turn > turn, 'advance ' + stage)
      }
      assert.deepEqual(turns, ['ban', 'ban', 'pick', 'pick'])
      assert.deepEqual(host.room.banned, ['tea', 'fish'])
      assert.equal(new Set(host.room.draft.slots.map((m) => m.hero)).size, 10)
      assert.deepEqual(
        host.room.members.map((m) => m.hero),
        ['frog', 'mouse'],
      )
      await shot('locked')
      await tap(page, button)
      const battle = async (s) => {
        await s.page.locator('.mh-root').waitFor({ timeout: 35000 })
        await ready(s.page)
        await s.page.locator('[data-rtt]:not([data-rtt=unknown])').waitFor()
        assert.match(await s.page.locator('[data-rtt]').innerText(), /^\d+ ms$/)
        assert(s.pongs > 0)
      }
      await Promise.all(players.map(battle))
      assert.equal(games[0].options.difficulty, 'novice')
      assert.equal(games[0].g.world.roster.filter((u) => u.bot).length, 8)
      await tap(page, '.mh-score b:first-of-type')
      await page.locator('.mh-board').waitFor()
      assert.equal(await page.locator('.mh-board [data-ult-ready]').count(), 5)
      assert.equal(await page.locator('.mh-board .mh-side-1 [data-ult-ready]').count(), 0)
      await shot('score')
      await tap(page, '.mh-dialog [data-close]')
      await until(() => host.frame.time >= openingGate('classic'), 'gate open', 30)
      tick.next = (g) => {
        const [victim, actor] = g.world.roster
        g.combat.damage(actor, victim, 100, { type: 'true', basic: true })
        g.combat.damage(actor, victim, 200, { type: 'true', tag: 'coin' }, 0)
        const tower = g.world.units.find((u) => u.kind === 'tower' && u.team === actor.team)
        g.combat.damage(tower, victim, 99999, { type: 'true' })
        // Allow headless mobile software rendering enough time for two screenshots.
        victim.deadUntil = g.world.time + 45
      }
      await tap(page, '[data-recap-toggle]')
      await page.locator('[data-recap] .mh-damage').first().waitFor()
      assert.equal(await page.locator('.mh-damage').count(), 3)
      const text = await page.locator('[data-recap]').textContent()
      for (const fact of ['阿紅', '普攻', '防禦塔', '零錢甩你臉', '%']) assert(text.includes(fact), text)
      assert(!red.frame.roster.some((u) => u.id === host.id && u.recap))
      await shot('recap')
      await resize(390, 844)
      await shot('recap-portrait')
      await resize(844, 390)
      await tap(page, '[data-recap-toggle]')
      await page.locator('[data-recap]').waitFor({ state: 'hidden' })
      tick.next = (g) => {
        g.world.roster[0].deadUntil = g.world.time
      }
      await page.locator('[data-recap-toggle]').waitFor({ state: 'hidden' })
      tick.next = (g) =>
        g.down(
          g.world.units.find((u) => u.kind === 'crystal' && u.team === 1),
          g.world.roster[0],
        )
      await Promise.all([
        page.locator('[data-outcome=win] [data-continue]').tap({ timeout: 50000 }),
        guest.locator('[data-outcome=loss] [data-continue]').tap({ timeout: 50000 }),
      ])
      await Promise.all(players.map((s) => s.page.locator('[data-rematch]').waitFor()))
      await shot('result')
      await tap(guest, '[data-rematch]')
      await until(() => red.room.round === 2, 'guest return')
      assert.equal(red.room.code, code)
      assert(red.room.members[0].pending)
      await shot('waiting', guest)
      await tap(page, '[data-rematch]')
      await until(() => host.room.round === 2 && !red.room.members[0].pending, 'same lobby')
      assert.deepEqual(unique(host.room), keys)
      assert.equal(host.room.code, code)
      assert.equal(host.room.rules.difficulty, 'novice')
      assert.equal(host.room.draft, undefined)
      assert.equal(host.room.banned.length, 0)
      await tap(page, '[data-party-draft]')
      await until(() => !red.room.rules.draft, 'free play')
      await tap(guest, button)
      await page.locator(button).waitFor()
      await tap(page, '[data-swap]')
      await until(() => red.room.members[1].team === 0, 'swap')
      assert.equal(red.room.members[1].ready, false)
      await tap(page, '[data-tier=hard]')
      await until(() => red.room.rules.difficulty === 'hard', 'new tier')
      await tierSummary(guest, 'hard')
      await tap(guest, button)
      await page.locator(button).waitFor()
      await shot('swapped')
      await tap(page, button)
      await Promise.all(players.map(battle))
      assert.equal(games.length, 2)
      assert.equal(games[1].options.difficulty, 'hard')
      assert.deepEqual(
        games[1].options.players.map((p) => [p.team, p.hero]),
        [
          [1, 'frog'],
          [0, 'mouse'],
        ],
      )
      for (const s of players) {
        assert.equal(s.sockets, 1)
        assert.deepEqual(s.issues, [])
        assert.equal(s.frame.winner, null)
        assert.deepEqual(s.rounds, [
          [0, 0],
          [0, 0],
        ])
      }
      await shot('round-two')
      console.log(
        'Two sockets, one code, two rounds. BP, eight bots, novice to hard, RTT, ally dots, three damage sources, respawn and swap passed.',
      )
    } finally {
      await other.close()
    }
  },
  [844, 390],
  mobile,
  makeHost,
)
