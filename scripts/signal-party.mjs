import assert from 'node:assert/strict'
import { playTest } from './play-test.mjs'
import { decodeReply, expand } from '../src/net/protocol.ts'
import { arenas } from '../src/sim/maps.ts'
import { signalWords } from '../src/sim/signals.ts'

const server = process.env.ROOM_SERVER
const mobile = process.env.MOBILE_WEBKIT === '1'
const wire = (p) => {
  const feed = { errors: [], commands: [], events: new Map() }
  p.on('websocket', (socket) => {
    socket.on('framesent', ({ payload }) => {
      const command = JSON.parse(payload.toString())
      if (command.type === 'input' && command.input.signal) feed.commands.push(command.input)
    })
    socket.on('framereceived', ({ payload }) => {
      const r = decodeReply(payload.toString())
      if (r.type === 'error') feed.errors.push(r.code)
      if (r.type === 'frame') {
        feed.id = r.id
        feed.world = r.frame
      } else if (r.type === 'delta') feed.world = expand(feed.world, r.delta)
      for (const e of feed.world?.events ?? []) if (e.type === 'signal') feed.events.set(e.id, e)
    })
  })
  return feed
}

await playTest(
  'signal-party',
  async ({ page, context, site, newContext, watch, tap, ready, shot }) => {
    const grant = async (c) => {
      if (server && !mobile)
        await c.grantPermissions(['local-network-access'], { origin: new URL(site).origin })
    }
    await grant(context)
    const a = wire(page)
    await tap('[data-act=rooms]')
    await page.locator('.ml-player input').fill('起司隊長')
    if (server) {
      if (await page.locator('.ml-switch').count()) await tap('.ml-switch button', 1)
      await page.locator('input[inputmode=url]').fill(server)
    }
    await tap('.ml-arena', 1)
    await tap('.ml-actions .ml-gold')
    const code = await page.locator('.ml-code b').innerText()
    assert.match(code, /^\d{4}$/)
    const url = new URL(site)
    url.searchParams.set('room', code)
    if (server) url.searchParams.set('server', server)
    const other = await newContext(844, 390)
    await grant(other)
    const guest = await other.newPage()
    watch(guest)
    guest.setDefaultTimeout(22000)
    const b = wire(guest)
    await guest.goto(site)
    await ready(guest)
    await guest.locator('[data-lang=en]').tap()
    await guest.locator('[data-lang=en][aria-pressed=true]').waitFor()
    await guest.goto(url.href)
    await ready(guest)
    await guest.locator('.ml-player input').fill('Maple')
    await guest.locator('.ml-join button').tap()
    await guest.locator('.ml-seat.ml-mine').waitFor()
    await guest.locator('.ml-blue .ml-seat:not(.ml-mine):enabled').last().tap()
    await guest.locator('.ml-blue .ml-seat.ml-mine').waitFor()
    await guest.locator('.ml-hero').nth(6).tap()
    await guest.locator('.ml-hero[aria-pressed=true]').nth(0).waitFor()
    await guest.locator('.ml-foot .ml-gold').tap()
    await page.locator('.ml-foot .ml-gold:enabled').waitFor()
    await tap('.ml-foot .ml-gold')
    const pair = [page, guest]
    await Promise.all(
      pair.map(async (p) => {
        await p.locator('.mh-root').waitFor({ timeout: 40000 })
        await ready(p)
        await p.evaluate(() => {
          window.seen = {}
          new MutationObserver(() => {
            for (const el of document.querySelectorAll('[data-team-signal]'))
              window.seen[el.dataset.teamSignal] = el.querySelector('strong').textContent
          }).observe(document.querySelector('.mh-feed'), { childList: true })
        })
      }),
    )
    assert.equal(a.world.roster.find((u) => u.id === a.id)?.team, 0)
    assert.equal(b.world.roster.find((u) => u.id === b.id)?.team, 0)
    assert.equal(b.world.roster.filter((u) => u.bot).length, 8)
    const share = async (p, id, emote = false) => {
      if (id === 'beacon') await p.locator('.mh-map canvas').tap()
      else {
        await p.locator('[data-signals-toggle]').tap()
        if (emote) await p.locator('[data-emotes]').tap()
        await p.locator('[data-signal=' + id + ']').tap()
      }
      await Promise.all(
        pair.map(async (target, index) => {
          await target.waitForFunction((id) => !!window.seen[id], id)
          assert.equal(await target.evaluate((id) => window.seen[id], id), signalWords[id][index])
        }),
      )
      const sender = p === page ? a : b
      const last = sender.commands.at(-1)
      const e = Array.from(a.events.values()).at(-1)
      assert.deepEqual(b.events.get(e.id), e)
      assert.equal(e.team, 0)
      assert.equal(e.source, sender.id)
      assert.equal(e.tag, id)
      if (id === 'beacon') {
        assert.deepEqual(Object.keys(last.signal.at).sort(), ['x', 'z'])
        assert.ok(Math.abs(e.x - 56) < 2 && Math.abs(e.z - 56) < 2)
      } else assert.deepEqual(last, { signal: { id } })
      if (id === 'tyrant') {
        const pit = arenas.classic.camps.find((c) => c.kind === id)
        assert.ok(Math.abs(e.x - pit.x) < 0.01 && Math.abs(e.z - pit.z) < 0.01)
      }
      console.log(id, 'delivered to both HUDs in Traditional Chinese and English')
    }
    await share(page, 'nice', true)
    await shot('ally-emote', guest)
    await share(guest, 'tyrant')
    await share(page, 'beacon')
    await shot('ally-beacon', guest)
    await share(guest, 'retreat')
    assert.deepEqual([a.commands.length, b.commands.length, a.events.size, b.events.size], [2, 2, 4, 4])
    assert.deepEqual([...a.errors, ...b.errors], [])
    for (const p of [guest, page]) {
      for (const selector of ['[data-menu]', '[data-abandon]', '[data-leave]'])
        await p.locator(selector).tap()
      await p.locator('[data-act=rooms]').waitFor()
    }
    await other.close()
  },
  [844, 390],
  mobile,
)
