// Built client + loopback host. One VIEW and LANG_ID per run, optionally CAPTURE=/absolute/path.
import assert from 'node:assert/strict'
import { isAbsolute } from 'node:path'
import { createGameServer } from '../server/index.ts'
import { MatchHistory } from '../server/history.ts'
import { hostRoom, openHub, seedGuestName } from './match-hub.mjs'
import { setHomeLanguage, setPlayMode } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'

const { VIEW = '568x320', LANG_ID = 'tw', MOBILE_WEBKIT, CAPTURE } = process.env
const webkit = MOBILE_WEBKIT === '1'
const shareName = { tw: /分享/, en: /share/i, cn: /分享/ }
assert(!process.env.SITE, 'Invite checks require the loopback test host')
assert(['568x320', '852x393', '1280x800'].includes(VIEW), 'Unknown VIEW')
assert(Object.hasOwn(shareName, LANG_ID), 'Unknown LANG_ID')
if (CAPTURE) {
  assert(isAbsolute(CAPTURE), 'CAPTURE must be an absolute directory')
  process.env.SHOTS = CAPTURE
}
const size = VIEW.split('x').map(Number)
const label = [webkit ? 'webkit' : 'chromium', VIEW, LANG_ID].join('-')

// Serve a fixed LAN advertisement even when the offline worker owns the fetch.
// Never navigate to this address. Replay only the returned query on loopback.
function inviteHost() {
  const game = createGameServer('dist', new MatchHistory(null))
  const { server } = game
  const [serve] = server.listeners('request')
  server.off('request', serve)
  server.on('request', (req, res) => {
    if (req.url !== '/lan') return serve.call(server, req, res)
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify({ primary: '192.0.2.1', port: server.address().port, rooms: [] }))
  })
  return game
}

function interceptSharing() {
  window.shares = []
  window.copies = []
  Object.defineProperties(navigator, {
    canShare: { value: () => true },
    share: { value: async (data) => void window.shares.push(data) },
    clipboard: { value: { writeText: async (text) => void window.copies.push(text) } },
  })
}

// Measure before tapping so Playwright cannot silently scroll a misplaced control into view.
async function checkActions(page, selectors) {
  const issues = await page.evaluate((selectors) => {
    const issues = []
    const boxes = new Map()
    for (const selector of selectors) {
      const el = document.querySelector(selector)
      if (!el) {
        issues.push(['missing', selector])
        continue
      }
      const r = el.getBoundingClientRect()
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      if (
        r.width < 43.9 || r.height < 43.9 || r.left < -0.5 || r.top < -0.5 ||
        r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5 || !el.contains(hit)
      )
        issues.push(['unreachable', selector, r.toJSON()])
      for (const [other, b] of boxes) {
        if (Math.max(b.left - r.right, r.left - b.right, b.top - r.bottom, r.top - b.bottom) < -0.5)
          issues.push(['overlap', selector, other])
      }
      boxes.set(selector, r)
    }
    return issues
  }, selectors)
  assert.deepEqual(issues, [])
}

async function checkDuelNames(page) {
  const labels = await page.locator('.ml-table.ml-duel').evaluate(async (table) => {
    const bounds = table.getBoundingClientRect()
    const names = [...table.querySelectorAll('.ml-seat-info bdi')]
    const clipped = []
    for (const top of [0, table.scrollHeight, 0]) {
      table.scrollTop = top
      await new Promise(requestAnimationFrame)
      for (const name of names) {
        const box = name.getBoundingClientRect()
        if (box.top < bounds.top - 0.5 || box.bottom > bounds.bottom + 0.5) clipped.push(name.textContent)
      }
    }
    return { count: names.length, clipped }
  })
  assert.deepEqual(labels, { count: 2, clipped: [] })
}

async function share(page, tap, selector, code, party) {
  assert.match(code, /^\d{4}$/)
  const button = page.locator(selector)
  assert.equal(await button.and(page.getByRole('button', { name: shareName[LANG_ID] })).count(), 1, selector)
  await tap(selector)
  await page.waitForFunction(() => window.shares.length)
  const shares = await page.evaluate(() => window.shares.splice(0))
  assert.equal(shares.length, 1)
  const url = new URL(shares[0].url)
  assert.equal(url.hostname, '192.0.2.1')
  assert.equal(url.search, '?join=' + code + (party ? '&party=' + party : ''))
  assert.equal(url.hash, '')
  return url.search
}

await playTest(
  'share-invites',
  async ({ page, site, tap, shot, newContext, watch, ready }) => {
    const capture = (name, p = page) => shot(label + '-' + name, p)
    await page.addInitScript(interceptSharing)
    await page.evaluate(interceptSharing)
    await setHomeLanguage(page, LANG_ID)
    await hostRoom(page, 'duel', 'InviteHost')
    const room = await page.locator('.ml-code b').innerText()
    const qr = await page.locator('.ml-invitation .ml-url').textContent()
    assert.equal(new URL(qr).search, '?room=' + room)
    await capture('room')
    await checkActions(page, [
      '.ml-head .ml-back', '[name=battlefield]', '[data-share-invite]',
      size[0] < 960 ? '.ml-qr-open' : '.ml-qr-zoom', '[data-room-action=start]',
    ])
    const roomQuery = await share(page, tap, '[data-share-invite]', room)

    const context = await newContext(...size)
    try {
      const guest = await context.newPage()
      const press = (selector) => tap(selector, 0, guest)
      guest.setDefaultTimeout(18000)
      watch(guest)
      await guest.addInitScript(interceptSharing)
      await guest.addInitScript((lang) => {
        const key = 'milky-honor.preferences.1'
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ lang, muted: true }))
        window.connections = []
        window.WebSocket = class extends WebSocket {
          constructor(...args) {
            super(...args)
            window.connections.push(this.url)
          }
        }
      }, LANG_ID)
      const launch = async (path, selector) => {
        await guest.goto(site + path)
        await ready(guest)
        await guest.locator(selector).waitFor()
        assert.equal(new URL(guest.url()).search, '', 'Invite query must be consumed')
      }

      await launch('?join=0042', '.ml-join input')
      assert.equal(await guest.locator('.ml-join input').inputValue(), '0042')
      assert.deepEqual(await guest.evaluate(() => window.connections), [])
      await capture('join', guest)
      await guest.reload()
      await ready(guest)
      await guest.locator('body[data-page=home] #menu [data-act=rooms]').waitFor()
      assert.equal(await guest.locator('.ml-lobby, .rq-hub[open]').count(), 0)

      // Even with a saved alias, wait for Join and ignore legacy destinations.
      await guest.evaluate(seedGuestName, 'InviteGuest')
      await launch(roomQuery, '.ml-join button:enabled')
      assert.equal(await guest.locator('.ml-join input').inputValue(), room)
      assert.equal(await guest.locator('[data-room-name]').innerText(), 'InviteGuest')
      assert.deepEqual(await guest.evaluate(() => window.connections), [])
      const host = new URL(site).host
      const legacy = '&server=' + encodeURIComponent('ws://' + host + '/legacy')
      await launch('play.html' + roomQuery + legacy, '.ml-join button:enabled')
      assert.equal(await guest.locator('[data-room-name]').innerText(), 'InviteGuest')
      assert.equal(await guest.locator('.ml-local').innerText(), host)
      assert.equal(await guest.locator('.ml-settings input').count(), 0)
      assert.equal(await guest.locator('.ml-join input').inputValue(), room)
      await capture('confirm', guest)
      assert.deepEqual(await guest.evaluate(() => window.connections), [])
      await press('.ml-join button')
      assert.equal(await guest.locator('.ml-code b').innerText(), room)
      assert.deepEqual(await guest.evaluate(() => window.connections), ['ws://' + host + '/ws'])
      await page.locator('.ml-seat-info bdi', { hasText: 'InviteGuest' }).waitFor()
      await checkDuelNames(page)
      await press('.ml-head .ml-back')
      await tap('.ml-head .ml-back')
      await page.locator('.hub-actions').waitFor()

      await openHub(page, 'aram')
      await setPlayMode(page, 'online')
      await tap('[data-act=party-aram]')
      await tap('[data-queue-create]')
      await page.locator('[data-queue-start]:enabled').waitFor()
      const code = await page.locator('.rq-share strong').innerText()
      await capture('party')
      await checkActions(page, [
        '.rq-top [data-dismiss]', '[data-queue-copy]', '[data-queue-share]',
        '[data-queue-leave]', '[data-queue-find]',
      ])
      const partyQuery = await share(page, tap, '[data-queue-share]', code, 'aram')
      await tap('[data-queue-copy]')
      assert.deepEqual(await page.evaluate(() => window.copies), [code])

      await launch('play.html' + partyQuery, '[data-queue-join]:enabled')
      assert.equal(await guest.locator('[data-queue-code]').inputValue(), code)
      await capture('party-join', guest)
      await press('[data-queue-join]')
      await guest.locator('.rq-party').waitFor()
      assert.equal(await guest.locator('.rq-share strong').innerText(), code)
      await page.locator('.rq-roster bdi').nth(1).waitFor()
      await press('[data-queue-leave]')

      await launch('?join=0042&party=ranked' + legacy + '&server=invalid', '.rq-hub[data-guest] [data-queue-practice]')
      await capture('ranked-guest', guest)
    } finally {
      await context.close()
    }
  },
  size,
  webkit,
  inviteHost,
  { mouse: VIEW === '1280x800' },
)
