import { Opcode, VERSION } from '../src/net/protocol.ts'
import { hostRoom } from './match-hub.mjs'
import { openHomeSettings, setHomeLanguage } from './menu-actions.mjs'
import { chooseField, fieldOn } from './fields.mjs'
// A real room on the built client. The host sets cooldowns and resolves one
// takedown, and the browser holds a resume so the transition is observable.
import assert from 'node:assert/strict'
import { button, games, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'
import { playTest } from './play-test.mjs'

function instrument({ ping, version }) {
  const probe = (window.feedback = { taps: [], loading: [], rings: [], delay: 0, connections: 0 })
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value: undefined })
  const Socket = window.WebSocket
  window.WebSocket = class extends Socket {
    constructor(...args) {
      super(...args)
      probe.socket = this
      probe.connections++
    }
    send(data) {
      if (typeof data === 'string' && JSON.parse(data).type === 'resume') {
        probe.release = () => super.send(data)
        return
      }
      const bytes = typeof data === 'string' ? null : new Uint8Array(data)
      if (bytes?.[0] === ping && bytes[1] === version && probe.delay) {
        setTimeout(() => {
          if (this.readyState === Socket.OPEN) super.send(data)
        }, probe.delay)
        return
      }
      return super.send(data)
    }
  }
  const loading = document.getElementById('loading-message')
  new MutationObserver(() => {
    if (!document.getElementById('loading').hidden) probe.loading.push(loading.textContent)
  }).observe(loading, { subtree: true, childList: true, characterData: true })
  let last = ''
  new MutationObserver(() => {
    const btn = document.querySelector('.mc-r.mc-ready')
    if (!btn) {
      last = ''
      return
    }
    if (last) return
    last = document.querySelector('.mc-notice').textContent
    probe.rings.push({
      name: getComputedStyle(btn.querySelector('.mc-clock')).animationName,
      text: last,
      cooling: btn.classList.contains('mc-cooling'),
    })
  }).observe(document.getElementById('match'), {
    attributes: true,
    attributeFilter: ['class'],
    subtree: true,
  })
}

await playTest(
  'feel',
  async ({ page, site, tap, ready, shot, resizeForPlay: resize }) => {
    const seat = watchSeat(page)
    const settings = 'dialog.preferences[open]'
    const done = async () => {
      await tap(settings + ' header [data-dismiss]')
      await page.locator(settings).waitFor({ state: 'hidden' })
    }
    async function fit(selectors) {
      const boxes = await page.evaluate(
        (selectors) =>
          selectors.map((s) => {
            const el = document.querySelector(s)
            // Compare rows in pane coordinates even when the cards need scrolling.
            const pane = el.closest('[role=tabpanel]')
            if (pane) el.scrollIntoView({ block: 'nearest', behavior: 'instant' })
            const bounds = pane?.getBoundingClientRect()
            const offset = pane?.scrollTop ?? 0
            const { x, y, width: w, height: h } = el.getBoundingClientRect()
            return {
              s,
              x,
              y: y + offset,
              w,
              h,
              right: x + w,
              bottom: y + h + offset,
              visible:
                x >= -0.5 &&
                y >= -0.5 &&
                x + w <= innerWidth + 0.5 &&
                y + h <= innerHeight + 0.5 &&
                (!bounds || (y >= bounds.top - 1 && y + h <= bounds.bottom + 1)) &&
                w > 0 &&
                h > 0,
            }
          }),
        selectors,
      )
      for (const [i, a] of boxes.entries()) {
        assert(a.visible, JSON.stringify(a))
        for (const b of boxes.slice(i + 1))
          assert(
            a.right <= b.x + 0.5 || b.right <= a.x + 0.5 || a.bottom <= b.y + 0.5 || b.bottom <= a.y + 0.5,
            JSON.stringify([a, b]),
          )
      }
    }
    await page.evaluate(instrument, { ping: Opcode.ping, version: VERSION })
    await setHomeLanguage(page, 'en')
    await openHomeSettings(page, 'controls')
    assert(await page.locator('[data-haptics]').isDisabled())
    await tap('[data-settings-tab=display]')
    assert(!(await fieldOn(page.locator('[data-show-fps]'))))
    await done()
    await page.evaluate(() =>
      Object.defineProperty(navigator, 'vibrate', {
        value: (duration) => {
          window.feedback.taps.push(duration)
          return true
        },
      }),
    )
    await openHomeSettings(page, 'display')
    await chooseField(page.locator(settings + ' [data-quality]'), 'battery')
    for (const [w, h] of [
      [320, 568],
      [568, 320],
      [844, 390],
    ]) {
      await resize(w, h)
      await fit(['[data-show-fps]', '[data-quality]', '[data-locale]'])
      await shot('settings-display-' + w)
      await tap('[data-settings-tab=controls]')
      await fit(['[data-haptics]'])
      await shot('settings-controls-' + w)
      await tap('[data-settings-tab=display]')
    }
    await tap('[data-show-fps]')
    await tap('[data-settings-tab=controls]')
    await tap('[data-haptics]')
    await done()
    const prefs = await page.evaluate(() => JSON.parse(localStorage.getItem('milky-honor.preferences.1')))
    assert(prefs.showFps && prefs.haptics && !prefs.muted)
    await hostRoom(page, 'duel', 'Mango')
    const code = await page.locator('.ml-code b').innerText()
    await tap(button)
    await page.locator('.mh-root').waitFor({ timeout: 35000 })
    await ready()
    const loading = await page.evaluate(() => window.feedback.loading)
    assert(loading.includes('Opening rooms…') && loading.includes('Loading arena modules…'), JSON.stringify(loading))
    await page.waitForFunction(() =>
      /^\d+ FPS$/.test(document.querySelector('[data-fps]')?.textContent),
    )
    await page.locator('[data-rtt]:not([data-rtt=unknown])').waitFor()
    const first = seat.id
    const simulator = games[0].g
    // A slow renderer can leave the disconnected seat under AI control for
    // several seconds. Keep it at the fountain for the next cooldown edge.
    simulator.bots.think = () => ({ move: { x: 0, z: 0 } })
    const opponent = simulator.world.roster.find((u) => u.id !== first)
    simulator.setBot(opponent.id, false)
    const player = simulator.get(first)
    assert(player && !player.bot)
    await fit(['[data-menu]', '.mh-score', '[data-rtt]', '[data-fps]'])
    await tap('.mc-r')
    await page.locator('.mc-r.mc-cooling').waitFor()
    await page.waitForFunction(() => window.feedback.taps.length === 1)
    assert(player.cd[2] > 0)
    tick.next = () => {
      player.cd[2] = 0.45
    }
    await page.waitForFunction(() => window.feedback.rings.length === 1)
    const [ring] = await page.evaluate(() => window.feedback.rings)
    assert.equal(ring.name, 'mc-ring')
    assert.equal(ring.cooling, false)
    assert.match(ring.text, /ready/)
    await page.locator('.mc-r.mc-ready').waitFor({ state: 'hidden' })
    assert.deepEqual(await page.evaluate(() => window.feedback.taps), [10])
    await page.evaluate(() => (window.feedback.delay = 135))
    await page.locator('[data-rtt=red]').waitFor()
    await page.locator('.mh-statuses span').waitFor()
    await page.locator('.mh-timers span').waitFor()
    assert.match(await page.locator('[data-rtt]').innerText(), /^\d+ ms$/)
    await shot('latency')
    await resize(568, 320)
    await page.evaluate(() => window.feedback.socket.close(4002))
    const notice = page.locator('[data-reconnecting]')
    await notice.waitFor()
    await page.waitForFunction(() => !!window.feedback.release)
    assert.equal(await notice.innerText(), 'Reconnecting…')
    assert.equal(await notice.evaluate((el) => getComputedStyle(el).pointerEvents), 'none')
    assert.equal(await page.locator('[data-rtt]').getAttribute('data-rtt'), 'unknown')
    assert(await page.locator('[data-rtt]').isHidden())
    await fit([
      '[data-menu]',
      '.mh-score',
      '[data-reconnecting]',
      '[data-fps]',
      '.mh-statuses span',
      '.mh-timers span',
    ])
    await shot('reconnecting')
    await page.evaluate(() => {
      window.feedback.delay = 0
      window.feedback.release()
    })
    await page.locator('[data-reconnecting=restored]').waitFor()
    assert.equal(await notice.innerText(), 'Reconnected')
    assert.equal(await page.locator('#toast').innerText(), '')
    await notice.waitFor({ state: 'hidden' })
    await page.locator('[data-rtt]:not([data-rtt=unknown])').waitFor()
    await until(() => seat.sockets === 2 && !player.bot, 'same seat resumed')
    assert.equal(games.length, 1)
    assert.equal(seat.room.code, code)
    assert.equal(seat.id, first)
    assert.deepEqual(seat.issues, [])
    assert.deepEqual(await page.evaluate(() => window.feedback.taps), [10])
    for (const [w, h] of [
      [480, 270],
      [568, 320],
      [390, 844],
      [320, 568],
      [844, 390],
    ]) {
      await resize(w, h)
      await fit([
        '[data-menu]',
        '.mh-score',
        '[data-rtt]',
        '[data-fps]',
        '.mh-statuses span',
        '.mh-timers span',
      ])
      await shot('connected-' + w)
    }
    // Reduced motion keeps the announcement and skips the animated ring.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    tick.next = () => {
      player.cd[2] = 1
    }
    await page.locator('.mc-r.mc-cooling').waitFor()
    await page.waitForFunction(() => window.feedback.rings.length === 2)
    const quiet = await page.evaluate(() => window.feedback.rings[1])
    assert.equal(quiet.name, 'none')
    assert.match(quiet.text, /ready/)
    tick.next = (g) => g.down(opponent, player)
    await page.waitForFunction(() => window.feedback.taps.length === 2)
    assert.equal(player.score.kills, 1)
    await tap('[data-menu]')
    await tap('[data-settings-tab=display]')
    await tap('[data-show-fps]')
    await tap('[data-settings-tab=audio]')
    await tap('[data-mute]')
    await done()
    await page.locator('[data-fps]').waitFor({ state: 'detached' })
    await tap('.mc-q')
    await page.locator('.mc-q.mc-cooling').waitFor()
    await until(() => player.cd[0] > 0, 'confirmed a muted cast')
    assert.deepEqual(await page.evaluate(() => window.feedback.taps), [10, 10])
    console.log(
      'Loading states, FPS, settings, 10ms cast and kill, ready ring, reduced motion, high latency, same-seat recovery and muted cast passed at',
      new URL(site).origin,
    )
  },
  [844, 390],
  mobile,
  makeHost,
)
