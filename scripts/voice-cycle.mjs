// VOICE_HERO=rooster [MOBILE_WEBKIT=1] npm run test:voice-play
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { VOICE_CUES, voiceURLs } from '../src/art/voices.ts'

function installCycle(hero) {
  const me = { id: 1, kind: 'hero', hero, team: 0 }
  const enemy = { id: 2, kind: 'hero', hero: 'cat', team: 1 }
  const roster = [me, enemy]
  const button = document.createElement('button')
  button.textContent = 'Start voice test'
  button.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:auto'
  document.body.append(button)
  button.onclick = async () => {
    button.remove()
    const context = new AudioContext()
    await context.resume()
    const master = context.createGain()
    master.connect(context.destination)
    const voices = new window.TestHeroVoices(() => ({ context, master }))
    voices.setEnabled(true)
    voices.preload(hero)
    let time = 0
    const frame = (events = []) => voices.update({ tick: time * 20, time, winner: null, roster, events }, me)
    frame()
    window.playCue = (cue) => {
      if (cue === 'select') return voices.select(hero)
      // Advance beyond both cooldowns without triggering the reconnect guard.
      for (let i = 0; i < 5; i++) {
        time++
        frame()
      }
      time++
      const action = cue === 'ultimate' ? { type: 'cast', slot: 2, target: 0 } : { type: 'kill', target: enemy.id }
      frame([{ id: time, time, source: me.id, ...action }])
    }
    window.closeCycle = () => {
      voices.dispose()
      return context.close()
    }
  }
}

export async function checkVoiceCycle(page, hero) {
  const cycles = VOICE_CUES.map((cue) => voiceURLs(hero, cue))
  const counts = { soy: [6, 6, 6], veil: [5, 5, 6], rooster: [7, 6, 6] }[hero]
  if (counts) {
    assert.deepEqual(VOICE_CUES, ['select', 'ultimate', 'kill'])
    const suffixes = ['', '-2', '-3', '-4', '-5', '-6', '-7']
    for (const [index, cue] of VOICE_CUES.entries()) {
      const takes = suffixes.slice(0, counts[index]).map((suffix) => `./voices/${hero}/${cue}${suffix}.mp3`)
      assert.deepEqual(cycles[index], takes)
    }
  }
  const paths = cycles.flat().sort()
  assert.equal(new Set(paths).size, paths.length)
  // Inject just the production speaker into the already controlled document.
  // No script routes, worker replacements or test exports in the game bundle.
  const bundle = await build({
    stdin: {
      contents: "import { HeroVoices } from './src/view/hero-voices.ts'; window.TestHeroVoices = HeroVoices",
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
  })
  await page.evaluate(bundle.outputFiles[0].text)
  await page.evaluate(installCycle, hero)
  await page.getByRole('button', { name: 'Start voice test' }).tap()
  const report = () => page.evaluate(() => window.voiceTest)
  const expected = []
  try {
    await page.waitForFunction(
      (count) => window.voiceTest.decoded.length >= count || window.voiceTest.errors.length,
      paths.length,
      { timeout: 30000 },
    )
    const warm = await report()
    assert.deepEqual(warm.errors, [])
    assert.deepEqual([...warm.reads].sort(), paths)
    assert.deepEqual([...warm.decoded].sort(), paths)
    assert.deepEqual(warm.starts, [])
    for (const [index, cue] of VOICE_CUES.entries()) {
      const urls = cycles[index]
      for (const path of [...urls, urls[0]]) {
        expected.push(path)
        await page.evaluate((cue) => window.playCue(cue), cue)
        await page.waitForFunction((n) => window.voiceTest.ends.length >= n, expected.length, { timeout: 10000 })
      }
    }
    const played = await report()
    const withWraps = paths.length + VOICE_CUES.length
    assert.equal(played.starts.length, withWraps)
    assert.equal(played.ends.length, withWraps)
    assert.deepEqual(played.starts.map((start) => start.path), expected)
    assert.deepEqual(played.ends, expected)
    assert(played.starts.every((start) => start.state === 'running'))
    assert.deepEqual(played.reads, warm.reads)
    assert.deepEqual(played.decoded, warm.decoded)
    assert.deepEqual(played.errors, [])
    assert.deepEqual(played.overlaps, [])
    console.log(
      hero, paths.length, 'offline MP3s matched dist and decoded.',
      played.ends.length, 'starts and ends including wrap', expected,
    )
  } catch (error) {
    console.error('Expected through', expected.at(-1) ?? 'preload', await report())
    throw error
  } finally {
    await page.evaluate(() => window.closeCycle?.())
  }
}
