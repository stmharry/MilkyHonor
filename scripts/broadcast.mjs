import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { decodeReply, encodeCommand } from '../src/net/protocol.ts'
import { playTest } from './play-test.mjs'

// Run the actual WebSocket host and production app through a full game. A real
// player creates the room, then yields their seat to the same AI used for a
// disconnected phone. No test-only messages or production shortcuts.
const mode = ['duel', 'aram'].includes(process.env.MODE) ? process.env.MODE : 'classic'
const victoryCredit = mode === 'duel' ? '贏得這場單挑' : 'MVP'
const quick = process.env.SMOKE === '1'
const names = process.env.NAMES === '1'
const custom = process.env.ROOM_SERVER
await playTest(
  'broadcast',
  async ({ page, site, context, tap, shot, ready, resize }) => {
    const url = custom || new URL('/ws', site).href.replace(/^http/, 'ws')
    const host = new WebSocket(url)
    host.binaryType = 'arraybuffer'
    const messages = []
    let cast = false
    let elapsed = 0,
      firstFrame = 0,
      start = 0
    const send = (type, args = {}) => host.send(encodeCommand({ type, ...args }))
    host.onmessage = (e) => {
      const m = decodeReply(e.data)
      if (m.type === 'frame') elapsed = m.frame.time
      else if (m.type === 'delta') elapsed = m.delta.time
      else messages.push(m)
      if (names && !cast && elapsed >= 4.2) {
        cast = true
        send('input', { seq: 1, input: { action: { type: 'skill', slot: 2 } } })
      }
    }
    page.on('websocket', (socket) => {
      if (new URL(socket.url()).pathname !== '/ws') return
      socket.on('framereceived', ({ payload }) => {
        const m = decodeReply(payload)
        if (m.type === 'broadcast' && !firstFrame) firstFrame = Date.now()
      })
    })
    const target = new URL(site)
    target.searchParams.set('spectate', '1')
    if (custom) {
      target.searchParams.set('server', custom)
      await context.grantPermissions(['local-network-access'], { origin: target.origin })
    }
    await once(host, 'open')
    try {
      // Simulate an offline upstream for the first activation, while leaving all
      // game traffic and the subsequent live audio request on the real host.
      await page.addInitScript((credit) => {
        // Exercise the legacy MP3 route here. measure:tts-live exercises both real transports.
        Object.defineProperty(window, 'AudioDecoder', { configurable: true, value: undefined })
        const get = HTMLCanvasElement.prototype.getContext
        window.fieldRequests = 0
        HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
          if (kind === 'webgl2' && this.id === 'scene') window.fieldRequests++
          return get.call(this, kind, ...args)
        }
        window.fallbackLines = []
        window.audioStarts = 0
        const RealAudio = window.AudioContext
        window.AudioContext = class extends RealAudio {
          constructor(...args) {
            super(...args)
            window.audioStarts++
          }
        }
        const original = window.fetch
        window.testSpeechOffline = true
        window.fetch = function (input, ...rest) {
          if (new URL(input?.url ?? input, location.href).pathname === '/tts') {
            if (window.testSpeechOffline) return Promise.resolve(new Response(null, { status: 503 }))
            // The opt-in live check needs only one welcome line, even during a long game.
            window.testSpeechOffline = true
          }
          return original.call(this, input, ...rest)
        }
        Object.defineProperty(window, 'speechSynthesis', {
          value: {
            speak(line) {
              const entry = {
                lang: line.lang,
                text: line.text,
                rate: line.rate,
                pitch: line.pitch,
                finished: false,
                cancelled: false,
              }
              window.fallbackLines.push(entry)
              // The last utterance outlives the transition into the report.
              setTimeout(
                () => {
                  if (entry.cancelled) return
                  entry.finished = true
                  line.onend?.()
                },
                line.text.includes(credit) ? 3400 : 1100,
              )
            },
            cancel() {
              const entry = window.fallbackLines.at(-1)
              if (entry && !entry.finished) entry.cancelled = true
            },
          },
          configurable: true,
        })
      }, victoryCredit)
      await page.goto(target.href)
      await ready()
      if (custom) await tap('[data-cast-auto]')
      await page.locator('[data-cast-auto][aria-pressed=true]').waitFor()
      assert.equal(await page.locator('[data-cast-delay]').getAttribute('data-cast-delay'), '0')
      const deskVoice = page.locator('[data-cast-voice]')
      assert.equal(await deskVoice.getAttribute('aria-pressed'), 'true')
      await deskVoice.tap()
      await tap('[data-cast-delay]')
      await page.locator('[data-cast-delay="10"]').waitFor()
      assert.equal(await deskVoice.getAttribute('aria-pressed'), 'false')
      await deskVoice.tap()
      await tap('[data-cast-delay]')
      await page.locator('[data-cast-delay="0"]').waitFor()
      await page.locator('[data-cast-auto][aria-pressed=true]').waitFor()
      await shot('standby')
      send('create', {
        mode,
        pick: {
          team: 0,
          lane: 'clash',
          hero: 'frog',
          name: names ? '[quiet] 胖虎' : '奶蛙台 A',
          spell: 'flash',
        },
      })
      await page.locator('[data-cast-room]').waitFor()
      const code = messages.find((m) => m.type === 'room').room.code
      assert.equal(await page.locator('[data-cast-room]').innerText(), code)
      if (mode === 'aram') {
        send('start')
        for (let i = 0; i < 40 && !messages.some((m) => m.room?.aram); i++) await wait(100)
        const deal = messages.find((m) => m.room?.aram)?.room.aram
        assert.equal(new Set(deal.hands).size, 5)
        assert.equal(deal.dice, 2)
        assert.equal(await page.locator('[data-cast-bans]').count(), 0)
      } else {
        send('ban', { hero: 'tea' })
        await page.locator('[data-cast-bans] img').waitFor()
      }
      assert.equal(await page.locator('[data-cast-seat]').count(), mode === 'duel' ? 2 : 10)
      await shot('draft')
      await resize(844, 390)
      await shot('draft-small')
      await resize(1366, 768)
      assert.equal(await page.evaluate(() => window.fieldRequests), 0, 'Standby should not allocate a WebGL field')
      start = Date.now()
      send('start')
      await page.locator('[data-bc-hud]').waitFor({ timeout: 35000 })
      assert.ok(await page.evaluate(() => window.fieldRequests > 0))
      assert(firstFrame >= start && firstFrame - start < 4000, 'Expected the default live channel')
      console.log('Received first broadcast after', firstFrame - start, 'ms; player clock', elapsed)
      assert.equal(await page.locator('.mc-controls').count(), 0)
      await page.locator('[data-bc-voice][aria-pressed=true][data-mode=system]').waitFor()
      const fallback = await page.evaluate(() => window.fallbackLines)
      assert.equal(fallback[0].lang, 'zh-TW')
      assert.deepEqual([fallback[0].rate, fallback[0].pitch], [1, Math.fround(0.98)])
      assert(fallback[0].text.includes(mode === 'aram' ? '單中大亂鬥' : '奶蛙開播'))
      if (names) {
        await page.waitForFunction(() => window.fallbackLines.some((line) => line.text.includes('胖虎')))
        const nickname = await page.evaluate(() =>
          window.fallbackLines.find((line) => line.text.includes('胖虎')),
        )
        assert(!/quiet|[<>()[\]]/.test(nickname.text))
        assert.match(nickname.text, /胖虎的奶蛙/)
        const ticker = await page.locator('[data-bc-call]').allTextContents()
        assert(ticker.some((text) => text.includes('胖虎的奶蛙') && !text.includes('quiet')))
        await shot('named-play')
        console.log('Human ultimate reached both the ticker and browser speech with direction tags removed')
      }
      await tap('[data-bc-voice]')
      await page.locator('[data-bc-voice][data-mode=off]').waitFor()
      console.log('HTTP 503 reached zh-TW Web Speech, with a System badge')
      if (process.env.NEURAL === '1') {
        await page.evaluate(() => (window.testSpeechOffline = false))
        const voice = page.waitForResponse(
          (res) => new URL(res.url()).pathname === '/tts' && res.request().method() === 'POST',
        )
        await tap('[data-bc-voice]')
        const mp3 = await voice
        assert.equal(mp3.status(), 200)
        const line = mp3.request().postDataJSON()
        assert.equal(line.mood, 'calm')
        assert.equal(line.lang, 'tw')
        assert(!/[<>()[\]]/.test(line.text))
        const fish = mp3.headers()['x-voice']?.startsWith('fish:')
        const mode = fish ? 'fish' : 'neural'
        if (process.env.TTS_PROVIDER) assert.equal(fish ? 'fish' : 'edge', process.env.TTS_PROVIDER)
        const badge = page.locator('[data-bc-voice][data-mode=' + mode + ']')
        await badge.waitFor()
        if (fish) {
          assert.match((await badge.getAttribute('title')) ?? '', /Fish Audio/)
          assert.equal(await badge.locator('span').textContent(), 'Fish')
        }
        console.log('Actual Web Audio playback with', mode, 'badge')
        await shot('voice')
        await tap('[data-bc-voice]')
      }
      await page.evaluate(() => (window.testSpeechOffline = true))
      await tap('[data-bc-voice]')
      await page.locator('[data-bc-voice][data-mode=system]').waitFor()
      const unlocked = await page.evaluate(() => window.audioStarts)
      assert.equal(await page.locator('[data-bc-hero]').count(), mode === 'duel' ? 2 : 10)
      assert.equal(await page.locator('[data-bc-delay]').getAttribute('data-bc-delay'), '0')
      await page.locator('[data-bc-camera=auto] [data-bc-call]').first().waitFor()
      await shot('auto')
      const lock = page.locator('[data-bc-hero]').last()
      const id = await lock.getAttribute('data-bc-hero')
      await lock.tap()
      await page.locator('[data-bc-camera="' + id + '"]').waitFor()
      await tap('[data-bc-vision="0"]')
      await page.locator('[data-bc-vision="0"][aria-pressed=true]').waitFor()
      await shot('blue-vision')
      await page.keyboard.press('1')
      await page.locator('[data-bc-hero][aria-pressed=true][aria-keyshortcuts="1"]').waitFor()
      await tap('[data-bc-vision="1"]')
      await page.locator('[data-bc-vision="1"][aria-pressed=true]').waitFor()
      await tap('[data-bc-vision="full"]')
      await page.mouse.move(700, 390)
      await page.mouse.down()
      await page.mouse.move(625, 425, { steps: 5 })
      await page.mouse.up()
      if (process.env.MOBILE_WEBKIT === '1') {
        // Mobile WebKit has no wheel. Exercise the two-pointer camera path.
        await page.locator('[data-bc-camera=free]').waitFor()
        await tap('[data-bc-director]')
        await page.locator('[data-bc-camera=auto]').waitFor()
        await page.evaluate(() => {
          const field = document.getElementById('scene')
          const finger = (event, id, x) => field.dispatchEvent(new PointerEvent(event, {
            bubbles: true, pointerType: 'touch', pointerId: id, button: 0, clientX: x, clientY: 390,
          }))
          finger('pointerdown', 41, 650)
          finger('pointerdown', 42, 740)
          finger('pointermove', 42, 790)
          finger('pointerup', 42, 790)
          finger('pointerup', 41, 650)
        })
      } else await page.mouse.wheel(0, -200)
      await page.locator('[data-bc-camera=free]').waitFor()
      await shot('manual')
      await tap('[data-bc-director]')
      await page.locator('[data-bc-camera=auto]').waitFor()
      await tap('[data-bc-delay]')
      await page.locator('[data-bc-delay="10"]').waitFor()
      await tap('[data-bc-delay]')
      await page.locator('[data-bc-delay="0"]').waitFor()
      await shot('live')
      await tap('[data-bc-delay]')
      await page.locator('[data-bc-delay="10"]').waitFor()
      await page.locator('[data-bc-voice][aria-pressed=true]').waitFor()
      assert.equal(await page.evaluate(() => window.audioStarts), unlocked)
      console.log('Live and delayed feeds preserved the unlocked audio context')
      for (const [w, h] of [
        [844, 390],
        [568, 320],
        [390, 844],
      ]) {
        await resize(w, h)
        await shot('tv-' + w)
      }
      console.log(
        'Pre-game room, both fog views, auto camera, keyboard, lock, free pan, zoom and delay changes passed',
      )
      await resize(1024, 576)
      send('leave')
      if (quick) return
      console.log('AI takeover; observing the live simulation through the delayed final frame.')
      await page.locator('[data-bc-calls] [data-bc-call]').nth(1).waitFor({ timeout: 120000 })
      await shot('ticker')
      await page.locator('[data-broadcast-report]').waitFor({ timeout: 1500000 })
      // The booth voices the credit first. The crystal aside stays in the written call.
      const written = await page.locator('[data-report-timeline] [data-callout]').last().innerText()
      assert(written.includes('水晶') && written.includes(victoryCredit), written)
      const spoken = await page.waitForFunction(
        (credit) =>
          window.fallbackLines.find((line) => line.text.includes(credit) && line.finished && !line.cancelled)?.text,
        victoryCredit,
      )
      if (mode === 'duel') assert.doesNotMatch(written + (await spoken.jsonValue()), /MVP|SVP/)
      console.log('The victory call completed after the report opened')
      const count = mode === 'duel' ? 2 : 10
      assert.equal(await page.locator('[data-report-player]').count(), count)
      assert.equal(await page.locator('[data-medal]').count(), mode === 'duel' ? 0 : 2)
      await page.locator('[data-gold-chart]').waitFor()
      assert((await page.locator('[data-pin]').count()) > 0)
      await resize(1440, 810)
      await shot('report')
      const download = page.waitForEvent('download')
      await tap('[data-report-export]')
      const file = await download
      const log = JSON.parse(readFileSync(await file.path(), 'utf8'))
      assert.equal(log.players.length, count)
      if (mode === 'duel') {
        assert.deepEqual(log.players.map((p) => p.medal), ['', ''])
        assert.equal(await page.locator('.br-star').count(), 2)
        assert.equal(await page.locator(`.br-star[data-team="${log.winner}"] strong`).textContent(), '勝者')
        assert.doesNotMatch(await page.locator('.br-headline').innerText(), /MVP|SVP/)
      }
      assert.equal(log.mode, mode)
      assert.ok(log.players.every((p) => p.items.length === 6 && Number.isInteger(p.earned)))
      assert.ok(log.gold.every((p) => [p.red, p.blue, p.lead].every(Number.isInteger) && p.blue - p.red === p.lead))
      if (mode === 'aram') assert(log.milestones.some((m) => m.kind === 'shrine'))
      assert.ok(log.gold.length > 2 && log.calls.length > 1)
      assert.equal(log.gold.at(-1).time, log.seconds)
      assert.ok(log.milestones.some((m) => m.kind === 'tower'))
      assert.ok(!/"(?:token|state|units|code)":/.test(JSON.stringify(log)))
      console.log(
        'Report exported',
        log.seconds,
        'seconds',
        log.kills,
        log.milestones.length,
        'milestones,',
        log.calls.length,
        'commentary lines',
      )
      for (const [w, h] of [
        [844, 390],
        [390, 844],
      ]) {
        await resize(w, h)
        await shot('report-' + w)
      }
      await tap('[data-watch-next]')
      await page.locator('[data-cast-auto][aria-pressed=true]').waitFor()
      await tap('[data-cast-exit]')
      await page.locator('[data-act=spectate]').waitFor()
      await wait(120)
    } finally {
      if (host.readyState === WebSocket.OPEN) host.close()
    }
  },
  [1366, 768],
  process.env.MOBILE_WEBKIT === '1',
)
