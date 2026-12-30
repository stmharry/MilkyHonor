// The browser receives a test-only timed win on a loopback origin. Only the
// Google grant is simulated. The real store computes the welcome and payout.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'esbuild'
import { Accounts } from '../server/accounts.ts'
import { SAVE_KEY } from '../src/meta/profile.ts'
import { playTest } from './play-test.mjs'
import { openPractice } from './match-hub.mjs'
import { fixture } from './fixture.mjs'

assert(!process.env.SITE, 'The guest wallet check only runs on loopback')
const bundle = await build({
  stdin: {
    contents: [
      "import { LocalSession } from './src/sim/game.ts'",
      "import './src/main.ts'",
      'const step = LocalSession.prototype.advance',
      'LocalSession.prototype.advance = function(dt) {',
      ' if (!dt || this.frame.winner !== null) return',
      ' const world = this.game.world',
      ' for (let i=0; i<12 && world.time<23; i++) step.call(this, 0.25)',
      " if (world.time>=23) this.game.down(world.units.find(u=>u.kind==='crystal' && u.team===1),world.roster[0])",
      ' step.call(this, 0.25)',
      '}',
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  write: false,
  loader: { '.css': 'empty' },
  define: {
    'import.meta.env.PROD': 'false',
    __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json')).version),
  },
})
const dir = await mkdtemp(join(tmpdir(), 'guest-reward-'))
const accounts = new Accounts(dir)
const user = { id: 'd'.repeat(24), name: 'Mica', picture: '' }
try {
  await playTest(
    'guest-wallet',
    async ({ site, shot, ready, newContext, watch }) => {
      const context = await newContext(852, 393)
      const p = await context.newPage()
      watch(p)
      let signedIn = false
      let claimed = 0
      await fixture(p, bundle)
      await p.route(site + 'auth/status', (r) =>
        r.fulfill({ json: { enabled: true, user: signedIn ? user : null } }),
      )
      await p.route(site + 'auth/google?*', (r) => {
        signedIn = true
        return r.fulfill({ status: 302, headers: { location: site + '#auth=done' } })
      })
      await p.route(site + 'api/ranked/status', (r) =>
        r.fulfill({ json: { queues: { ranked: 0, aram: 0 } } }),
      )
      await p.route(site + 'api/profile', async (r, request) => {
        assert(signedIn)
        let snapshot
        if (request.method() === 'GET') snapshot = await accounts.read(user.id)
        else {
          const { profile, baseRevision } = request.postDataJSON()
          snapshot = await accounts.write(user.id, profile, baseRevision)
        }
        await r.fulfill({ json: { user, ...snapshot } })
      })
      await p.route(site + 'api/rewards/claim', async (r, request) => {
        assert(signedIn)
        const claim = request.postDataJSON()
        assert.equal(claim.won, true)
        assert.equal(claim.mode, 'classic')
        const snapshot = await accounts.claim(user.id, claim)
        claimed++
        await r.fulfill({ json: { user, ...snapshot } })
      })
      const tap = (selector) => p.locator(selector).first().tap()
      await p.goto(site)
      await ready(p)
      await p.locator('.utility button[data-act=settings][data-phase=guest]').waitFor()
      await tap('#menu [data-act=draft]')
      await p.locator('[data-queue-login]').waitFor()
      await shot('guest-hub', p)
      await p.keyboard.press('Escape')
      await tap('#menu .tools [data-meta=wardrobe]')
      await tap('[data-look-item=mint]')
      assert.match(await p.locator('[data-look-apply]').innerText(), /Google/)
      await shot('guest-fitting', p)
      await tap('.mh-wardrobe .close')
      await openPractice(p)
      await tap('[data-card=tea]')
      await tap('[data-confirm=ban]')
      await tap('[data-confirm=pick]')
      await tap('[data-confirm=ready]')
      await p.locator('[data-continue]').waitFor({ timeout: 90000 })
      await tap('[data-continue]')
      const button = p.locator('[data-claim-reward]')
      await button.waitFor()
      for (const [width, height] of [
        [852, 393],
        [568, 320],
      ]) {
        await p.setViewportSize({ width, height })
        await shot('guest-offer-' + width, p)
        assert.match(await p.locator('#reward-terms').innerText(), /\+100[\s\S]*\+300/)
        assert(
          await button.evaluate((el) => {
            const r = el.getBoundingClientRect()
            return (
              r.height >= 44 &&
              r.top >= 0 &&
              r.bottom <= innerHeight &&
              el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            )
          }),
        )
      }
      const guest = await p.evaluate((key) => JSON.parse(localStorage.getItem(key)), SAVE_KEY)
      assert.equal(guest.coins, 260) // First win stays in the guest wallet.
      assert.equal(guest.history.length, 1)
      await Promise.all([p.waitForResponse(site + 'api/rewards/claim'), button.tap()])
      await ready(p)
      await p.waitForFunction(() => document.querySelector('#menu .funds')?.textContent.trim() === '580')
      await p.reload()
      await ready(p)
      await p.waitForFunction(() => document.querySelector('#menu .funds')?.textContent.trim() === '580')
      assert.equal(claimed, 1)
      assert.equal((await accounts.read(user.id)).profile.coins, 580)
      assert.equal(await p.evaluate((key) => JSON.parse(localStorage.getItem(key)).coins, SAVE_KEY), 260)
      await context.close()
    },
    [852, 393],
  )
} finally {
  await rm(dir, { recursive: true, force: true })
}
