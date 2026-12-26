// Two touch browsers, actual room protocol, and a test-owned engine. Trigger
// the lethal hit and crystal destruction on real simulation ticks. Neither
// the browser build nor the network host exposes a test command.
import { strict as assert } from 'node:assert'
import { setTimeout as pause } from 'node:timers/promises'
import { resolve } from 'node:path'
import { createHost } from '../server/http.ts'
import { Game } from '../src/sim/game.ts'
import { itemList } from '../src/sim/items.ts'
import { decodeReply, expand } from '../src/net/protocol.ts'
import { playTest } from './play-test.mjs'

if (process.env.SITE || process.env.ROOM_SERVER) throw Error('Party test must run on loopback')
const mobile = process.env.MOBILE_WEBKIT === '1'
const games = []
let next
function makeHost() {
  return createHost(
    resolve('dist'),
    (options) => {
      const g = new Game({ ...options, seed: 121 })
      const step = g.step.bind(g)
      g.step = () => {
        step()
        const event = next
        next = undefined
        event?.(g)
      }
      games.push({ g, options })
      return g
    },
    new Set(itemList.map((i) => i.id)),
  )
}

async function until(ok, why, seconds = 15) {
  const end = Date.now() + seconds * 1000
  while (!ok()) {
    assert.ok(Date.now() < end, why)
    await pause(50)
  }
}
function watchSeat(page) {
  const s = { page, sockets: 0, issues: [], pongs: 0, rounds: [] }
  page.on('websocket', (socket) => {
    s.sockets++
    socket.on('framereceived', ({ payload }) => {
      const msg = decodeReply(payload.toString())
      switch (msg.type) {
        case 'room':
          s.room = msg.room
          s.key = msg.key
          break
        case 'pong':
          s.pongs++
          break
        case 'error':
          s.issues.push(msg.code)
          break
        case 'frame':
          s.id = msg.id
          s.frame = msg.frame
          s.rounds.push([msg.ack, msg.frame.tick])
          break
        case 'delta':
          s.frame = expand(s.frame, msg.delta)
          break
      }
    })
  })
  return s
}
const button = '.ml-foot .ml-gold:enabled'
const tap = async (p, selector) => p.locator(selector).first().tap()
const unique = (room) => new Set(room.members.map((m) => m.key))
await playTest(
  'party',
  async ({ page, shot, watch, ready, resize, newContext, site }) => {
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
    const menu = page.locator('select[name=difficulty]')
    for (const [mode, locale, size] of [
      ['duel', 'en', [568, 320]],
      ['classic', 'cn', [320, 568]],
      ['classic', 'tw', [844, 390]],
    ]) {
      await resize(...size)
      await tap(page, '[data-lang=' + locale + ']')
      await tap(page, '[data-mode=' + mode + ']')
      assert.deepEqual(await menu.locator('option').evaluateAll((opts) => opts.map((o) => o.value)), tiers)
      for (const t of tiers) {
        await menu.selectOption(t)
        await tierSummary(page, t)
        assert.equal(
          await page.evaluate(() => JSON.parse(localStorage.getItem('milky-honor.preferences.1')).difficulty),
          t,
        )
      }
      await shot('difficulty-' + mode + '-' + locale)
    }
    await tap(page, '[data-act=rooms]')
    await page.locator('.ml-player input').fill('小綠')
    await page.locator('.ml-arena').nth(1).tap()
    await tap(page, '.ml-actions .ml-gold')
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
    const other = await newContext(844, 390)
    try {
      const guest = await other.newPage()
      guest.setDefaultTimeout(22000)
      watch(guest)
      const red = watchSeat(guest)
      const players = [host, red]
      const invite = new URL(site)
      invite.searchParams.set('room', code)
      await guest.goto(invite.href)
      await ready(guest)
      await guest.locator('.ml-player input').fill('阿紅')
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
        await p.locator('[data-draft-hero]:enabled').first().waitFor()
        const id = stage === 'ban' ? (active === host ? 'tea' : 'fish') : active === host ? 'frog' : 'mouse'
        if (!turn) {
          await tierSummary(p, 'novice')
          await shot('ban', p)
        }
        if (stage === 'pick' && !turns.includes('pick')) await shot('pick', p)
        await tap(p, '[data-draft-hero=' + id + ']:enabled')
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
      await until(() => host.frame.time >= 3, 'gate open')
      next = (g) => {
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
      for (const fact of ['阿紅', '普攻', '防禦塔', '聚寶袋', '%']) assert(text.includes(fact), text)
      assert(!red.frame.roster.some((u) => u.id === host.id && u.recap))
      await shot('recap')
      await resize(390, 844)
      await shot('recap-portrait')
      await resize(844, 390)
      await tap(page, '[data-recap-toggle]')
      await page.locator('[data-recap]').waitFor({ state: 'hidden' })
      next = (g) => {
        g.world.roster[0].deadUntil = g.world.time
      }
      await page.locator('[data-recap-toggle]').waitFor({ state: 'hidden' })
      next = (g) =>
        g.down(
          g.world.units.find((u) => u.kind === 'crystal' && u.team === 1),
          g.world.roster[0],
        )
      await Promise.all(players.map((s) => s.page.locator('[data-rematch]').waitFor({ timeout: 50000 })))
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
