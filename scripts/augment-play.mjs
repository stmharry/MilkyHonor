// Run against dist with node --import tsx scripts/augment-play.mjs.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { createHost } from '../server/http.ts'
import { deal } from '../src/sim/augments.ts'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { itemList } from '../src/sim/items.ts'
import { award } from '../src/sim/units.ts'
import { hostRoom } from './match-hub.mjs'
import { setHomeLanguage } from './menu-actions.mjs'
import { button, holdDuel, mobile, until, watchSeat } from './party-engine.mjs'
import { playTest } from './play-test.mjs'

// The room rolls a random hero. Find a deck for that hero with Goose and
// Evil on successive redraws. Never inject offers, choices or stack values.
let game
function makeHost() {
  return createHost(
    resolve('dist'),
    (options) => {
      const melee = heroes[options.players[0].hero].range < 4
      for (let seed = 1; seed <= 10000; seed++) {
        if (!deal(seed, 1, 0, 0, [], 1, melee).choices.includes('goose')) continue
        if (!deal(seed, 1, 1, 0, ['goose'], 1, melee).choices.includes('evil')) continue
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
      }
      throw Error('No ARAM deck with both required redraws')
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

async function badge(page, container, count) {
  const card = page.locator(container + ' [data-card="evil"]')
  await card
    .locator('.ma-stack[data-stat="ap"]')
    .filter({ hasText: new RegExp('^×' + count + '$') })
    .waitFor()
  for (const attr of ['title', 'aria-label']) {
    assert.match(
      await card.getAttribute(attr),
      new RegExp('\\+' + count * 3 + '\\s*AP\\b'),
      container + ' ' + attr,
    )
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
        const action = JSON.parse(payload.toString()).input?.action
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
      await page.locator(draft + ' [data-augment][data-card="' + choices[0] + '"]').waitFor()
      assert.deepEqual(
        await page.locator(draft + ' [data-augment]').evaluateAll((els) => els.map((el) => el.dataset.card)),
        choices,
      )
      await page.locator(reroll + (remaining ? ':enabled' : ':disabled')).waitFor()
      assert.match(await page.locator(reroll).innerText(), new RegExp('\\b' + remaining + '\\b'))
      await checkLayout(page, draft + ' :is([data-reroll],[data-fold-hand],[data-augment])', true)
      return choices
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
    award(me, 0, 1300)
    await page.locator('.ma-draft:not([hidden]) [data-fold-hand]').waitFor()
    if (await page.locator('.ma-draft[data-folded]').isVisible()) await page.keyboard.press('u')
    const gold = await hand(7, 0, 1)
    await page.keyboard.press('4')
    const last = await hand(7, 1, 0)
    assert.equal(new Set([...gold, ...last]).size, 6)
    assert(last.includes('evil'))
    for (const part of ['span', 'small']) {
      const text = page.locator(draft + ' [data-card="evil"] > ' + part + ' .ui-stat-text[data-stat="ap"]')
      assert.match((await text.allTextContents()).join(' '), /\+3 AP/)
    }
    await page.keyboard.press('4')
    await shot('spent-852')
    await page.keyboard.press(String(last.indexOf('evil') + 1))
    await page.locator('.ma-draft').waitFor({ state: 'hidden' })
    assert.deepEqual(current().augments, ['goose', 'evil'])
    assert.deepEqual(actions, [
      { type: 'reroll', level: 3, roll: 0 },
      { type: 'reroll', level: 7, roll: 0 },
    ])

    // Resolve actual skill damage on the host, beyond the per-cast cooldown.
    let nextHit = 0
    async function hit(count) {
      await until(() => game.world.time >= nextHit, 'skill hit cooldown')
      assert(game.combat.damage(me, rivals[0], 50, { type: 'magic', skill: true }, 0) > 0)
      nextHit = game.world.time + 1.6
      await until(() => current().augmentStacks?.evil === count, 'Evil ×' + count)
    }
    await hit(1)
    await badge(page, hud, 1)
    await hit(2)
    await badge(page, hud, 2)
    await checkLayout(page, hud + ' [data-card="evil"]', false)
    await shot('live-852')
    // Stress only the layout with four long counters while all five locks
    // are present. Never alter a hero or the renderer-owned nodes.
    await resizeForPlay(568, 320)
    await page.locator(hud + ' [data-card="evil"]').waitFor()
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
    await badge(page, board, 2)
    await tap(board)
    const caption = page.locator('#ma-bonuses')
    await caption.filter({ hasText: /Phenomenal Evil ×2 · \+6 AP/ }).waitFor()
    assert((await caption.locator('.ui-stat-text[data-stat=ap]').allTextContents()).includes('+6 AP'))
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
      await badge(tv, row, 2)
      await hit(3)
      await badge(page, board, 3)
      await caption.filter({ hasText: /Phenomenal Evil ×3 · \+9 AP/ }).waitFor()
      assert((await caption.locator('.ui-stat-text[data-stat=ap]').allTextContents()).includes('+9 AP'))
      await badge(tv, row, 3)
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
    await badge(page, hud, 3)
    assert.deepEqual(seat.issues, [])
    console.log('Verified two shared rerolls, three skill hits and live HUD, scoreboard and TV bonuses.')
  },
  [568, 320],
  mobile,
  makeHost,
)
