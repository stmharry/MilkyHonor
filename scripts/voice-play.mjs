import { openPractice, hostRoom } from './match-hub.mjs'
import { openHomeSettings, selectHomeHero } from './menu-actions.mjs'
import { fieldOn } from './fields.mjs'
// Instrument Web Audio without replacing it. A note counts only once the decoded
// MP3 reaches a running AudioBufferSourceNode. No credentials or TTS calls.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { checkVoiceCycle } from './voice-cycle.mjs'
import { playTest } from './play-test.mjs'
import { createHost } from '../server/http.ts'
import { Game } from '../src/sim/game.ts'
import { itemList } from '../src/sim/items.ts'
import { HERO_IDS } from '../src/sim/types.ts'
import { CURATED_VOICE_HEROES, hasHeroVoice, VOICE_CUES, voiceURL, voiceURLs } from '../src/art/voices.ts'
const mobile = process.env.MOBILE_WEBKIT === '1'
const focus = process.env.VOICE_HERO
if (focus) {
  assert(hasHeroVoice(focus), 'Expected a curated VOICE_HERO')
  assert(!process.env.SITE, 'The voice cycle harness requires the local dist build')
}
const clips = CURATED_VOICE_HEROES.flatMap((id) => VOICE_CUES.flatMap((cue) => voiceURLs(id, cue)))
if (!focus) assert.equal(clips.length, 78)
const soyPrimaries = new Map([
  ['./voices/soy/select.mp3', 'd374c31e049eb99cbf8df385a66dfd92e2b31df89f2020299e163159fa7ebe88'],
  ['./voices/soy/ultimate.mp3', 'fa587040935c6b23006bd03977cc4c4ee815a3beeedb22f3b33cc175c945bc5e'],
  ['./voices/soy/kill.mp3', '47ee78b3f0f838998a6f74f25a18923f00b3f16463998995f0de925978a54f88'],
])
let exchanges = 0
const casts = []
function gameServer() {
  return createHost(
    resolve('dist'),
    (options) => {
      const game = new Game({ ...options, seed: 931 })
      const input = game.input.bind(game)
      game.input = (id, cmd) => {
        input(id, cmd)
        if (cmd.action?.type !== 'skill' || cmd.action.slot !== 2 || exchanges) return
        const last = game.world.events.at(-1)
        casts.push([game.world.tick, last?.type, last?.slot, last?.source === id])
        if (last?.type !== 'cast' || last.slot !== 2 || last.source !== id) return
        const [self, other] = game.world.roster
        // Resolve a real takedown immediately after the player's accepted cast.
        game.combat.damage(self, other, 99999, { type: 'true' }, 2)
        exchanges++
      }
      return game
    },
    new Set(itemList.map((i) => i.id)),
  )
}

function instrument(focused = false) {
  const p = (window.voiceTest = { reads: [], decoded: [], starts: [], errors: [], ends: [], overlaps: [] })
  const urls = new WeakMap()
  const fetch = window.fetch
  window.fetch = async (...args) => {
    const path = String(args[0])
    const voice = path.includes('voices/') && path.endsWith('.mp3')
    if (voice) p.reads.push(path)
    const r = await fetch.apply(window, args)
    if (voice) {
      const read = r.arrayBuffer.bind(r)
      r.arrayBuffer = async () => {
        const b = await read()
        urls.set(b, path)
        return b
      }
    }
    return r
  }
  const decode = AudioContext.prototype.decodeAudioData
  AudioContext.prototype.decodeAudioData = function (...args) {
    const path = urls.get(args[0])
    const d = decode.apply(this, args)
    if (path)
      d.then(
        (b) => {
          urls.set(b, path)
          p.decoded.push(path)
        },
        (e) => p.errors.push(path + ' ' + e),
      )
    return d
  }
  const sources = new Set()
  // Install the observer at node creation, before the game's onended. A
  // cached follow-up can start from a microtask between two target listeners.
  const create = AudioContext.prototype.createBufferSource
  AudioContext.prototype.createBufferSource = function (...args) {
    const node = create.apply(this, args)
    node.addEventListener(
      'ended',
      () => {
        if (sources.delete(node)) p.ends.push(urls.get(node.buffer))
      },
      { once: true },
    )
    return node
  }
  const play = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    const path = urls.get(this.buffer)
    const ret = play.apply(this, args)
    if (path) {
      // Rapid menu picks can interrupt each other only in the full scenario.
      if (sources.size && (focused || !path.includes('/select')))
        p.overlaps.push({ path, active: Array.from(sources, (s) => urls.get(s.buffer)) })
      sources.add(this)
      p.starts.push({ path, state: this.context.state, duration: this.buffer.duration })
    }
    return ret
  }
}

function validDuration(path, duration) {
  if (path === voiceURL('rabbit', 'select')) return Math.abs(duration - 6.6) < 0.05
  if (path.startsWith('./voices/veil/')) return duration >= 1.2 && duration <= 4.5
  if (/^\.\/voices\/soy\/(select|ultimate|kill)-[2-6]\.mp3$/.test(path))
    return duration >= 1.2 && duration <= (path.includes('/ultimate-') ? 4.5 : 5)
  return duration > 0.85 && duration < 2.65
}

// Inspect the installed bank directly for a focused run. The full scenario
// fetches through the worker, as does HeroVoices.preload in the focused run.
async function checkClips(page, paths, cached = false) {
  const decoded = await page.evaluate(async ({ paths, cached }) => {
    const context = new AudioContext()
    const results = []
    try {
      for (const path of paths) {
        const response = cached ? await caches.match(path) : await fetch(path)
        if (response?.status !== 200) throw Error('Missing offline clip ' + path)
        const bytes = await response.arrayBuffer()
        const hash = cached ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))) : null
        const audio = await context.decodeAudioData(bytes)
        let peak = 0
        for (const x of audio.getChannelData(0)) peak = Math.max(peak, Math.abs(x))
        results.push({ path, hash, channels: audio.numberOfChannels, duration: audio.duration, peak })
      }
      return results
    } finally {
      await context.close()
    }
  }, { paths, cached })
  assert.equal(decoded.length, paths.length)
  for (const { path, hash, channels, duration, peak } of decoded) {
    if (cached) {
      const built = readFileSync(resolve('dist', path))
      const digest = Buffer.from(hash).toString('hex')
      assert.equal(digest, createHash('sha256').update(built).digest('hex'), path)
      if (soyPrimaries.has(path)) assert.equal(digest, soyPrimaries.get(path), path)
    }
    assert(
      channels === 1 && validDuration(path, duration) && peak > 0.08 && peak < 1.05,
      path + ' ' + [channels, duration, peak].join(' '),
    )
  }
}

await playTest(
  focus ? 'voice-cycle-' + focus : 'voice-play',
  async ({ page, context, ready, shot, tap, resizeForPlay: resize }) => {
    await page.waitForFunction(() => !!navigator.serviceWorker?.controller, undefined, { timeout: 42000 })
    const stored = await page.evaluate(async () => {
      const paths = []
      for (const key of await caches.keys()) {
        if (!key.startsWith('milky-honor/')) continue
        for (const req of await (await caches.open(key)).keys()) {
          const path = new URL(req.url).pathname.match(/\/voices\/.+$/)?.[0]
          if (path) paths.push('.' + path)
        }
      }
      return paths.sort()
    })
    assert.deepEqual(stored, [...clips, './voices/bank.bin'].sort())
    if (focus) {
      await context.setOffline(true)
      await checkClips(page, VOICE_CUES.flatMap((cue) => voiceURLs(focus, cue)), true)
      await page.evaluate(instrument, true)
      await checkVoiceCycle(page, focus)
      // Exercise the actual built menu too, with the origin still offline.
      const starts = await page.evaluate(() => window.voiceTest.starts.length)
      await selectHomeHero(page, focus)
      await page.waitForFunction((n) => window.voiceTest.ends.length > n, starts)
      const result = await page.evaluate(() => window.voiceTest)
      assert.equal(result.starts.length, starts + 1)
      assert.equal(result.ends.length, starts + 1)
      assert.equal(result.starts.at(-1).path, voiceURL(focus, 'select'))
      assert.equal(result.ends.at(-1), voiceURL(focus, 'select'))
      assert.equal(result.starts.at(-1).state, 'running')
      assert.deepEqual(result.errors, [])
      assert.deepEqual(result.overlaps, [])
      console.log('Offline menu selection played to completion', result.ends.at(-1))
      return
    }
    await page.evaluate(instrument)
    const report = () => page.evaluate(() => window.voiceTest)
    const hear = async (hero, cue = 'select', n = 1) => {
      const paths = voiceURLs(hero, cue)
      const path = paths[(n - 1) % paths.length]
      await page
        .waitForFunction(
          ([url, n]) => window.voiceTest.starts.filter((s) => s.path === url).length >= n,
          [path, Math.ceil(n / paths.length)],
          { timeout: 12000 },
        )
        .catch(async (e) => {
          const { starts, errors } = await report()
          console.error('Missing', path, { casts, exchanges, starts, errors })
          throw e
        })
    }
    const silence = async (count) => {
      await page.waitForTimeout(400)
      assert.equal((await report()).starts.length, count)
    }
    const hero = '[data-hero-voices]'
    const close = '.preferences[open] header [data-dismiss]'
    const toggle = '[data-act=sound]'
    assert.deepEqual((await report()).reads, [])
    await selectHomeHero(page, 'frog')
    await hear('frog')
    await openHomeSettings(page, 'audio')
    assert(await fieldOn(page.locator(hero)))
    for (const [w, h] of [
      [568, 320],
      [844, 390],
    ]) {
      await resize(w, h)
      const fits = await page.locator(hero).evaluate((button) => {
        const label = button.closest('label') ?? button
        label.scrollIntoView({ block: 'nearest', behavior: 'instant' })
        const row = label.getBoundingClientRect()
        const pane = button.closest('#prefs-audio').getBoundingClientRect()
        return (
          row.left >= pane.left - 1 && row.right <= pane.right + 1 &&
          row.top >= pane.top - 1 && row.bottom <= pane.bottom + 1
        )
      })
      await shot('settings-' + w)
      assert(fits, 'Hero voices row clipped at ' + w)
      const overflow = await page
        .locator('.preferences[open] > section')
        .evaluate((el) => el.scrollHeight - el.clientHeight)
      assert(overflow <= 1, 'settings clipped at ' + w + ' by ' + overflow)
    }
    await tap(hero)
    await tap(close)
    await selectHomeHero(page, 'powder')
    await silence(1)
    assert.equal((await report()).reads.length, 1)
    await page.reload()
    await ready()
    await page.evaluate(instrument)
    await openHomeSettings(page, 'audio')
    assert.equal(await fieldOn(page.locator(hero)), false)
    await tap(hero)
    await tap(close)
    await tap(toggle)
    await selectHomeHero(page, 'frog')
    await silence(0)
    await tap(toggle)
    await context.setOffline(true)
    const silent=HERO_IDS.filter(id=>!hasHeroVoice(id))
    assert.equal(silent.length,9)
    for (const id of silent) await selectHomeHero(page, id)
    await silence(0)
    assert.deepEqual((await report()).reads,[])
    console.log('All 9 silent picks produced zero voice requests and starts')
    const order=['mai','rabbit','rooster','veil','sigma','little','soy','powder','frog']
    for(const id of order) {
      await selectHomeHero(page, id)
      await hear(id)
    }
    const calls = await report()
    assert.deepEqual(
      calls.reads,
      order.map((id) => voiceURL(id, 'select')),
    )
    await checkClips(page, clips)
    console.log(
      'All', clips.length, 'curated mono MP3s decoded offline. Pick playback, saved voice preference and global mute passed.',
    )
    const beforeMatch = await report()
    await tap('[data-act=battlefields]')
    await tap('[data-mode=duel]')
    await tap('[data-act=play]')
    await page.locator('.mh-root').waitFor({ timeout: 35000 })
    await ready()
    // The first selection take is still cached from the final home pick.
    const warm = [...voiceURLs('frog', 'ultimate'), ...voiceURLs('frog', 'kill'), voiceURLs('frog', 'select')[1]]
    await page.waitForFunction((n) => window.voiceTest.decoded.length >= n, beforeMatch.decoded.length + warm.length)
    const primed = await report()
    assert.deepEqual(primed.reads.slice(beforeMatch.reads.length).sort(), warm.sort())
    assert.deepEqual(primed.decoded.slice(beforeMatch.decoded.length).sort(), warm)
    await tap('.mc-r')
    await hear('frog', 'ultimate')
    await page.locator('.mc-r.mc-cooling').waitFor()
    await page.keyboard.press('r')
    await page.waitForFunction(() => window.voiceTest.ends.some((path) => path.endsWith('ultimate.mp3')))
    const afterCast = await report()
    assert.equal(afterCast.starts.filter((s) => s.path.endsWith('ultimate.mp3')).length, 1)
    assert.deepEqual(afterCast.reads, primed.reads)
    assert.deepEqual(afterCast.decoded, primed.decoded)
    await tap('[data-menu]')
    await resize(320, 568)
    await shot('paused-voice')
    assert(await fieldOn(page.locator(hero)))
    await tap('[data-abandon]')
    await tap('[data-leave]')
    await page.locator('[data-act=battlefields]').waitFor()
    await context.setOffline(false)
    await resize(844, 390)
    await openPractice(page)
    await tap('.bp [data-card=egg]')
    await tap('.bp [data-confirm=ban]')
    await tap('.bp [data-card=frog]')
    await hear('frog', 'select', 2)
    await tap('.bp [data-exit]')
    if (!process.env.SITE) {
      await hostRoom(page, 'duel', '演練')
      await page.locator('.ml-code b').waitFor()
      await tap('.ml-hero[title="奶粉"]')
      await hear('powder', 'select', 2)
      await tap('.ml-hero[title="奶蛙"]')
      await hear('frog', 'select', 3)
      await tap('.ml-foot .ml-gold:enabled')
      await page.locator('.mh-root').waitFor({ timeout: 35000 })
      await ready()
      await tap('.mc-r')
      await hear('frog', 'ultimate', 2)
      await hear('frog', 'kill')
      assert.equal(exchanges, 1)
      const p = await report()
      assert.deepEqual(
        p.starts.slice(-2).map((s) => s.path),
        [voiceURLs('frog', 'ultimate')[1], voiceURL('frog', 'kill')],
      )
      assert.deepEqual(
        p.starts.filter((s) => s.path.includes('/ultimate')).map((s) => s.path),
        voiceURLs('frog', 'ultimate'),
      )
      assert.equal(p.ends.filter((path) => path.includes('/ultimate')).length, 2)
      console.log(
        'One local and one LAN ultimate, no replay on cooldown or confirmation, and one queued takedown quip.',
      )
    }
    const final = await report()
    assert.deepEqual(final.errors, [])
    assert.deepEqual(final.overlaps, [])
    assert(final.starts.every((s) => s.state === 'running'))
    console.log('Observed', final.starts.length, 'voice starts on a running context after reload.')
  },
  [844, 390],
  mobile,
  gameServer,
)
