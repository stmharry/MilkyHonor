// One real guest and a socket holding a Classic room open for the public TV.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { WebSocket } from 'ws'
import { hostPolicy } from '../server/access.ts'
import { Auth } from '../server/auth.ts'
import { createHost } from '../server/http.ts'
import { tr, tx } from '../src/i18n.ts'
import { VERSION } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { itemList } from '../src/sim/items.ts'
import { words } from '../src/ui/lobby/words.ts'
import { playTest } from './play-test.mjs'
import { rotateCheck } from './rotation.mjs'

if (process.env.SITE || process.env.ROOM_SERVER) throw Error('Prestige rooms require loopback')

const webkit = process.env.MOBILE_WEBKIT === '1'
const locales = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }
const languages = (process.env.LANGS || 'tw,en,cn').split(',')
for (const lang of languages) assert(Object.hasOwn(locales, lang), 'Unknown language ' + lang)
const defaults = '390x844,430x932,844x390,568x320,1200x720,1440x900'
const views = (process.env.VIEWS || defaults).split(',').map((view) => {
  assert.match(view, /^[1-9]\d*x[1-9]\d*$/)
  return view.split('x').map(Number)
})
const landscape = [844, 390]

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

// Check the actual gold fill against the shared token, independent of its palette.
function geometry({ primary, controls, top, bottom }) {
  const issues = []
  const boxes = new Map()
  for (const name of document.querySelectorAll('[data-cast-seat] bdi')) {
    const font = parseFloat(getComputedStyle(name).fontSize)
    if (name.scrollWidth > name.clientWidth + 1 && name.clientWidth < 4 * font)
      issues.push(['player name squeezed by lane or hero', name.clientWidth, name.scrollWidth])
  }
  for (const selector of [primary, ...controls]) {
    const el = document.querySelector(selector)
    if (!el) {
      issues.push(['missing', selector])
      continue
    }
    const r = el.getBoundingClientRect()
    const font = parseFloat(getComputedStyle(el).fontSize)
    // The compact invite hides its text and keeps an accessible icon button.
    const icon = font === 0 && el.getAttribute('aria-label') && el.querySelector('svg')?.getBoundingClientRect().width
    if (!icon && font < (el.matches('input') ? 16 : 12)) issues.push(['small type', selector, font])
    if (
      el.disabled || r.width < 43.9 || r.height < 43.9 ||
      r.left < -0.5 || r.right > innerWidth + 0.5 ||
      r.top < top - 0.5 || r.bottom > innerHeight - bottom + 0.5 ||
      !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    ) issues.push(['unreachable', selector, r.toJSON()])
    for (const [other, box] of boxes) {
      if (Math.max(box.left - r.right, r.left - box.right, box.top - r.bottom, r.top - box.bottom) < -0.5)
        issues.push(['overlap', selector, other])
    }
    boxes.set(selector, r)
    if (selector === primary) {
      const sample = document.createElement('span')
      sample.hidden = true
      sample.style.backgroundImage = 'var(--ui-primary)'
      el.append(sample)
      const expected = getComputedStyle(sample).backgroundImage
      sample.remove()
      if (expected === 'none' || getComputedStyle(el).backgroundImage !== expected)
        issues.push(['missing primary fill', selector])
    }
  }
  return issues
}

async function exercise({ page, site, ready, shot, tap, resize }, lang) {
  const find = (selector) => page.locator(selector)
  const guard = find('.rotate-view[open]')
  const viewport = async (width, height) => {
    const insets = height >= width ? { top: 59, bottom: 34 } : { top: 0, bottom: 0 }
    await resize(width, height)
    await page.evaluate(({ top, bottom }) => {
      const style = document.documentElement.style
      style.setProperty('--safe-top', top + 'px')
      style.setProperty('--safe-bottom', bottom + 'px')
    }, insets)
    return insets
  }
  const capture = async (stage, primary, ...controls) => {
    for (const [width, height] of views) {
      const guarded = height >= width && stage !== 'tv'
      const name = [webkit ? 'webkit' : 'chromium', lang, width + 'x' + height, stage].join('-')
      const insets = await viewport(width, height)
      await guard.waitFor({ state: guarded ? 'visible' : 'detached' })
      await ready()
      await shot(name + (guarded ? '-rotate' : ''))
      assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight]), [width, height], name)
      if (guarded) {
        await rotateCheck(page, lang)
      } else {
        assert.equal(await find('body[data-rotate], .rotate-view[open]').count(), 0, name)
        const issues = await page.evaluate(geometry, { primary, controls, ...insets })
        assert.deepEqual(issues, [], name + ' ' + JSON.stringify(issues))
      }
    }
    // Keep the real Join, Ready and Leave gestures even on portrait-only reruns.
    if (stage !== 'tv' && (await guard.count())) {
      await viewport(...landscape)
      await guard.waitFor({ state: 'detached' })
    }
  }

  await resize(...landscape)
  await page.evaluate((lang) => {
    localStorage.setItem(
      'milky-honor.preferences.1',
      JSON.stringify({ lang, muted: true, mode: 'classic', name: 'TableGuest' }),
    )
  }, lang)
  await page.goto(site)
  await ready()
  await tap('#menu [data-act=rooms]')
  await ready()
  const code = await find('.ml-shortcut b').innerText()
  assert.match(code, /^\d{4}$/)
  assert.equal(await find('.ml-lobby').getAttribute('lang'), locales[lang])
  assert.equal((await find('.ml-title').textContent()).trim(), tr(lang, words.joinRoom))
  const entry = find('.ml-entry')
  const pin = find('.ml-join input')
  assert.equal(await find('.ml-entry :is(.ml-network, .ml-switch, [contenteditable], textarea, select)').count(), 0)
  assert.equal(await find('.ml-entry input').count(), 1)
  assert.equal(await entry.locator('.ml-player, [data-room-name], [data-room-claim], .ml-local, #ml-voice-notice, .ml-note').count(), 0)
  assert(!(await entry.innerText()).includes(new URL(site).host))
  assert(await entry.locator('.ml-setup.ml-actions .ml-key').isVisible())
  assert(await entry.locator(`.ml-local-info .ml-nearby > .ml-shortcut[data-room="${code}"]`).isVisible())
  assert(await pin.isEditable())
  assert.equal(await pin.getAttribute('aria-label'), tr(lang, words.code))
  assert.equal(await pin.getAttribute('inputmode'), 'numeric')
  assert.equal(await pin.getAttribute('maxlength'), '4')
  await pin.fill(code)
  await pin.blur()
  await capture('join', '.ml-join button', '.ml-entry .ml-back', '.ml-to-hub', '.ml-join input')
  assert.equal(await pin.inputValue(), code)
  await tap('.ml-join button')

  assert.equal(await find('.ml-code b').innerText(), code)
  assert.equal(await find('.ml-mine bdi').innerText(), 'TableGuest')
  assert.equal(await find('.ml-seat bdi').filter({ hasText: /^TableHost$/ }).count(), 1)
  for (const team of ['.ml-blue', '.ml-red'])
    assert.equal(await find('.ml-table.ml-classic ' + team + ' .ml-seat').count(), 5)
  assert.equal(await find('[data-room-action=ready]').getAttribute('aria-label'), tr(lang, words.ready))
  await tap('[data-room-action=ready]')
  const unready = '[data-room-action=unready]'
  await find(unready).waitFor()
  await capture('lobby', unready, '.ml-room .ml-back', '.ml-room .ml-invite')
  assert.equal(await find(unready).getAttribute('aria-label'), tr(lang, words.unready))
  assert.equal(await find('.ml-code b').innerText(), code)
  assert.equal(await find('.ml-mine bdi').innerText(), 'TableGuest')
  await tap('.ml-room .ml-back')
  await find('.ml-join input').waitFor()

  await page.goto(site + '?spectate=1&voice=0&room=' + code)
  await ready()
  await find('[data-cast-room]').waitFor()
  await tap('[data-cast-delay="0"]')
  await find('[data-cast-delay="10"]').waitFor()
  const seats = find('[data-cast-seat] bdi')
  await seats.filter({ hasText: /^TableHost$/ }).waitFor()
  assert.equal((await find('[data-cast-join]').textContent()).trim(), tx(lang, '進入觀戰', 'Watch', '进入观战'))
  assert.equal(await find('[data-cast-code]').inputValue(), code)
  assert.equal(await find('[data-cast-auto]').getAttribute('aria-pressed'), 'false')
  assert.equal(await find('[data-cast-voice]').getAttribute('aria-pressed'), 'false')
  await capture(
    'tv', '[data-cast-join]', '[data-cast-delay]', '[data-cast-code]',
    '[data-cast-auto]', '[data-cast-exit]', '[data-cast-voice]',
  )
  assert.equal(await find('[data-cast-room]').innerText(), code)
  for (const side of [0, 1])
    assert.equal(await find('.bd-teams [data-side="' + side + '"] [data-cast-seat]').count(), 5)
  assert.equal(await seats.filter({ hasText: /^TableGuest$/ }).count(), 0)
}

await playTest(
  'prestige-rooms',
  async (actions) => {
    const { site } = actions
    const url = new URL('/ws', site).href.replace(/^http/, 'ws')
    const host = new WebSocket(url, { origin: new URL(site).origin })
    try {
      await once(host, 'open')
      host.send(JSON.stringify({
        v: VERSION, type: 'create', mode: 'classic',
        pick: { hero: 'rabbit', lane: 'mid', team: 0, spell: 'flash', name: 'TableHost' },
      }))
      for (const lang of languages) await exercise(actions, lang)
    } finally {
      host.close()
    }
  },
  landscape,
  webkit,
  publicHost,
)
