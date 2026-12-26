// Observe the real media stream and Web Audio output on the same element the
// game unlocks. Only seeking close to a real ending accelerates the rotation.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { playTest } from './play-test.mjs'
import { playlists, trackNames } from '../src/view/music.ts'

function observe() {
  const probe = (window.tracks = { played: [], ended: [], errors: [], peaks: {}, elements: new Set() })
  const play = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = function (...args) {
    if (this.src.includes('/audio/')) {
      probe.media = this
      if (!probe.elements.has(this)) {
        probe.elements.add(this)
        const song = () => this.currentSrc.split('/').pop().slice(0, -4)
        this.addEventListener('playing', () => probe.played.push(song()))
        this.addEventListener('ended', () => probe.ended.push(song()), true)
        this.addEventListener('error', () => probe.errors.push([this.src, this.error?.message]))
      }
    }
    return play.apply(this, args)
  }
  const source = AudioContext.prototype.createMediaElementSource
  AudioContext.prototype.createMediaElementSource = function (media) {
    const input = source.call(this, media)
    const connect = input.connect.bind(input)
    input.connect = (node, ...ports) => {
      probe.gain = node
      const analyser = this.createAnalyser()
      const values = new Float32Array(analyser.fftSize)
      node.connect(analyser)
      setInterval(() => {
        if (!media.currentSrc || media.paused) return
        const song = media.currentSrc.split('/').pop().slice(0, -4)
        analyser.getFloatTimeDomainData(values)
        let peak = 0
        for (const value of values) peak = Math.max(peak, Math.abs(value))
        probe.peaks[song] = Math.max(probe.peaks[song] ?? 0, peak)
      }, 40)
      return connect(node, ...ports)
    }
    return input
  }
}
await playTest(
  'music',
  async ({ page, context, ready, shot, resize, tap }) => {
    await page.locator('.release .ready').waitFor({ timeout: 55000 })
    await page.addInitScript(observe)
    await context.setOffline(true)
    await page.reload()
    await ready()
    assert.equal(await page.evaluate(() => tracks.elements.size), 0)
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
    const time = () => page.evaluate(() => tracks.media.currentTime)
    const summary = () =>
      page.evaluate(() => ({
        src: tracks.media?.src,
        time: tracks.media?.currentTime,
        duration: tracks.media?.duration,
        elements: tracks.elements.size,
        paused: tracks.media?.paused,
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
            const { media, peaks } = tracks
            return (
              media &&
              !media.paused &&
              media.currentTime > 0.1 &&
              media.currentSrc.endsWith('/' + id + '.mp3') &&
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
      await page.waitForFunction(() => tracks.media.paused && !document.querySelector('.music-row.playing'))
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
        const audio = tracks.media
        audio.currentTime = audio.duration - 0.45
      })
    }
    const [roll, lofi, jazz, chip, flute, edm] = playlists.lobby
    const gardens = playlists.battle[2]
    await open()
    await playing(roll)
    await shot('roll-call')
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
    console.log('Output on a single gesture-unlocked media element', report)
    assert.equal(report.elements, 1)
    assert.deepEqual(report.errors, [])
    assert.deepEqual(report.ended, [roll, edm, flute])
    assert.deepEqual(Object.keys(report.peaks).sort(), ids.sort())
  },
  [844, 390],
  process.env.MOBILE_WEBKIT === '1',
)
