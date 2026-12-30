// Exercise the public host and production TV on loopback with a recorded voice.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { WebSocket } from 'ws'
import { decodeReply, encodeCommand } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { itemList } from '../src/sim/items.ts'

if (process.env.SITE || process.env.ROOM_SERVER) throw Error('Public TV test requires loopback')
Object.assign(process.env, { MILKY_PUBLIC: '1', MILKY_HOSTS: '127.0.0.1', MILKY_HISTORY: 'off' })
const { createHost } = await import('../server/http.ts')
const { BufferedSpeech } = await import('../server/tts.ts')
const { createOpus } = await import('../server/opus.ts')
const stream = process.env.STREAM_TV === '1'
const { playTest } = await import('./play-test.mjs')
const bytes = readFileSync('public/voices/frog/select.mp3')
let calls = 0
function makeHost() {
  return createHost(
    resolve(process.env.DIST || 'dist'),
    (options) => new Game(options),
    new Set(itemList.map((item) => item.id)),
    {
      async live(_, signal, sink) {
        if (!stream) throw new BufferedSpeech('mp3')
        calls++
        const encoder = await createOpus((packet) => {
          signal.throwIfAborted()
          sink.packet(packet)
        })
        try {
          sink.start('fish:' + 'b'.repeat(24), encoder.preSkip, false)
          const pcm = Buffer.alloc(48000)
          for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(Math.round(8000 * Math.sin(i / 17)), i)
          encoder.write(pcm)
          encoder.finish()
        } finally {
          encoder.dispose()
        }
      },
      async say() {
        calls++
        return { voice: 'fish:s3-pro', bytes }
      },
    },
  )
}

await playTest(
  'public-tv',
  async ({ page, site, ready }) => {
    const origin = new URL(site).origin
    const endpoint = new URL('/tts', site).href
    const ws = new URL('/ws', site).href.replace(/^http/, 'ws')
    const statuses = []
    const isSpeech = (res) => res.url() === endpoint && res.request().method() === 'POST'
    page.on('response', (res) => {
      if (isSpeech(res)) statuses.push(res.status())
    })
    let token
    const connections = []
    let packets = 0
    page.on('websocket', (socket) => {
      connections.push(socket.url())
      if (socket.url() !== ws) {
        assert.equal(socket.url(), new URL('/tts/live', ws).href)
        socket.on('framereceived', ({ payload }) => {
          if (Buffer.isBuffer(payload)) {
            assert.equal(payload.length, 94)
            packets++
          } else {
            assert(!payload.includes(token))
          }
        })
        return
      }
      socket.once('framereceived', ({ payload }) => {
        const hello = decodeReply(payload)
        if (hello.type === 'hello') token = hello.ttsToken
      })
    })
    await page.addInitScript(() => Object.defineProperty(window, 'speechSynthesis', { value: undefined }))
    const invite = new URL('?spectate=1', site)
    invite.searchParams.set('server', origin.replace(/^http/, 'ws'))
    await page.goto(invite.href)
    await ready()
    const address = page.locator('[data-cast-server]')
    await address.waitFor()
    assert.equal(await address.inputValue(), ws)
    assert.deepEqual(connections, [], 'TV must wait for confirmation of a supplied address')
    const follow = page.locator('[data-cast-auto]')
    await follow.click()
    await page.locator('[data-cast-voice][aria-pressed=true]').waitFor()
    // Unlock with a real keyboard activation on the same control. This
    // must not restart /ws or replace the first public audience grant.
    await follow.press('Space')

    const player = new WebSocket(ws, { origin })
    const send = (type, fields = {}) => player.send(encodeCommand({ type, ...fields }))
    try {
      await once(player, 'open')
      send('create', {
        mode: 'duel',
        pick: { hero: 'frog', lane: 'mid', team: 0, spell: 'flash', name: 'Host' },
      })
      await page.locator('[data-cast-room]').waitFor()
      assert.ok(/^[A-Za-z0-9_-]{32}$/.test(token), 'Expected a public TV hello')
      assert.deepEqual(connections.filter((url) => url === ws), [ws], 'Follow must reuse the room socket')

      // A live socket on the same IP and a valid Origin alone must not authorize speech.
      const denied = await fetch(endpoint, {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang: 'en', text: 'Welcome' }),
      })
      assert.equal(denied.status, 403)
      assert.equal(calls, 0)

      const opening = stream ? undefined : page.waitForResponse(isSpeech, { timeout: 35000 })
      send('start')
      if (opening) {
        const response = await opening
        assert.equal(response.status(), 200)
        const request = response.request()
        assert.equal(await request.headerValue('origin'), origin)
        assert.ok((await request.headerValue('x-tts-token')) === token, 'Missing TV token')
      }
      // The badge changes only after Web Audio decodes and starts the take.
      await page.locator('[data-bc-voice][data-mode=fish]').waitFor({ timeout: 35000 })
      assert.ok(calls > 0)
      if (stream) {
        assert(packets > 2)
        assert.deepEqual(statuses, [])
      }
      assert.ok(
        statuses.every((status) => status === 200),
        'Unexpected TV speech statuses ' + statuses,
      )
    } finally {
      player.close()
    }
  },
  [844, 390],
  process.env.MOBILE_WEBKIT === '1',
  makeHost,
)
