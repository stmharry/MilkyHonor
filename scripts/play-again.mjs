import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { build } from 'esbuild'
import { devices } from 'playwright'
import { accountHost } from './account-host.mjs'
import { fixture } from './fixture.mjs'
import { openHub } from './match-hub.mjs'
import { playTest } from './play-test.mjs'

if (process.env.SITE || process.env.ROOM_SERVER) throw Error('Play again requires a loopback build')
const { VIEW: view = '852x393', LANG_ID: lang = 'tw', CAPTURE: capture } = process.env
assert.ok(['568x320', '852x393', '1280x800'].includes(view), 'Invalid VIEW')
assert.ok(['tw', 'en', 'cn'].includes(lang), 'Invalid LANG_ID')
if (capture) {
  assert.ok(isAbsolute(capture), 'CAPTURE must be an absolute directory')
  process.env.SHOTS = capture
}
const [width, height] = view.split('x').map(Number)
const mouse = width === 1280
const webkit = process.env.MOBILE_WEBKIT === '1'
const label = `play-again-${webkit ? 'webkit' : 'chromium'}-${view}-${lang}`

// Different seeds would draw different rivals if either replay lost the original bot.
// Only the fixture can end a round. The real finale, settlement and routing still run.
const bundle = await build({
  stdin: {
    contents: `
      import { Home } from './src/ui/home.ts'
      import { LocalSession } from './src/sim/game.ts'
      const options = Home.prototype.options
      let seed = 42
      Home.prototype.options = function () {
        const pick = options.call(this)
        pick.seed = seed
        seed += 1000
        return pick
      }
      const advance = LocalSession.prototype.advance
      LocalSession.prototype.advance = function (dt) {
        window.duel = this
        return advance.call(this, dt)
      }
      window.finishDuel = (won) => {
        const session = window.duel
        const { game, team } = session
        if (game.world.winner !== null) throw Error('Already finished')
        const loser = won ? 1 - team : team
        const crystal = game.world.units.find(u => u.kind === 'crystal' && u.team === loser)
        game.down(crystal, game.world.roster.find(u => u.team !== loser))
        session.frame = game.view(team)
      }
      await import('./src/main.ts')
    `,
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

async function checkActions(outcome) {
  const measure = async (action) => {
    const button = outcome.locator(`button[data-${action}]`)
    await button.waitFor()
    const { box, hit, text } = await button.evaluate((el) => {
      const r = el.getBoundingClientRect()
      const hit = el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      return { box: r.toJSON(), hit, text: el.innerText.trim() }
    })
    assert.ok(text, `${action} missing label`)
    assert.ok(hit, `${action} covered`)
    assert.ok(box.width >= 44 && box.height >= 44, `${action} target ${JSON.stringify(box)}`)
    assert.ok(box.left >= 0 && box.top >= 0 && box.right <= width && box.bottom <= height, `${action} outside viewport`)
    return box
  }
  const [a, b] = await Promise.all([measure('rematch'), measure('continue')])
  assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, 'Outcome buttons overlap')
}

await playTest(
  label,
  async ({ page, b, watch, site, ready, shot, game }) => {
    await page.close()
    const viewport = { width, height }
    const context = await b.newContext({
      ...(webkit && !mouse ? { ...devices['iPhone 13'], screen: viewport } : {}),
      viewport,
      hasTouch: !mouse,
      serviceWorkers: 'block',
    })
    const p = await context.newPage()
    watch(p)
    await fixture(p, bundle)
    await p.route('**/auth/status', (route) => route.fulfill({ json: { enabled: false, user: null } }))
    await p.addInitScript((lang) => {
      const prefs = { hero: 'mai', mode: 'duel', quality: 'battery', muted: true, lang }
      localStorage.setItem('milky-honor.preferences.1', JSON.stringify(prefs))
    }, lang)
    await p.goto(site)
    await ready(p)
    const press = (button) => (mouse ? button.click() : button.tap())
    const outcome = p.locator('#panels [data-outcome]')
    const report = p.locator('.mh-result')
    const checkSave = async (...wins) => {
      const { history, coins } = await p.evaluate(() => JSON.parse(localStorage.getItem('honor-of-milky.profile.v1')))
      const expected = wins.map((won) => ({ mode: 'duel', hero: 'mai', won, reward: won ? 100 : 50 }))
      assert.deepEqual(history.map(({ mode, hero, won, reward }) => ({ mode, hero, won, reward })), expected)
      assert.equal(coins, expected.reduce((sum, match) => sum + match.reward, 180))
    }
    const start = async (button) => {
      await press(button)
      await p.locator('.mh-duel').waitFor({ timeout: 60000 })
      await ready(p)
      await p.waitForFunction(() => window.duel?.frame.winner === null && window.duel.frame.tick > 0)
      assert.equal(await outcome.count(), 0)
      assert.equal(await report.count(), 0)
      return p.evaluate(() => window.duel.frame.roster.map((u) => u.hero))
    }
    const finish = async (won) => {
      await p.evaluate((won) => window.finishDuel(won), won)
      await outcome.waitFor({ timeout: 60000 })
      assert.equal(await outcome.getAttribute('data-outcome'), won ? 'win' : 'loss')
      assert.equal(await outcome.getAttribute('lang'), { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }[lang])
      assert.equal(await report.count(), 0)
      await checkActions(outcome)
    }
    const continueToReport = async () => {
      await press(outcome.locator('[data-continue]'))
      await report.locator('.radar').waitFor()
      await ready(p)
      assert.equal(await outcome.count(), 0)
      assert.equal(await report.locator('.radar tspan').count(), 6)
    }

    await openHub(p, 'duel')
    const pair = await start(p.locator('.battlefields [data-act=play]'))
    assert.equal(pair.length, 2)
    assert.equal(pair[0], 'mai')
    assert.notEqual(pair[1], pair[0])
    await finish(true)
    if (capture) await shot(label + '-win', p)
    // Catch even a report that was mounted and dismissed during the transition.
    await p.locator('#panels').evaluate((host) => {
      window.reportShown = false
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          if ([...record.addedNodes].some((node) => node.matches?.('.mh-result'))) {
            window.reportShown = true
            observer.disconnect()
          }
        }
      })
      observer.observe(host, { childList: true })
    })
    assert.deepEqual(await start(outcome.locator('[data-rematch]')), pair)
    assert.equal(await p.evaluate(() => window.reportShown), false, 'Shortcut opened the report')
    await checkSave(true)

    await finish(false)
    if (capture) await shot(label + '-loss', p)
    await continueToReport()
    assert.equal(await p.evaluate(() => window.reportShown), true)
    await checkSave(false, true)
    if (capture) await shot(label + '-report', p)
    assert.deepEqual(await start(report.locator('footer [data-rematch]')), pair)
    await checkSave(false, true)

    await finish(true)
    await continueToReport()
    await press(report.locator('footer [data-back]'))
    await p.locator('#menu [data-act=battlefields]').waitFor()
    await ready(p)
    await checkSave(true, false, true)

    // Use the real account client and outcome with four server suggestions.
    // A separate two-socket test verifies which teammates the host may return.
    const snapshot = game.signIn()
    const { user } = snapshot
    snapshot.handle = user.name
    snapshot.needsHandle = false
    await p.unroute('**/auth/status')
    const names = ['CallMeSnowdrop', 'SeasonedKnight', 'LanternKeeper', 'LongSpringRain']
    const match = 'f'.repeat(32)
    const state = {
      revision: 1,
      friends: [], incoming: [], outgoing: [], received: [], sent: [], invites: [],
      destination: null, claimsLeft: 5, giftsLeft: 5,
    }
    await p.route('**/api/account/social', async (route) => {
      const request = route.request()
      assert.equal(request.headers()['x-milky-account'], user.id)
      if (request.method() === 'POST') {
        assert.deepEqual(request.postDataJSON(), { kind: 'cancel', name: names[3] })
        assert.deepEqual(state.outgoing, [names[3]])
        state.outgoing = []
        state.revision++
      }
      return route.fulfill({ json: { ok: true, state } })
    })
    await p.route('**/api/account/friends', async (route) => {
      const request = route.request()
      assert.equal(request.headers()['x-milky-account'], user.id)
      assert.equal(request.method(), 'POST')
      const body = request.postDataJSON()
      assert.equal(body.match, match)
      if (body.seat) {
        state.outgoing.push(names[body.seat - 2])
        state.revision++
        return route.fulfill({ json: { ok: true } })
      }
      return route.fulfill({ json: { players: names.map((name, i) => ({ seat: i + 2, name })) } })
    })
    await p.reload()
    await ready(p)
    await p.locator('#menu [data-act=settings]').waitFor()
    await openHub(p, 'duel')
    await start(p.locator('.battlefields [data-act=play]'))
    await p.evaluate((key) => { window.duel.resultKey = key }, match)
    await finish(true)
    const choices = outcome.locator('[data-add-friend]')
    await choices.nth(3).waitFor()
    assert.deepEqual(await choices.locator('bdi').allTextContents(), names)
    await checkActions(outcome)
    await press(choices.nth(3))
    const sent = outcome.locator('[data-friend-added="5"]:disabled')
    await sent.waitFor()
    assert.equal(await sent.locator('span').textContent(), { tw: '已送出申請', en: 'Request sent', cn: '已发送请求' }[lang])
    assert.deepEqual(state.outgoing, [names[3]])
    assert.equal(await choices.count(), 3)
    await checkActions(outcome)
    if (capture) await shot(label + '-friends', p)
    await continueToReport()
    await press(report.locator('footer [data-back]'))
    await press(p.locator('#menu [data-act=settings]'))
    const card = p.locator('#prefs-account [data-friends]')
    await press(card)
    const social = p.locator('dialog[data-social][open]')
    await press(social.locator('[data-social-tab=requests]'))
    await social.getByText(names[3], { exact: true }).waitFor()
    const cancel = social.locator('[data-social-cancel]')
    await press(cancel)
    await cancel.waitFor({ state: 'detached' })
    assert.deepEqual(state.outgoing, [])
    await press(social.locator('[data-social-dismiss]'))
    await social.waitFor({ state: 'hidden' })
    await card.waitFor()
    await context.close()
  },
  [width, height],
  webkit,
  accountHost,
  { mouse },
)
