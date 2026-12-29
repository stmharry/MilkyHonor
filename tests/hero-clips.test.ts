import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { validFishMp3 } from '../server/fish-mp3.ts'
import { hasHeroVoice, voiceLines, VOICE_CUES, voiceURL, voiceURLs } from '../src/art/voices.ts'
import { HERO_IDS } from '../src/sim/types.ts'

const soyOriginals = {
  select: 'd374c31e049eb99cbf8df385a66dfd92e2b31df89f2020299e163159fa7ebe88',
  ultimate: 'fa587040935c6b23006bd03977cc4c4ee815a3beeedb22f3b33cc175c945bc5e',
  kill: '47ee78b3f0f838998a6f74f25a18923f00b3f16463998995f0de925978a54f88',
}

test('all 105 primary and alternate clips are distinct 24 kHz mono takes without metadata or trailing data', () => {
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
      if (hero === 'soy') expected = 6
      else if (hero === 'veil') expected = cue === 'kill' ? 6 : 5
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
        if (hero === 'soy' && path === paths[0])
          assert.equal(createHash('sha256').update(data).digest('hex'), soyOriginals[cue], path)
        if (hero === 'soy' && path !== paths[0]) {
          assert(seconds >= 1.2 && seconds <= (cue === 'ultimate' ? 4.5 : 5), path + ' ' + seconds)
        } else if (path === './voices/rabbit/select.mp3') {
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
  assert.equal(audio.size, 105)
  assert.equal(playable, 78)
  assert(shipped <= 1152 * 1024)
  assert.equal(scripts.size, 45)
  assert(total <= 1472 * 1024)
})

test('Veil and Soy keep their approved primary lines', () => {
  assert.deepEqual(voiceLines.veil, {
    select: '老鄉，你看我像人，還是像神？',
    ultimate: '快說！我像不像神？！',
    kill: '我看你……倒挺像黑屏的。',
  })
  assert.deepEqual(voiceLines.soy, {
    select: '我是豆奶，請問有什麼可以幫您？',
    ultimate: '最直白、最直接、一針見血！',
    kill: '對不起，剛才編錯了，下次還敢！',
  })
})

for (const [hero, label, count] of [['veil', '奶皮子', 16], ['soy', '豆奶', 18]] as const) {
  test(hero + ' recorded scripts match playback order', () => {
    const registry = readFileSync('docs/voice-registry.md', 'utf8')
    const section = registry.split('### ' + label + ' ·')[1].split(/\n#{2,3} /)[0]
    const takes = [...section.matchAll(/^\| `([a-z0-9-]+\.mp3)` \| (.+) \|$/gm)]
    assert.deepEqual(
      takes.map(([, file]) => file),
      VOICE_CUES.flatMap((cue) => voiceURLs(hero, cue).map((url) => url.split('/').at(-1))),
    )
    assert.equal(new Set(takes.map(([, , text]) => text)).size, count)
    for (const cue of VOICE_CUES)
      assert.equal(takes.find(([, file]) => file === cue + '.mp3')?.[2], voiceLines[hero][cue])
  })
}
