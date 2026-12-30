// Against dist: node --import tsx scripts/practice-isolation.mjs
import assert from 'node:assert/strict'
import { decode, defaults, SAVE_KEY } from '../src/meta/profile.ts'
import { heroes } from '../src/sim/heroes.ts'
import { accountHost } from './account-host.mjs'
import { chooseField } from './fields.mjs'
import { homeEntry, openHub } from './match-hub.mjs'
import { setPlayMode } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Practice requires the loopback guest fixture')
const prefsKey = 'milky-honor.preferences.1'
const profile = {
  version: 1,
  coins: 830,
  stars: 12,
  protection: 75,
  owned: ['classic'],
  heroes: { mai: { ...defaults('mai'), runes: ['speed', 'guard', 'health'] } },
  history: [
    {
      at: Date.now() - 86400000, hero: 'mai', mode: 'classic', ranked: true, won: true,
      seconds: 540, kills: 4, deaths: 1, assists: 6, medal: 'MVP', delta: 1, protected: false, reward: 100,
    },
  ],
}
assert.deepEqual(decode(JSON.stringify(profile)), profile)

await playTest(
  'practice-isolation',
  async ({ page, ready, tap, shot }) => {
    const keys = { save: SAVE_KEY, prefs: prefsKey }
    await page.evaluate(({ keys, profile }) => {
      localStorage.setItem(keys.save, JSON.stringify(profile))
      localStorage.setItem(keys.prefs, JSON.stringify({
        lang: 'en', hero: 'mai', duelOpponent: 'mouse', quality: 'battery', muted: true, seenTips: false,
      }))
    }, { keys, profile })
    await page.reload({ timeout: 60000 })
    await ready()
    await page.locator('html[lang=en] #menu [data-act=settings][data-phase=guest]').waitFor()

    const activity = []
    page.on('websocket', (socket) => activity.push(socket.url()))
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname
      if (path.startsWith('/api/') && request.method() !== 'GET') activity.push(request.method() + ' ' + path)
    })
    const state = () => page.evaluate(({ save, prefs }) => {
      // Guest sign-in handoffs are tab-local. Queued account claims persist across tabs.
      const rewards = (store) => Object.keys(store).filter((key) => key.startsWith('honor-of-milky.rewards.v1'))
      return {
        profile: JSON.parse(localStorage.getItem(save)),
        seenTips: JSON.parse(localStorage.getItem(prefs)).seenTips,
        localRewards: rewards(localStorage),
        sessionRewards: rewards(sessionStorage),
      }
    }, keys)
    const menu = '.mh-duel [data-menu]'
    const duel = async (practice) => {
      await openHub(page, 'duel')
      await setPlayMode(page, 'solo')
      if (practice) await chooseField(page.locator('.hub-options [name=spell]'), 'heal')
      await tap(practice ? '[data-act=practice]' : '.launch[data-act=play]')
      await page.locator(menu).waitFor({ timeout: 60000 })
      await ready()
      await page.locator('[data-opening]:not([data-opening="0"])').waitFor({ state: 'hidden', timeout: 60000 })
    }

    const before = await state()
    assert.deepEqual(before, { profile, seenTips: false, localRewards: [], sessionRewards: [] })
    await duel(true)
    assert.equal(await page.locator('[data-tip-step]').count(), 0)
    assert.equal(await page.locator('.mc-spell').getAttribute('title'), 'Heal')
    const toggle = page.locator('[data-practice-toggle]')
    const expand = async (open) => {
      if ((await toggle.getAttribute('aria-expanded')) !== String(open)) await toggle.tap()
      await page.locator(`[data-practice-toggle][aria-expanded="${open}"]`).waitFor()
      await page.locator('[data-practice=gold]').waitFor({ state: open ? 'visible' : 'hidden' })
    }
    await expand(true)
    await shot('practice-tools')
    const gold = Number(await page.locator('.mh-wallet b').textContent())
    await tap('[data-practice=gold]')
    // Passive income alone must not satisfy the grant check.
    await page.waitForFunction((n) => Number(document.querySelector('.mh-wallet b').textContent) >= n + 500, gold)
    await expand(true)
    await tap('[data-practice=max]')
    await expand(false)

    // Hold across a paint so even a slow renderer exposes the attack feedback.
    await page.locator('.mc-attack').hover()
    await page.mouse.down()
    await page.locator('.mc-attack.mc-held').waitFor()
    await page.mouse.up()
    await page.locator('.mc-attack:not(.mc-held)').waitFor()
    await tap('.mh-practice-level')
    const me = page.locator('.mh-board .mh-self')
    assert.equal(await me.locator('.mh-identity + small').innerText(), heroes.mai.name[1])
    assert.equal(await me.locator('small').first().textContent(), '15')
    await tap('.mh-dialog [data-close]')
    assert.deepEqual(await state(), before)
    await tap(menu)
    await tap('.preferences [data-abandon]')
    await tap('[data-leave]')
    await page.locator(homeEntry).waitFor()
    assert.deepEqual(await state(), before)
    assert.deepEqual(activity, [], 'Practice opened a socket or attempted an online write')

    // Stay in the same document to catch a leaked in-memory tips flag or training panel.
    await duel(false)
    await page.locator('[data-tip-step=move]').waitFor()
    assert.equal((await state()).seenTips, true)
    assert.equal(await page.locator('[data-practice-toggle], [data-practice]').count(), 0)
  },
  [852, 393],
  process.env.MOBILE_WEBKIT === '1',
  accountHost,
  { softwareCompositing: true },
)
