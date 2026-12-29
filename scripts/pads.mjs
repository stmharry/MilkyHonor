import { fieldOn } from './fields.mjs'
import { setHomeLanguage } from './menu-actions.mjs'
// Real client and room. Only Gamepad API samples and the server-side
// budget/finish are synthetic. No controller or test bridge ships in the app.
import assert from 'node:assert/strict'
import { openingGate } from '../src/sim/rules.ts'
import { combinedFace, installPads, navigateByPad } from './pad-fixture.mjs'
import { playTest } from './play-test.mjs'
import { games, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'

await playTest(
  'pads',
  async ({ page, ready, shot, tap, resizeForPlay: resize }) => {
    const seat = watchSeat(page)
    const tw = process.env.PAD_LANG || 'tw'
    const wait = (selector) => page.locator(selector).first().waitFor({ timeout: 40000 })
    const text = (selector) => page.locator(selector).first().textContent()
    const value = (selector, name) =>
      page
        .locator(selector)
        .first()
        .getAttribute('data-' + name)
    const active = () => value('.mh-shelf [data-pad-focus]', 'item')
    const press = (b) => page.evaluate((i) => window.stroke(i), b)
    const hold = (keys, axes = [0, 0, 0, 0], index = 0) =>
      page.evaluate(([b, a, i]) => window.setKeys(b, a, i), [keys, axes, index])
    const connect = (ids) => page.evaluate((names) => window.plug(names), ids)
    await setHomeLanguage(page, tw)
    await tap('[data-act=battlefields]')
    await tap('[data-mode=duel]')
    await tap('[data-act=home]')
    await page.evaluate(installPads)
    const move = navigateByPad(page)
    const face = await combinedFace(page)
    const { A, B, X, Y } = face
    const checkBadge = async (scene) => {
      const original = page.viewportSize()
      for (const [w, h] of [
        [393, 852],
        [320, 568],
        [480, 270],
        [568, 320],
        [852, 393],
        [1280, 720],
      ]) {
        await resize(w, h)
        await page.evaluate(async () => {
          await document.fonts.ready
          for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
        })
        const state = await page.locator('.pad-badge').evaluate((node) => {
          const r = node.getBoundingClientRect()
          const box = (rect) => [rect.left, rect.top, rect.width, rect.height].map((n) => Math.round(n))
          const issues = []
          if (
            r.left < -0.2 ||
            r.right > innerWidth + 0.2 ||
            r.top < -0.2 ||
            r.bottom > innerHeight + 0.2 ||
            r.width < 43.8 ||
            r.height < 43.8 ||
            !node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          )
            issues.push({ badge: box(r) })
          for (const other of document.querySelectorAll(
            'button,.ml-code,.ml-status,.ml-room h1,.brand,[data-rtt],[data-fps],.mh-map',
          )) {
            if (
              node === other ||
              other.disabled ||
              !other.offsetWidth ||
              getComputedStyle(other).visibility !== 'visible'
            )
              continue
            const rect = other.getBoundingClientRect()
            const dx = Math.min(rect.right, r.right) - Math.max(rect.left, r.left)
            const dy = Math.min(rect.bottom, r.bottom) - Math.max(rect.top, r.top)
            if (dx > 1 && dy > 1) issues.push([other.className, box(rect)])
          }
          const header = node.closest('.ml-head')
          if (header && header.scrollWidth > header.clientWidth + 1)
            issues.push(['header overflow', header.scrollWidth - header.clientWidth])
          const code = header?.querySelector('.ml-code b')
          if (code) {
            const number = code.getBoundingClientRect()
            const invite = header.querySelector('.ml-invite').getBoundingClientRect()
            if (
              number.right > invite.left + 0.2 ||
              code.scrollWidth > code.clientWidth + 1 ||
              !/^\d{4}$/.test(code.innerText)
            )
              issues.push(['room digits', box(number), box(invite)])
          }
          return { issues, box: box(r) }
        })
        if (state.issues.length || w === 393 || w === 568 || w === 320 || w === 480)
          await shot(scene + '-' + w)
        if (state.issues.length) console.log('Badge conflict', scene, w, JSON.stringify(state))
        problems.push(...state.issues.map((i) => [scene, w, i]))
      }
      await resize(original.width, original.height)
      await page.evaluate(async () => {
        for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r))
      })
    }
    const problems = []
    const both = ['Joy-Con (L/R)']
    await connect(both)
    await wait('#menu .pad-badge[data-layout=switch]')
    assert.match(await text('#toast'), /Joy-Con/)
    const current = () => value('#menu', 'hero')
    const first = await current()
    assert.equal(first, 'frog')
    const center = '#menu .hero-reel [data-step="0"]'
    await move(center)
    assert.equal(await current(), first, 'moving focus must not change the hero')
    const slot = await page.locator(center).elementHandle()
    await slot.evaluate((node) => {
      node.addEventListener('click', () => (window.poseClicked = true), { once: true })
    })
    await press(A)
    assert.ok(await page.evaluate(() => window.poseClicked), 'A activates the center pose')
    assert.equal(await current(), first, 'posing keeps the selected hero')
    for (const [direction, hero] of [
      [14, 'mai'],
      [15, 'frog'],
    ]) {
      await press(direction)
      await wait(`${center}[data-reel-hero="${hero}"][data-pad-focus]:focus`)
      assert.equal(await current(), hero)
      assert.ok(await slot.evaluate((node) => node === document.activeElement), 'keep the same center button')
    }
    await slot.dispose()
    await shot('home')
    await checkBadge('home')
    await tap('.pad-badge')
    await wait('dialog.pad-guide')
    assert.match(await text('.pad-guide'), /ZR \/ A/)
    await shot('guide')
    await press(X)
    await wait('[data-pad-lab]')
    await hold([B, X, 5, 7], [0.83, 0.45, -0.77, -0.68])
    await wait('[data-pad-button="7"].is-pressed')
    assert.deepEqual(await page.locator('.pad-caps .is-pressed').allTextContents(), [
      'B',
      'X',
      'R',
      'ZR',
    ])
    assert.equal(await current(), first)
    assert.ok(
      await page
        .locator('.pad-orbit i')
        .evaluateAll(
          (nodes) =>
            nodes.length === 2 &&
            nodes[0].getBoundingClientRect().x >
              nodes[0].parentElement.getBoundingClientRect().x + nodes[0].offsetWidth * 2 &&
            nodes[1].getBoundingClientRect().x <
              nodes[1].parentElement.getBoundingClientRect().x + nodes[1].offsetWidth,
        ),
    )
    await shot('test-inputs')
    await hold([])
    const checkFace = async (mapping) => {
      for (const [letter, raw] of Object.entries(mapping)) {
        await hold([raw])
        const slot = 'BAYX'.indexOf(letter)
        await wait(`[data-pad-button="${slot}"].is-pressed`)
        assert.deepEqual(await page.locator('.pad-caps .is-pressed').allTextContents(), [letter])
        await hold([])
      }
    }
    const storedFace = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('milky-honor.preferences.1'))?.padFace ?? null)
    const prompt = async (letter) => {
      await wait('[data-pad-prompt]')
      const label = new RegExp('(^|[^a-zA-Z])' + letter + '([^a-zA-Z]|$)')
      assert.match(await text('[data-pad-prompt]'), label)
    }
    const reset = page.locator('[data-pad-reset]')
    assert.equal(await reset.isVisible(), false)
    assert.equal(await page.locator('[data-pad-prompt]').isVisible(), false)
    await checkFace(face)
    await tap('[data-pad-calibrate]')
    await prompt('A')
    await shot('calibrate')
    // Start with the original back key. Holding it, adding another key before
    // release, or pressing the same key again must not answer the B prompt.
    const learned = { A: B, B: X, X: Y, Y: A }
    await hold([learned.A])
    await hold([learned.A])
    await hold([learned.A, learned.B])
    await hold([])
    await prompt('B')
    await press(learned.A)
    await prompt('B')
    await press(learned.B)
    await prompt('X')
    await press(learned.X)
    await prompt('Y')
    assert.equal(await storedFace(), null)
    assert.equal(await reset.isVisible(), false)
    await press(learned.Y)
    await wait('[data-pad-reset]')
    assert.equal(await page.locator('[data-pad-prompt]').isVisible(), false)
    await wait('[data-pad-lab]')
    assert.deepEqual(await storedFace(), Object.values(learned))
    await checkFace(learned)
    await page.reload()
    await ready()
    await page.evaluate(installPads)
    await connect(both)
    await wait('#menu .pad-badge[data-layout=switch]')
    await tap('.pad-badge')
    await wait('[data-pad-reset]')
    await press(learned.X)
    await wait('[data-pad-lab]')
    await checkFace(learned)
    await hold([learned.A, learned.B])
    await hold([])
    await wait('[data-pad-manual]')
    await press(learned.B)
    await page.locator('dialog.pad-guide').waitFor({ state: 'hidden' })
    await wait('#menu [data-pad-focus]')
    await move('#menu .pad-badge')
    await press(learned.A)
    await wait('[data-pad-manual]')
    await tap('[data-pad-check]')
    await wait('[data-pad-lab]')
    await tap('[data-pad-reset]')
    await reset.waitFor({ state: 'hidden' })
    assert.equal(await storedFace(), null)
    await wait('[data-pad-lab]')
    await checkFace(face)
    await hold([A, B])
    await hold([])
    await wait('[data-pad-manual]')
    await press(B)
    console.log('Combined Joy-Con face buttons, calibration, cold reload and reset passed')
    await move('#menu [data-act=settings][data-phase]')
    await press(A)
    await wait('.preferences [data-settings-tab=account][aria-selected=true][data-pad-focus]')
    await press(4)
    await wait('.preferences [data-settings-tab=controls][aria-selected=true][data-pad-focus]')
    await move('#prefs-controls [data-haptics]')
    assert.ok(await page.locator('[data-haptics]').isEnabled())
    if (!(await fieldOn(page.locator('[data-haptics]')))) await press(A)
    assert.ok(await fieldOn(page.locator('[data-haptics]')))
    await press(B)
    await wait('body.pad-nav #menu [data-act=settings][data-pad-focus]')
    await press(9)
    await wait('.battlefields .pad-badge')
    await wait('[data-mode=duel][aria-pressed=true]')
    await move('[data-play-mode=custom]')
    await press(A)
    await wait('[data-play-mode=custom][aria-pressed=true][data-pad-focus]')
    await move('.launch[data-act=create]')
    await press(A)
    await wait('.ml-code b')
    await wait('[name=battlefield][value=duel]')
    await wait('.ml-hero[aria-pressed=true]')
    await wait('.ml-head .pad-badge')
    const hero = () => page.locator('.ml-hero[aria-pressed=true]').first().getAttribute('title')
    const original = await hero()
    await move('.ml-hero:not([aria-pressed=true]):enabled')
    await press(A)
    await page.waitForFunction(
      (value) => document.querySelector('.ml-hero[aria-pressed=true]')?.title !== value,
      original,
    )
    await move('.ml-hero[title="' + original + '"]')
    await press(A)
    await page.waitForFunction(
      (value) => document.querySelector('.ml-hero[aria-pressed=true]')?.title === value,
      original,
    )
    await shot('lobby')
    await checkBadge('lobby')
    await press(9)
    await wait('.mh-quick [data-buy]')
    await ready()
    await wait('.mh-root .pad-badge')
    await wait('.mh-duel')
    const game = games[0].g
    const [me, enemy] = game.world.roster
    const input = game.input.bind(game)
    const actions = []
    game.input = (id, cmd) => {
      if (id === me.id && cmd.action) actions.push(cmd.action)
      input(id, cmd)
    }
    const actual = () => seat.frame?.roster.find((p) => p.id === me.id)
    assert.equal(me.hero, first)
    // Isolate the two-component offer window from passive income while
    // software renderers are taking screenshots.
    const advance = game.step.bind(game)
    let balance = 475
    game.step = () => {
      advance()
      if (balance !== null) me.gold = balance
    }
    tick.next = (g) => {
      g.setBot(enemy.id, false)
    }
    await until(() => seat.frame?.time > openingGate(game.world.mode), 'opening gate', 30)
    for (const [selector, key] of Object.entries({
      '.mh-wallet': '+',
      '.mh-score': 'R3',
      '.mh-quick button': '−',
      '.mh-quick button:nth-child(2)': 'L3',
      '.mc-attack': 'ZR / A',
      '.mc-q': 'R',
      '.mc-e': 'L',
      '.mc-r': 'ZL',
      '.mc-last': 'Y',
      '.mc-push': 'X',
      '.mc-spell': '↑',
    })) {
      assert.equal(await text(selector + ' kbd'), key, selector)
    }
    await checkBadge('hud')
    for (const [key, type] of [
      [A, 'attack'],
      [7, 'attack'],
      [Y, 'last'],
      [X, 'push'],
    ]) {
      const n = actions.length
      await press(key)
      await until(() => actions.length > n, 'combat button ' + key)
      assert.equal(actions[n].type, type)
    }
    const beforeAim = actions.length
    await hold([5], [1, 0, 0, -1])
    await wait('.mc-stick.mc-drag')
    assert.ok(
      await page
        .locator('.mc-stick')
        .evaluate(
          (s) =>
            s.querySelector('i').getBoundingClientRect().left >
            s.getBoundingClientRect().left + s.offsetWidth * 0.52,
        ),
    )
    await wait('.mc-cancel:not([hidden])')
    assert.match(await text('.mc-cancel'), /B/)
    // Release the movement stick before the screenshot. With a slow GPU
    // the readback used to run our player all the way into an enemy tower.
    await hold([5], [0, 0, 0, -1])
    await shot('aim')
    await hold([B, 5])
    await hold([])
    assert.equal(await page.locator('.mc-cancel').isVisible(), false)
    assert.equal(actions.length, beforeAim, 'B cancels without firing')
    await hold([5], [0, 0, 1, 0])
    await hold([], [0, 0, 1, 0])
    await hold([])
    await until(
      () => actions.some((a) => a.type === 'skill' && a.slot === 0 && a.aim),
      'right-stick skill',
    )
    assert.deepEqual(actions.slice(beforeAim).map((a) => a.type), ['skill'], 'only the second aim fired')
    await press(11)
    await wait('.mh-board')
    await press(11)
    await page.locator('.mh-shade').waitFor({ state: 'hidden' })
    const offers = () =>
      page.locator('.mh-quick [data-buy]:visible').evaluateAll((bs) => bs.map((b) => b.dataset.buy))
    const buy = async (i) => {
      const id = (await offers())[i]
      assert.ok(id, 'available offer ' + i)
      const n = actions.length
      await press(i === 0 ? 8 : 10)
      await until(
        () => actions.length > n && actions[n]?.type === 'buy' && actions[n]?.item === id,
        'instant offer ' + id,
      )
      await until(() => actual()?.items.includes(id), 'purchase receipt ' + id)
    }
    await buy(1)
    balance = 650
    await until(() => actual()?.gold >= 650, 'coins for the second offer')
    await page.waitForFunction(() => document.querySelector('.mh-wallet b')?.textContent === '650')
    await buy(0)
    balance = null
    tick.next = () => {
      Object.assign(me, me.spawn)
      me.gold = 32000
    }
    await until(() => actual()?.gold > 31000, 'test budget')
    await press(9)
    await wait('.mh-market')
    await wait('.mh-shelf [data-pad-focus]')
    console.log('Both quick-buy slots and scoreboard passed')
    const menuAt = actions.length
    await press(5)
    await press(5)
    await wait('[data-group=physical][aria-pressed=true]')
    const before = await active()
    await press(15)
    assert.notEqual(await active(), before)
    await press(14)
    assert.equal(await active(), before)
    await press(X)
    await wait('.mh-shelf [data-queued][data-pad-focus]')
    assert.equal(await page.locator('.mh-wallet .pad-key').isVisible(), false)
    assert.equal(await text('.mh-order kbd'), 'X')
    assert.equal(await text('.mh-trade kbd'), 'A')
    await shot('order')
    await press(X)
    await page.locator('.mh-shelf [data-queued]').waitFor({ state: 'detached' })
    await press(X)
    await wait('.mh-shelf [data-queued][data-pad-focus]')
    await resize(852, 393)
    for (let i = 0; i < 5; i++) await press(13)
    await page.waitForFunction(() => document.querySelector('.mh-shelf').scrollTop > 0)
    const visible = () =>
      page.locator('.mh-shelf').evaluate((el) => {
        const a = el.querySelector('[data-pad-focus]').getBoundingClientRect(),
          b = el.getBoundingClientRect()
        return a.top >= b.top - 1 && a.bottom <= b.bottom + 1
      })
    assert.ok(await visible(), 'focused cell scrolled into view')
    const item = await active()
    await hold([A])
    await wait('.mh-shelf [data-owned][data-pad-focus]')
    await hold([])
    await until(() => actual().items.includes(item), 'bought from the shelf')
    assert.equal(
      actions.filter((a) => a.type === 'buy' && a.item === item).length,
      1,
      'one trade per rising edge',
    )
    assert.ok(await visible())
    await shot('shelf')
    await press(Y)
    await wait('[data-slot="0"][data-pad-focus]')
    await press(15)
    await wait('[data-slot="1"][data-pad-focus]')
    const old = me.items.length
    await press(A)
    await until(() => actual().items.length === old - 1, 'sold a slot')
    await press(4)
    await press(4)
    await wait('[data-group=plan][aria-pressed=true]')
    // Fill all six slots on the test host so this scenario is independent
    // of future changes to the recommended build and auto-combines.
    tick.next = () => {
      me.items = ['vampblade', 'drinker', 'siphon', 'fang', 'cauldron', 'leechplate']
    }
    await wait('footer [data-slot="5"]')
    await press(Y)
    await wait('[data-slot="0"][data-pad-focus]')
    await press(12)
    await wait('[data-swap][data-pad-focus]')
    assert.equal(await text('[data-swap][data-pad-focus] .pad-key'), 'A')
    assert.equal(await page.locator('.mh-trade .pad-key').count(), 0)
    const shortcut = await value('[data-swap][data-pad-focus]', 'swap')
    await press(15)
    assert.notEqual(await value('[data-swap][data-pad-focus]', 'swap'), shortcut)
    await press(14)
    assert.equal(await value('[data-swap][data-pad-focus]', 'swap'), shortcut)
    await shot('swap')
    await press(7)
    await until(() => actual()?.items[0] === shortcut, 'atomic swap with ZR')
    await press(B)
    await page.locator('.mh-dialog').waitFor({ state: 'hidden' })
    await hold([])
    assert.deepEqual(
      actions.slice(menuAt).filter((a) => !['buy', 'sell', 'swap'].includes(a.type)),
      [],
      'no leaked combat',
    )
    await press(9)
    await wait('.mh-market')
    await hold([9, 7])
    await hold([7])
    await hold([])
    assert.ok(!actions.slice(menuAt).some((a) => a.type === 'attack'), 'closing shop swallowed held ZR')
    await connect(['057e-2006', '057e-2007'])
    await wait('.pad-badge[data-layout=pair]')
    await hold([], [0, 0, 0, 0, 0, 0, 0, 0, 0, -1], 0)
    await hold([14], [0, 0, 0, 0, 0, 0, 0, 0, 0, 1], 1)
    await wait('.mc-stick.mc-drag')
    // Release the stick before taking a slow software-rendered capture.
    await hold([], [0, 0, 0, 0, 0, 0, 0, 0, 0, -1], 0)
    await shot('pair')
    await connect(['057e-2006'])
    await wait('.pad-badge[data-layout=left]')
    await wait('.mc-controls.mc-pad')
    assert.equal(await text('.mc-q kbd'), '↓')
    await shot('sideways')
    await connect(['Joy-Con (R)'])
    await wait('.pad-badge[data-layout=right]')
    assert.equal(await text('.mc-attack kbd'), 'A')
    await connect(['DualSense Wireless Controller'])
    await wait('.pad-badge[data-layout=sony]')
    assert.equal(await text('.mc-q kbd'), 'R1')
    // Hot-swap while actions are blocked. The deck and the device badge
    // must agree throughout the respawn countdown.
    tick.next = (g) => {
      g.down(
        g.world.units.find((u) => u.kind === 'tower' && u.team === 1),
        me,
      )
      if (me.hp > 0) g.down(me, enemy)
      me.deadUntil = g.world.time + 90
    }
    await page.waitForFunction(() => window.pulses.some((p) => p.duration === 95))
    await until(() => actual().hp <= 0, 'respawn countdown')
    await connect(['Xbox Wireless Controller'])
    await wait('.pad-badge[data-layout=generic]')
    assert.equal(await text('.mc-q kbd'), 'RB')
    await connect([])
    await page.locator('.pad-badge').waitFor({ state: 'detached' })
    assert.match(await text('#toast'), /disconnected|中斷|断开/)
    assert.equal(await page.locator('.mh-root .pad-key').count(), 0)
    await connect(both)
    await wait('.pad-badge[data-layout=switch]')
    await hold([])
    assert.equal(await text('.mc-q kbd'), 'R')
    tick.next = (g) =>
      g.down(
        g.world.units.find((u) => u.kind === 'crystal' && u.team === 1),
        me,
      )
    await wait('[data-outcome=win] [data-continue]')
    await press(A)
    await wait('[data-rematch]')
    assert.ok(await page.evaluate(() => window.pulses.some((p) => p.duration === 165)))
    await press(A)
    await wait('.ml-code b')
    await press(B)
    await wait('.ml-join input')
    await press(B)
    await wait('[data-act=battlefields]')
    await press(9)
    await wait('#menu .launch[data-act=play]')
    await press(9)
    await wait('.mc-controls')
    await ready()
    assert.deepEqual(problems, [])
    console.log(
      'Gamepad API fixtures exercised combined, split, both single halves, Sony and generic controllers. Room input, trades, haptics, results, rematch and solo start passed.',
    )
  },
  mobile ? [852, 393] : [1280, 720],
  mobile,
  makeHost,
)
