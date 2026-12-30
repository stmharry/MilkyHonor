// Two players plus a spectator on an actual localhost room server. Feed real
// gamepad samples, then end the game on the test-owned simulation's next tick.
import assert from 'node:assert/strict'
import { playTest } from './play-test.mjs'
import { checkLegend, joyCon } from './pad-fixture.mjs'
import { games, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'

await playTest(
  'pad-rooms',
  async ({ page, watch, shot, ready, site, newContext }) => {
    const host = watchSeat(page)
    const p = await joyCon(page)
    const guestCtx = await newContext(852, 393, { separateDevice: true })
    const tvCtx = await newContext(960, 540, { separateDevice: true })
    async function foreground(view) {
      await view.bringToFront()
      await view.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      )
    }
    try {
      await p.click('[data-act=battlefields]')
      await p.click('[data-mode=classic]')
      await p.click('[data-play-mode=custom]')
      await p.wait('[data-play-mode=custom][aria-pressed=true][data-pad-focus]')
      await p.click('.launch[data-act=create]')
      await p.wait('.ml-code b')
      const code = (await page.locator('.ml-code b').innerText()).trim()
      assert.match(code, /^\d{4}$/)
      await p.click('[data-tier=novice]')
      await until(() => host.room?.rules?.difficulty === 'novice', 'difficulty')
      await p.click('[data-party-draft]')
      await until(() => host.room.rules.draft, 'enable party bans')
      await p.click('[data-party-draft]')
      await until(() => !host.room.rules.draft, 'disable party bans')
      const original = host.room.members[0].team
      await p.click('[data-swap]')
      await until(() => host.room.members[0].team !== original, 'host swap')
      await p.click('[data-swap]')
      await until(() => host.room.members[0].team === original, 'return to side')
      await p.click('.ml-blue .ml-seat:enabled')
      await p.wait('.ml-blue .ml-mine')
      await p.click('.ml-spell[aria-pressed=false]')
      await p.move('.ml-hero[aria-pressed=true]')
      await checkLegend(page, '.ml-lobby')
      await shot('lobby')
      const guest = await guestCtx.newPage()
      watch(guest)
      const peer = watchSeat(guest)
      await guest.goto(site)
      await ready(guest)
      const g = await joyCon(guest)
      const heroName = await guest.locator('#menu .hero-copy h2').innerText()
      await g.click('#menu [data-act=rooms]')
      await g.wait('.ml-join input[data-pad-focus]')
      assert.equal(await guest.locator('.ml-entry :is(.ml-player, [data-room-name], [data-room-claim])').count(), 0)
      await g.move('.ml-to-hub')
      await g.click('.ml-join input')
      await g.wait('.ml-join input:focus')
      await guest.keyboard.type(code)
      await g.back()
      await g.wait('.ml-join input[data-pad-focus]:not(:focus)')
      assert.equal(await guest.locator('.ml-join input').inputValue(), code)
      await g.click('.ml-join button')
      await g.wait('.ml-seat.ml-mine')
      assert.equal(await guest.locator('.ml-mine bdi').innerText(), heroName)
      await g.click('.ml-red .ml-seat:enabled')
      await until(() => host.room.members[1]?.team === 1, 'guest red seat')
      await g.press(9)
      await until(() => host.room.members[1]?.ready, 'guest ready')
      await shot('ready', guest)
      const tv = await tvCtx.newPage()
      watch(tv)
      await tv.goto(site + '?spectate=1&voice=0&room=' + code)
      await ready(tv)
      const t = await joyCon(tv)
      await t.wait('[data-cast-room]')
      await t.move('[data-cast-voice]')
      await checkLegend(tv, '.bd-desk')
      await shot('desk', tv)
      console.log('4-digit join, settings, swap, lane, guest readiness and spectator desk passed')
      await foreground(page)
      await p.wait('.ml-foot .ml-gold:enabled')
      await p.press(9)
      await Promise.all(
        [page, guest, tv].map(async (view) => {
          await view.locator(view === tv ? '[data-bc-hud]' : '.mh-root').waitFor({ timeout: 60000 })
          await ready(view)
        }),
      )
      const game = games[0].g
      assert.equal(game.world.roster.filter((u) => u.bot).length, 8)
      assert.equal(games[0].options.difficulty, 'novice')
      await until(() => host.frame?.time >= 3, 'match running', 40)
      const inputs = []
      const input = game.input.bind(game)
      game.input = (id, cmd) => {
        if (id === host.id && cmd.action) inputs.push(cmd.action.type)
        return input(id, cmd)
      }
      await foreground(page)
      await p.press(11)
      await p.wait('.mh-board')
      await p.wait('.mh-dialog [data-pad-focus]')
      assert.equal(await page.locator('.pad-legend').count(), 0)
      await p.hold([0, 0, 0, 1])
      assert.ok(
        await page
          .locator('.mh-board')
          .evaluate((node) => node.scrollTop > 0 || node.scrollHeight <= node.clientHeight),
      )
      await p.move('[data-pad-panel=skills]')
      const positions = await page
        .locator('[data-pad-panel]')
        .evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().x))
      assert.ok(Math.abs(positions[0] - positions[1]) >= 43.8)
      await shot('score')
      await p.press(1)
      await p.wait('.mh-skills')
      await p.click('[data-pad-panel=settings]')
      const audio = 'body.pad-nav .preferences [data-settings-tab=audio][aria-selected=true][data-pad-focus]'
      await p.wait(audio)
      assert.deepEqual(
        await page
          .locator('.preferences [data-settings-tab]')
          .evaluateAll((tabs) => tabs.map((tab) => tab.dataset.settingsTab)),
        ['audio', 'display', 'controls'],
      )
      assert.equal(
        await page.locator('.preferences :is(#prefs-account, [data-local-name], [data-account-name])').count(),
        0,
      )
      await p.press(4)
      await p.wait('.preferences [data-settings-tab=controls][aria-selected=true][data-pad-focus]')
      assert.equal(await page.locator('.preferences [name=difficulty]').count(), 0)
      await p.wait('.preferences footer [role=status]')
      await p.press(5)
      await p.wait(audio)
      await p.click('[data-abandon]')
      await p.wait('[data-leave]')
      await p.move('[data-leave]')
      await shot('confirm')
      await p.back()
      await p.wait('.preferences [data-abandon][data-pad-focus]')
      await page.evaluate(async (back) => {
        await window.setKeys([back, 7])
        for (let frame = 0; frame < 6; frame++) await window.setKeys([7], [1, 0, 0, 0])
        await window.setKeys([])
      }, p.face.B)
      await page.locator('dialog[open]').waitFor({ state: 'detached' })
      assert.deepEqual(inputs, [], 'closing an overlay leaked a combat order')
      await p.press(9)
      await p.wait('.mh-market')
      assert.equal(await page.locator('body.pad-nav,.pad-legend').count(), 0)
      await p.back()
      await page.locator('.mh-shade').waitFor({ state: 'hidden' })
      console.log(
        'Eight bots, scoreboard, skills, settings, leave confirmation, held trigger and shop passed',
      )

      await foreground(tv)
      await t.click('[data-bc-vision="0"]')
      await t.wait('[data-bc-vision="0"][aria-pressed=true]')
      await t.press(5)
      await t.wait('[data-bc-vision="1"][aria-pressed=true]')
      await t.click('[data-bc-vision=full]')
      await t.click('[data-bc-hero]')
      await t.wait('[data-bc-hero][aria-pressed=true]')
      await t.click('[data-bc-director]')
      await t.wait('[data-bc-camera=auto]')
      await t.click('[data-bc-history]')
      await t.wait('.bc-expanded')
      await checkLegend(tv, '.bc-hud')
      await shot('telecast', tv)
      await t.click('[data-bc-history]')
      assert.deepEqual(peer.issues, [])
      assert.deepEqual(host.issues, [])
      tick.next = (g) =>
        g.down(
          g.world.units.find((u) => u.kind === 'crystal' && u.team === 1),
          g.world.roster.find((u) => u.team === 0),
        )
      await Promise.all([
        page.locator('[data-outcome=win] [data-continue]').waitFor({ timeout: 65000 }),
        guest.locator('[data-outcome=loss] [data-continue]').waitFor({ timeout: 65000 }),
        tv.locator('[data-report-exit]').waitFor({ timeout: 65000 }),
      ])
      await t.move('[data-report-export]')
      await checkLegend(tv, '.br-report')
      await shot('report', tv)
      await t.back()
      await t.wait('#menu [data-act=battlefields]')
      await foreground(page)
      await p.press(1)
      await p.wait('[data-rematch]')
      await foreground(guest)
      await g.press(1)
      await g.wait('[data-rematch]')
      await g.move('[data-rematch]')
      await g.press(5)
      await g.wait('[data-result-tab="charts"][aria-pressed=true]')
      await g.move('[data-metric="damage"]')
      await g.press(15)
      await g.press(1)
      await g.wait('[data-metric="taken"][aria-pressed=true]')
      await checkLegend(guest, '.mh-result')
      await shot('charts', guest)
      await g.press(5)
      await g.wait('[data-result-tab="teams"][aria-pressed=true]')
      await checkLegend(guest, '.mh-result')
      await shot('teams', guest)
      await g.press(9)
      await g.wait('.ml-room .ml-code')
      await until(() => peer.room.round === 2, 'guest rematch')
      await foreground(page)
      await p.move('[data-rematch]')
      await checkLegend(page, '.mh-result')
      await shot('result')
      await p.press(1)
      await until(() => host.room.round === 2, 'same room rematch')
      assert.equal(host.room.code, code)
      // The socket can announce round two before the remounted lobby
      // accepts controller input. Send B once its own cursor appears.
      await p.wait('.ml-room [data-pad-focus]')
      await p.back()
      await p.wait('.ml-join input')
      await p.wait('.ml-entry [data-pad-focus]')
      await p.back()
      await p.wait('#menu [data-act=battlefields]')
      console.log(
        'Live observer camera, fog views, history, report, result tabs and both rematch shortcuts passed',
      )
    } finally {
      await tvCtx.close()
      await guestCtx.close()
    }
  },
  [852, 393],
  mobile,
  makeHost,
)
