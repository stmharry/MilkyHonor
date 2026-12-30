// Real browser decoder and audio output with an intentionally gated resume()
// and a local, previously recorded MP3. Never call a provider from this test.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { decodeReply, encodeCommand } from '../src/net/protocol.ts'
import { playTest } from './play-test.mjs'
if (process.env.SITE || process.env.ROOM_SERVER) throw Error('Use a local host for the TV rehearsal')

await playTest(
  'tv-voice',
  async ({ page, site, ready, shot, tap }) => {
    const socket = new WebSocket(new URL('/ws', site).href.replace(/^http/, 'ws'))
    socket.binaryType = 'arraybuffer'
    const send = (type, fields = {}) => socket.send(encodeCommand({ type, ...fields }))
    try {
      await once(socket, 'open')
      await page.addInitScript(() => {
        // Exercise the legacy MP3 route here. measure:tts-live exercises both real transports.
        Object.defineProperty(window, 'AudioDecoder', { configurable: true, value: undefined })
        const probe = (window.probe = { requests: 0, decoded: 0, played: 0, ended: 0, fallback: 0 })
        const pending = new Promise(() => {})
        let blocked = true
        for (const type of ['pointerdown', 'keydown'])
          addEventListener(type, () => (blocked = false), { capture: true, once: true })
        const Original = window.AudioContext
        window.AudioContext = class extends Original {
          get state() {
            return blocked ? 'suspended' : super.state
          }
          resume() {
            return blocked ? pending : super.resume()
          }
          async decodeAudioData(data) {
            const decoded = await super.decodeAudioData(data)
            probe.decoded++
            return decoded
          }
          createBufferSource() {
            const source = super.createBufferSource()
            const start = source.start.bind(source)
            source.start = (...args) => {
              if (source.buffer?.duration > 0.15) {
                probe.played++
                source.addEventListener('ended', () => probe.ended++)
              }
              return start(...args)
            }
            return source
          }
        }
        const real = window.fetch.bind(window)
        window.fetch = async function (input, init) {
          if (new URL(input?.url ?? input, location.href).pathname !== '/tts') return real(input, init)
          probe.requests++
          const local = await real('/voices/frog/select.mp3')
          return new Response(await local.arrayBuffer(), {
            headers: { 'content-type': 'audio/mpeg', 'x-voice': 'fish:s3-pro' },
          })
        }
        Object.defineProperty(window, 'speechSynthesis', {
          configurable: true,
          value: {
            speak() {
              probe.fallback++
            },
            cancel() {},
          },
        })
      })
      await page.goto(new URL('?spectate=1', site).href)
      await ready()
      await page.locator('[data-cast-auto][aria-pressed=true]').waitFor()
      await page.locator('[data-cast-delay="0"]').waitFor()
      await page.locator('[data-cast-voice][aria-pressed=true]').waitFor()
      await page.locator('.bd-desk [data-voice-unlock]').waitFor()
      await shot('unlock-desk')
      const received = once(socket, 'message')
      send('create', {
        mode: 'duel',
        pick: { hero: 'frog', lane: 'mid', team: 0, spell: 'flash', name: '藍羽' },
      })
      const [message] = await received
      assert.equal(decodeReply(message.data).type, 'room')
      send('start')
      await page.locator('[data-bc-delay="0"]').waitFor()
      await page.waitForFunction(() => window.probe.decoded > 0)
      await page.waitForTimeout(6200)
      const pending = await page.evaluate(() => window.probe)
      assert.equal(pending.fallback, 0)
      assert.equal(pending.played, 0)
      assert(pending.requests >= 1)
      await page.locator('[data-bc-voice][aria-pressed=true]').waitFor()
      await page.locator('.bc-hud [data-voice-unlock]').waitFor()
      await shot('unlock-live')
      await tap('[data-voice-unlock]')
      await page.locator('[data-voice-unlock]').waitFor({ state: 'hidden' })
      await page.waitForFunction(() => window.probe.ended > 0)
      await page.locator('[data-bc-voice][data-mode=fish]').waitFor()
      assert.equal(await page.evaluate(() => window.probe.fallback), 0)
      await shot('fish-after-clip')
      await tap('[data-bc-voice]')
      await page.locator('[data-bc-voice][data-mode=off]').waitFor()
      await tap('[data-bc-delay]')
      await page.locator('[data-bc-delay="10"]').waitFor({ timeout: 32000 })
      await page.locator('[data-bc-voice][data-mode=off]').waitFor()
      await page.goto(new URL('?spectate=1&voice=0', site).href)
      await ready()
      await page.locator('[data-bc-voice][data-mode=off]').waitFor()
      assert.equal(await page.evaluate(() => window.probe.requests), 0)
      console.log(
        'Live + voice on, delayed gesture, real local MP3, sticky Fish indication, preserved mute and text-only launch passed.',
      )
    } finally {
      if (socket.readyState === WebSocket.OPEN) send('leave')
      socket.close()
    }
  },
  [844, 390],
  process.env.MOBILE_WEBKIT === '1',
)
