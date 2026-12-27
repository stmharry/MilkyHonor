// Exercise the production client without replacing its modules. Hold actual
// downstream WebSocket messages until the first paint and a confirming packet
// have both arrived. No test flag or delayed transport in the game bundle.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { playTest } from './play-test.mjs'
import { games, makeHost, mobile } from './party-engine.mjs'

await playTest(
  'response',
  async ({ page, tap, ready, shot }) => {
    await page.evaluate(
      (bank) => {
        const queue = []
        const audio = AudioBufferSourceNode.prototype.start
        let held = false,
          probe
        AudioBufferSourceNode.prototype.start = function (...args) {
          if (probe && this.buffer) {
            const offset = args[1]
            const cue = Object.keys(bank).find(
              (key) => offset >= bank[key].start - 0.001 && offset <= bank[key].start + 0.105,
            )
            probe.sounds.push(cue ?? Math.round(this.buffer.duration * 1000))
          }
          return audio.apply(this, args)
        }
        window.arm = (key) => {
          probe = { key, sounds: [], ack: 0, delivered: 0 }
          window.probe = probe
        }
        window.deliver = () => {
          held = false
          for (const [ws, e] of queue.splice(0))
            ws.dispatchEvent(new MessageEvent('message', { data: e.data }))
        }
        window.WebSocket = class extends WebSocket {
          constructor(...args) {
            super(...args)
            this.addEventListener(
              'message',
              (e) => {
                if (!probe || !probe.seq) return
                const msg = JSON.parse(e.data)
                if (held) {
                  e.stopImmediatePropagation()
                  queue.push([this, e])
                  probe.ack = Math.max(probe.ack, msg.ack || 0)
                } else probe.delivered = Math.max(probe.delivered, msg.ack || 0)
              },
              true,
            )
          }
          send(data) {
            const cmd = JSON.parse(data)
            if (probe && !probe.seq && cmd.type === 'input' && cmd.input.action) {
              held = true
              probe.seq = cmd.seq
              probe.action = cmd.input.action.type
              probe.sounds.length = 0
              requestAnimationFrame(() => {
                const button = document.querySelector('.mc-' + probe.key)
                probe.first = {
                  delivered: probe.delivered,
                  sounds: probe.sounds.slice(),
                  pressed: button?.classList.contains('mc-held'),
                  cooling: button?.classList.contains('mc-cooling'),
                }
              })
            }
            return super.send(data)
          }
        }
      },
      JSON.parse(readFileSync('public/audio/sprite-manifest.json', 'utf8')),
    )
    await tap('[data-act=rooms]')
    await page.locator('.ml-player input').fill('A')
    await tap('.ml-arena[data-mode=duel]')
    await tap('.ml-actions .ml-gold')
    await page.locator('.ml-code b').waitFor()
    await page.locator('.ml-hero[aria-pressed=true][title="奶蛙"]').waitFor()
    await tap('.ml-foot .ml-gold')
    await page.locator('.mh-root').waitFor({ timeout: 35000 })
    await ready()
    // The browser observes sound samples, not their owners. An opponent
    // retreating with Flash can play the same sample during the held packet.
    const { g } = games[0]
    const rival = g.world.roster.find((u) => u.bot)
    assert(rival)
    g.setBot(rival.id, false)
    for (const [key, type, cue] of [
      ['e', 'skill', 'rush'],
      ['buy', 'buy', 'till'],
      ['spell', 'spell', 'zap'],
      ['heal', 'heal', 'pour'],
      ['recall', 'recall', 'recall'],
    ]) {
      await page.evaluate((key) => window.arm(key), key)
      await tap(key === 'buy' ? '.mh-quick [data-buy]' : '.mc-' + key)
      await page.waitForFunction(() => window.probe.first && window.probe.ack >= window.probe.seq)
      const p = await page.evaluate(() => window.probe)
      console.log(key, JSON.stringify(p))
      assert.equal(p.action, type)
      assert.equal(p.first.delivered, 0)
      assert(p.first.sounds.includes(cue), key + ' audio started on the first render')
      if (key !== 'buy') {
        assert.equal(p.first.pressed, true)
        assert.equal(p.first.cooling, key === 'recall')
      }
      await page.evaluate(() => window.deliver())
      await page.waitForFunction(() => window.probe.delivered >= window.probe.seq)
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      )
      const sounds = await page.evaluate(() => window.probe.sounds)
      assert.equal(sounds.filter((s) => s === cue).length, 1, key + ' replayed sound after acknowledgement')
      if (key !== 'buy')
        assert(await page.locator('.mc-' + key + '.mc-cooling').count(), key + ' authoritative cooldown')
    }
    await shot('confirmed')
  },
  [844, 390],
  mobile,
  makeHost,
)
