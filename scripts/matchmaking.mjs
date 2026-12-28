import assert from 'node:assert/strict'
import { createGameServer } from '../server/index.ts'
import { MatchHistory } from '../server/history.ts'
import { join } from 'node:path'
import { browser } from './browser.mjs'
import { closeHub, openHub } from './match-hub.mjs'
import { setHomeLanguage } from './menu-actions.mjs'
import { watchSeat } from './party-engine.mjs'
import { playTest } from './play-test.mjs'

const pill = '[data-queue-pill]'
const accept = '[data-queue-accept]'
const decline = '[data-queue-decline]'

// A visible pill can still sit behind a modal backdrop or cover a shortcut.
async function pillProblems(page, name) {
  const problems = await page.locator(pill).evaluate((el) => {
    const bounds = el.getBoundingClientRect()
    const errors = []
    if (bounds.left < 0 || bounds.top < 0 || bounds.right > innerWidth || bounds.bottom > innerHeight)
      errors.push('outside viewport')
    const cancel = document.querySelector('[data-queue-cancel]')
    const box = cancel?.getBoundingClientRect()
    if (
      !box ||
      !cancel.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
    )
      errors.push('cancel unreachable')
    const panel = document.querySelector('dialog.mh-meta[open]')
    const targets = panel
      ? panel.querySelectorAll('header button')
      : document.querySelectorAll('#menu :is(.brand, .home-head button, .hero-carousel[data-hero-scrub], .hero-copy, .playbook button)')
    for (const target of targets) {
      if (el.contains(target)) continue
      const r = target.getBoundingClientRect()
      if (!r.width || !r.height || getComputedStyle(target).visibility === 'hidden') continue
      if (bounds.left < r.right && bounds.right > r.left && bounds.top < r.bottom && bounds.bottom > r.top)
        errors.push('overlaps ' + (target.title || target.className || target.textContent))
    }
    return errors
  })
  return problems.map((problem) => name + ': ' + problem)
}

await playTest(
  'matchmaking',
  async ({ page, site, watch, ready, shot, out }) => {
    // Independent graphics queues keep a desktop software frame from blocking
    // the phone's input during the real 12-second acceptance window.
    const desktop = await browser()
    try {
      const mouse = await desktop.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: false })
      watch(mouse)
      await mouse.goto(site)
      await ready(mouse)
      await setHomeLanguage(mouse, 'en')
      const players = [
        { p: page, tag: 'touch', panel: 'wardrobe', press: (q) => page.locator(q).tap() },
        { p: mouse, tag: 'mouse', panel: 'prep', press: (q) => mouse.locator(q).click() },
      ]
      const both = (run) => Promise.all(players.map(run))
      const seats = players.map(({ p }) => watchSeat(p))
      const layout = []
      // Avoid waiting two extra software-rendered frames for screenshots
      // during a live 10 s queue. Geometry and input use the real page.
      const capture = (name, p) => p.screenshot({ path: join(out, name + '.png'), animations: 'disabled' })

      // Finish loading both battlefield selectors before starting the 10 s grace period.
      await both(async ({ p }) => {
        await openHub(p, 'aram')
        await p.locator('.hub-options [data-play-mode=online][aria-pressed=true]').waitFor()
        await p.locator('[data-act=party-aram]').waitFor()
      })
      await both(async ({ p, press }) => {
        await press('.launch[data-act=queue-aram]')
        await p.locator(pill).waitFor()
        if (await p.locator('.battlefields').isVisible()) await closeHub(p)
      })
      const status = await fetch(new URL('/api/ranked/status', site))
      assert.equal(status.status, 200)
      assert.equal((await status.json()).queues.aram, 2)
      await both(async ({ p, tag, panel, press }) => {
        layout.push(...(await pillProblems(p, tag + ' home')))
        await capture(tag + '-home', p)
        await press('#menu .tools [data-meta=' + panel + ']')
        await p.locator('dialog.mh-' + panel + '[open]').waitFor()
        await p.locator(pill).waitFor()
        layout.push(...(await pillProblems(p, tag + ' ' + panel)))
        await capture(tag + '-' + panel, p)
        await p.locator(accept + ':enabled').waitFor()
        await p.locator(decline + ':enabled').waitFor()
        await capture(tag + '-ready', p)
      })
      await both(({ press }) => press(accept))
      await both(async ({ p, tag }, i) => {
        await p.locator('[data-aram-hero]').waitFor()
        await p.locator('[data-aram-reroll]').waitFor()
        assert.equal(await p.locator('[data-aram-ally]').count(), 4)
        assert.equal(await p.locator(pill + ':visible, ' + accept + ':visible, .mh-meta[open]').count(), 0)
        const { room } = seats[i]
        assert.equal(room.queue, 'aram')
        assert.ok(room.matchId)
        assert.ok(room.draftRemainingMs > 0 && room.draftRemainingMs <= 20_000)
        await shot(tag + '-draft', p)
      })
      assert.equal(seats[0].room.matchId, seats[1].room.matchId)
      assert.equal(seats[0].room.code, seats[1].room.code)

      // No manual start. Wait for the rendered HUD clock after the shared first paint.
      await both(async ({ p, tag }, i) => {
        await p.locator('.mh-root.mh-aram').waitFor({ timeout: 60_000 })
        await ready(p)
        await p.locator('#scene').waitFor()
        await p.waitForFunction(() => /[1-9]/.test(document.querySelector('.mh-score time')?.textContent))
        const { frame, issues } = seats[i]
        assert.deepEqual(issues, [])
        assert.equal(frame.mode, 'aram')
        assert.equal(frame.roster.length, 10)
        assert.equal(frame.roster.filter((u) => u.bot).length, 8)
        await shot(tag + '-match', p)
      })
      const teams = seats.map(({ frame, id }) => frame.roster.find((u) => u.id === id && !u.bot)?.team)
      assert.deepEqual(teams.sort(), [0, 1])
      console.log('Two guests joined the same 5v5 ARAM match. Captures in', out)
      assert.deepEqual(layout, [])
    } finally {
      await desktop.close()
    }
  },
  [852, 393],
  false,
  () => createGameServer('dist', new MatchHistory(null)),
)
