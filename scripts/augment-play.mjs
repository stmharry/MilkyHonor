import { decodeCommand } from '../src/net/protocol.ts'
// Run against dist with node --import tsx scripts/augment-play.mjs.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { createHost } from '../server/http.ts'
import { tr } from '../src/i18n.ts'
import { augments } from '../src/sim/augments.ts'
import { Game } from '../src/sim/game.ts'
import { itemList } from '../src/sim/items.ts'
import { award } from '../src/sim/units.ts'
import { hostRoom } from './match-hub.mjs'
import { setHomeLanguage } from './menu-actions.mjs'
import { button, holdDuel, mobile, until, watchSeat } from './party-engine.mjs'
import { playTest } from './play-test.mjs'

// At this seed both melee and ranged heroes see the five Haste cards
// across two redraws, two gold hands and the final prismatic hand.
const seed = 83935
const prismatic = ['overclock', 'mysticPunch', 'eureka']

let game
function makeHost() {
  return createHost(
    resolve('dist'),
    (options) => {
      console.log('ARAM deck seed', seed, options.players[0].hero)
      game = new Game({ ...options, seed })
      // Keep idle clients at the same threshold on slow software renderers.
      const step = game.step.bind(game)
      game.step = () => {
        game.world.roster[0].xp = 0
        step()
      }
      holdDuel(game)
      return game
    },
    new Set(itemList.map((item) => item.id)),
  )
}

const draft = '.ma-draft:not([hidden],[data-folded])'
const reroll = draft + ' [data-reroll]'
const hud = '.ma-live'
const board = '.mh-board .mh-self .ma-loadout'

async function checkLayout(page, selector, interactive) {
  const issues = await page.evaluate(
    ({ selector, interactive }) => {
      const buttons = [...document.querySelectorAll(selector)]
      const controls = [
        ...document.querySelectorAll(
          '.mc-btn,.mc-stick,.mh-map,.mh-timers,.mh-wallet,.mh-quick button,.mh-tools button,.mh-score,[data-lock],[data-signals-toggle]',
        ),
      ]
      const label = (el) => el.outerHTML.slice(0, 85)
      const issues = []
      if (interactive && buttons.length !== 5) issues.push(['draft controls', buttons.length])
      for (const [i, el] of buttons.entries()) {
        const r = el.getBoundingClientRect()
        if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
          issues.push(['clipped', label(el)])
        if (interactive) {
          if (Math.min(r.width, r.height) < 44) issues.push(['undersized', label(el)])
          if (!el.disabled && !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
            issues.push(['blocked', label(el)])
        }
        for (const other of [...buttons.slice(i + 1), ...controls]) {
          const b = other.getBoundingClientRect()
          if (
            Math.min(r.right, b.right) - Math.max(r.left, b.left) > 0.5 &&
            Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 0.5
          )
            issues.push(['overlap', label(el), label(other)])
        }
      }
      return issues
    },
    { selector, interactive },
  )
  assert.deepEqual(issues, [])
}

const stacks = [
  { id: 'evil', stat: 'ap', amount: 3, label: 'AP' },
  { id: 'windup', stat: 'haste', amount: 2, label: 'Skill Haste' },
]

async function badges(page, container, counts) {
  for (const { id, stat, amount, label } of stacks) {
    const count = counts[id]
    const card = page.locator(container + ' [data-card="' + id + '"]')
    await card
      .locator('.ma-stack[data-stat="' + stat + '"]')
      .filter({ hasText: new RegExp('^×' + count + '$') })
      .waitFor()
    const bonus = new RegExp('×' + count + ' · \\+' + count * amount + '\\s+' + label + '\\b', 'i')
    for (const attr of ['title', 'aria-label']) {
      assert.match(await card.getAttribute(attr), bonus, container + ' ' + id + ' ' + attr)
    }
  }
}

async function bonuses(caption, counts) {
  for (const { id, stat, amount, label } of stacks) {
    const count = counts[id]
    const gain = '+' + count * amount + ' ' + label
    await caption.filter({ hasText: tr('en', augments[id].name) + ' ×' + count + ' · ' + gain }).waitFor()
    await caption.locator('.ui-stat-text[data-stat="' + stat + '"]').filter({ hasText: gain }).waitFor()
  }
}

await playTest(
  mobile ? 'augment-play-webkit' : 'augment-play',
  async ({ page, site, ready, tap, shot, resizeForPlay, watch, newContext, out }) => {
    page.setDefaultTimeout(40000)
    const seat = watchSeat(page)
    const actions = []
    page.on('websocket', (socket) => {
      socket.on('framesent', ({ payload }) => {
        const action = decodeCommand(payload).input?.action
        if (action?.type === 'reroll') actions.push(action)
      })
    })
    await setHomeLanguage(page, 'en')
    await hostRoom(page, 'aram', 'Tester')
    const code = await page.locator('.ml-code b').innerText()
    await tap(button)
    await page.locator('[data-aram-hero]').waitFor()
    await tap(button)
    await page.locator(reroll).waitFor({ timeout: 60000 })
    await ready()
    const me = game.get(seat.id)
    const current = () => seat.frame.roster.find((u) => u.id === me.id)
    const rivals = game.world.roster.filter((u) => u.team !== me.team)
    for (const u of rivals)
      u.buffs.reveal = {
        until: game.world.time + 600,
        value: 1,
        source: me.id,
      }
    await page.waitForFunction(() => document.querySelectorAll('.mh-locks [data-lock]').length === 5)

    const hand = async (level, roll, remaining) => {
      await until(
        () => {
          const { offer, rerolls } = current()
          return offer?.level === level && (offer.roll ?? 0) === roll && rerolls === remaining
        },
        'Lv.' + level + ' redraw ' + roll,
      )
      const choices = current().offer.choices
      assert.equal(choices.length, 3)
      assert.equal(current().offer.until, 0)
      const opponent = game.view(rivals[0].team).roster.find((u) => u.id === me.id)
      assert.equal(opponent.offer, undefined)
      assert.equal(opponent.rerolls, undefined)
      await page.locator(draft + ' [data-augment][data-card="' + choices[0] + '"]').waitFor()
      const cards = await page.locator(draft + ' [data-augment]').evaluateAll((els) =>
        els.map((el) => [el.dataset.card, el.getAttribute('aria-label')]),
      )
      assert.deepEqual(
        cards,
        choices.map((id) => [id, tr('en', augments[id].name) + ' · ' + tr('en', augments[id].desc)]),
      )
      await page.locator(reroll + (remaining ? ':enabled' : ':disabled')).waitFor()
      assert.match(await page.locator(reroll).innerText(), new RegExp('\\b' + remaining + '\\b'))
      await checkLayout(page, draft + ' :is([data-reroll],[data-fold-hand],[data-augment])', true)
      return choices
    }
    const handStat = async (id, stat, pattern) => {
      const card = page.locator(draft + ' [data-card="' + id + '"]')
      for (const part of ['span', 'small']) {
        const text = card.locator(':scope > ' + part + ' .ui-stat-text[data-stat="' + stat + '"]')
        assert.match((await text.allTextContents()).join(' '), pattern, id + ' ' + part)
      }
    }
    const levelUp = async (level, xp, remaining) => {
      award(me, 0, xp)
      await page.locator('.ma-draft:not([hidden]) [data-fold-hand]').waitFor()
      if (await page.locator('.ma-draft[data-folded]').isVisible()) await page.keyboard.press('u')
      return hand(level, 0, remaining)
    }
    const silver = await hand(3, 0, 2)
    await shot('silver-568')
    await tap(reroll)
    const next = await hand(3, 1, 1)
    assert.equal(new Set([...silver, ...next]).size, 6)
    await tap(draft + ' [data-card="goose"]')
    await page.locator('.ma-draft').waitFor({ state: 'hidden' })
    assert.deepEqual(current().augments, ['goose'])

    await resizeForPlay(393, 852)
    const gold = await levelUp(7, 1300, 1)
    await page.keyboard.press('4')
    const last = await hand(7, 1, 0)
    assert.equal(new Set([...gold, ...last]).size, 6)
    assert(last.includes('evil'))
    await handStat('evil', 'ap', /\+3 AP/)
    await page.keyboard.press('4')
    await shot('spent-852')
    await page.keyboard.press(String(last.indexOf('evil') + 1))
    await page.locator('.ma-draft').waitFor({ state: 'hidden' })
    assert.deepEqual(current().augments, ['goose', 'evil'])

    await resizeForPlay(568, 320)
    const secondGold = await levelUp(11, 2200, 0)
    assert(secondGold.includes('windup'))
    assert([...gold, ...last, ...secondGold].includes('axiomSurge'))
    await handStat('windup', 'haste', /\b2\b/)
    await shot('windup-568')
    await tap(draft + ' [data-card="windup"]')
    await page.locator('.ma-draft').waitFor({ state: 'hidden' })
    assert.deepEqual(current().augments, ['goose', 'evil', 'windup'])

    await resizeForPlay(852, 393)
    const final = await levelUp(15, 2800, 0)
    assert.deepEqual(new Set(final), new Set(prismatic))
    const { haste, flatCdr } = current().stats
    await handStat('overclock', 'haste', /\b40\b/)
    await shot('prismatic-852')
    await page.keyboard.press(String(final.indexOf('overclock') + 1))
    await page.locator('.ma-draft').waitFor({ state: 'hidden' })
    assert.deepEqual(current().augments, ['goose', 'evil', 'windup', 'overclock'])
    assert.equal(current().stats.haste, haste + 40)
    assert.equal(current().stats.flatCdr, flatCdr + 1)
    assert.deepEqual(actions, [
      { type: 'reroll', level: 3, roll: 0 },
      { type: 'reroll', level: 7, roll: 0 },
    ])

    // Resolve real damage on the host. The final cast hits two heroes at
    // once. Evil counts the cast once while Windup counts both hits.
    async function cast(heroesHit, { evil, windup }) {
      const castWindow = {}
      for (const target of rivals.slice(0, heroesHit)) {
        assert(game.combat.damage(me, target, 50, { type: 'magic', skill: true }, 0, castWindow) > 0)
      }
      await until(
        () => current().augmentStacks?.evil === evil && current().augmentStacks?.windup === windup,
        'Evil ×' + evil + ' and Windup ×' + windup,
      )
      assert.equal(current().stats.haste, haste + 40 + windup * 2)
    }
    const first = { evil: 1, windup: 1 }
    const second = { evil: 2, windup: 2 }
    const third = { evil: 3, windup: 4 }
    await cast(1, first)
    await badges(page, hud, first)
    await cast(1, second)
    await badges(page, hud, second)
    await checkLayout(page, hud + ' [data-card]', false)
    await shot('live-852')
    // Stress only the layout with four long counters while all five locks
    // are present. Never alter a hero or the renderer-owned nodes.
    await resizeForPlay(568, 320)
    await badges(page, hud, second)
    await checkLayout(page, hud + ' [data-card]', false)
    await page.locator(hud).evaluate((node) => {
      const test = node.cloneNode(false)
      test.dataset.geometry = ''
      for (const count of [9, 24, 123, 425]) {
        const card = node.firstElementChild.cloneNode(true)
        card.querySelector('.ma-stack').textContent = '×' + count
        test.append(card)
      }
      node.after(test)
    })
    await checkLayout(page, '.ma-live[data-geometry] [data-card]', false)
    await page.locator('.ma-live[data-geometry]').evaluate((e) => e.remove())
    await resizeForPlay(852, 393)
    await page.keyboard.press('Tab')
    await badges(page, board, second)
    await tap(board)
    const caption = page.locator('#ma-bonuses')
    await bonuses(caption, second)
    assert.equal(await page.locator(board).getAttribute('aria-expanded'), 'true')

    const tvContext = await newContext(1600, 900, { separateDevice: true })
    try {
      await tvContext.addInitScript(() => {
        localStorage.setItem('milky-honor.preferences.1', JSON.stringify({ lang: 'en', quality: 'battery' }))
      })
      const tv = await tvContext.newPage()
      watch(tv)
      tv.setDefaultTimeout(50000)
      await tv.goto(new URL('?spectate=1&room=' + code + '&voice=0', site).href)
      await ready(tv)
      const row = '.bc-roster [data-bc-hero="' + me.id + '"] .ma-loadout'
      await badges(tv, row, second)
      await cast(2, third)
      await badges(page, board, third)
      await bonuses(caption, third)
      await badges(tv, row, third)
      await shot('scoreboard-852')
      // A second 3D surface can take longer to drain the software rasterizer.
      // Allow time only for the image, after both live updates have passed.
      await tv.screenshot({ path: resolve(out, 'tv-1600.png'), scale: 'css', timeout: 150000 })
      await tap(board)
      await caption.waitFor({ state: 'hidden' })
    } finally {
      await tvContext.close()
    }
    await tap('.mh-dialog [data-close]')
    await badges(page, hud, third)
    assert.deepEqual(seat.issues, [])
    console.log('Verified five haste cards, two rerolls and live Evil and Windup bonuses on HUD, scoreboard and TV.')
  },
  [568, 320],
  mobile,
  makeHost,
)
