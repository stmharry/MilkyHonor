import assert from 'node:assert/strict'
import { Profile, SAVE_KEY } from '../src/meta/profile.ts'
import { outfits, prices } from '../src/meta/cosmetics.ts'
import { copyLook, sameLook } from '../src/sim/looks.ts'
import { openHub, seedGuestName } from './match-hub.mjs'
import { setHomeLanguage, setPlayMode } from './menu-actions.mjs'
import { until, watchSeat } from './party-engine.mjs'
import { playTest } from './play-test.mjs'
import { chooseField } from './fields.mjs'
import { checkLegend, joyCon } from './pad-fixture.mjs'

const tycoon = outfits[0].look
const mouse = process.env.MOUSE === '1'
const size = mouse ? [1440, 900] : [852, 393]
const tag = mouse ? 'desktop-' : 'mobile-'

await playTest(
  'wardrobe',
  async ({ page, tap, shot, ready, site, newContext, watch }) => {
    page.setDefaultNavigationTimeout(60000)
    const capture = (name) => shot(tag + name)
    const profile = new Profile({ getItem: () => null, setItem() {} })
    const save = {
      ...profile.save,
      stars: 14,
      coins: 4200,
      owned: ['classic', 'mint', 'shades'],
      heroes: { frog: { ...profile.loadout('frog'), accessory: 'shades' } },
    }
    await page.evaluate(([key, data]) => localStorage.setItem(key, JSON.stringify(data)), [SAVE_KEY, save])
    const saved = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), SAVE_KEY)
    const wait = (selector) => page.locator(selector).waitFor()
    const slot = (id) => tap(`[data-look-slot="${id}"]`)
    const item = (id) => tap(`[data-look-item="${id}"]`)
    const apply = () => tap('[data-look-apply]')
    const finish = async () => {
      await apply()
      await page.locator('[data-quick-look]').waitFor({ state: 'detached' })
    }
    const open = async () => {
      await tap('[data-quick-open]:visible')
      await wait('[data-quick-look][open]')
      assert.equal(await page.locator('[data-look-item=berry]').count(), 0)
    }

    await page.reload()
    await ready()
    if (mouse) await setHomeLanguage(page, 'en')
    assert.deepEqual(
      await page.locator('#menu .tools button').evaluateAll((nodes) => nodes.map((b) => b.dataset.meta)),
      ['rank', 'prep', 'wardrobe'],
    )
    await tap('#menu .tools [data-meta=wardrobe]')
    await wait('[data-wardrobe-stage]')
    assert.equal(await page.locator('[data-look-slot]').count(), 7)
    assert.equal(await page.locator('[data-look-item]').count(), 17)
    await capture('coatings')
    await slot('head')
    assert.equal(await page.locator('[data-look-item]').count(), 7)
    await slot('face')
    await wait('[data-look-item=shades][aria-pressed=true]')
    await slot('back')
    await item('cape')
    await slot('presets')
    assert.equal(await page.locator('[data-look-item]').count(), 6)
    await item('tycoon')
    const cost = prices.gold + prices.crown + prices.chain
    assert.equal(Number(await page.locator('.look-total .coin').innerText()), cost)
    await capture('try-on')
    const box = await page.locator('[data-wardrobe-stage]').boundingBox()
    const x = box.x + box.width * 0.25,
      y = box.y + box.height / 2
    const touch = mouse ? null : await page.context().newCDPSession(page)
    const gesture = (type, part) =>
      touch.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: x + part * box.width, y, id: 4 }],
      })
    if (mouse) {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + box.width / 2, y, { steps: 6 })
    } else {
      await gesture('touchStart', 0)
      for (let i = 1; i <= 6; i++) await gesture('touchMove', i / 12)
    }
    await capture('half-turn')
    if (mouse) {
      await page.mouse.move(x + box.width, y, { steps: 6 })
      await page.mouse.up()
    } else {
      await gesture('touchMove', 1)
      await gesture('touchEnd')
      await touch.detach()
    }
    await tap('[data-wardrobe-pose]')
    await apply()
    const bought = await saved()
    assert.equal(bought.stars, 14)
    assert.deepEqual(copyLook(bought.heroes.frog), tycoon)
    assert.equal(bought.heroes.frog.accessory, undefined)
    assert.equal(bought.coins, save.coins - cost)
    assert.ok(await page.locator('[data-look-apply]').isDisabled())
    await tap('[data-look-owned]')
    assert.equal(await page.locator('[data-look-item]').count(), 1)
    await tap('[data-look-random]')
    assert.equal(await page.locator('.look-total .coin').count(), 0)
    assert.deepEqual(await saved(), bought)
    await tap('[data-look-owned]')
    await item('streamer')
    await capture('streamer')
    await apply()
    const balance = (await saved()).coins
    await item('tycoon')
    await apply()
    assert.equal((await saved()).coins, balance)
    if (mouse) {
      for (const [hero, preset] of [
        ['mai', 'porcelain'],
        ['egg', 'student'],
        ['sigma', 'chef'],
      ]) {
        await chooseField(page.locator('.mh-wardrobe [name=hero]'), hero)
        await item(preset)
        await capture(hero)
      }
    }
    await tap('.mh-wardrobe .close')
    await page.reload()
    await ready()
    assert.deepEqual(copyLook((await saved()).heroes.frog), tycoon)

    if (!mouse) {
      const pad = await joyCon(page)
      await pad.press(2)
      await pad.wait('#menu [data-pad-focus]')
      await pad.click('#menu .tools [data-meta=wardrobe]')
      await pad.wait('.mh-wardrobe .pad-badge')
      await pad.press(5)
      await pad.wait('[data-look-slot=signature][aria-pressed=true]')
      await pad.press(5)
      await pad.wait('[data-look-slot=recall][aria-pressed=true]')
      await pad.press(5)
      await pad.wait('[data-look-slot=head][aria-pressed=true]')
      await pad.press(5)
      await pad.wait('[data-look-slot=face][aria-pressed=true]')
      await pad.click('[data-look-item=pixel]')
      await pad.wait('[data-look-item=pixel][aria-pressed=true][data-pad-focus]')
      await checkLegend(page, '.mh-wardrobe')
      const unobscured = await page.locator('.pad-legend').evaluate((legend) => {
        const l = legend.getBoundingClientRect()
        return [...document.querySelectorAll('.owned-filter, .look-total, .mh-wardrobe header .coin')].every(
          (el) => {
            const r = el.getBoundingClientRect()
            return r.right <= l.left || l.right <= r.left || r.bottom <= l.top || l.bottom <= r.top
          },
        )
      })
      assert.ok(unobscured, 'controller hints must leave the filter and prices visible')
      await capture('pad')
      await pad.back()
      await pad.wait('#menu [data-act=battlefields]')
      await page.evaluate(() => window.plug([]))
      assert.deepEqual(copyLook((await saved()).heroes.frog), tycoon)
    }

    await openHub(page, 'classic')
    await open()
    await page.locator('[data-look-slot=skin]').focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await wait('[data-look-slot=recall][aria-pressed=true]')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await wait('[data-look-slot=face][aria-pressed=true]')
    await item('pixel')
    await capture('drawer')
    await page.keyboard.press('Escape')
    await page.locator('[data-quick-look]').waitFor({ state: 'detached' })
    assert.deepEqual(copyLook((await saved()).heroes.frog), tycoon)
    await wait('.battlefields [data-mode=classic][aria-pressed=true]')
    await openHub(page, 'duel')
    await open()
    await item('mint')
    await finish()
    assert.equal((await saved()).heroes.frog.skin, 'mint')
    await tap('[data-mode=aram]')
    await setPlayMode(page, 'solo')
    await tap('.launch[data-act=play]')
    const hand = page.locator('[data-aram-hero]')
    const hero = await hand.getAttribute('data-aram-hero')
    await open()
    await slot('presets')
    await item('streamer')
    await finish()
    assert.equal(await hand.getAttribute('data-aram-hero'), hero)
    assert.deepEqual(copyLook((await saved()).heroes[hero]), outfits[4].look)
    await capture('aram')
    await tap('[data-aram-back]')
    await openHub(page, 'duel')
    const host = watchSeat(page)
    await setPlayMode(page, 'custom')
    await tap('.launch[data-act=create]')
    await wait('.ml-code b')
    const code = (await page.locator('.ml-code b').innerText()).trim()
    const ctx = await newContext(852, 393, { separateDevice: mouse })
    const guest = await ctx.newPage()
    try {
      watch(guest)
      const peer = watchSeat(guest)
      await guest.addInitScript(seedGuestName, '小綠')
      await guest.goto(site)
      await ready(guest)
      await tap('[data-act=rooms]', 0, guest)
      await guest.locator('.ml-join input').fill(code)
      await guest.keyboard.press('Enter')
      await guest.locator('.ml-code b').waitFor()
      assert.equal(await guest.locator('.ml-mine .ml-seat-info bdi').innerText(), '小綠')
      const remote = () => peer.room?.members.find((m) => m.key === host.key)
      await open()
      await slot('presets')
      await item('tycoon')
      await slot('back')
      await item('none')
      await finish()
      await until(
        () => remote()?.skin === 'gold' && !remote().back,
        'removed piece disappeared on the other device',
      )
      await open()
      await slot('presets')
      await item('tycoon')
      await finish()
      await until(() => remote() && sameLook(remote(), tycoon), 'remote preview received all three pieces')
      await guest.locator('.ml-outfit .ml-inspect').first().waitFor()
      await shot(tag + 'peer', guest)
      await capture('lobby')
      assert.equal((await saved()).coins, balance)
      await tap('.ml-foot .ml-gold:enabled', 0, guest)
      await tap('.ml-foot .ml-gold:enabled')
      await until(() => peer.frame && host.frame && host.frame.tick > 0, 'both clients start', 75)
      for (const seat of [host, peer]) {
        const player = seat.frame.roster.find((u) => u.id === host.id)
        assert.deepEqual(copyLook(player), tycoon)
        assert.deepEqual(seat.issues, [])
      }
      await ready()
      await capture('arena')
    } finally {
      await ctx.close()
    }
  },
  size,
  false,
  undefined,
  { mouse },
)
