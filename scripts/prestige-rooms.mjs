// One real guest and a socket holding a Classic room open for the public TV.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { WebSocket } from 'ws'
import { hostPolicy } from '../server/access.ts'
import { Auth } from '../server/auth.ts'
import { createHost } from '../server/http.ts'
import { VERSION } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { itemList } from '../src/sim/items.ts'
import { playTest } from './play-test.mjs'

if (process.env.SITE || process.env.ROOM_SERVER) throw Error('Prestige rooms require loopback')

function publicHost() {
  const policy = hostPolicy({ MILKY_PUBLIC: '1', MILKY_HOSTS: '127.0.0.1' })
  return createHost(
    resolve(process.env.DIST || 'dist'),
    (options) => new Game(options),
    new Set(itemList.map((item) => item.id)),
    { say: () => assert.fail('Unexpected speech request') },
    undefined, // In-memory history
    policy,
    new Auth(policy, {}),
  )
}

await playTest(
  'prestige-rooms',
  async ({ page, site, ready, shot, tap, resize }) => {
    await page.addInitScript(() => {
      localStorage.setItem('milky-honor.ui-style.1', 'prestige')
      localStorage.setItem('milky-honor.preferences.1', JSON.stringify({ lang: 'en', muted: true }))
    })
    const capture = async (name, ...controls) => {
      await shot('prestige-' + name)
      assert.equal(await page.locator('html').getAttribute('data-ui-style'), 'prestige')
      for (const selector of controls) {
        const issue = await page.locator(selector).evaluate((el) => {
          const r = el.getBoundingClientRect()
          const font = getComputedStyle(el).fontSize
          if (parseFloat(font) < 12) return font
          if (r.width < 43.9 || r.height < 43.9 || r.left < 0 || r.top < 0 ||
              r.right > innerWidth || r.bottom > innerHeight) return r.toJSON()
          if (!el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) return 'covered'
        })
        assert.equal(issue, undefined, name + ' ' + selector + ' ' + JSON.stringify(issue))
      }
    }

    const url = new URL('/ws', site).href.replace(/^http/, 'ws')
    const host = new WebSocket(url, { origin: new URL(site).origin })
    try {
      await once(host, 'open')
      host.send(JSON.stringify({
        v: VERSION, type: 'create', mode: 'classic',
        pick: { hero: 'rabbit', lane: 'mid', team: 0, spell: 'flash', name: 'TableHost' },
      }))
      await page.reload()
      await ready()
      await tap('#menu [data-act=rooms]')
      await ready()
      const code = await page.locator('.ml-shortcut b').innerText()
      assert.match(code, /^\d{4}$/)
      await page.locator('.ml-player input').fill('TableGuest')
      await page.locator('.ml-join input').fill(code)
      await capture('join', '.ml-join input', '.ml-join button')
      await tap('.ml-join button')
      assert.equal(await page.locator('.ml-code b').innerText(), code)
      assert.equal(await page.locator('.ml-mine bdi').innerText(), 'TableGuest')
      assert.equal(await page.locator('.ml-table .ml-seat').count(), 10)
      await tap('[data-room-action=ready]')
      await page.locator('[data-room-action=unready]').waitFor()
      await capture('lobby', '.ml-back', '[data-room-action=unready]')
      await tap('.ml-room .ml-back')
      await page.locator('.ml-join input').waitFor()

      await page.goto(site + '?spectate=1&voice=0&room=' + code)
      await ready()
      await page.locator('[data-cast-room]').waitFor()
      await tap('[data-cast-delay="0"]')
      await page.locator('[data-cast-delay="10"]').waitFor()
      assert.equal(await page.locator('[data-cast-room]').innerText(), code)
      assert.equal(await page.locator('[data-cast-seat]').count(), 10)
      await page.locator('[data-cast-seat] bdi', { hasText: 'TableHost' }).waitFor()
      await capture('tv', '[data-cast-delay]', '[data-cast-join]')
      await resize(1440, 900)
      await capture('tv-wide', '[data-cast-exit]', '[data-cast-auto]', '[data-cast-join]')
    } finally {
      host.close()
    }
  },
  [844, 390],
  process.env.MOBILE_WEBKIT === '1',
  publicHost,
)
