import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { validFishMp3 } from '../server/fish-mp3.ts'
import { hasHeroVoice, voiceLines, VOICE_CUES, voiceURL, voiceURLs } from '../src/art/voices.ts'
import { HERO_IDS } from '../src/sim/types.ts'

test('all 90 primary and alternate clips are distinct 24 kHz mono takes without metadata or trailing data', () => {
  const scripts = new Set<string>()
  const audio = new Set<string>()
  assert.deepEqual(Object.keys(voiceLines).sort(), [...HERO_IDS].sort())
  assert.deepEqual(readdirSync('public/voices').sort(), [...HERO_IDS].sort())
  let total = 0,
    shipped = 0,
    playable = 0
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
      let expected = 1
      if (hero === 'veil') expected = cue === 'kill' ? 6 : 5
      else if (['frog', 'powder', 'little', 'sigma'].includes(hero)) expected = cue === 'kill' ? 3 : 2
      else if (hero === 'rabbit' || hero === 'mai' || (hero === 'rooster' && cue === 'select')) expected = 2
      assert.equal(paths.length, expected)
      for (const path of paths) {
        const data = readFileSync(resolve('public', path))
        total += data.length
        if (hasHeroVoice(hero)) {
          shipped += data.length
          playable++
        }
        assert(!['Info', 'Xing'].includes(data.toString('ascii', 13, 17)), path)
        assert(validFishMp3(data), path)
        // MPEG 2 Layer III, 48 kbps at 24 kHz = 144 bytes per 576-sample frame.
        // The complete file should consist of these frames alone.
        const count = data.length / 144
        assert(Number.isInteger(count))
        const seconds = (count * 576) / 24000
        if (path === './voices/rabbit/select.mp3') {
          assert.equal(seconds, 6.6)
          assert.equal(data.length, 39600)
          assert.equal(
            createHash('sha256').update(data).digest('hex'),
            '989b46651636a49bf73d636fa649add694dcddab42c375387e849eecf32ae6e6',
          )
        } else if (hero === 'veil') assert(seconds >= 1.2 && seconds <= 4.5, path + ' ' + seconds)
        else assert(seconds >= 0.88 && seconds <= 2.62, path + ' ' + seconds)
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
  assert.equal(audio.size, 90)
  assert.equal(playable, 63)
  assert(shipped <= 800 * 1024)
  assert.equal(scripts.size, 45)
  assert(total <= 1120 * 1024)
})

test('Veil uses the three approved callouts and the full recorded script matches playback order', () => {
  assert.deepEqual(voiceLines.veil, {
    select: '老鄉，你看我像人，還是像神？',
    ultimate: '快說！我像不像神？！',
    kill: '我看你……倒挺像黑屏的。',
  })
  const section = readFileSync('docs/voice-registry.md', 'utf8').split('### 奶皮子 ·')[1].split('\n### ')[0]
  const takes = [...section.matchAll(/^\| `([a-z0-9-]+\.mp3)` \| (.+) \|$/gm)]
  assert.deepEqual(
    takes.map(([, file]) => file),
    VOICE_CUES.flatMap((cue) => voiceURLs('veil', cue).map((url) => url.split('/').at(-1))),
  )
  assert.equal(new Set(takes.map(([, , text]) => text)).size, 16)
  for (const cue of VOICE_CUES) {
    assert.equal(takes.find(([, file]) => file === cue + '.mp3')?.[2], voiceLines.veil[cue])
  }
})
