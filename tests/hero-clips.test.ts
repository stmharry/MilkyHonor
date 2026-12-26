import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { validFishMp3 } from '../server/fish-mp3.ts'
import { voiceLines, VOICE_CUES, voiceURL, voiceURLs } from '../src/art/voices.ts'
import { HERO_IDS } from '../src/sim/types.ts'

test('all 67 primary and alternate clips are distinct short 24 kHz mono takes without metadata or trailing data', () => {
  const scripts = new Set<string>()
  const audio = new Set<string>()
  assert.deepEqual(Object.keys(voiceLines).sort(), [...HERO_IDS].sort())
  assert.deepEqual(readdirSync('public/voices').sort(), [...HERO_IDS].sort())
  let total = 0
  for (const hero of HERO_IDS) {
    assert.deepEqual(
      readdirSync('public/voices/' + hero).sort(),
      VOICE_CUES.flatMap((cue) => voiceURLs(hero, cue).map((url) => url.split('/').at(-1))).sort(),
    )
    for (const cue of VOICE_CUES) {
      const text = voiceLines[hero][cue]
      if (['powder', 'little', 'sigma'].includes(hero)) assert.equal(text, voiceLines.frog[cue])
      else assert(!scripts.has(text))
      assert.match(text, /^[\p{Script=Han}，。！？、…]+$/u)
      scripts.add(text)
      const paths = voiceURLs(hero, cue)
      assert.equal(paths[0], voiceURL(hero, cue))
      assert.equal(paths[0], './voices/' + hero + '/' + cue + '.mp3')
      assert.equal(paths.length, ['frog', 'powder', 'little', 'sigma'].includes(hero) ? (cue === 'kill' ? 3 : 2) : 1)
      for (const path of paths) {
        const data = readFileSync(resolve('public', path))
        total += data.length
        assert(validFishMp3(data), path)
        // MPEG 2 Layer III, 48 kbps at 24 kHz = 144 bytes per 576-sample frame.
        // The complete file should consist of these frames alone.
        const count = data.length / 144
        assert(Number.isInteger(count))
        const seconds = (count * 576) / 24000
        assert(seconds >= 0.88 && seconds <= 2.62, path + ' ' + seconds)
        for (let i = 0; i < data.length; i += 144) {
          assert.equal(data[i], 255)
          assert.equal(data[i + 1] & 254, 242)
          assert.equal(data[i + 2] & 254, 100)
          assert.equal(data[i + 3] >> 6, 3)
        }
        audio.add(data.toString('base64'))
      }
    }
  }
  assert.equal(audio.size, 67)
  assert.equal(scripts.size, 42)
  assert(total <= 768 * 1024)
})
