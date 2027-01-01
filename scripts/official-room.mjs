import { decodeCommand } from '../src/net/protocol.ts'
// Run with node --import tsx scripts/official-room.mjs after building dist.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { webkit } from 'playwright'
import { Profile } from '../src/meta/profile.ts'
import { browser } from './browser.mjs'
import { openHub } from './match-hub.mjs'
import { setPlayMode } from './menu-actions.mjs'

const pages = new URL('https://www.stmharry.io/MilkyHonor/')
const host = 'honor-of-naiwa.stmharry.io'
const poison = 'server=wss://evil.example/ws'
const openRoom = { code: '7Q32Z1', phase: 'lobby', mode: 'classic', players: 2 }
const profile = new Profile({ getItem: () => null, setItem() {} }).save

// No route continues to the network. Each case gets a fresh browser store and account.
async function intercept(context, handle, errors, site, pendingStatus) {
  const sockets = []
  const first = Promise.withResolvers()
  let tickets = 0
  await context.routeWebSocket(/.*/, (socket) => {
    sockets.push(socket.url())
    socket.onMessage(first.resolve)
  })
  // WebKit also routes in-memory blob URLs. Only intercept network requests.
  await context.route((url) => /^https?:$/.test(url.protocol), (route, request) => {
    const url = new URL(request.url())
    if (url.href.startsWith(site.href)) {
      const file = url.pathname.slice(site.pathname.length) || 'index.html'
      return route.fulfill({ path: join(process.env.DIST || 'dist', file) })
    }
    if (url.origin !== 'https://' + host) {
      errors.push('Unexpected request ' + url.href)
      return route.abort()
    }
    const headers = { 'access-control-allow-origin': site.origin }
    const reply = (json) => route.fulfill({ headers, json })
    const key = request.method() + ' ' + url.pathname
    if (key === 'GET /lan')
      return reply({ public: true, primary: host, hostname: host, port: 443, rooms: [openRoom] })

    headers['access-control-allow-credentials'] = 'true'
    if (request.method() === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: {
          ...headers,
          'access-control-allow-methods': 'GET, POST, PUT',
          'access-control-allow-headers': 'content-type, x-milky-account',
        },
      })
    const user = { id: 'a'.repeat(24), name: handle || 'Private Name', picture: '' }
    const identity = handle === undefined ? { user: null } : { user, handle, needsHandle: !handle }
    if (key === 'GET /auth/status')
      return Promise.resolve(pendingStatus).then(() => reply({ enabled: true, ...identity }))
    if (key === 'GET /api/ranked/status') return reply({ queues: { ranked: 0, aram: 0 } })
    if (key === 'GET /api/profile') return reply({ ...identity, profile, revision: 1, updatedAt: 1 })
    if (key === 'GET /api/account/social') return reply({ ok: false, error: 'unavailable' })
    if (key === 'GET /api/account/name') return reply({ valid: true, available: true })
    if (key === 'POST /api/account/name') {
      handle = request.postDataJSON().name
      return reply({ handle })
    }
    if (key === 'POST /auth/room') {
      tickets++
      return reply({ ticket: 't'.repeat(43) })
    }
    return route.fulfill({ status: 404, headers })
  })
  return {
    idle() {
      assert.equal(tickets, 0, 'Unexpected room ticket before confirmation')
      assert.deepEqual(sockets, [], 'Unexpected socket before confirmation')
    },
    async command() {
      const timer = setTimeout(() => first.reject(Error('Missing initial room command')), 10_000)
      try {
        const message = decodeCommand(await first.promise)
        const route = message.type === 'create' ? 'create=1' : 'room=' + message.code
        assert.deepEqual(sockets, ['wss://' + host + '/ws?' + route])
        assert.equal(tickets, handle ? 1 : 0)
        return message
      } finally {
        clearTimeout(timer)
      }
    },
  }
}

async function check({ action, query = poison, guest = 'RiverMint', handle, code, site = pages, slowLogin }) {
  const context = await engine.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 800 } })
  const errors = []
  const login = slowLogin ? Promise.withResolvers() : undefined
  try {
    const wire = await intercept(context, handle, errors, site, login?.promise)
    const page = await context.newPage()
    page.setDefaultTimeout(18_000)
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript((name) => {
      const prefs = { lang: 'en', hero: 'frog', muted: true, name }
      localStorage.setItem('milky-honor.preferences.1', JSON.stringify(prefs))
      localStorage.setItem('honor-of-milky.server', 'wss://legacy.example/ws')
      localStorage.setItem('honor-of-milky.nickname', 'OldReed')
    }, guest)
    const profileLoaded = action === 'invite' && handle
      ? page.waitForEvent('requestfinished', { timeout: 60_000, predicate: (request) => request.method() === 'GET' &&
          request.url() === 'https://' + host + '/api/profile' })
      : undefined
    await page.goto(new URL(query ? '?' + query : '', site).href)
    await page.locator('#loading').waitFor({ state: 'hidden', timeout: 60_000 })
    assert(!new URL(page.url()).searchParams.has('server'))
    const welcome = page.locator('dialog[data-handle-welcome][open]')
    if (action !== 'invite' && handle !== undefined)
      await page.locator('#menu [data-signed-in][data-phase=synced]').waitFor()
    async function dismissWelcome() {
      await welcome.locator('[data-dismiss]').click()
      await welcome.waitFor({ state: 'hidden' })
    }
    if (handle === null) await dismissWelcome()

    const expected = handle === null ? 'MoonKoi' : handle || guest || 'Milky Frog'
    const entry = page.locator('.ml-entry')
    async function checkCard() {
      assert.equal(await entry.locator(
        '.ml-network, .ml-switch, .ml-local, .ml-player, .ml-identity, [data-room-name], ' +
        '[data-room-claim], #ml-voice-notice, [contenteditable]',
      ).count(), 0)
      const text = await entry.innerText()
      assert.doesNotMatch(text, /evil\.example|legacy\.example|OldReed|Private Name|Voice services|\bPlayer\b|\bServer\b/i)
      for (const value of [host, guest, expected]) if (value) assert(!text.includes(value), text)
    }
    async function capture(name) {
      if (!process.env.CAPTURE) return
      await page.locator('#loading').waitFor({ state: 'hidden', timeout: 60_000 })
      await mkdir(process.env.CAPTURE, { recursive: true })
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: join(process.env.CAPTURE, name + '.png'), animations: 'disabled' })
    }
    async function claimName(submit) {
      const original = await submit.elementHandle()
      async function unchanged() {
        assert(await submit.evaluate((node, before) => node === before, original))
        if (code) assert.equal(await entry.locator('.ml-actions .ml-join input').inputValue(), code)
        await checkCard()
        wire.idle()
      }
      await unchanged()
      await submit.click()
      await dismissWelcome()
      await unchanged()
      await submit.click()
      await welcome.locator('[data-account-name]').fill(expected)
      await welcome.locator('[data-handle-feedback][data-state=available]').waitFor()
      wire.idle()
      await welcome.locator('[data-handle-confirm]').click()
      await welcome.waitFor({ state: 'hidden' })
      await unchanged()
    }
    if (action === 'create') {
      await openHub(page, 'duel')
      await setPlayMode(page, 'custom')
      wire.idle()
      await page.locator('.launch[data-act=create]').click()
      if (handle === null) {
        const create = entry.locator('.ml-actions .ml-gold')
        await create.waitFor()
        assert.equal(await entry.locator('.ml-choice').getAttribute('data-battlefield'), 'duel')
        await capture('create')
        await claimName(create)
        assert.equal(await entry.locator('input').count(), 0)
        await create.click()
      }
    } else {
      if (action !== 'invite') await page.locator('#menu [data-act=rooms]').click()
      const input = entry.locator('.ml-actions .ml-join input')
      const join = entry.locator('.ml-actions .ml-join button')
      await input.waitFor()
      assert.equal(await entry.locator('input').count(), 1)
      await checkCard()
      if (action === 'invite') await entry.locator('.ml-invited').waitFor()
      assert.equal(await input.inputValue(), action === 'invite' ? code : '')
      if (action === 'manual' && handle === undefined) {
        await input.fill(code.slice(0, 3))
        await input.press('Enter')
        wire.idle()
      }
      if (action === 'manual') {
        await input.fill(code.toLowerCase())
        assert.equal(await input.inputValue(), code)
      }
      if (handle === null) {
        // Dismissing a shortcut's name prompt must preserve the code typed by hand.
        await entry.locator(`.ml-shortcut[data-room="${openRoom.code}"]`).click()
        await dismissWelcome()
        assert.equal(await input.inputValue(), code)
        await claimName(join)
        assert.equal(await input.inputValue(), code)
      }
      if (login) {
        const pendingJoin = await join.elementHandle()
        await join.click()
        wire.idle()
        login.resolve()
        // A changed identity must reset the pending form before a second Join.
        await pendingJoin.waitForElementState('hidden')
      }
      if (profileLoaded) {
        await profileLoaded
        await checkCard()
      }
      if (action === 'invite' && code === '0234') await capture('invited')
      if (action === 'invite') assert.equal(await input.inputValue(), code)
      const target = action === 'shortcut' ? entry.locator(`.ml-shortcut[data-room="${code}"]`) : join
      await target.waitFor()
      wire.idle()
      if (action === 'manual' && handle === undefined) await input.press('Enter')
      else await target.click()
    }
    const message = await wire.command()
    assert.equal(message.type, action === 'create' ? 'create' : 'join')
    assert.equal(message.pick.name, expected)
    if (action === 'create') assert.equal(message.mode, 'duel')
    else assert.equal(message.code, code)
    assert.deepEqual(errors, [])
    console.log('Official room passed', action, code ?? message.mode, expected)
  } finally {
    login?.resolve()
    await context.close()
  }
}

const engine = process.env.MOBILE_WEBKIT === '1'
  ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
  : await browser({ softwareCompositing: true })
console.log(engine.browserType().name(), engine.version())
try {
  await check({ action: 'manual', code: '0AB2CD' })
  await check({ action: 'invite', query: 'join=43A21&' + poison, code: '43A21' })
  await check({ action: 'invite', query: 'room=98Z76J&' + poison + '&server=bad', code: '98Z76J', guest: '' })
  await check({ action: 'shortcut', code: openRoom.code, query: '', guest: '' })
  await check({ action: 'shortcut', code: openRoom.code, handle: 'PondFox' })
  await check({ action: 'create' })
  await check({ action: 'create', handle: 'PondFox' })
  await check({ action: 'create', query: '', guest: '' })
  await check({ action: 'manual', code: '4567', handle: null })
  await check({ action: 'create', handle: null })
  await check({ action: 'invite', query: 'join=0234&' + poison, code: '0234', handle: 'PondFox' })
  await check({ action: 'invite', query: 'room=0011&' + poison, code: '0011', handle: 'PondFox', slowLogin: true })
  await check({
    action: 'invite', query: 'room=3210&' + poison, code: '3210',
    site: new URL('https://stmharry.github.io/MilkyHonor/'),
  })
} finally {
  await engine.close()
}
