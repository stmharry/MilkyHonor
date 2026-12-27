// Model two mobile activation policies while retaining the real offline MP3,
// Web Audio nodes and decoded output. This cannot test a hardware mute switch.
import assert from 'node:assert/strict'
import { playTest } from './play-test.mjs'

function gate() {
  const allow = new URL(location.href).searchParams.get('audio-unlock')
  if (!allow) return
  const state = (window.soundProbe = {
    allow,
    attempts: [],
    primes: 0,
    songs: 0,
    contexts: 0,
    media: 0,
    peak: 0,
  })
  const session = { type: 'auto' }
  Object.defineProperties(navigator, {
    audioSession: { configurable: true, value: session },
    getAutoplayPolicy: { configurable: true, value: () => 'disallowed' },
  })
  const Audio = window.Audio
  window.Audio = class extends Audio {
    constructor(...args) {
      super(...args)
      state.media++
    }
  }
  let gesture = ''
  for (const name of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
    window.addEventListener(
      name,
      () => {
        gesture = name
      },
      { capture: true, passive: true },
    )
  }
  const AudioContext = window.AudioContext
  window.AudioContext = class extends AudioContext {
    locked = true
    constructor(...args) {
      super(...args)
      state.contexts++
    }
    get state() {
      return this.locked ? 'suspended' : super.state
    }
    addEventListener(type, ...args) {
      if (type !== 'statechange') super.addEventListener(type, ...args)
    }
    async resume() {
      state.attempts.push(gesture)
      if (gesture !== allow) return new Promise(() => {})
      await super.resume()
      // Do not let Sound.sync on the gesture itself see the new state.
      await new Promise((done) => setTimeout(done, 100))
      this.locked = false
    }
    createBufferSource() {
      const source = super.createBufferSource()
      const start = source.start.bind(source)
      const wire = source.connect.bind(source)
      let level
      source.connect = (target, ...args) => {
        if (target instanceof GainNode) level = target
        return wire(target, ...args)
      }
      source.start = (...args) => {
        if (source.buffer?.length === 1) state.primes++
        if (source.buffer?.duration > 30 && source.buffer.numberOfChannels === 2) {
          state.songs++
          const meter = this.createAnalyser()
          level.connect(meter)
          const samples = new Float32Array(meter.fftSize)
          const timer = setInterval(() => {
            meter.getFloatTimeDomainData(samples)
            for (const n of samples) state.peak = Math.max(state.peak, Math.abs(n))
            if (state.peak > 0.001) clearInterval(timer)
          }, 24)
        }
        return start(...args)
      }
      return source
    }
  }
}

// Keep the MP3 decoder, mixer and output analyser real. Only spoof the
// failed device route and the activation state observed by recovery.
function routeFailure() {
  const failure = new URL(location.href).searchParams.get('route')
  if (!failure) return
  const probe = (window.routeProbe = {
    active: false,
    devices: 0,
    closures: 0,
    suspends: 0,
    peak: 0,
    songs: [],
    primes: [],
    resumes: [],
    sprites: 0,
    effects: [],
    failure: '',
  })
  Object.defineProperties(navigator, {
    audioSession: { configurable: true, value: { type: 'auto' } },
    getAutoplayPolicy: { configurable: true, value: () => 'disallowed' },
    userActivation: {
      configurable: true,
      value: {
        get isActive() {
          return probe.active
        },
      },
    },
  })
  const Native = window.AudioContext
  window.AudioContext = class extends Native {
    number = ++probe.devices
    frozen = null
    get state() {
      if (this.number === 1 && probe.failure) return failure === 'frozen' ? 'running' : 'interrupted'
      return super.state
    }
    get currentTime() {
      return this.frozen ?? super.currentTime
    }
    async suspend() {
      probe.suspends++
      await super.suspend()
      this.frozen = super.currentTime
    }
    resume() {
      probe.resumes.push([this.number, navigator.audioSession.type])
      if (this.number === 1 && probe.failure) {
        if (failure === 'interrupted') return new Promise(() => {})
        return Promise.resolve()
      }
      this.frozen = null
      return super.resume()
    }
    close() {
      probe.closures++
      return super.close()
    }
    async decodeAudioData(bytes) {
      const buffer = await super.decodeAudioData(bytes)
      if (buffer.duration > 26 && buffer.duration < 27 && buffer.numberOfChannels === 1) probe.sprites++
      return buffer
    }
    createBufferSource() {
      const source = super.createBufferSource()
      const start = source.start.bind(source)
      source.start = (...args) => {
        const b = source.buffer
        if (b?.length === 1) probe.primes.push(this.number)
        else if (b?.numberOfChannels === 2 && b.duration > 30) {
          probe.songs.push([this.number, args[1] ?? 0])
          if (this.number === 2) {
            const analyser = this.createAnalyser()
            source.connect(analyser)
            const data = new Float32Array(analyser.fftSize)
            const watch = setInterval(() => {
              analyser.getFloatTimeDomainData(data)
              for (const sample of data) probe.peak = Math.max(probe.peak, Math.abs(sample))
              if (probe.peak > 0.001) clearInterval(watch)
            }, 25)
          }
        } else if (b?.duration > 26 && b.duration < 27) probe.effects.push(this.number)
        return start(...args)
      }
      return source
    }
  }
}

await playTest(
  'audio-start',
  async ({ page, context, site, ready, tap }) => {
    await page.locator('.release .ready').waitFor({ timeout: 55000 })
    await page.addInitScript(gate)
    await context.setOffline(true)
    for (const allow of ['touchend', 'click']) {
      await page.goto(site + '?audio-unlock=' + allow)
      await ready()
      const read = () =>
        page.evaluate(() => ({
          ...window.soundProbe,
          type: navigator.audioSession.type,
          mediaTags: document.querySelectorAll('video,audio').length,
        }))
      assert.equal((await read()).contexts, 0)
      await tap('[data-act=settings]')
      try {
        await page.waitForFunction(() => window.soundProbe.peak > 0.001, null, { timeout: 12000 })
      } catch (error) {
        console.log(await read())
        throw error
      }
      const result = await read()
      assert.equal(result.attempts[0], 'pointerdown')
      assert(result.attempts.includes(allow))
      assert.equal(result.attempts.length, result.primes)
      assert.equal(result.contexts, 1)
      assert.equal(result.songs, 1)
      assert.equal(result.type, 'playback')
      assert.equal(result.media + result.mediaTags, 0)
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
      assert.equal((await read()).type, 'auto')
      console.log('Offline first tap', result)
    }
    await page.addInitScript(routeFailure)
    for (const kind of ['frozen', 'interrupted']) {
      await page.goto(site + '?route=' + kind)
      await ready()
      await tap('[data-act=settings]')
      await page.waitForFunction(() => routeProbe.songs.length === 1 && routeProbe.sprites === 1)
      await page.waitForTimeout(360)
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
      await page.waitForFunction(() => routeProbe.suspends === 1 && navigator.audioSession.type === 'auto')
      await page.evaluate(() => {
        routeProbe.failure = 'armed'
        window.dispatchEvent(new Event('pageshow'))
      })
      await page.waitForFunction(() => navigator.audioSession.type === 'auto', null, { timeout: 4000 })
      assert.equal(await page.evaluate(() => routeProbe.devices), 1)
      await tap('dialog[open] header [data-dismiss]')
      await page.waitForFunction(() => routeProbe.peak > 0.001, null, { timeout: 12000 })
      await page.waitForTimeout(410)
      await tap('[data-act=battlefields]')
      await tap('[data-mode=duel]')
      await page.waitForFunction(() => routeProbe.effects.includes(2), null, { timeout: 5000 })
      const result = await page.evaluate(() => window.routeProbe)
      assert.equal(result.devices, 2)
      assert.equal(result.closures, 1)
      assert.equal(result.sprites, 1)
      assert(result.primes.includes(2))
      assert(result.resumes.every(([, session]) => session === 'playback'))
      const restored = result.songs.filter(([device]) => device === 2)
      assert.equal(restored.length, 1)
      assert(restored[0][1] > 0)
      console.log('Offline route recovery', kind, result)
    }
  },
  [852, 393],
  process.env.MOBILE_WEBKIT === '1',
)
