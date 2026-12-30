import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { decodeReply, encodeCommand } from '../src/net/protocol.ts'
import { chooseField, fieldValue, options } from './fields.mjs'
import { playTest } from './play-test.mjs'

if (process.env.SITE || process.env.ROOM_SERVER) throw Error('Use a local host for the booth rehearsal')
const styles = {
  auto: '自動',
  balanced: '均衡主播',
  analyst: '戰術分析',
  deadpan: '冷面吐槽',
  storyteller: '說書戲劇',
}
const tv = [1600, 900]
const compact = [852, 393]
const clip = readFileSync('public/voices/frog/select.mp3')

await playTest(
  'booth',
  async ({ page, site, ready, resize, shot, tap }) => {
    const turns = []
    await page.route('**/tts', (route) => {
      const turn = route.request().postDataJSON()
      turns.push(turn)
      const id = turn.speaker === 'lead' ? 'a' : 'b'
      return route.fulfill({
        contentType: 'audio/mpeg',
        headers: { 'X-Voice': 'edge:' + id.repeat(24) },
        body: clip,
      })
    })
    await page.addInitScript(() => {
      // Exercise the legacy MP3 route here. measure:tts-live exercises both real transports.
      Object.defineProperty(window, 'AudioDecoder', { configurable: true, value: undefined })
      Object.defineProperty(window, 'speechSynthesis', { value: undefined })
    })
    await page.goto(new URL('?spectate=1&voice=0', site).href)
    await ready()
    const desk = page.locator('[data-cast-style]')
    const hud = page.locator('[data-bc-style]')
    const selected = async (picker, value) => {
      await picker.waitFor()
      assert.equal(await fieldValue(picker), value)
      assert.equal(await picker.locator('.field-value').innerText(), styles[value])
    }
    await selected(desk, 'auto')
    assert.deepEqual(
      await options(desk),
      Object.entries(styles).map(([value, label]) => ({ value, label })),
    )
    for (const style of ['balanced', 'analyst', 'deadpan']) {
      await chooseField(desk, style)
      await selected(desk, style)
    }
    await shot('desk')

    // Hold the real opening snapshot so a later play can't replace the
    // exchange during a slow GPU capture. Speech still uses the audio clock.
    await page.routeWebSocket('**/ws', (socket) => {
      let opened = false
      socket.connectToServer().onMessage((data) => {
        const { type } = decodeReply(data)
        if (type === 'broadcast-delta' || (opened && type === 'broadcast')) return
        if (type === 'broadcast') opened = true
        socket.send(data)
      })
    })
    await resize(...compact)
    await page.reload()
    await ready()
    await selected(desk, 'deadpan')
    await chooseField(desk, 'storyteller')
    for (const delay of [10, 0]) {
      await tap('[data-cast-delay]')
      await page.locator(`[data-cast-delay="${delay}"]`).waitFor()
      await page.locator('[data-cast-auto][aria-pressed=true]').waitFor()
      await selected(desk, 'storyteller')
    }

    const caption = async (speaker, badge) => {
      const pill = page.locator(`[data-bc-speaker="${speaker}"]`)
      await pill.waitFor()
      assert.equal(await pill.innerText(), badge)
      // Playwright visibility alone also accepts text scrolled out of the log.
      await page.waitForFunction(() =>
        ['[data-bc-speaker]', '[data-bc-line]'].every((selector) => {
          const node = document.querySelector(selector)
          return [...node.getClientRects()].some(({ x, y, width, height }) =>
            node.contains(document.elementFromPoint(x + width / 2, y + height / 2)),
          )
        }),
      )
      const text = await page.locator('[data-bc-line]').textContent()
      assert.match(text, /\p{L}/u)
      assert.doesNotMatch(text.normalize('NFKC'), /[<>()[\]{}]|\p{Bidi_Control}|quiet|edge:|fish:/iu)
      return text
    }
    const host = new WebSocket(new URL('/ws', site).href.replace(/^http/, 'ws'))
    const send = (type, fields = {}) => host.send(encodeCommand({ type, ...fields }))
    try {
      await once(host, 'open')
      send('create', {
        mode: 'duel',
        pick: { hero: 'frog', lane: 'mid', team: 0, spell: 'flash', name: '[quiet] 胖虎' },
      })
      await page.locator('[data-cast-room]').waitFor()
      send('start')
      await page.locator('[data-bc-hud]').waitFor({ timeout: 35000 })
      await selected(hud, 'storyteller')
      const lead = await caption('lead', '主播')
      await shot('lead-compact')
      await resize(...tv)
      assert.equal(await caption('lead', '主播'), lead)
      await shot('lead-tv')
      assert.equal(turns.length, 0)

      // Enabling voice replays the opening. Match each caption to the actual
      // request even when the second take is fetched ahead of its handoff.
      await tap('[data-bc-voice][data-mode=off]')
      await page.locator('[data-bc-voice][data-mode=neural]').waitFor()
      const reply = await caption('cohost', '賽評')
      assert.notEqual(reply, lead)
      assert.deepEqual(turns.map(({ lang, speaker, text }) => [lang, speaker, text]), [
        ['tw', 'lead', lead],
        ['tw', 'cohost', reply],
      ])
      await shot('cohost-tv')
      await resize(...compact)
      assert.equal(await caption('cohost', '賽評'), reply)
      await shot('cohost-compact')
      await chooseField(hud, 'auto')
      await selected(hud, 'auto')
      assert.equal(await page.evaluate(() => localStorage.getItem('milky-honor.booth-style.1')), 'auto')
    } finally {
      host.close()
    }
  },
  tv,
  process.env.MOBILE_WEBKIT === '1',
)
