import { hostRoom, seedGuestName } from './match-hub.mjs'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { Resvg } from '@resvg/resvg-js'
import jsQR from 'jsqr'
import { setTimeout as pause } from 'node:timers/promises'
import { playTest } from './play-test.mjs'
import { createHost } from '../server/http.ts'
import { Game } from '../src/sim/game.ts'
import { itemList } from '../src/sim/items.ts'
import { decodeCommand, decodeReply, expand, Opcode, VERSION } from '../src/net/protocol.ts'
import { roomOrigin } from '../src/ui/lobby/origin.ts'

const modes = process.env.MODE ? [process.env.MODE] : ['classic', 'duel']
const mobile = process.env.MOBILE_WEBKIT === '1'
const label = mobile ? 'multiplayer-webkit' : 'multiplayer'
const slow = process.env.SLOW_START === '1'
if (slow && process.env.SITE) throw Error('Slow startup checks run only on the loopback test host')

// Pause one browser's main thread after the first authoritative frame,
// before it can finish drawing the map. Playwright answers the synchronous
// request locally. The other player must keep the seat and a full countdown.
async function stallFirstDraw(page) {
  let stalls = 0
  await page.route('**/__slow_draw', async route => {
    stalls++
    await pause(27_000)
    await route.fulfill({ body: 'ready' })
  })
  await page.evaluate(({ frame, version }) => {
    let armed = true
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args)
        this.addEventListener('message', e => {
          if (!armed || typeof e.data === 'string') return
          const bytes = new Uint8Array(e.data)
          if (bytes[0] !== frame || bytes[1] !== version) return
          armed = false
          setTimeout(() => {
            const request = new XMLHttpRequest()
            request.open('GET', '/__slow_draw', false)
            request.send()
          }, 0)
        })
      }
    }
  }, { frame: Opcode.frame, version: VERSION })
  return () => assert.equal(stalls, 1)
}

// Temporary bot control is private to the player's team. Observe it on the
// loopback host without adding a debug command or changing either client.
function localHost() {
  let match
  const host = createHost(
    resolve(process.env.DIST || 'dist'),
    (options) => {
      match = new Game(options)
      return match
    },
    new Set(itemList.map((item) => item.id)),
  )
  return {
    ...host,
    get world() {
      return match.world
    },
  }
}

function frames(page) {
  const info = { connections: 0, frames: 0, delta: 0, issues: [], checks: new Map(), bots: new Set() }
  page.on('websocket', (ws) => {
    info.connections++
    ws.on('framesent', ({ payload }) => {
      const message = decodeCommand(payload)
      if (message.type === 'loaded') info.loadedAt = performance.now()
      if (message.type === 'leave') info.left = true
    })
    ws.on('framereceived', ({ payload }) => {
      const r = decodeReply(payload)
      if (r.type === 'frame') {
        info.id = r.id
        info.world = r.frame
        info.frames++
      } else if (r.type === 'delta') {
        info.world = expand(info.world, r.delta)
        info.delta++
      } else if (r.type === 'error') info.issues.push(r.code)
      else if (r.type === 'room') info.room = r.room
      if (r.type === 'frame' || r.type === 'delta') {
        const f = info.world
        info.initialAt ??= performance.now()
        if (f.tick) info.openedAt ??= performance.now()
        if (slow) for (const u of f.roster) if (u.bot) info.bots.add(u.id)
        info.checks.set(f.tick, {
          time: f.time,
          kills: f.kills.slice(),
          roster: f.roster.map((u) => [
            u.id,
            u.score.earned,
            u.score.kills,
            u.score.deaths,
            u.items.join('/'),
          ]),
        })
        if (info.checks.size > 100) info.checks.delete(info.checks.keys().next().value)
      }
    })
  })
  info.me = () => info.world?.roster.find((u) => u.id === info.id)
  return info
}
async function until(check, label, timeout = 12000) {
  const deadline = Date.now() + timeout
  while (!check()) {
    assert(Date.now() < deadline, label)
    await pause(60)
  }
}
for (const mode of modes)
  await playTest(
    label,
    async ({ page, site, game, newContext, tap, watch, shot, ready, resize }) => {
      const classic = mode === 'classic'
      const checkStall = slow && (await stallFirstDraw(page))
      const host = frames(page)
      await hostRoom(page, mode, 'A · 磨豆', undefined, () => shot(mode + '-create'))
      const code = await page.locator('.ml-code b').innerText()
      assert.match(code, /^\d{4}$/)
      const url = new URL(site)
      url.searchParams.set('room', code)
      console.log('Created', mode, 'at', site)
      if (url.hostname !== '127.0.0.1') {
        const d = await page.evaluate(async (origin) => {
          const response = await fetch(origin + '/lan', { credentials: 'omit', redirect: 'error' })
          return response.json()
        }, roomOrigin(url))
        assert.ok(d.rooms.some((r) => r.code === code && r.players === 1 && r.phase === 'lobby'))
      }
      if (mobile) await tap('.ml-qr-open')
      const invite = page.locator(mobile ? '.ml-qr-dialog[open]' : '.ml-invitation')
      await invite.locator('.ml-qr svg').waitFor()
      const svg = await invite
        .locator('.ml-qr svg')
        .evaluate((el) => new XMLSerializer().serializeToString(el))
      const img = new Resvg(svg, { fitTo: { mode: 'width', value: 600 } }).render()
      const scan = jsQR(new Uint8ClampedArray(img.pixels), img.width, img.height)
      const link = await invite.locator('.ml-url').innerText()
      if (mobile) await tap('.ml-qr-dialog button')
      assert.equal(scan?.data, link)
      assert.equal(new URL(link).search, '?room=' + code)
      if (!['127.0.0.1', 'localhost'].includes(new URL(site).hostname)) assert.equal(link, url.href)
      console.log('Decoded room invite directly from its SVG')
      await tap('.ml-ban')
      await tap('.ml-hero', 13)
      await page.locator('.ml-hero.ml-banned').waitFor()
      if (classic) {
        await tap('.ml-blue .ml-seat', 3)
        await page.locator('.ml-blue .ml-seat.ml-mine').waitFor()
      }
      await tap('.ml-hero', 4)
      await page.locator('.ml-hero[aria-pressed=true][title="奶狗"]').waitFor()
      await tap('.ml-spell', 1)
      await until(() => host.room.members[0].spell === 'smite', 'host spell')
      const preview = host.room.members[0].build.slice()
      preview.splice(0, 2, preview[1], preview[0])
      await tap('.ml-prep')
      await page.locator('.mh-prep').waitFor()
      await tap('.slot', 1)
      await tap('[data-shift="-1"]')
      await tap('.mh-prep .close')
      await until(() => host.room.members[0].build[0] === preview[0], 'changed plan acknowledged')
      await shot(mode + '-roster')
      if (classic) {
        await resize(568, 320)
        await shot('classic-small')
        await tap('.ml-qr-open')
        await page.locator('.ml-qr-dialog[open]').waitFor()
        await shot('classic-qr-small')
        await tap('.ml-qr-dialog button')
        await resize(390, 844)
        await shot('classic-portrait')
      }
      await resize(844, 390)
      const other = await newContext(844, 390, { separateDevice: true })
      const guest = await other.newPage()
      guest.setDefaultTimeout(20000)
      watch(guest)
      const red = frames(guest)
      await guest.addInitScript(seedGuestName, 'B · 熱奶')
      await guest.goto(url.href)
      await ready(guest)
      assert.equal(await guest.locator('.ml-join input').inputValue(), code)
      await guest.locator('.ml-join button').tap()
      await guest.locator('.ml-seat.ml-mine').waitFor()
      if (classic) await guest.locator('.ml-red .ml-seat').nth(2).tap()
      await guest.locator('.ml-red .ml-seat.ml-mine').waitFor()
      await guest.locator('.ml-hero').nth(6).tap()
      await until(() => host.room.members[1]?.hero === 'mouse', 'guest pick visible to host')
      assert.deepEqual(host.room.members.map((m) => m.name), ['A · 磨豆', 'B · 熱奶'])
      assert.equal(await page.locator('.ml-foot .ml-gold').isDisabled(), true)
      await guest.locator('.ml-foot .ml-gold').tap()
      await page.locator('.ml-foot .ml-gold:enabled').waitFor()
      await shot(mode + '-joined')
      await shot(mode + '-guest', guest)
      // The scripted 27-second pause can also block Chromium's tap acknowledgement.
      // Allow the same slow-start budget as the first frame, only for that test.
      await page.locator('.ml-foot .ml-gold').tap(slow ? { timeout: 75000 } : undefined)
      await Promise.all(
        [page, guest].map(async (p) => {
          await p.locator('.mh-root').waitFor({ timeout: slow ? 75000 : 35000 })
          await ready(p)
        }),
      )
      await until(() => host.delta >= 2 && red.delta >= 2, 'two authoritative streams')
      if (!process.env.SITE) {
        for (const peer of [host, red]) {
          const held = peer.openedAt - peer.initialAt
          if (slow) assert(held >= 26_500, 'Clock started while one player was stalled')
          else assert(peer.loadedAt <= peer.openedAt, 'First tick preceded warm-up')
          console.log(mode, 'opening hold', Math.round(held), 'ms, first input-ready time', peer.world.time)
        }
      }
      if (slow) {
        checkStall()
        for (const peer of [red, host]) {
          assert.equal(peer.connections, 1, 'reconnected during first draw')
          assert(!peer.bots.has(host.id) && !peer.bots.has(red.id), 'opening handoff to a bot')
        }
        console.log('Both original sockets and player seats survived a 27-second first draw stall')
      }
      assert.equal(host.me().hero, 'dog')
      assert.equal(red.me().hero, 'mouse')
      assert.equal(host.me().team, 0)
      assert.equal(red.me().team, 1)
      assert.equal(host.me().lane, classic ? 'jungle' : 'mid')
      assert.equal(red.me().lane, classic ? 'farm' : 'mid')
      assert.equal(host.world.roster.filter((u) => u.bot).length, classic ? 8 : 0)
      assert(!host.world.roster.some((u) => u.hero === 'egg'))
      assert.equal(red.world.roster.find((u) => u.id === host.id).x, -1)
      assert.equal(host.world.roster.find((u) => u.id === red.id).x, -1)
      assert.deepEqual(host.me().build, host.room.members[0].build)
      assert.deepEqual(host.me().build, preview)
      console.log('Opposite teams and lanes, loadout, fog and backfill passed')
      const start = host.me().x
      await page.keyboard.down('d')
      await until(() => host.me().x > start + 0.4, 'server advanced blue movement', classic ? 16000 : 12000)
      await page.keyboard.up('d')
      await tap('.mh-quick [data-buy]')
      await until(() => host.me().items.length > 0, 'server accepted purchase')
      await shot(mode + '-blue')
      await shot(mode + '-red', guest)
      await guest.keyboard.down('d')
      const before = red.me().x
      await until(() => red.me().x < before - 0.35, 'red camera movement')
      await guest.keyboard.up('d')
      // CDP can batch frame notifications while either software-rendered page is
      // painting. Wait for both streams to catch up, and compare the shared state
      // at identical authoritative ticks, including score and inventory changes.
      const tick = Math.max(host.world.tick, red.world.tick)
      const skew = []
      await until(() => {
        const separation = Math.abs(red.world.tick - host.world.tick)
        skew.push(separation)
        return red.world.tick >= tick + 6 && host.world.tick >= tick + 6 && separation < 10
      }, 'both clients received fresh synchronized ticks')
      const shared = [...host.checks.keys()].filter((t) => red.checks.has(t))
      assert(shared.length >= 3)
      for (const t of shared) assert.deepEqual(host.checks.get(t), red.checks.get(t))
      console.log(
        'Identical scoreboard and gold on',
        shared.length,
        'common ticks. Browser notification skew in ticks, first/peak/last',
        skew[0],
        Math.max(...skew),
        skew.at(-1),
      )
      const seat = game?.world.roster.find((u) => u.id === red.id)
      if (game) assert.equal(seat?.bot, false, 'guest still controls the red seat')
      red.left = false
      await guest.locator('[data-menu]').tap()
      await guest.locator('[data-abandon]').tap()
      await guest.locator('[data-leave]').tap()
      await until(() => red.left, 'guest sent voluntary leave')
      if (game) await until(() => seat.bot, 'departed player handed to bot')
      const departed = game?.world.tick ?? host.world.tick
      await until(() => host.world.tick > departed, 'opponent received a post-leave frame')
      assert.equal(host.world.roster.find((u) => u.id === red.id)?.bot, false, 'takeover hidden from opponent')
      assert.deepEqual(host.issues, [])
      assert.deepEqual(red.issues, [])
      console.log(
        mode, 'received delta counts', host.delta, red.delta,
        game ? 'and a voluntary leave became a bot, hidden from the opponent' : 'and a voluntary leave stayed private',
      )
      await other.close()
      await tap('[data-menu]')
      await tap('[data-abandon]')
      await tap('[data-leave]')
      await page.locator('[data-act=rooms]').waitFor()
    },
    mobile ? [844, 390] : [1280, 720],
    mobile,
    localHost,
  )
