import { chooseField, fieldValue, options as fieldOptions } from './fields.mjs'
import { reloadOffline } from './browser.mjs'
import { openHomeSettings, selectHomeHero, setHomeLanguage } from './menu-actions.mjs'
// Measure the real decoded soundtrack down the game's Web Audio gain path.
// Speed up a source only when a test requires its natural ended event.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { playTest } from './play-test.mjs'
import { playlists, trackNames,coreTracks,endings } from '../src/view/music.ts'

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
    const id = String(args[0]).split('?')[0].match(/\/audio\/(?!sfx-sprite)([^/]+)\.mp3$/)?.[1]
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
  const match=CacheStorage.prototype.match
  CacheStorage.prototype.match=async function(...args){
    const response=await match.apply(this,args)
    const id=String(args[0]).split('?')[0].match(/\/audio\/([^/]+)\.mp3$/)?.[1]
    if(id && response) {
      const read=response.arrayBuffer.bind(response)
      response.arrayBuffer=async()=>{const bytes=await read();urls.set(bytes,id);return bytes}
    }
    return response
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
  async ({ page, context, ready, shot, resize, tap, game }) => {
    await page.locator('.release .ready').waitFor({ timeout: 55000 })
    await page.addInitScript(observe)
    // Chromium can reset navigator.onLine on a controlled reload, while the
    // service worker still has an independent connection to the origin.
    const downloads=[]
    game?.server.on('request',req=>{
      if (req.url.includes('/audio/') && req.url.includes('.mp3')) downloads.push(req.url.split('?')[0])
    })
    const offlineReload=async()=>{
      await reloadOffline(page, ready)
      if (await page.evaluate(()=>navigator.onLine)) {
        await context.setOffline(false)
        await context.setOffline(true)
      }
      await page.waitForFunction(()=>!navigator.onLine)
    }
    await offlineReload()
    assert.equal(await page.evaluate(() => tracks.contexts.size), 0)
    const ids = Object.keys(trackNames)
    const listStored = async()=>page.evaluate(async()=>{
      const key=(await caches.keys()).find(k=>k.startsWith('milky-honor/'))
      const cache=await caches.open(key)
      return (await cache.keys()).map(r=>new URL(r.url).pathname.match(/\/audio\/([^/]+)\.mp3$/)?.[1]).filter(Boolean).sort()
    })
    assert.deepEqual(await listStored(),[...coreTracks,...endings,'sfx-sprite'].sort())
    console.log('First install stores four core songs, two result themes and the effects sprite')
    const selector=page.locator('[data-track-mode]')
    const choose=async id=>{await chooseField(selector, id);assert.equal(await fieldValue(selector),id)}
    const savedMode=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('milky-honor.preferences.1')).musicMode)
    const open = () => openHomeSettings(page, 'audio')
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
    const level = async (n) => {
      const slider = page.locator('[data-level=music]')
      await slider.focus()
      await slider.press('Home')
      for (let i=0;i<n;i+=5) await slider.press('ArrowRight')
      assert.equal(await fieldValue(slider),String(n))
    }
    const finish = async () => {
      await page.evaluate(() => {
        tracks.source.playbackRate.value = 32
      })
    }
    const [roll, lofi, swing, jig] = playlists.lobby
    const [flute, drift] = playlists.battle
    const gardens = 'across-the-tea-gardens'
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
    // Stay suspended longer than the 300 ms watchdog. A healthy second
    // interruption must not destroy the device while we wait for focus.
    await page.waitForTimeout(400)
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await playing(roll)
    assert.equal((await summary()).contexts, 1)
    assert.equal((await summary()).media, 0)
    console.log(
      'Recovered after pagehide without pageshow and after suspending a live context. No media player created.',
    )
    await finish()
    await playing(lofi)
    assert.deepEqual((await summary()).ended, [roll])
    assert.equal(await fieldValue(selector),'auto')
    await choose('milky-bollywood')
    await playing(roll)
    assert.equal(await savedMode(),'milky-bollywood')
    assert.deepEqual(await listStored(),[...coreTracks,...endings,'sfx-sprite'].sort())
    assert.deepEqual(downloads,[])
    await context.setOffline(false)
    await playing('milky-bollywood')
    assert.deepEqual(await listStored(),[...coreTracks,...endings,'sfx-sprite','milky-bollywood'].sort())
    const slices=await page.evaluate(()=>Promise.all(['bytes=0-1','bytes=-12','bytes=321-342'].map(async range=>{
      const r=await fetch('./audio/milky-latin.mp3',{headers:{Range:range}})
      return [r.status,...new Uint8Array(await r.arrayBuffer())]
    })))
    const latin=readFileSync('public/audio/milky-latin.mp3')
    assert.deepEqual(slices,[[206,...latin.subarray(0,2)],[206,...latin.subarray(-12)],[206,...latin.subarray(321,343)]])
    if(game) assert.deepEqual(downloads,['/audio/milky-bollywood.mp3','/audio/milky-latin.mp3'])
    assert(await page.evaluate(()=>tracks.source.loop))
    await finish()
    await page.waitForTimeout(1850)
    await playing('milky-bollywood')
    assert.equal((await summary()).played.filter(t=>t==='milky-bollywood').length,1)
    await next()
    await playing('milky-matsuri')
    assert.equal(await savedMode(),'milky-matsuri')
    await choose(lofi)
    await choose('auto')
    await next()
    await playing(swing)
    await level(0)
    const saved = await paused()
    await level(35)
    await playing(swing)
    await page.waitForFunction(() => Math.abs(tracks.gain.gain.value - 0.35) < 0.005)
    assert((await time()) >= saved - 0.05)
    await tap('[data-mute]')
    await paused()
    await next()
    await paused()
    assert.equal(await page.locator('[data-track]').getAttribute('data-track'), jig)
    await tap('[data-mute]')
    await playing(jig)
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    const pos = await paused()
    await page.evaluate(() => {
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await playing(jig)
    assert((await time()) >= pos - 0.05)
    for(const id of playlists.lobby.slice(4)){
      await next()
      await playing(id)
    }
    await finish()
    await playing(roll)
    console.log('Real endings, manual skip, mute and hidden-tab pause passed')
    // Keep the same selection for all locales, even when software rendering
    // the three screenshots takes longer than one full roll call.
    await choose(roll)
    assert(await page.evaluate(() => tracks.source.loop))
    await close()
    for (const [locale, index] of [
      ['en', 1],
      ['cn', 2],
      ['tw', 0],
    ]) {
      await setHomeLanguage(page, locale)
      await open()
      await playing(roll, index)
      assert.deepEqual((await fieldOptions(selector)).map(o=>o.label).slice(1),ids.map(id=>trackNames[id][index]))
      if (index === 1) {
        for (const [w, h] of [
          [667, 375],
          [568, 320],
          [844, 390],
        ]) {
          await resize(w, h)
          await page.locator('[data-next-track]').scrollIntoViewIfNeeded()
          await shot('english-' + w)
          const bounds = await page.locator('#prefs-audio .music-row').evaluate((row) => {
            const next = row.querySelector('[data-next-track]').getBoundingClientRect()
            const pane = row.closest('#prefs-audio').getBoundingClientRect()
            return {
              overflow: row.scrollWidth - row.clientWidth,
              width: next.width,
              height: next.height,
              left: next.left,
              right: next.right,
              topGap: next.top - pane.top,
              bottomGap: pane.bottom - next.bottom,
            }
          })
          assert(
            bounds.overflow < 2 && bounds.width >= 40 && bounds.height >= 40 &&
              bounds.left > 0 && bounds.right <= w && bounds.topGap >= -1 && bounds.bottomGap >= -1,
            JSON.stringify(bounds),
          )
        }
      }
      if (locale === 'tw') {
        await choose('auto')
        assert(!(await page.evaluate(() => tracks.source.loop)))
      }
      await close()
    }
    await tap('[data-act=battlefields]')
    await tap('[data-mode=duel]')
    await tap('[data-act=play]')
    await page.locator('.mh-root').waitFor({ timeout: 35000 })
    await ready()
    await tap('[data-menu]')
    await playing(flute)
    await shot('duel')
    await finish()
    await playing(drift)
    for (const id of playlists.battle.slice(2)){
      await next()
      await playing(id)
      const expected = 0.35 * 0.82 * (id === gardens ? 10 ** (3.9 / 20) : 1)
      await page.waitForFunction(v=>Math.abs(tracks.gain.gain.value-v)<0.005,expected)
    }
    assert.deepEqual(await listStored(),[...ids,...endings,'sfx-sprite'].sort())
    await choose(jig)
    await playing(jig)
    const beforeReturn=(await summary()).played.length
    await tap('[data-abandon]')
    await tap('[data-leave]')
    await page.locator('[data-act=battlefields]').waitFor()
    await open()
    await playing(jig)
    assert.equal((await summary()).played.length,beforeReturn,'lock continues uninterrupted from duel to home')
    // A held song must follow the menu level, dip underneath a real voice
    // recording and recover without a second source or a changed preference.
    await page.waitForFunction(() => Math.abs(tracks.gain.gain.value - 0.35) < 0.005)
    await close()
    await selectHomeHero(page, 'rabbit')
    await page.waitForFunction(() => Math.abs(tracks.gain.gain.value - 0.35 * 10 ** (-5/20)) < 0.003)
    const dip = (await summary()).gain
    await page.waitForFunction(() => Math.abs(tracks.gain.gain.value - 0.35) < 0.003)
    await open()
    assert.equal((await summary()).played.length,beforeReturn)
    assert.equal(await fieldValue(page.locator('[data-level=music]')),'35')
    console.log('Long Rabbit pick, measured music gain',dip,'restored to',(await summary()).gain)
    const report = await summary()
    console.log('Output on a single gesture-unlocked AudioContext', report)
    assert.equal(report.contexts, 1)
    assert.equal(report.media, 0)
    assert.deepEqual(report.errors, [])
    assert.deepEqual(report.ended, [roll, playlists.lobby.at(-1), flute])
    assert.deepEqual(Object.keys(report.peaks).sort(), [...ids].sort())
    if(game) assert.deepEqual([...downloads].sort(),ids.filter(id=>!coreTracks.includes(id)).map(id=>'/audio/'+id+'.mp3').sort())
    const count=downloads.length
    await offlineReload()
    await open()
    await playing(jig)
    assert.equal(await fieldValue(selector),jig)
    assert(await page.evaluate(()=>tracks.source.loop))
    await shot('offline-lock')
    await choose('auto')
    assert.equal(await savedMode(),'auto')
    assert(!(await page.evaluate(()=>tracks.source.loop)))
    await next()
    await playing(playlists.lobby[4])
    const installed = [...ids, ...endings]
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
    }, installed)
    for (const [index, id] of installed.entries()) {
      const bytes = readFileSync('public/audio/' + id + '.mp3')
      assert.deepEqual(ranges[index], [206, 'bytes 8-31/' + bytes.length, ...bytes.subarray(8, 32)])
    }
    assert.equal(downloads.length,count)
    console.log('All 14 playlist tracks and both result themes match the offline master ranges with no origin requests')
  },
  [844, 390],
  process.env.MOBILE_WEBKIT === '1',
)
