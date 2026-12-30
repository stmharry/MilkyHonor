// Exercise the public build with two independent profiles and the real WS
// protocol. No navigation or room state is injected into the application.
import assert from 'node:assert/strict'
import { Profile, SAVE_KEY } from '../src/meta/profile.ts'
import { MODES } from '../src/sim/types.ts'
import { playTest } from './play-test.mjs'
import { chooseField, fieldValue, noNative, options } from './fields.mjs'
import { openPractice, openHub, closeHub, homeEntry, seedGuestName, setGuestName } from './match-hub.mjs'
import { selectHomeHero, setHomeLanguage, setPlayMode } from './menu-actions.mjs'
import { makeHost, mobile, until, watchSeat } from './party-engine.mjs'

const mouse = process.env.MOUSE === '1'
const size = process.env.SIZE?.split('x').map(Number) ?? (mouse ? [1280, 800] : [852, 393])
const prefsKey = 'milky-honor.preferences.1'
await playTest(
  'battlefields',
  async ({ page, site, newContext, tap, watch, shot, ready }) => {
    // Reopening the 3D gallery twice at 1080p on a software GPU can delay
    // navigation. Keep input deadlines independent from full-page loads.
    page.setDefaultNavigationTimeout(60000)
    const host = watchSeat(page)
    const field = (key) => page.locator('.hub-options [name=' + key + ']')
    const mode = () => page.locator('.hub-maps [aria-pressed=true]').getAttribute('data-mode')
    const prefs = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), prefsKey)
    const waitFor = (selector) => page.locator(selector).waitFor()
    const profile = new Profile({ getItem: () => null, setItem: () => {} })
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
      SAVE_KEY,
      JSON.stringify({ ...profile.save, stars: 28, protection: 73 }),
    ])
    await page.reload()
    await ready()
    await setHomeLanguage(page, 'en')
    await selectHomeHero(page, 'mouse')
    await noNative(page)
    assert.equal(await page.locator('.playbook > .entry').count(), 3)
    assert.equal(await page.locator('#menu [data-mode],#menu [data-act=play]').count(), 0)
    assert.equal(await page.locator('.rank-level').innerText(), 'Sign in for Season 1')
    assert.equal(await page.locator('.rank-protection').count(), 0)
    assert(await page.locator('[data-room-count]').isHidden())
    await shot('rank')
    await page.locator(homeEntry).focus()
    await page.keyboard.press('Enter')
    assert.equal(await mode(), 'classic')
    await waitFor('.hub-maps [data-mode=classic]:focus')
    assert.deepEqual(await page.locator('.hub-maps button').evaluateAll((b) => b.map((el) => el.dataset.mode)), MODES)
    await page.keyboard.press('ArrowRight')
    assert.equal(await mode(), 'aram')
    await waitFor('.hub-maps [data-mode=aram]:focus')
    await waitFor('.hub-roll')
    assert.equal(await field('lane').count(), 0)
    await page.keyboard.press('ArrowRight')
    assert.equal(await mode(), 'duel')
    await waitFor('.hub-maps [data-mode=duel]:focus')
    await waitFor('.hub-hero')
    assert.equal(await field('lane').count(), 0)
    await page.keyboard.press('Escape')
    await waitFor(homeEntry + ':focus')
    // Ranked is independent of the last selected map.
    await openPractice(page)
    await waitFor('.bp[data-phase=ban]')
    await tap('.bp [data-exit]')
    await waitFor(homeEntry)
    await tap(homeEntry)
    assert.equal(await mode(), 'duel')
    await openHub(page, 'classic')
    await setPlayMode(page, 'solo')
    assert.equal(await fieldValue(field('lane')), 'farm')
    assert.equal((await options(field('spell'))).length, 6)
    await chooseField(field('lane'), 'jungle')
    assert.equal(await fieldValue(field('spell')), 'smite')
    await chooseField(field('lane'), 'farm')
    await chooseField(field('spell'), 'heal')
    for (const tier of ['novice', 'easy', 'normal', 'hard']) {
      await chooseField(field('difficulty'), tier)
      const fits = await page.locator('.hub-options [data-difficulty-bonus]').evaluate(
        (el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1,
      )
      assert(fits, 'Stat summary clipped for ' + tier)
    }
    assert.match(await page.locator('.hub-options [data-difficulty-bonus]').innerText(), /\+15%/)
    await tap('.hub-hero')
    await waitFor('.mh-prep')
    await tap('.mh-prep .close')
    await waitFor('.hub-hero')
    const paintings = await page.locator('.hub-maps .vista img').evaluateAll(async (images) => {
      await Promise.all(images.map((img) => img.decode()))
      return images.map((img) => {
        if (!img.naturalWidth || !img.naturalHeight || !img.offsetWidth || !img.offsetHeight) return ''
        return img.getAttribute('src')
      })
    })
    assert.deepEqual(paintings, MODES.map((id) => './art/' + id + '.webp'))
    await shot('configured')
    await page.reload()
    await ready()
    await tap(homeEntry)
    await setPlayMode(page, 'custom')
    const saved = await prefs()
    for (const [key, wanted] of Object.entries({ lane: 'farm', spell: 'heal', difficulty: 'hard' })) {
      assert.equal(await fieldValue(field(key)), wanted)
      assert.equal(saved[key], wanted)
    }
    await tap('.hub-actions [data-act=create]')
    await waitFor('.ml-code b')
    const code = (await page.locator('.ml-code b').innerText()).trim()
    assert.match(code, /^\d{4}$/)
    assert.equal(host.room.code, code)
    assert.equal(host.room.mode, 'classic')
    assert.equal(host.room.rules.difficulty, 'hard')
    const first = host.room.members[0]
    assert.equal(first.name, 'Milky Mouse')
    assert.deepEqual([first.hero, first.lane, first.spell], ['mouse', 'farm', 'heal'])
    assert.equal(await page.locator('.ml-arena').count(), 0)
    await noNative(page)
    const guestCtx = await newContext(...size)
    try {
      const guest = await guestCtx.newPage()
      guest.setDefaultNavigationTimeout(60000)
      const peer = watchSeat(guest)
      watch(guest)
      await guest.bringToFront()
      if (process.env.STALL_DISCOVERY === '1') {
        // The real host should still be discovered after one slow directory
        // read. Discard that request and let the next one reach the server.
        await guest.route('**/lan', async (route) => {
          await new Promise((done) => setTimeout(done, 4800))
          await route.abort().catch(() => {})
        }, { times: 1 })
      }
      await guest.addInitScript(seedGuestName, '小綠')
      await guest.goto(site)
      await ready(guest)
      const badge = guest.locator('[data-room-count]')
      await badge.waitFor()
      assert.equal(await badge.innerText(), '1')
      await shot('open-room', guest)
      await tap('[data-act=rooms]', 0, guest)
      await guest.locator('.ml-shortcut').waitFor()
      assert.equal(await guest.locator('[data-room-name]').innerText(), '小綠')
      await guest.locator('.ml-join input').fill(code)
      await guest.keyboard.press('Enter')
      await guest.locator('.ml-code b').waitFor()
      assert.equal(peer.room.code, code)
      assert.equal(await guest.locator('[name=battlefield]').count(), 0)
      const hostPicker = page.locator('.ml-battlefield [name=battlefield]')
      await page.bringToFront()
      for (const arena of ['duel', 'aram', 'classic']) {
        await chooseField(hostPicker, arena)
        await until(() => [host, peer].every((s) => s.room.mode === arena), 'propagate ' + arena)
        assert.equal(peer.room.members.length, 2)
        assert.equal(peer.room.code, code)
        assert.equal(host.room.rules.difficulty, 'hard')
        assert.equal(peer.room.members[0].build, undefined)
        if (arena === 'aram') assert(peer.room.members[0].concealed)
        if (arena === 'duel') assert(peer.room.members.every((m) => m.lane === 'mid'))
      }
      await tap('[data-tier=easy]')
      await until(() => peer.room.rules.difficulty === 'easy', 'shared room difficulty')
      assert.equal((await prefs()).difficulty, 'hard')
      assert.deepEqual(host.issues, [])
      assert.deepEqual(peer.issues, [])
      await tap('.ml-back', 0, guest)
      await until(() => host.room.members.length === 1, 'seat released')
    } finally {
      await guestCtx.close()
    }
    await tap('.ml-back')
    await waitFor('.hub-actions')
    await waitFor('[data-play-mode=custom][aria-pressed=true]')
    await openHub(page, 'aram')
    await setPlayMode(page, 'solo')
    await tap('.hub-actions [data-act=play]')
    await waitFor('[data-aram-start]')
    await tap('[data-aram-back]')
    await waitFor('.hub-roll')
    await waitFor('[data-play-mode=solo][aria-pressed=true]')
    assert.equal(await page.locator('.battlefields [data-act=rooms]').count(), 0)
    await closeHub(page)
    await setGuestName(page, '試玩')
    await tap('#menu [data-act=rooms]')
    assert.equal(await page.locator('[data-room-name]').innerText(), '試玩')
    await tap('.ml-to-hub')
    await waitFor('[data-play-mode=custom][aria-pressed=true]')
    await openHub(page, 'duel')
    await setPlayMode(page, 'custom')
    await tap('.hub-actions [data-act=create]')
    await waitFor('.ml-code b')
    assert.equal(host.room.members[0].name, '試玩')
    assert.equal(host.room.mode, 'duel')
    await tap('.ml-back')
    await closeHub(page)
    // A saved name still requires Join. A legacy destination must not follow
    // the player through Battlefields into a new room.
    const invite = new URL(site)
    invite.searchParams.set('room', '0123')
    invite.searchParams.set('server', 'ws://' + invite.host + '/legacy')
    const sockets = host.sockets
    await page.goto(invite.href)
    await ready()
    assert.equal(await page.locator('.ml-join input').inputValue(), '0123')
    assert.equal(await page.locator('[data-room-name]').innerText(), '試玩')
    assert.equal(new URL(page.url()).searchParams.has('server'), false)
    assert.equal(host.sockets, sockets)
    await tap('.ml-to-hub')
    await waitFor('[data-play-mode=custom][aria-pressed=true]')
    await openHub(page, 'aram')
    await setPlayMode(page, 'custom')
    assert.equal(host.sockets, sockets)
    await tap('.hub-actions [data-act=create]')
    await waitFor('.ml-code b')
    assert.equal(host.room.members[0].name, '試玩')
    assert.equal((await prefs()).name, '試玩')
    assert.equal(host.room.mode, 'aram')
    await tap('.ml-back')
    await page.goto(site + '?spectate=1&voice=0')
    await waitFor('.bd-desk')
    await noNative(page)
    console.log('Rank, hub, picker persistence, handoff, discovery, direct invites, privacy and host map changes passed')
  },
  size, mobile, makeHost, { mouse },
)
