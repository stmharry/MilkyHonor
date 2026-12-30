import assert from 'node:assert/strict'
import { hostRoom } from './match-hub.mjs'
import { setHomeLanguage } from './menu-actions.mjs'
import { button, makeHost, mobile, tick, watchSeat } from './party-engine.mjs'
import { playTest } from './play-test.mjs'

// Hold only the resume request so even a loopback reconnect lasts a full draw.
function holdResume() {
  window.WebSocket = class extends WebSocket {
    send(data) {
      window.disconnectRoom = () => this.close(4002)
      if (typeof data === 'string' && JSON.parse(data).type === 'resume') window.resumeRoom = () => super.send(data)
      else super.send(data)
    }
  }
}

await playTest(
  'aram-fps',
  async ({ page, ready, tap, resize, shot }) => {
    page.setDefaultTimeout(40000)
    const seat = watchSeat(page)
    const toggleFps = async (menu) => {
      await tap(menu)
      await tap('[data-settings-tab=display]')
      const toggle = page.getByRole('switch', { name: 'Show FPS', exact: true })
      assert(await toggle.evaluate((node) => node.hasAttribute('data-show-fps')))
      await toggle.tap()
      await tap('dialog.prompt[open] header [data-dismiss]')
    }
    await setHomeLanguage(page, 'en')
    await toggleFps('[data-act=settings]')
    await page.evaluate(holdResume)
    await hostRoom(page, 'aram', 'Mango')
    await tap(button)
    await page.locator('[data-aram-hero]').waitFor()
    await tap(button)
    await page.locator('.ma-draft:not([data-folded]) [data-augment]').first().waitFor({ timeout: 60000 })
    await ready()

    tick.next = (g) => {
      const me = g.get(seat.id)
      const rival = g.world.roster.find((u) => u.team !== me.team)
      me.state.shellAt = me.state.preserveAt = g.world.time + 1
      g.combat.damage(rival, me, 99999, { type: 'true', basic: true })
      me.deadUntil = g.world.time + 180
    }
    const recap = '.ma-stage[data-down] .mh-recap'
    await page.locator(recap + ' [data-recap-toggle]').waitFor()
    const pill = page.locator('[data-telemetry]')
    const ping = pill.locator('[data-rtt]:not([data-rtt=unknown])')
    const fps = pill.locator('[data-fps]')
    const inspect = async () => {
      assert.equal(await pill.count(), 1)
      await pill.waitFor()
      const layout = await pill.evaluate((node) => {
        const rect = node.getBoundingClientRect()
        const obstacles = document.querySelectorAll('.mh-score, .mh-tools, .mh-timers, .mh-recap')
        const overlaps = [...obstacles].filter((el) => {
          const r = el.getBoundingClientRect()
          return r.width && r.height && rect.left < r.right && rect.right > r.left &&
            rect.top < r.bottom && rect.bottom > r.top
        })
        const segments = document.querySelectorAll('[data-rtt], [data-fps], [data-reconnecting]')
        const outside = [...segments].filter((el) => {
          const r = el.getBoundingClientRect()
          if (!node.contains(el)) return true
          if (!r.width || !r.height) return false
          return r.left < rect.left - 1 || r.right > rect.right + 1 ||
            r.top < rect.top - 1 || r.bottom > rect.bottom + 1
        })
        return {
          rooted: node.matches('.mh-root > [data-telemetry]:has(~ .mh-shade)'),
          topRight: rect.left >= innerWidth / 2 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= 64,
          overlaps: overlaps.map((el) => el.className),
          outside: outside.map((el) => el.outerHTML),
        }
      })
      assert.deepEqual(layout, { rooted: true, topRight: true, overlaps: [], outside: [] })
    }
    await ping.waitFor()
    assert.match(await ping.innerText(), /^\d+ ms$/)
    for (const [w, h] of [[568, 320], [844, 390]]) {
      await resize(w, h)
      await page.evaluate((side) => {
        for (const edge of ['left', 'right'])
          document.documentElement.style.setProperty('--safe-' + edge, side + 'px')
      }, w === 844 ? 59 : 0)
      await fps.filter({ hasText: /^\d+ FPS$/ }).waitFor()
      assert.equal(await fps.getAttribute('title'), 'Show FPS')
      await ping.waitFor()
      if (w === 844) {
        const inline = await pill.evaluate((node) => {
          const a = node.querySelector('[data-rtt]').getBoundingClientRect()
          const b = node.querySelector('[data-fps]').getBoundingClientRect()
          return a.right <= b.left && a.top < b.bottom && b.top < a.bottom
        })
        assert(inline, 'Ping and FPS should share a line')
        assert.equal(await fps.evaluate((el) => getComputedStyle(el, '::before').content), '"·"')
      }
      await inspect()
      if (await page.locator('[data-recap-toggle]').getAttribute('aria-expanded') === 'false')
        await tap('[data-recap-toggle]')
      await page.locator(recap + ' .mh-damage').first().waitFor()
      await shot('aram-fps-' + w)
      await inspect()
      if (w === 568) {
        await toggleFps('[data-menu]')
        await page.locator('[data-fps]').waitFor({ state: 'detached' })
        await ping.waitFor()
        await inspect()
        await toggleFps('[data-menu]')
        await page.locator(recap + ' [data-recap-toggle]').waitFor()
      }
    }

    await page.evaluate(() => window.disconnectRoom())
    await page.waitForFunction(() => !!window.resumeRoom)
    await pill.locator('[data-reconnecting]').waitFor()
    assert(await pill.locator('[data-rtt]').isHidden())
    await inspect()
    // A mouse viewport can remain upright. Exercise its underlying HUD
    // geometry even when the touch-only rotation notice covers the scene.
    await resize(320, 568)
    const compact = await pill.evaluate((node) => {
      const root = node.parentElement
      for (const side of ['left', 'right']) document.documentElement.style.removeProperty('--safe-' + side)
      const audio = root.querySelector('[data-enable-sound]')
      const score = root.querySelector('.mh-score')
      const numbers = [...score.querySelectorAll('b')]
      const saved = numbers.map((el) => el.textContent)
      const hidden = audio.hidden
      try {
        audio.hidden = false
        for (const el of numbers) el.textContent = '24'
        const a = audio.getBoundingClientRect()
        const s = score.getBoundingClientRect()
        const t = node.getBoundingClientRect()
        const shrines = root.querySelector('.mh-timers').getBoundingClientRect()
        return a.width >= 44 && a.top >= s.bottom && t.right <= a.left && t.left >= shrines.right &&
          numbers.every((el) => {
            const r = el.getBoundingClientRect()
            return r.left >= s.left && r.right <= s.right
          })
      } finally {
        audio.hidden = hidden
        numbers.forEach((el, i) => { el.textContent = saved[i] })
      }
    })
    assert(compact, 'Narrow window must fit the score, sound, reconnect and shrine timer')
    await resize(844, 390)
    await page.evaluate(() => window.resumeRoom())
    await pill.locator('[data-reconnecting=restored]').waitFor()
    await ping.waitFor()
    await fps.waitFor()
    await inspect()
    assert.deepEqual(seat.issues, [])
  },
  [844, 390],
  mobile,
  makeHost,
)
