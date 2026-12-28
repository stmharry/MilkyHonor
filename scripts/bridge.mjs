import { hostRoom } from './match-hub.mjs'
import { setHomeLanguage } from './menu-actions.mjs'
// A real room and the release clients. The loopback fixture can pin XP
// during slow captures, lend gold and advance levels. Hand rules stay live.
import assert from 'node:assert/strict'
import { playTest } from './play-test.mjs'
import { button, games, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'
import { combinedFace, installPads } from './pad-fixture.mjs'
import { recommended } from '../src/sim/items.ts'
import { refresh } from '../src/sim/units.ts'

const l = process.env.BRIDGE_LANG || 'en'
const widths = [
  [844, 390],
  [480, 320],
  [480, 270],
  [568, 320],
  [667, 375],
  [320, 568],
  [393, 852],
  [852, 393],
  [852, 393, 59, 21],
  [1024, 768],
  [1280, 800],
  [1440, 900],
]
const cards = '.ma-draft:not([hidden]) [data-augment]'
const folded = '.ma-draft[data-folded]:not([hidden]) [data-fold-hand]'
const liveDraw = '.ma-draft[data-folded]:not([hidden],[data-dead]) [data-fold-hand]'
const liveHand = '.ma-draft:not([hidden],[data-folded],[data-dead]) [data-augment]'
const down = '.ma-draft[data-dead]:not([hidden],[data-folded]) [data-augment]'
const selector = '[data-open=shop]'
// Observe the production overlay at its canvas boundary. Nothing in the
// renderer or WebSocket protocol exposes a test mode.
function trackPlate(name) {
  const ctx = document.querySelector('#field-ink').getContext('2d')
  const { fillText, fillRect } = ctx
  let hp, mp, own
  ctx.fillRect = function (x, y, ...rest) {
    if (this.fillStyle === '#73ff9a') hp = y
    if (this.fillStyle === '#47b4ff') mp = y
    fillRect.call(this, x, y, ...rest)
  }
  ctx.fillText = function (text, x, y, ...rest) {
    if (text === name) {
      window.plate = { name: y, hp, mp, count: 0 }
      own = true
    } else {
      if (own && text.startsWith('×')) {
        window.plate.count = Number(text.slice(1))
        window.plate.counter = y
      }
      own = false
    }
    fillText.call(this, text, x, y, ...rest)
  }
  window.untrack = () => Object.assign(ctx, { fillText, fillRect })
}
const sizeOf = async (page) =>
  page.evaluate(() => {
    const select = (s) =>
      [...document.querySelectorAll(s)].map((node) => node.getBoundingClientRect()).filter((r) => r.width > 0)
    const [header] = select('[data-fold-hand]')
    const areas = [header, ...select('.ma-options')]
    const buttons = select('[data-augment]')
    const controls = select(
      '.mc-btn, .mc-stick, .mh-quick button, .mh-score, .mh-wallet, .mh-tools button, .mh-map',
    )
    const recap = select('.mh-respawn, [data-recap-toggle]')
    const [timer, toggle] = recap
    const gap = toggle ? toggle.top - timer.bottom : null
    const targeting = select('[data-lock], [data-signals-toggle]')
    const blocked = [
      ...document.querySelectorAll(
        '[data-signals-toggle], [data-lock], [data-fold-hand], [data-augment], [data-recap-toggle], .mh-wallet, .mh-quick button',
      ),
    ]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width && !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      })
      .map((el) => el.getAttribute('aria-label') || el.innerText)
    const hit = (a, b) =>
      Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
      Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
    return {
      w: innerWidth,
      h: innerHeight,
      blocked,
      gap,
      stacked: !toggle || (Math.abs(timer.left + timer.width / 2 - toggle.left - toggle.width / 2) < 1
        && gap >= 3 && gap <= 8 && toggle.height >= 44 && toggle.width >= 44),
      cards: buttons.length,
      smallest: Math.min(...[header, ...buttons].map((r) => Math.min(r.width, r.height))),
      within: [...areas, ...recap].every(
        (r) => r.x >= -1 && r.y >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
      ),
      overlap: Math.round(
        [...areas, ...recap].reduce(
          (sum, a, i, all) =>
            sum + [...controls, ...targeting, ...all.slice(i + 1)].reduce((n, b) => n + hit(a, b), 0),
          0,
        ) + targeting.reduce((n, b) => n + controls.reduce((sum, c) => sum + hit(c, b), 0), 0),
      ),
    }
  })
await playTest(
  'bridge',
  async ({ page, site, ready, resizeForPlay: resize, shot, tap, watch, newContext }) => {
    page.setDefaultTimeout(40000)
    const seat = watchSeat(page)
    await setHomeLanguage(page, l)
    await hostRoom(page, 'aram', '帽子隊長')
    const code = await page.locator('.ml-code b').innerText()
    await tap(button)
    await page.locator('[data-aram-hero]').waitFor()
    tick.next = (g) => {
      const original = g.step
      const me = g.world.roster[0]
      for (const u of g.world.roster) if (u.bot) g.setBot(u.id, false)
      g.step = () => {
        // A software GPU may take longer than the original three-minute
        // fixture to rotate through every recap. Only the explicit revive
        // below should release this controlled death.
        if (me.hp <= 0 && me.deadUntil > g.world.time) {
          me.deadUntil = Math.max(me.deadUntil, g.world.time + 6)
        }
        for (const u of g.world.roster) {
          // The next test stage advances levels explicitly. A slow phone may
          // otherwise hit Lv.7 while still rotating its Lv.3 hand.
          u.xp = 0
        }
        for (const u of g.world.units) if (u.kind === 'crystal' || u.kind === 'tower') u.hp = u.stats.hp
        original()
      }
      me.gold = 11000
    }
    await tap(button)
    await page.locator(liveHand).first().waitFor({ timeout: 55000 })
    await ready()
    const g = games[0].g
    const me = g.world.roster.find((t) => t.id === seat.id)
    const current = () => seat.frame?.roster.find((t) => t.id === seat.id)
    const capCount = () => current()?.hats
    assert.equal(me.level, 3)
    const inspect = async (n, kind) => {
      const info = await sizeOf(page)
      console.log(kind, info)
      assert(
        info.within && info.stacked && info.cards === n && info.smallest >= 44 && info.overlap === 0 && !info.blocked.length,
        JSON.stringify(info),
      )
    }
    const level = async (stage, { queued = false, open = false } = {}) => {
      tick.next = () => {
        me.level = stage
        refresh(me)
      }
      await until(() => current()?.level === stage, 'reached level ' + stage)
      await page.locator('.ma-draft[data-count="' + (queued ? '2' : '1') + '"]').waitFor()
      await page.locator(open ? liveHand : liveDraw).first().waitFor()
      if (queued) assert.equal(await page.locator('.ma-quantity').innerText(), '×2')
      await inspect(open ? 3 : 0, 'Level ' + stage)
    }
    const die = async () => {
      tick.next = () => {
        // The random hero's full build can save a lethal hit. Put both
        // lifelines on cooldown so this fixture always exercises a death.
        me.state.shellAt = me.state.preserveAt = g.world.time + 1
        g.combat.damage(rivals[0], me, 300, { type: 'true', basic: true })
        g.combat.damage(rivals[0], me, 99999, { type: 'true' })
        me.deadUntil = g.world.time + 180
      }
      await page.locator(down).first().waitFor()
      await page.locator('[data-recap-toggle]').waitFor()
      await page.waitForFunction(() => {
        const filter = getComputedStyle(document.querySelector('#scene')).filter
        return Number(filter.match(/grayscale\(([\d.]+)/)?.[1]) >= 0.85 &&
          Number(filter.match(/brightness\(([\d.]+)/)?.[1]) < 1
      })
      const sharp = await page.evaluate(() => [...document.querySelectorAll(
        '#field-ink, #match, .mh-root, .mh-map, .mh-wallet, .ma-stage, .ma-draft, .mh-recap'
      )].every((el) => getComputedStyle(el).filter === 'none'))
      assert(sharp, 'Desaturation must stop at the 3D canvas')
    }
    const revive = async ({ open }) => {
      tick.next = () => {
        me.deadUntil = g.world.time
      }
      await page.locator(open ? liveHand : liveDraw).first().waitFor()
      assert(current().hp > 0)
      assert.equal(await page.locator('#scene').evaluate((el) => getComputedStyle(el).filter), 'none')
      await inspect(open ? 3 : 0, 'Respawn')
    }
    const leaveSpawn = async () => {
      tick.next = () => {
        me.x += me.team === 0 ? 12 : -12
      }
      await page.locator('#mh-shop-window[data-window=locked]').waitFor()
    }
    const draft = async (stage, slot, play) => {
      await until(() => current()?.offer?.level === stage, 'draft level ' + stage, 30)
      const hand = me.offer
      assert.equal(hand.until, 0)
      assert.deepEqual(
        await page.locator(cards).evaluateAll((bs) => bs.map((b) => b.dataset.card)),
        hand.choices,
      )
      await play()
      await until(() => current()?.augments.at(-1) === hand.choices[slot], 'accepted card ' + stage)
      if (!current()?.offer) await page.locator('.ma-draft').waitFor({ state: 'hidden' })
    }
    // The opening hand normally arrives under fog. Reveal everyone on the
    // loopback host so neither lock row can hide underneath the cards.
    const rivals = g.world.roster.filter((u) => u.team !== me.team)
    tick.next = () => {
      for (const u of rivals) u.buffs.reveal = { until: g.world.time + 600, value: 1, source: me.id }
    }
    await page.waitForFunction(() => document.querySelectorAll('.mh-locks [data-lock]').length === 5)
    // Lv.3 is dealt behind the opening gate. Fold it before testing that
    // ordinary combat inputs leave an unchosen hand alone.
    await inspect(3, 'Opening hand')
    await tap('[data-fold-hand]')
    await page.locator(liveDraw).waitFor()
    for (const key of ['1', '2', '3']) await page.keyboard.press(key)
    await page.locator(liveDraw).waitFor()
    assert.equal(me.augments.length, 0)
    await page.keyboard.press('u')
    await page.locator(cards).first().waitFor()
    await page.keyboard.press('u')
    await page.locator(liveDraw).waitFor()
    if (!mobile) {
      // Keep contact one on the floating joystick. The second contact must
      // open and fold the cards on pointer-down without firing an attack.
      const cdp = await page.context().newCDPSession(page)
      const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
      const thumb = { x: 84, y: 310, id: 1 }
      await touch('touchStart', [thumb])
      await page.locator('.mc-stick.mc-drag').waitFor()
      for (const open of [true, false]) {
        const r = await page.locator('[data-fold-hand]').boundingBox()
        const tap = { x: r.x + r.width / 2, y: r.y + r.height / 2, id: 2 }
        await touch('touchStart', [thumb, tap])
        await page
          .locator(open ? cards : liveDraw)
          .first()
          .waitFor()
        assert.equal(await page.locator('.mc-stick.mc-drag').count(), 1)
        await touch('touchEnd', [tap])
      }
      await touch('touchEnd', [])
      await cdp.detach()
      await page.locator('.mc-stick.mc-drag').waitFor({ state: 'hidden' })
      await page.locator(liveDraw).waitFor()
      assert.equal(me.augments.length, 0)
      console.log('Draw opened and folded under two simultaneous native touches')
    }
    const rotate = async ([w, h, side = 0, foot = 0]) => {
      await page.evaluate(
        ([side, foot]) => {
          for (const [edge, pixels] of Object.entries({ left: side, right: side, bottom: foot }))
            document.documentElement.style.setProperty('--safe-' + edge, pixels + 'px')
        },
        [side, foot],
      )
      await resize(w, h)
      return (w < h ? 'rotated-' + h : w) + (h === 270 ? '-short' : side ? '-inset' : '')
    }
    for (const [w, h, side = 0, foot = 0] of widths) {
      const label = await rotate([w, h, side, foot])
      await shot('draw-' + label)
      await inspect(0, 'Badge')
      await tap(liveDraw)
      await page.locator(cards).first().waitFor()
      await shot('offer-' + label)
      await inspect(3, 'Draft layout')
      if (w === 320 || w === 393) {
        const before = [...me.offer.choices]
        await tap('[data-signals-toggle]')
        await page.locator('.mh-pings').waitFor()
        await page.locator('.ma-draft').waitFor({ state: 'hidden' })
        await tap('[data-emotes]')
        await page.locator('.mh-emote-wheel').waitFor()
        await shot('offer-emotes-' + w)
        await tap('[data-signals-toggle]')
        await page.locator(cards).first().waitFor()
        assert.deepEqual(me.offer.choices, before)
        assert.equal(me.augments.length, 0)
      }
      await tap('[data-fold-hand]')
      await page.locator(liveDraw).waitFor()
    }
    await until(() => seat.frame.time > 17, 'outlive the former timeout', 30)
    assert.equal(current().offer.level, 3)
    assert.equal(current().augments.length, 0)
    const first = [...me.offer.choices]
    await die()
    for (const size of widths) {
      const label = await rotate(size)
      await shot('down-' + label)
      await inspect(3, 'Death')
    }
    await resize(568, 320)
    // WebKit can target the compatibility click at the recap that slid
    // under this finger when pointerdown folded the hand.
    await page.evaluate(() => {
      const fold = document.querySelector('[data-fold-hand]')
      fold.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', button: 0 }))
      document
        .querySelector('[data-recap-toggle]')
        .dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    })
    assert.equal(await page.locator('[data-recap-toggle]').getAttribute('aria-expanded'), 'false')
    await tap(folded)
    await page.locator(down).first().waitFor()
    await tap('[data-fold-hand]')
    await page.locator(folded).waitFor()
    await inspect(0, 'Down, folded')
    await tap(selector)
    await page.locator('.mh-market').waitFor()
    await page.locator('.ma-draft').waitFor({ state: 'hidden' })
    await shot('down-shop')
    await tap('.mh-dialog [data-close]')
    await page.locator(folded).waitFor()
    await tap(folded)
    await tap('[data-recap-toggle]')
    await page.locator('[data-recap] .mh-damage').first().waitFor()
    await page.locator('.ma-draft').waitFor({ state: 'hidden' })
    await shot('recap-568')
    await tap('[data-recap-toggle]')
    await page.locator(folded).waitFor()
    await tap(folded)
    await page.locator(down).first().waitFor()
    await tap('[data-fold-hand]')
    await page.locator(folded).waitFor()
    await revive({ open: false })
    const firstRespawn = seat.frame.time
    assert.deepEqual(me.offer.choices, first)
    tick.next = () => {
      for (const u of rivals) delete u.buffs.reveal
    }
    await resize(852, 393)
    await tap(liveDraw)
    await draft(3, 1, () => tap(cards, 1))
    await tap(selector)
    await tap('[data-item=cappa]')
    await page.locator('.mh-trade[data-buy=cappa]:enabled').waitFor()
    await shot('shop-cappa')
    await tap('.mh-trade')
    await until(() => capCount() === 1, 'first hat')
    assert.equal(me.items.length, 0)
    await page.locator('[data-caps]').filter({ hasText: '×1' }).waitFor()
    await tap('.mh-dialog [data-close]')
    const gear = recommended(me.hero, 'aram')
    tick.next = () => {
      me.items = [...gear]
      refresh(me)
    }
    await page.locator('.mh-quick [data-buy=cappa]').waitFor()
    await shot('cappa-quick')
    await tap('.mh-quick [data-buy=cappa]')
    await until(() => capCount() === 2, 'six slots and a second hat')
    assert.deepEqual(me.items, gear)
    // Exercise the normal in-lane badge outside both the fountain and
    // the recent-respawn window, even on a fast browser.
    await leaveSpawn()
    await until(() => seat.frame.time >= firstRespawn + 7, 'past the recent-respawn window')
    await level(7)
    const gold = [...me.offer.choices]
    await level(11, { queued: true })
    assert.deepEqual(me.offer.choices, gold)
    await shot('two-draws')
    await die()
    await draft(7, 2, () => page.keyboard.press('3'))
    // Selecting the first hand while already down immediately promotes
    // the next one, even though no new death transition occurred.
    await page.locator('.ma-draft[data-count="1"][data-dead]:not([data-folded]) [data-augment]')
      .first().waitFor()
    assert(current().hp <= 0)
    assert.equal(current().offer.level, 11)
    const remaining = [...me.offer.choices]
    await revive({ open: true })
    assert.deepEqual(me.offer.choices, remaining)
    await shot('respawn-hand')
    await tap('[data-fold-hand]')
    await page.locator(liveDraw).waitFor()
    await page.evaluate(installPads)
    await page.evaluate(() => window.plug(['Nintendo Switch Pro Controller']))
    await draft(11, 1, async () => {
      await page.locator('.pad-badge[data-layout=switch]').waitFor()
      await page.evaluate(() => window.stroke(1))
      await page.evaluate(() => window.stroke(0))
      await page.evaluate(() => window.stroke(15))
      await page.locator(liveDraw).waitFor()
      assert.equal(current().offer.level, 11)
      await page.evaluate(() => window.stroke(14))
      await page.locator('[data-augment="0"][data-pointed]').waitFor()
      await page.evaluate(() => window.setKeys([], [-0.6, 0, 0, 0]))
      await page.locator('.mc-stick.mc-drag').waitFor()
      await page.evaluate(() => window.setKeys([]))
      await page.locator('[data-augment="0"][data-pointed]').waitFor()
      await page.evaluate(() => window.stroke(15))
      await page.locator('[data-augment="1"][data-pointed]').waitFor()
      await page.evaluate(() => window.stroke(0))
      await page.locator('.ma-draft[data-folded]').waitFor()
      await page.evaluate(() => window.plug(['Joy-Con (R)']))
      await page.locator('.pad-badge[data-layout=right]').waitFor()
      await page.evaluate(async () => {
        await window.setKeys([])
        await window.setKeys([7], [-1, 0, 0, 0])
        await window.setKeys([])
      })
      await page.locator('[data-augment="1"][data-pointed]').waitFor()
      const { A, B } = await combinedFace(page)
      await page.evaluate(() => window.plug(['Joy-Con (L/R)']))
      await page.locator('.pad-badge[data-layout=switch]').waitFor()
      await page.evaluate((key) => window.stroke(key), B)
      await page.locator(liveDraw).waitFor()
      await die()
      await page.evaluate((key) => window.stroke(key), B)
      await page.locator(folded).waitFor()
      await page.evaluate(() => window.stroke(14))
      await page.locator(down).first().waitFor()
      await page.evaluate(() => window.stroke(14))
      await page.locator('[data-augment="0"][data-pointed]').waitFor()
      await page.evaluate(() => window.stroke(15))
      await page.locator('[data-augment="1"][data-pointed]').waitFor()
      await shot('gold-pad')
      for (const [w, h] of [
        [568, 320],
        [320, 568],
        [852, 393],
      ]) {
        await resize(w, h)
        const info = await sizeOf(page)
        console.log('Controller hand', info)
        assert(info.within && info.overlap === 0 && info.smallest >= 44)
      }
      const at = me.lastAttackAt
      await page.evaluate((key) => window.stroke(key), A)
      await until(() => !me.offer, 'pad select')
      assert.equal(me.lastAttackAt, at)
    })
    await page.evaluate(() => window.plug([]))
    tick.next = () => {
      me.deadUntil = g.world.time
    }
    await until(() => current().hp > 0, 'revive after choosing')
    // There was no hand during this respawn. A new one still opens here.
    await level(15, { open: true })
    await draft(15, 0, async () => {
      await shot('prismatic')
      for (const [w, h] of [
        [568, 320],
        [320, 568],
        [852, 393],
      ]) {
        await resize(w, h)
        const info = await sizeOf(page)
        console.log('Prismatic hand', info)
        assert(info.within && info.overlap === 0 && info.smallest >= 44)
      }
      await page.locator(cards).first().click()
    })
    assert.equal(me.augments.length, 4)
    tick.next = () => {
      for (const [i, t] of g.world.roster.entries()) {
        delete t.offer
        t.level = 15
        t.hats = t === me ? 0 : i + 1
        if (t !== me)
          t.augments = ['goose', i % 2 ? 'micro' : 'colossus', 'chain', i % 2 ? 'comet' : 'hatter']
        refresh(t, true)
      }
    }
    await until(() => capCount() === 0, 'hatless baseline')
    await page.evaluate(trackPlate, me.name)
    let baseline
    for (const n of [0, 10, 25, 50]) {
      tick.next = () => {
        me.hats = n
        refresh(me, true)
      }
      await until(() => capCount() === n, 'hat tower ' + n)
      await page.waitForFunction((n) => window.plate?.count === n, n)
      const plate = await page.evaluate(() => window.plate)
      console.log('Head anchor', plate)
      baseline ??= plate
      for (const part of ['name', 'hp', 'mp'])
        assert(Math.abs(plate[part] - baseline[part]) <= 2, part + ' moved at ' + n)
      if (n) assert(Math.abs(plate.counter - plate.name) <= 2)
      if (n < 50) await shot('tower-' + n + '-hats')
    }
    await page.evaluate(() => {
      window.untrack()
    })
    await shot('tower-852')
    await resize(1440, 900)
    await shot('tower-1440')
    await page.keyboard.press('Tab')
    await page.locator('.mh-board .ma-loadout').first().waitFor()
    assert.equal(await page.locator('.mh-board .ma-loadout').count(), 10)
    assert.equal(await page.locator('.mh-board .ma-loadout [data-rank]').count(), 40)
    for (const [w, h] of [
      [1440, 900],
      [852, 393],
      [320, 568],
    ]) {
      await resize(w, h)
      await shot('loadouts-' + w)
      const bottom = await page
        .locator('.mh-board')
        .evaluate((board) => board.scrollHeight - board.clientHeight)
      console.log('Scoreboard scroll distance', w, bottom)
      if (w >= 852) assert(bottom <= 1)
    }
    await tap('.mh-dialog [data-close]')
    await resize(852, 393)
    await leaveSpawn()
    assert.equal(await page.locator('.mh-quick [data-buy=cappa]').count(), 0)
    await tap(selector)
    await tap('[data-item=cappa]')
    await page.locator('.mh-trade[data-buy=cappa]:disabled').waitFor()
    tick.next = () => {
      g.down(
        me,
        g.world.roster.find((t) => t.team === 1),
      )
      me.deadUntil = g.world.time + 180
    }
    await page.locator('.mh-trade[data-buy=cappa]:enabled').waitFor()
    await tap('.mh-trade')
    await until(() => capCount() === 51, 'buy when down')
    await tap('.mh-dialog [data-close]')
    tick.next = () => {
      me.deadUntil = g.world.time
    }
    await until(() => current().hp > 0 && capCount() === 51, 'respawn')
    const other = await newContext(1600, 900, { separateDevice: true })
    try {
      await other.addInitScript((lang) => {
        localStorage.setItem('milky-honor.preferences.1', JSON.stringify({ lang }))
      }, l)
      const tv = await other.newPage()
      watch(tv)
      tv.setDefaultTimeout(50000)
      await tv.goto(new URL('?spectate=1&room=' + code + '&voice=0', site).href)
      await ready(tv)
      assert.equal(
        await tv.evaluate(() => document.documentElement.lang),
        { tw: 'zh-Hant', cn: 'zh-Hans', en: 'en' }[l],
      )
      await tv.locator('.bc-roster .ma-loadout').filter({ hasText: '×51' }).waitFor()
      assert.equal(await tv.locator('#scene').evaluate((el) => getComputedStyle(el).filter), 'none')
      assert.equal(await tv.locator('.bc-roster .ma-loadout [data-rank]').count(), 40)
      for (const [width, height] of [
        [1600, 900],
        [852, 393],
        [393, 852],
        [320, 568],
        [568, 320],
      ]) {
        await tv.setViewportSize({ width, height })
        await tv.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        )
        await shot('tv-' + width, tv)
        const outside = await tv.locator('.bc-hero').evaluateAll((nodes) =>
          nodes.flatMap((node, i) => {
            const r = node.getBoundingClientRect()
            const rail = node.parentElement.getBoundingClientRect()
            const footer = document.querySelector('.bc-bottom').getBoundingClientRect()
            const header = document.querySelector('.bc-channel').getBoundingClientRect()
            if (
              r.height < 43.99 ||
              r.width < 43.99 ||
              r.top < Math.max(rail.top, header.bottom) - 1 ||
              r.bottom > Math.min(rail.bottom, footer.top) + 1
            )
              return [i, 'clipped row', r.top, r.bottom, rail.bottom, footer.top]
            const bad = [...node.querySelectorAll('.ma-loadout span,.bc-gear i')].filter((slot) => {
              const b = slot.getBoundingClientRect()
              return (
                !b.width ||
                b.bottom > r.bottom + 1 ||
                b.top < r.top - 1 ||
                b.left < r.left - 1 ||
                b.right > r.right + 1
              )
            })
            return bad.length ? [i, bad.length] : []
          }),
        )
        console.log('TV roster overflow', width, outside)
        assert.deepEqual(outside, [])
      }
    } finally {
      await other.close()
    }
    assert.deepEqual(seat.issues, [])
    console.log(
      'All four inputs, client/server hands, capped 3D stack, six-slot trade, departure, death, respawn and TV passed.',
    )
  },
  [852, 393],
  mobile,
  makeHost,
)
