// Exercise the production TV, host and MP3 decoder on loopback. Feed a local
// recording through the Fish transport so a fast rematch overlaps a long MVP.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { FishAudio } from '../server/fish.ts'
import { createHost } from '../server/http.ts'
import { SpeechCache } from '../server/tts.ts'
import { VERSION } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { itemList } from '../src/sim/items.ts'
import { playTest } from './play-test.mjs'

if (process.env.SITE || process.env.ROOM_SERVER) throw Error('Use a local host for the TV rehearsal')
const recording = readFileSync('public/voices/frog/select.mp3')
// Headerless 48 kbps mono. Keep the long call above ten seconds even when
// the selection voice is replaced with a shorter take.
const longCall = Buffer.concat(Array(Math.ceil((10.3 * 6000) / recording.length)).fill(recording))
const shortCall = Buffer.concat([recording, recording])
const speech = new SpeechCache(
  async () => {
    throw Error('Unexpected fallback')
  },
  500,
  20,
  1 << 20,
  new FishAudio({ apiKey: 'fixture', model: 's3-pro', latency: 'balanced' }, async (_, init) => {
    const { text } = JSON.parse(init.body)
    const bytes = text.includes('MVP') ? longCall : shortCall
    return new Response(bytes, { headers: { 'Content-Type': 'audio/mpeg' } })
  }),
  false,
)

let takeDown
function makeHost() {
  return createHost(
    resolve(process.env.DIST || 'dist'),
    (opts) => {
      const game = new Game(opts)
      // Keep both rounds on the scripted commentary sequence. An unrelated
      // bot cast can otherwise queue its own line during the ten-second MVP.
      for (const hero of game.world.roster) if (hero.bot) game.setBot(hero.id, false)
      const step = game.step.bind(game)
      game.step = () => {
        step()
        if (!takeDown) return
        const { roster, units } = game.world
        game.down(
          units.find((u) => u.team === 1 && u.kind === takeDown),
          roster[0],
        )
        takeDown = undefined
      }
      return game
    },
    new Set(itemList.map((i) => i.id)),
    speech,
  )
}

await playTest(
  'tv-continuity',
  async ({ page, site, ready, tap, shot }) => {
    const socket = new WebSocket(new URL('/ws', site).href.replace(/^http/, 'ws'))
    const send = (type, fields = {}) => socket.send(JSON.stringify({ v: VERSION, type, ...fields }))
    try {
      await once(socket, 'open')
      await page.addInitScript((sizes) => {
        const clips = (window.clips = [])
        // A new-round wave call may be prefetched while the previous MVP is
        // speaking, then replaced by the kill. Follow bytes through the real
        // decoder to the actual speaker instead of counting network requests.
        const requested = new WeakMap()
        const decoded = new WeakMap()
        const fetchVoice = window.fetch.bind(window)
        window.fetch = async (url, init) => {
          const response = await fetchVoice(url, init)
          if (new URL(response.url).pathname === '/tts' && init?.method === 'POST') {
            const read = response.arrayBuffer.bind(response)
            const { text } = JSON.parse(init.body)
            response.arrayBuffer = async () => {
              const data = await read()
              requested.set(data, text)
              return data
            }
          }
          return response
        }
        window.AudioContext = class extends window.AudioContext {
          async decodeAudioData(data) {
            const bytes = data.byteLength
            const buffer = await super.decodeAudioData(data)
            if (sizes.includes(bytes) && requested.has(data)) decoded.set(buffer, requested.get(data))
            return buffer
          }
          createBufferSource() {
            const source = super.createBufferSource()
            const start = source.start.bind(source)
            const stop = source.stop.bind(source)
            source.start = (...args) => {
              if (decoded.has(source.buffer)) {
                const clip = {
                  text: decoded.get(source.buffer),
                  start: performance.now(),
                  time: this.currentTime,
                  duration: source.buffer.duration,
                  stopped: false,
                }
                clips.push(clip)
                source.addEventListener('ended', () => {
                  clip.end = performance.now()
                  clip.elapsed = this.currentTime - clip.time
                })
                source.stop = (...params) => {
                  clip.stopped = true
                  return stop(...params)
                }
              }
              return start(...args)
            }
            return source
          }
        }
      }, [shortCall.length, longCall.length])
      await page.goto(new URL('?spectate=1', site).href)
      await ready()
      await page.locator('[data-cast-voice][aria-pressed=true]').waitFor()
      await page.keyboard.press('Space')
      const welcome = once(socket, 'message')
      send('create', {
        mode: 'duel',
        pick: { hero: 'frog', lane: 'mid', team: 0, spell: 'flash', name: '杏仁' },
      })
      assert.equal(JSON.parse((await welcome)[0].data).type, 'room')
      send('start')
      const hud = page.locator('[data-bc-hud]')
      await hud.waitFor()
      await page.waitForFunction(() => window.clips.length > 0)
      takeDown = 'hero'
      await page.waitForFunction(() => window.clips.length >= 2)
      assert.match(await page.evaluate(() => window.clips[0].text), /奶蛙開播/)
      assert.match(await page.evaluate(() => window.clips[1].text), /杏仁/)
      assert.equal(await page.evaluate(() => window.clips[0].stopped), false, 'cut off the welcome')
      // Restart the moment the host confirms the result. The previous
      // fight is still being read, with victory waiting behind it.
      const timeout = AbortSignal.timeout(10000)
      takeDown = 'crystal'
      for (;;) {
        const [message] = await once(socket, 'message', { signal: timeout })
        const msg = JSON.parse(message.data)
        if (msg.type === 'room' && msg.room.phase === 'finished') break
      }
      send('rematch')
      send('start')
      await page.locator('[data-broadcast-report]').waitFor()
      await page.waitForFunction(() => window.clips.length >= 3)
      assert.match(await page.evaluate(() => window.clips[2].text), /MVP.*杏仁/)
      await hud.waitFor()
      const during = await page.evaluate(() => window.clips[2])
      assert(during.duration > 10 && !during.stopped && !during.end, 'the rematch must overlap the MVP')
      await shot('rematch-during-mvp')
      await page.waitForFunction(() => {
        const call = window.clips[2]
        return performance.now() - call.start >= (call.duration - 4) * 1000
      })
      takeDown = 'hero'
      await page.waitForFunction(() => window.clips.length >= 4, null, { timeout: 30000 })
      const clips = await page.evaluate(() => window.clips)
      assert.match(clips[3].text, /杏仁/)
      for (const [i, clip] of clips.slice(0, 3).entries()) {
        assert.equal(clip.stopped, false, 'stopped clip ' + i)
        assert(clip.elapsed >= clip.duration - 0.05, 'short playback ' + i)
        const gap = clips[i + 1].start - clip.end
        assert(gap >= 120, 'missing pause after clip ' + i)
        console.log(
          'Played',
          clip.elapsed.toFixed(3),
          'of',
          clip.duration.toFixed(3),
          's, gap',
          Math.round(gap),
          'ms',
        )
      }
      await tap('[data-bc-voice]')
      await page.locator('[data-bc-voice][data-mode=off]').waitFor()
      assert.equal(
        await page.evaluate(() => window.clips[3].stopped),
        true,
        'explicit mute still stops audio',
      )
    } finally {
      if (socket.readyState === WebSocket.OPEN) send('leave')
      socket.close()
    }
  },
  [844, 390],
  process.env.MOBILE_WEBKIT === '1',
  makeHost,
)
