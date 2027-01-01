// Built dist: VIEW=568x320 LANG_ID=en CAPTURE=/tmp/rooms node --import tsx scripts/room-entry.mjs
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { tr } from '../src/i18n.ts'
import { decodeReply, VERSION } from '../src/net/protocol.ts'
import { words } from '../src/ui/lobby/words.ts'
import { playTest } from './play-test.mjs'
import { rotateCheck } from './rotation.mjs'
import { socialFixture } from './social-fixture.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Room entry requires loopback')
const view = process.env.VIEW || '852x393'
const lang = process.env.LANG_ID || 'tw'
const webkit = process.env.MOBILE_WEBKIT === '1'
const locales = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }
assert(['568x320', '852x393', '390x844', '1280x800', '1440x900'].includes(view), view)
assert(Object.hasOwn(locales, lang), lang)
if (process.env.CAPTURE) process.env.SHOTS = process.env.CAPTURE
const run = `room-entry-${webkit ? 'webkit' : 'chromium'}-${view}-${lang}`
const [width, height] = view.split('x').map(Number)
const portrait = height > width
const mouse = width >= 1280
const insets = portrait ? { top: 59, bottom: 34 } : view === '852x393' ? { left: 59, right: 59, bottom: 21 } : {}
const guest = 'TableGuest'

function layout(panel, { insets, populated, available }) {
  const issues = []
  const safe = {
    top: insets.top || 0,
    left: insets.left || 0,
    right: innerWidth - (insets.right || 0),
    bottom: innerHeight - (insets.bottom || 0),
  }
  const targets = new Map()
  function check(node, bounds) {
    const name = node.className || node.tagName
    const r = node.getBoundingClientRect()
    if (
      !r.width || !r.height || r.top < bounds.top - 1 || r.bottom > bounds.bottom + 1 ||
      r.left < bounds.left - 1 || r.right > bounds.right + 1
    ) issues.push(['outside bounds', name, r.toJSON()])
    if (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1)
      issues.push(['clipping', name, node.scrollWidth - node.clientWidth, node.scrollHeight - node.clientHeight])
    if (node.matches('button, input')) {
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      if (node.disabled || Math.min(r.width, r.height) < 43.9 || !node.contains(hit))
        issues.push(['unreachable', name, r.toJSON()])
      for (const [other, box] of targets) {
        if (Math.max(r.left - box.right, box.left - r.right, r.top - box.bottom, box.top - r.bottom) < -1)
          issues.push(['overlap', name, other.className])
      }
      targets.set(node, r)
    }
    return r
  }
  const frame = check(panel, safe)
  const setup = panel.querySelector(':scope > .ml-head + .ml-setup.ml-actions')
  if (!setup || panel.querySelectorAll('.ml-setup, .ml-actions').length !== 1)
    return [...issues, 'expected one action column after the header']
  const head = check(panel.querySelector('.ml-head'), frame)
  const column = check(setup, frame)
  if (head.bottom > column.top + 1) issues.push('header overlaps actions')
  const rect = (selector) => check(setup.querySelector(selector), column)
  const key = rect(':scope > .ml-key')
  const row = rect(':scope > .ml-join')
  for (const node of panel.querySelectorAll('.ml-head .ml-title, .ml-head button')) check(node, head)
  const code = check(setup.querySelector('.ml-join input'), row)
  const join = check(setup.querySelector('.ml-join button'), row)
  const host = rect(':scope > button.ml-to-hub')
  if (key.bottom > row.top + 1 || row.bottom > host.top + 1) issues.push('action rows overlap')
  const style = getComputedStyle(setup)
  const px = (prop) => parseFloat(style[prop]) || 0
  const left = column.left + px('borderLeftWidth') + px('paddingLeft')
  const right = column.right - px('borderRightWidth') - px('paddingRight')
  if (Math.abs(host.left - left) > 1 || Math.abs(host.right - right) > 1)
    issues.push('host action does not span column')
  const info = setup.querySelector(':scope > .ml-local-info')
  if (!info) return [...issues, 'missing discovery container']
  if (populated) {
    const list = check(info, column)
    const nearby = info.querySelector(':scope > .ml-nearby')
    const chips = check(nearby, list)
    const label = nearby.previousElementSibling
    if (!label || label.textContent.trim() !== available) issues.push('missing localized Open rooms label')
    else if (check(label, list).bottom > chips.top + 1) issues.push('label overlaps rooms')
    if (list.top < row.bottom - 1 || list.bottom > host.top + 1) issues.push('rooms outside action order')
    for (const chip of nearby.children) {
      if (!chip.matches('button.ml-shortcut')) issues.push('unexpected room control')
      check(chip, chips)
    }
  } else {
    if (info.getClientRects().length) issues.push('empty discovery still occupies space')
    if (host.top - row.bottom > px('rowGap') + 1) issues.push(['empty list gap', host.top - row.bottom])
  }
  if (Math.abs(code.top - join.top) > 1 || Math.abs(code.bottom - join.bottom) > 1 || code.right > join.left)
    issues.push(['misaligned code and Join', code.toJSON(), join.toJSON()])
  if (host.top < join.bottom || Math.abs(code.left - host.left) > 1 || Math.abs(join.right - host.right) > 1)
    issues.push(['misaligned host action', host.toJSON(), code.toJSON(), join.toJSON()])
  return issues
}

// The guest account and history live only in memory. Discovery uses the real /lan directory.
const cloud = socialFixture()
await playTest(
  run,
  async ({ page, site, b, watch, shot, ready }) => {
    const { origin, host } = new URL(site)
    const blocked = []
    async function open(p, fine) {
      p.setDefaultTimeout(45000)
      p.setDefaultNavigationTimeout(60000)
      await p.route((url) => /^https?:$/.test(url.protocol) && url.origin !== origin, (route) => {
        blocked.push(route.request().url())
        return route.abort()
      })
      await p.routeWebSocket((url) => url.origin !== 'ws://' + host, (socket) => {
        blocked.push(socket.url())
        return socket.close()
      })
      await p.addInitScript(
        ({ lang, guest, insets }) => {
          localStorage.setItem('milky-honor.preferences.1', JSON.stringify({
            lang, name: guest, hero: 'frog', muted: true, quality: 'battery', fpsCap: 30,
          }))
          document.addEventListener('DOMContentLoaded', () => {
            for (const [edge, px] of Object.entries(insets))
              document.documentElement.style.setProperty('--safe-' + edge, px + 'px')
          })
        },
        { lang, guest, insets },
      )
      await p.goto(site)
      await ready(p)
      await p.locator('#menu [data-act=settings][data-phase=guest]').waitFor()
      const rooms = p.locator('#menu [data-act=rooms]')
      if (fine) await rooms.click()
      else await rooms.tap()
      await p.locator('.ml-entry').waitFor()
      await ready(p)
      assert.deepEqual(
        await p.evaluate(() => [innerWidth, innerHeight, matchMedia('(pointer: fine)').matches]),
        [width, height, fine],
      )
      assert.equal(await p.locator('.ml-lobby').getAttribute('lang'), locales[lang])
    }

    await open(page, mouse)
    let visible = page
    if (portrait) {
      await rotateCheck(page, lang)
      await shot(run + '-rotate')
      await page.locator('.rotate-view[open] [data-rotate-exit]').tap()
      await page.locator('#menu [data-act=rooms]').waitFor()
      assert.equal(await page.locator('body[data-rotate], .rotate-view[open]').count(), 0)
      // Keep the touch guard intact. A separate mouse window exposes the upright layout.
      visible = await b.newPage({ viewport: { width, height }, hasTouch: false })
      watch(visible)
      await open(visible, true)
    }
    const panel = visible.locator('.ml-entry')
    const pin = panel.locator('.ml-join input')
    const capture = async (state, value) => {
      await shot(run + '-' + state, visible)
      assert.equal(await visible.locator('body[data-rotate], .rotate-view[open]').count(), 0)
      assert.equal(await panel.locator('input').count(), 1, 'Only the room code is editable')
      assert.equal(await panel.locator('textarea, select, [contenteditable=true], .ml-switch, .ml-network').count(), 0)
      assert.equal(await panel.locator(
        '.ml-player, .ml-portrait, .ml-identity, [data-room-name], .ml-note, #ml-voice-notice, .ml-local, .ml-or',
      ).count(), 0)
      const rendered = (await panel.innerText()).toLowerCase()
      assert.doesNotMatch(rendered, /伺服器|服务器|server|暱稱|昵称|nickname/)
      for (const text of [guest, host])
        assert(!rendered.includes(text.toLowerCase()), 'Unexpected entry text: ' + text)
      assert.equal(await pin.inputValue(), value)
      const issues = await panel.evaluate(layout, {
        insets, populated: state === 'populated', available: tr(lang, words.available),
      })
      assert.deepEqual(issues, [], state + ' ' + JSON.stringify(issues))
    }
    assert.equal(await pin.getAttribute('aria-label'), tr(lang, words.code))
    assert.equal(await panel.locator('.ml-key').innerText(), tr(lang, words.byCode))
    assert.equal(await pin.getAttribute('inputmode'), 'text')
    assert.equal(await pin.getAttribute('autocapitalize'), 'characters')
    assert.equal(await pin.getAttribute('maxlength'), '6')
    assert.equal(await panel.locator('.ml-shortcut').count(), 0)
    await capture('empty', '')
    await pin.fill('a04b2z')
    assert.equal(await pin.inputValue(), 'A04B2Z')
    await pin.blur()

    // Add a room without leaving the panel. The next poll must preserve the manual code.
    const peer = new WebSocket('ws://' + host + '/ws', { origin })
    try {
      await once(peer, 'open')
      peer.send(JSON.stringify({
        v: VERSION, type: 'create', mode: 'classic',
        pick: { hero: 'rabbit', lane: 'mid', team: 0, spell: 'flash', name: 'TableHost' },
      }))
      const [data, isBinary] = await once(peer, 'message', { signal: AbortSignal.timeout(10000) })
      const reply = decodeReply(isBinary ? data : data.toString())
      assert.equal(reply.type, 'room')
      const shortcut = panel.locator(`.ml-nearby > .ml-shortcut[data-room="${reply.room.code}"]`)
      await shortcut.waitFor()
      assert.equal(await shortcut.locator('b').innerText(), reply.room.code)
      await capture('populated', 'A04B2Z')
    } finally {
      peer.close()
    }
    cloud.check()
    assert.deepEqual(blocked, [])
  },
  [width, height],
  webkit,
  cloud.start,
  { mouse, skipBoot: true, softwareCompositing: true },
)
