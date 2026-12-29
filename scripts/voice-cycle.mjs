// VOICE_HERO=rooster [MOBILE_WEBKIT=1] npm run test:voice-play
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { VOICE_CUES, voiceURLs } from '../src/art/voices.ts'

// A menu or match can stop partway through a bag. Every prefix must still
// consist of distinct legal takes, with no repeat across a refill.
export function assertVoiceCycle(urls, played) {
  let remaining = new Set(urls)
  for (const [i, path] of played.entries()) {
    if (!remaining.size) remaining = new Set(urls)
    assert(remaining.delete(path), 'Unexpected or repeated take ' + path + ' in ' + played.join(', '))
    if (i && urls.length > 1) assert.notEqual(path, played[i - 1], 'Repeated take at shuffle boundary')
  }
}

export function assertCached(before, after) {
  assert.deepEqual(after.reads, before.reads)
  assert.deepEqual(after.decodeCalls, before.decodeCalls)
  assert.deepEqual(after.decoded, before.decoded)
}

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
    // Opposite ends of the random range exercise different first draws
    // without pinning either speaker to a particular filename.
    let sample = 0
    const speaker = () => new window.TestHeroVoices(() => ({ context, master }), undefined, () => sample)
    let voices = speaker()
    voices.setEnabled(true)
    voices.preload(hero)
    let time = 0
    const frame = (events = []) => voices.update({ tick: time * 20, time, winner: null, roster, events }, me)
    frame()
    window.restartCycle = () => {
      voices.setEnabled(false)
      voices.reset()
      voices.setEnabled(true)
      voices.preload(hero)
      time = 0
      frame()
    }
    window.nextBags = () => {
      sample = 1 - Number.EPSILON
    }
    window.freshPick = () => {
      voices.dispose()
      voices = speaker()
      voices.setEnabled(true)
      voices.select(hero)
    }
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
  let count = 0
  const waitForEnd = async () => {
    count++
    await page.waitForFunction((n) => window.voiceTest.ends.length >= n, count, { timeout: 10000 })
  }
  try {
    await page.waitForFunction(
      (count) => window.voiceTest.decoded.length >= count || window.voiceTest.errors.length,
      paths.length,
      { timeout: 30000 },
    )
    const warm = await report()
    assert.deepEqual(warm.errors, [])
    assert.deepEqual([...warm.reads].sort(), paths)
    assert.deepEqual([...warm.decodeCalls].sort(), paths)
    assert.deepEqual([...warm.decoded].sort(), paths)
    assert.deepEqual(warm.starts, [])
    const sequences = VOICE_CUES.map(() => [])
    for (let round = 0; round < 2; round++) {
      if (round) await page.evaluate(() => window.nextBags())
      for (const [index, cue] of VOICE_CUES.entries()) {
        const urls = cycles[index]
        const offset = count
        for (let i = 0; i < urls.length; i++) {
          await page.evaluate((cue) => window.playCue(cue), cue)
          await waitForEnd()
          if (count === 1) await page.evaluate(() => window.restartCycle())
        }
        const result = await report()
        assert.equal(result.ends.length, count)
        sequences[index].push(...result.ends.slice(offset))
        assertVoiceCycle(urls, sequences[index])
      }
    }
    const played = await report()
    assert.equal(played.starts.length, 2 * paths.length)
    assertCached(warm, played)
    await page.evaluate(() => window.freshPick())
    await waitForEnd()
    const fresh = await report()
    const pick = fresh.ends.at(-1)
    assert(voiceURLs(hero, 'select').includes(pick))
    assert.notEqual(pick, played.ends[0], 'Fresh first selection ignored the injected random source')
    assert.deepEqual(fresh.reads.slice(played.reads.length), [pick])
    assert.deepEqual(fresh.decodeCalls.slice(played.decodeCalls.length), [pick])
    assert.deepEqual(fresh.decoded.slice(played.decoded.length), [pick])
    assert.equal(fresh.ends.length, count)
    assert.deepEqual(fresh.starts.map((start) => start.path), fresh.ends)
    assert(fresh.starts.every((start) => start.state === 'running'))
    assert.deepEqual(fresh.errors, [])
    assert.deepEqual(fresh.overlaps, [])
    console.log(
      hero, paths.length, 'offline MP3s matched dist and decoded.',
      played.ends.length, 'cached starts and ends across two bags per cue', sequences, 'fresh pick', pick,
    )
  } catch (error) {
    console.error('Expected completed plays', count, await report())
    throw error
  } finally {
    await page.evaluate(() => window.closeCycle?.())
  }
}
