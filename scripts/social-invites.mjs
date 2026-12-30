// After npm run build: [MOBILE_WEBKIT=1] [CAPTURE=/absolute/path]
// VIEW=390x844 LANG_ID=en node --import tsx scripts/social-invites.mjs
import assert from 'node:assert/strict'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { homeEntry, hostRoom, openHub } from './match-hub.mjs'
import { setPlayMode } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'
import { signatureHost } from './signature-host.mjs'

const { VIEW = '852x393', LANG_ID = 'tw', MOBILE_WEBKIT, CAPTURE } = process.env
const locales = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }
assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Social sessions require loopback')
assert(['568x320', '852x393', '1440x900', '390x844'].includes(VIEW), 'Unknown VIEW')
assert(Object.hasOwn(locales, LANG_ID), 'Unknown LANG_ID')
if (CAPTURE) {
  assert(isAbsolute(CAPTURE), 'CAPTURE must be an absolute directory')
  process.env.SHOTS = CAPTURE
}
const webkit = MOBILE_WEBKIT === '1'
const label = [webkit ? 'webkit' : 'chromium', VIEW, LANG_ID].join('-')
const size = VIEW.split('x').map(Number)
const portrait = size[0] < size[1]
const side = VIEW === '852x393' ? 59 : 0
const landscape = portrait ? [size[1], size[0]] : size
const sender = { id: 'a'.repeat(24), name: 'MoonReed', picture: '' }
const recipient = { id: 'b'.repeat(24), name: 'PondFox', picture: '' }
const drawer = 'dialog[data-social][open]'
const banner = 'body[data-page=home] #menu [data-invite-banner]'
const accept = banner + ' [data-invite-join]'

async function run({ page, site, newContext, tap, ready, watch, shot }, fixture) {
  // Each player needs its own GL queue. A cold software renderer on the
  // second phone must not hold up the host's presence heartbeats.
  const other = await newContext(...size, { separateDevice: true })
  const guest = await other.newPage()
  watch(guest)
  const endpoint = site + 'api/account/social'
  const social = (method) => (r) => r.url() === endpoint && r.request().method() === method
  const refresh = social('GET')
  const check = async (response, user) => {
    assert.equal(response.status(), 200, user.name + ' social response')
    assert.equal(await response.request().headerValue('x-milky-account'), user.id)
    const reply = await response.json()
    assert.equal(reply.ok, true, reply.error)
    return reply.state
  }
  async function enter(p, user, friend, cookie) {
    p.setDefaultTimeout(45000)
    await p.context().addCookies([{ ...cookie, url: site, httpOnly: true }])
    await p.addInitScript((lang) => {
      localStorage.setItem(
        'milky-honor.preferences.1',
        JSON.stringify({ lang, muted: true, quality: 'battery', fpsCap: 30 }),
      )
    }, LANG_ID)
    const [response] = await Promise.all([
      p.waitForResponse(refresh, { timeout: 60000 }),
      p
        .waitForResponse((r) => r.url() === site + 'auth/status')
        .then(async (r) => {
          assert.equal(r.status(), 200, user.name + ' auth status')
          assert((await r.json()).user?.id === user.id, user.name + ' session must be active')
        }),
      p.goto(site, { timeout: 60000 }),
    ])
    const state = await check(response, user)
    assert.deepEqual(
      state.friends.map((f) => f.name),
      [friend.name],
    )
    await ready(p)
    if (side)
      await p.addStyleTag({
        content: ':root { --safe-left: 59px; --safe-right: 59px; --safe-bottom: 21px }',
      })
    await p.locator('#menu [data-act=settings][data-phase=synced][data-signed-in]').waitFor()
    assert.equal(await p.locator('html').getAttribute('lang'), locales[LANG_ID])
  }
  async function post(p, user, selector, action) {
    const [response] = await Promise.all([p.waitForResponse(social('POST')), tap(selector, 0, p)])
    assert.deepEqual(response.request().postDataJSON(), action)
    await check(response, user)
  }
  async function invite(kind, mode) {
    const capture = (stage, p) => shot([label, kind, stage].join('-'), p)
    const codeLabel = kind === 'room' ? '.ml-code b' : '.rq-share strong'
    const names = kind === 'room' ? '.ml-seat-info bdi' : '.rq-roster bdi'
    const code = await page.locator(codeLabel).innerText()
    assert.match(code, /^\d{4}$/)
    await guest.locator(homeEntry).waitFor()
    assert(await guest.locator(banner).isHidden())
    // The PWA offer may still be eligible while an invitation owns its
    // track. Exercise that layout even without a native install event.
    const install = guest.locator('#menu .install-space')
    await install.evaluate((el, hidden) => { el.hidden = hidden }, kind !== 'room')
    await tap(`[data-invite-friends="${kind}"]`)
    const send = drawer + ` [data-invite-to="${recipient.name}"]:enabled`
    await page.locator(send).waitFor()
    assert(
      await page.locator(send).evaluate((button) => {
        const r = button.getBoundingClientRect()
        return (
          r.width >= 43.9 &&
          r.height >= 43.9 &&
          button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        )
      }),
      'Invite must be directly reachable for a single available friend',
    )
    await capture('drawer', page)

    // Observe the real Home refresh, including a pulse racing the sender's POST.
    // No reload, direct API call or opening the recipient's social panel.
    const [delivery] = await Promise.all([
      guest.waitForResponse(async (r) => {
        if (!refresh(r)) return false
        const { invites } = await check(r, recipient)
        return invites.some((i) => i.kind === kind && i.code === code)
      }),
      post(page, sender, send, { kind: 'invite', name: recipient.name, target: kind, code }).then(() =>
        guest.bringToFront(),
      ),
    ])
    const { invites } = (await delivery.json()).state
    assert.equal(invites.length, 1)
    const invite = invites[0]
    assert.equal(invite.name, sender.name)
    assert.equal(invite.mode, mode)
    await guest.locator(accept).waitFor()
    assert(await install.isHidden(), 'The invite replaces the install offer')
    assert((await guest.locator(banner).innerText()).includes(sender.name))
    const codeFits = await guest
      .locator(banner + ' small')
      .evaluate((el, code) => el.innerText.endsWith(code) && el.scrollWidth <= el.clientWidth + 1, code)
    assert(codeFits, 'The full invitation code must remain visible')
    await capture('banner', guest)
    const bounds = await guest.locator(accept).boundingBox()
    assert(bounds && bounds.width >= 43.9 && bounds.height >= 43.9, 'Join needs a 44px target')
    assert(
      bounds.x >= side - 0.5 &&
        bounds.y >= (portrait ? 59 : 0) - 0.5 &&
        bounds.x + bounds.width <= size[0] - side + 0.5 &&
        bounds.y + bounds.height <= size[1] - (portrait ? 34 : 0) + 0.5,
      'Join must fit the safe area on Home before tapping',
    )
    await post(guest, recipient, accept, { kind: 'join', id: invite.id })
    if (portrait) await guest.setViewportSize({ width: landscape[0], height: landscape[1] })
    await guest.locator('.rotate-view[open]').waitFor({ state: 'hidden' })
    if (await page.locator(drawer).isVisible()) await tap(drawer + ' [data-social-dismiss]')
    for (const p of [guest, page]) {
      await p.locator(codeLabel).waitFor()
      assert.equal(await p.locator(codeLabel).innerText(), code)
      await p.locator(names).filter({ hasText: recipient.name }).waitFor()
      assert.deepEqual(
        (await p.locator(names).allTextContents()).sort(),
        [sender.name, recipient.name].sort(),
      )
    }
    await ready(guest)
    await capture('joined', guest)
  }
  try {
    const a = await fixture.login(sender)
    const b = await fixture.login(recipient)
    await fixture.accounts.social(sender.id, { kind: 'request', name: recipient.name })
    await fixture.accounts.social(recipient.id, { kind: 'accept', name: sender.name })
    await enter(page, sender, recipient, a)
    await hostRoom(page, 'duel')
    await enter(guest, recipient, sender, b)
    if (portrait)
      await guest.addStyleTag({
        content: '@media (orientation: portrait) { :root { --safe-top: 59px; --safe-bottom: 34px } }',
      })
    await invite('room', 'duel')

    await tap('.ml-room .ml-back', 0, guest)
    await guest.locator('.ml-room').waitFor({ state: 'hidden' })
    if (await guest.locator('.ml-entry .ml-back').isVisible()) await tap('.ml-entry .ml-back', 0, guest)
    await guest.locator(homeEntry).waitFor()
    if (portrait) await guest.setViewportSize({ width: size[0], height: size[1] })
    await tap('.ml-room .ml-back')
    await page.locator('.hub-actions').waitFor()
    await openHub(page, 'aram')
    await setPlayMode(page, 'online')
    await tap('[data-act=party-aram]')
    await tap('[data-queue-create]')
    await page.locator('[data-queue-start]:enabled').waitFor()
    await invite('party', 'aram')
  } catch (error) {
    await shot(label + '-recipient-failed', guest).catch(() => {})
    throw error
  } finally {
    await other.close()
  }
}

const dir = await mkdtemp(join(await realpath(tmpdir()), 'social-invites-'))
try {
  const fixture = signatureHost(dir)
  await playTest('social-invites', (actions) => run(actions, fixture), landscape, webkit, fixture.start, {
    mouse: VIEW === '1440x900',
    skipBoot: true,
    softwareCompositing: true,
  })
} finally {
  await rm(dir, { recursive: true, force: true })
}
