// Against a built dist: CAPTURE=/tmp/social VIEW=390x844 LANG_ID=tw node --import tsx scripts/social.mjs
import assert from 'node:assert/strict'
import { tr } from '../src/i18n.ts'
import { lookNames, prices } from '../src/meta/cosmetics.ts'
import { playTest } from './play-test.mjs'
import { checkLegend, joyCon } from './pad-fixture.mjs'
import { socialFixture } from './social-fixture.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Social fixtures require loopback')
const view = process.env.VIEW || '852x393'
const lang = process.env.LANG_ID || 'tw'
const webkit = process.env.MOBILE_WEBKIT === '1'
const mouse = view === '1440x900'
const locales = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }
assert(['390x844', '568x320', '852x393', '1440x900'].includes(view), view)
assert(Object.hasOwn(locales, lang), lang)
if (process.env.CAPTURE) process.env.SHOTS = process.env.CAPTURE
const run = `social-${webkit ? 'webkit' : 'chromium'}-${view}-${lang}`
const insets =
  view === '390x844' ? { top: 59, bottom: 34 } : view === '852x393' ? { left: 59, right: 59, bottom: 21 } : {}

// Only fixed controls must be on screen together. Playwright scrolls individual
// cards into view in the native vertical pane before using them.
function layout(root, { insets, tabs }) {
  const issues = []
  const safe = {
    left: insets.left || 0,
    right: innerWidth - (insets.right || 0),
    top: insets.top || 0,
    bottom: innerHeight - (insets.bottom || 0),
  }
  function check(node, name, box, target = false) {
    const r = node.getBoundingClientRect()
    if (
      r.width <= 0 ||
      r.height <= 0 ||
      r.left < box.left - 1 ||
      r.top < box.top - 1 ||
      r.right > box.right + 1 ||
      r.bottom > box.bottom + 1 ||
      (target &&
        (Math.min(r.width, r.height) < 43.9 ||
          !node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))))
    )
      issues.push([name, r.toJSON()])
    return r
  }
  if (root.matches('[data-act=social]')) {
    const button = check(root, 'Social', safe, true)
    const badge = root.querySelector('[data-social-badge]')
    const dot = check(badge, 'Badge', safe)
    if (badge.scrollWidth > badge.clientWidth + 1) issues.push('Badge text clipped')
    for (const el of document.querySelectorAll('#menu .home-head button, #menu .tools button')) {
      if (el === root || !el.offsetWidth) continue
      const b = el.getBoundingClientRect()
      for (const r of [button, dot])
        if (
          Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 &&
          Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 1
        )
          issues.push(['Home overlap', el.outerHTML.slice(0, 90)])
    }
    return issues
  }
  const dialog = check(root, 'Dialog', safe)
  const pane = root.querySelector('[data-social-pane]')
  if (pane) {
    check(pane, 'Pane', dialog)
    if (pane.scrollWidth > pane.clientWidth + 1) issues.push('Horizontal pane overflow')
    if (pane.scrollHeight > pane.clientHeight + 1 && !/auto|scroll/.test(getComputedStyle(pane).overflowY))
      issues.push('Unscrollable pane')
  }
  if (tabs) {
    let edge = dialog.left
    for (const id of ['friends', 'requests', 'gifts']) {
      const tab = root.querySelector('[data-social-tab=' + id + ']')
      const r = check(tab, id, dialog, true)
      if (r.left < edge - 1 || tab.scrollWidth > tab.clientWidth + 1)
        issues.push(['Tab overlap or clipping', id])
      edge = r.right
    }
  }
  return issues
}

const cloud = socialFixture()
await playTest(
  run,
  async ({ page, site, shot, ready, tap }) => {
    page.setDefaultTimeout(45000)
    const home = '#menu [data-act=social]'
    const hub = page.locator('dialog[data-social][open]')
    const pane = hub.locator('[data-social-pane]')
    const friend = (name) => `[data-social-friend="${name}"]`
    const tab = (name) => tap(`[data-social-tab=${name}]`)
    const wait = (selector) => page.locator(selector).waitFor()
    const capture = async (name, tabs = false) => {
      await shot(run + '-' + name)
      const root = name === 'home' ? page.locator(home) : hub
      assert.deepEqual(await root.evaluate(layout, { insets, tabs }), [], name)
    }
    const close = async () => {
      if (await hub.isVisible()) await tap('[data-social-dismiss]')
      await hub.waitFor({ state: 'hidden' })
    }
    const balance = (coins) =>
      page.waitForFunction(
        ([key, coins]) => JSON.parse(localStorage.getItem(key))?.coins === coins,
        [cloud.saveKey, coins],
      )
    const action = async (selector, kind) => {
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) =>
            r.url() === site + 'api/account/social' &&
            r.request().method() === 'POST' &&
            r.request().postDataJSON().kind === kind,
        ),
        tap(selector),
      ])
      assert.equal((await response.json()).ok, true, kind)
      return response.request().postDataJSON()
    }
    async function send(name, item, note, source) {
      const field = hub.locator('[data-gift-note]')
      await field.fill(note)
      const text = await hub.innerText()
      assert(text.toLowerCase().includes(name.toLowerCase()) && text.includes(String(prices[item])), text)
      await hub.locator('[data-gift-send]').scrollIntoViewIfNeeded()
      await capture(source + '-price-note')
      const coins = cloud.profile.coins
      assert.deepEqual(await action('[data-gift-send]', 'gift'), { kind: 'gift', name, item, note })
      await balance(coins - prices[item])
      await close()
    }

    await page.addInitScript(
      ({ lang, insets }) => {
        localStorage.setItem(
          'milky-honor.preferences.1',
          JSON.stringify({ lang, hero: 'frog', muted: true, quality: 'battery', fpsCap: 30 }),
        )
        document.addEventListener('DOMContentLoaded', () => {
          for (const [edge, px] of Object.entries(insets))
            document.documentElement.style.setProperty('--safe-' + edge, px + 'px')
        })
      },
      { lang, insets },
    )
    page.setDefaultNavigationTimeout(60000)
    await page.goto(site)
    await ready()
    await wait('#menu [data-act=settings][data-phase=guest]')
    await tap(home)
    await wait('[data-social-login]')
    await capture('guest-sign-in')
    await close()

    cloud.signIn()
    const [auth] = await Promise.all([page.waitForResponse(site + 'auth/status'), page.reload()])
    cloud.check()
    assert.equal((await auth.json()).user?.name, 'MoonReed', 'Reload must enter the signed-in fixture')
    await ready()
    await wait(`html[lang="${locales[lang]}"] #menu [data-signed-in][data-phase=synced]`)
    await wait(home + ' [data-social-badge]')
    assert.equal(await page.locator('#menu .funds span').innerText(), String(cloud.profile.coins))
    await capture('home')
    if (lang === 'en') {
      await tap('#menu [data-act=settings]')
      await wait('dialog.preferences[open] [data-friends]')
      await shot(run + '-account')
      await tap('dialog.preferences[open] [data-friends]')
      await wait(friend('RiverMint'))
      await close()
      await tap('dialog.preferences[open] [data-dismiss]')
    }
    await tap(home)
    await tab('friends')
    for (const { name } of cloud.state.friends) {
      await wait(friend(name))
      assert((await pane.locator(friend(name)).textContent()).includes(name), name)
    }
    await capture('friends', true)
    await page.locator('[data-social-input]').fill('  Sprout  ')
    assert.equal((await action('[data-social-add]', 'request')).name, 'Sprout')
    await tab('requests')
    await wait('[data-social-cancel=Sprout]')
    assert.equal((await action('[data-social-cancel=Sprout]', 'cancel')).name, 'Sprout')
    await tab('friends')
    await tap('[data-social-remove=RiverMint]')
    await wait('[data-social-remove-confirm]')
    await page.keyboard.press('Escape')
    await wait(friend('RiverMint'))
    if (process.env.SOCIAL_PAD === '1') {
      const { move, press, click, back } = await joyCon(page)
      await move('[data-social-tab=friends]')
      await press(5)
      await wait('[data-social-tab=requests][aria-pressed=true]')
      await press(4)
      await wait('[data-social-tab=friends][aria-pressed=true]')
      await click('[data-social-gift=RiverMint]')
      await wait('[data-gift-item=mint]')
      await back()
      await wait(friend('RiverMint'))
      await move('[data-social-coins=CloudFox]')
      await checkLegend(page, 'dialog[data-social][open]')
      assert(
        await hub.evaluate((node) => {
          const pane = node.querySelector('[data-social-pane]').getBoundingClientRect()
          const legend = node.querySelector('.pad-legend').getBoundingClientRect()
          return legend.top >= pane.bottom && legend.bottom <= node.getBoundingClientRect().bottom
        }),
        'Controller hints must leave the full scroll pane visible',
      )
      await shot(run + '-pad')
      await back()
      await hub.waitFor({ state: 'hidden' })
      await page.evaluate(() => window.plug([]))
      await tap(home)
      await wait(friend('RiverMint'))
    }
    await pane.locator(friend('CloudFox')).scrollIntoViewIfNeeded()
    await capture('friends-offline', true)
    const coins = friend('RiverMint') + ' [data-social-coins]'
    assert.equal((await action(coins, 'coins')).name, 'RiverMint')
    await tab('requests')
    await wait('[data-social-accept]')
    for (const name of ['FrostFin', 'Lotus']) assert((await pane.textContent()).includes(name), name)
    await capture('requests', true)
    await pane.getByText(/Lotus/).first().scrollIntoViewIfNeeded()
    await capture('requests-outgoing', true)
    assert.equal((await action('[data-social-accept]', 'accept')).name, 'FrostFin')
    await tab('friends')
    await wait(friend('FrostFin'))

    await tab('gifts')
    const open = `[data-social-open="${cloud.present.id}"]`
    await wait(open)
    await wait('[data-social-claim-all]')
    await capture('gifts', true)
    const before = cloud.profile.coins
    await action('[data-social-claim-all]', 'claimAll')
    await balance(before + 40)
    await pane.getByText(cloud.history.name).first().scrollIntoViewIfNeeded()
    await capture('gift-history', true)
    await action(open, 'open')
    await wait('[data-social-reveal]')
    await wait('[data-social-equip]')
    assert((await hub.textContent()).includes(tr(lang, lookNames[cloud.present.item])))
    await hub.locator('[data-social-reveal]').scrollIntoViewIfNeeded()
    await capture('gift-reveal')
    await tap('[data-social-equip]')
    await page.waitForFunction(
      ([key, item]) => {
        const save = JSON.parse(localStorage.getItem(key))
        return save.owned.includes(item) && save.heroes.frog?.skin === item
      },
      [cloud.saveKey, cloud.present.item],
    )
    await close()

    await tap(home)
    await tab('friends')
    await tap(friend('RiverMint') + ' [data-social-gift]')
    await wait('[data-gift-item=mint]:enabled')
    await capture('friend-items')
    await tap('[data-gift-item=mint]')
    await send('RiverMint', 'mint', 'For the next round.', 'friend')

    await tap('#menu .tools [data-meta=wardrobe]')
    await wait(`[data-look-item="${cloud.present.item}"][aria-pressed=true]`)
    await shot(run + '-equipped')
    await tap('[data-look-item=peach]')
    await wait('[data-look-gift=peach]')
    await shot(run + '-wardrobe')
    await tap('[data-look-gift=peach]')
    const owned = hub.locator('[data-gift-to=CloudFox][data-owned=true]')
    await owned.waitFor()
    assert(await owned.isDisabled(), 'Already owned gift must be disabled')
    await owned.scrollIntoViewIfNeeded()
    await capture('wardrobe-owned')
    await tap('[data-gift-to=Maple][data-owned=false]')
    await send('Maple', 'peach', 'Thanks for the rescue.', 'wardrobe')
    assert.equal(cloud.profile.heroes.frog.skin, cloud.present.item)
    cloud.check()
    assert.equal(cloud.state.giftsLeft, 3)
  },
  view.split('x').map(Number),
  webkit,
  cloud.start,
  { mouse, skipBoot: true, softwareCompositing: true },
)
