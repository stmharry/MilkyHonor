// Measure the real decoded soundtrack down the game's Web Audio gain path.
// Speed up a source only when a test requires its natural ended event.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { playTest } from './play-test.mjs'
import { playlists, trackNames } from '../src/view/music.ts'

function observe() {
  const probe = (window.tracks = {
    played: [],
    ended: [],
    errors: [],
    peaks: {},
    contexts: new Set(),
    media: 0,
  })
  const urls = new WeakMap(),
    gains = new WeakMap(),
    observed = new WeakSet()
  window.Audio = class extends Audio {
    constructor(...args) {
      super(...args)
      probe.media++
    }
  }
  const fetch = window.fetch
  window.fetch = async (...args) => {
    const result = await fetch.apply(window, args)
    const id = String(args[0]).match(/\/audio\/(?!sfx-sprite)([^/]+)\.mp3$/)?.[1]
    if (id) {
      const read = result.arrayBuffer.bind(result)
      result.arrayBuffer = async () => {
        const data = await read()
        urls.set(data, id)
        return data
      }
    }
    return result
  }
  const decode = AudioContext.prototype.decodeAudioData
  AudioContext.prototype.decodeAudioData = function (...args) {
    const id = urls.get(args[0])
    const result = decode.apply(this, args)
    if (id)
      result.then(
        (buffer) => urls.set(buffer, id),
        (e) => probe.errors.push(String(e)),
      )
    return result
  }
  const connect = AudioBufferSourceNode.prototype.connect
  AudioBufferSourceNode.prototype.connect = function (target, ...args) {
    if (urls.has(this.buffer)) gains.set(this, target)
    return connect.call(this, target, ...args)
  }
  const stop = AudioBufferSourceNode.prototype.stop
  AudioBufferSourceNode.prototype.stop = function (...args) {
    if (this === probe.source) {
      probe.offset += this.context.currentTime - probe.begin
      probe.source = undefined
    }
    return stop.apply(this, args)
  }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    const id = urls.get(this.buffer)
    if (!id) return start.apply(this, args)
    const ctx = this.context,
      gain = gains.get(this)
    if (probe.source) probe.errors.push('overlapping tracks')
    probe.contexts.add(ctx)
    probe.played.push(id)
    probe.source = this
    probe.id = id
    probe.offset = args[1] || 0
    probe.begin = ctx.currentTime
    probe.gain = gain
    if (!observed.has(gain)) {
      observed.add(gain)
      const meter = ctx.createAnalyser()
      gain.connect(meter)
      const values = new Float32Array(meter.fftSize)
      setInterval(() => {
        if (!probe.source || probe.gain !== gain) return
        meter.getFloatTimeDomainData(values)
        let peak = 0
        for (const v of values) peak = Math.max(peak, Math.abs(v))
        probe.peaks[probe.id] = Math.max(peak, probe.peaks[probe.id] || 0)
      }, 35)
    }
    this.addEventListener(
      'ended',
      () => {
        if (probe.source === this) {
          probe.ended.push(id)
          probe.source = undefined
        }
      },
      { capture: true, once: true },
    )
    return start.apply(this, args)
  }
  probe.time = () => probe.offset + (probe.source ? probe.source.context.currentTime - probe.begin : 0)
}
await playTest(
  'music',
  async ({ page, context, ready, shot, resize, tap }) => {
    await page.locator('.release .ready').waitFor({ timeout: 55000 })
    await page.addInitScript(observe)
    await context.setOffline(true)
    await page.reload()
    await ready()
    assert.equal(await page.evaluate(() => tracks.contexts.size), 0)
    const ids = Object.keys(trackNames)
    const ranges = await page.evaluate(async (ids) => {
      const results = []
      for (const id of ids) {
        const range = await fetch('./audio/' + id + '.mp3', { headers: { Range: 'bytes=8-31' } })
        results.push([
          range.status,
          range.headers.get('content-range'),
          ...new Uint8Array(await range.arrayBuffer()),
        ])
      }
      return results
    }, ids)
    for (const [index, id] of ids.entries()) {
      const bytes = readFileSync('public/audio/' + id + '.mp3')
      assert.deepEqual(ranges[index], [206, 'bytes 8-31/' + bytes.length, ...bytes.subarray(8, 32)])
    }
    console.log('All 7 offline ranges match the masters')
    const open = () => tap('[data-act=settings]')
    const close = () => tap('dialog[open] header [data-dismiss]')
    const next = () => tap('[data-next-track]')
    const time = () => page.evaluate(() => tracks.time())
    const summary = () =>
      page.evaluate(() => ({
        id: tracks.id,
        time: tracks.time(),
        media: tracks.media,
        contexts: tracks.contexts.size,
        playing: !!tracks.source,
        gain: tracks.gain?.gain.value,
        state: tracks.gain?.context.state,
        played: tracks.played,
        ended: tracks.ended,
        errors: tracks.errors,
        peaks: tracks.peaks,
      }))
    const playing = async (id, locale = 0) => {
      try {
        await page.waitForFunction(
          (id) => {
            const { source, peaks } = tracks
            return (
              source &&
              tracks.id === id &&
              tracks.time() > 0.1 &&
              source.context.state === 'running' &&
              peaks[id] > 0.0001 &&
              document.querySelector('.playing [data-track]')?.dataset.track === id
            )
          },
          id,
          { timeout: 10000 },
        )
        assert.equal(await page.locator('[data-track]').textContent(), trackNames[id][locale])
      } catch (e) {
        console.error('Playback check for', id, await summary())
        throw e
      }
    }
    const paused = async () => {
      await page.waitForFunction(() => !tracks.source && !document.querySelector('.music-row.playing'))
      const t = await time()
      await page.waitForTimeout(165)
      assert(Math.abs((await time()) - t) < 0.075)
      return t
    }
    const level = (n) =>
      page.locator('[data-level=music]').evaluate((el, level) => {
        el.value = level
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }, n)
    const finish = async () => {
      await page.evaluate(() => {
        tracks.source.playbackRate.value = 32
      })
    }
    const [roll, lofi, jazz, chip, flute, edm] = playlists.lobby
    const gardens = playlists.battle[2]
    await open()
    await playing(roll)
    await shot('roll-call')
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
    const hiddenAt = await paused()
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await playing(roll)
    assert(Math.abs((await page.evaluate(() => tracks.offset)) - hiddenAt) < 0.05)
    await page.evaluate(() => tracks.source.context.suspend())
    await paused()
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await playing(roll)
    assert.equal((await summary()).media, 0)
    console.log(
      'Recovered after pagehide without pageshow and after suspending a live context. No media player created.',
    )
    await finish()
    await playing(lofi)
    assert.deepEqual((await summary()).ended, [roll])
    await next()
    await playing(jazz)
    await level(0)
    const saved = await paused()
    await level(35)
    await playing(jazz)
    await page.waitForFunction(() => Math.abs(tracks.gain.gain.value - 0.35) < 0.005)
    assert((await time()) >= saved - 0.05)
    await tap('[data-mute]')
    await paused()
    await next()
    await paused()
    assert.equal(await page.locator('[data-track]').getAttribute('data-track'), chip)
    await tap('[data-mute]')
    await playing(chip)
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    const pos = await paused()
    await page.evaluate(() => {
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await playing(chip)
    assert((await time()) >= pos - 0.05)
    await next()
    await playing(flute)
    await next()
    await playing(edm)
    await finish()
    await playing(roll)
    console.log('Real endings, manual skip, mute and hidden-tab pause passed')
    await close()
    for (const [locale, index] of [
      ['en', 1],
      ['cn', 2],
      ['tw', 0],
    ]) {
      await tap('[data-lang=' + locale + ']')
      await open()
      await playing(roll, index)
      if (index === 1) {
        for (const [w, h] of [
          [320, 568],
          [568, 320],
          [844, 390],
        ]) {
          await resize(w, h)
          await shot('english-' + w)
          const bounds = await page.locator('.music-row').evaluate((el) => {
            const rect = el.querySelector('button').getBoundingClientRect()
            return [el.scrollWidth - el.clientWidth, rect.width, rect.height, rect.left, rect.right]
          })
          assert(
            bounds[0] < 2 && bounds[1] >= 40 && bounds[2] >= 40 && bounds[3] > 0 && bounds[4] <= w,
            String(bounds),
          )
        }
      }
      await close()
    }
    await tap('[data-mode=duel]')
    await tap('[data-act=play]')
    await page.locator('.mh-root').waitFor({ timeout: 35000 })
    await ready()
    await tap('[data-menu]')
    await playing(flute)
    await shot('duel')
    await finish()
    await playing(edm)
    await next()
    await playing(gardens)
    await page.waitForFunction(() => tracks.gain.gain.value > 0.53)
    await next()
    await playing(chip)
    await tap('[data-abandon]')
    await tap('[data-leave]')
    await page.locator('[data-act=play]').waitFor()
    await open()
    await playing(lofi)
    const report = await summary()
    console.log('Output on a single gesture-unlocked AudioContext', report)
    assert.equal(report.contexts, 1)
    assert.equal(report.media, 0)
    assert.deepEqual(report.errors, [])
    assert.deepEqual(report.ended, [roll, edm, flute])
    assert.deepEqual(Object.keys(report.peaks).sort(), ids.sort())
  },
  [844, 390],
  process.env.MOBILE_WEBKIT === '1',
)
