import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { maiVoiceDescriptions, VOICE_CUES, voiceURLs } from '../src/art/voices.ts'
import type { Frame, GameEvent, Unit } from '../src/sim/types.ts'
import { ActionAudio } from '../src/view/action-audio.ts'
import type { Options } from '../src/view/hybrid.ts'

test('Mai keeps both approved masters and three-language descriptions in each rotation', () => {
  const expected = {
    select: [
      '3b6343d25e11453b2681bf75e0eff917cf30e015081039b50b550cd553e63d2f',
      '66b6cbc72061d57d2b08ebc4d5db81b8dae0bb3ac075bce3d7382613b85e474e',
    ],
    ultimate: [
      '09d81973cce826b88b0c4a9b8f738d2c8f3d25a53058750d6231e00a82675323',
      'e07397aacf335fb21c56a9b3ec213e2bcfc56bbbce6775c3ab01b88a01062720',
    ],
    kill: [
      '8c3754c1ccb02fdeb2b7ccab03abd42115f7b6eeefedc4e44c2b5abdd38eba16',
      '5af81586737fcbd5ecee34cc5741de75ff76f9d631704f882504aa08a4cc701a',
    ],
  }
  let bytes = 0
  for (const cue of VOICE_CUES) {
    const paths = voiceURLs('mai', cue)
    assert.equal(paths.length, 2)
    for (const [i, path] of paths.entries()) {
      const data = readFileSync('public/' + path)
      bytes += data.length
      assert.equal(createHash('sha256').update(data).digest('hex'), expected[cue][i], path)
      const [tw, en, cn] = maiVoiceDescriptions[cue][i]
      assert.match(tw, /\p{Script=Han}/u)
      assert.match(en, /[a-z]/i)
      assert.match(cn, /\p{Script=Han}/u)
    }
  }
  assert.equal(bytes, 62784)
})

test('Mai bites and shakes once per visible pulse even when several targets are caught', () => {
  const audio = new ActionAudio()
  const me = { id: 1, hero: 'mai', stats: { range: 2 }, x: 5, z: 5 } as Unit
  const log: { cue: string; options: Options }[] = []
  const mix = {
    voices: 0,
    play(cue: string, options: Options = {}) {
      log.push({ cue, options })
      return true
    },
    impact: () => true,
    takedown: () => true,
  }
  let id = 0
  function play(time: number, type: GameEvent['type'], tag: string, slot?: GameEvent['slot']) {
    const event: GameEvent = { id: ++id, time, type, tag, slot, source: 1, target: 2, team: 0, x: 5, z: 5 }
    const events = type === 'effect' ? [event, { ...event, id: ++id, target: 3 }] : [event]
    const frame = { time, events, units: [me] } as Frame
    log.length = 0
    audio.update(mix, frame, me, events, [], () => 0.25)
    assert(log.every(({ options }) => options.pan === 0.25))
    return log.map(({ cue }) => cue)
  }
  assert.deepEqual(play(0, 'attack', 'mai'), ['snip'])
  assert.deepEqual(play(0, 'effect', 'mai-cotton'), ['parcel', 'pop'])
  assert.deepEqual(play(1, 'cast', 'mai', 0), ['bark'])
  for (const t of [1.15, 1.3, 1.45]) {
    assert.deepEqual(play(t, 'effect', 'mai-bite'), ['shell'])
    const { trim, rate } = log[0].options
    assert(trim && rate && trim / (rate * 0.91) < 0.15)
  }
  assert.deepEqual(play(1.45, 'effect', 'mai-rip'), ['scratch', 'squeak'])
  assert.deepEqual(play(2, 'cast', 'mai', 1), ['puff'])
  assert.deepEqual(play(2, 'effect', 'mai-stink'), ['rush', 'feather'])
  assert.deepEqual(play(3, 'cast', 'mai', 2), ['pour'])
  for (const t of [3, 3.25, 3.5, 3.75]) {
    assert.deepEqual(play(t, 'effect', 'mai-spray'), ['tea', 'feather'])
  }
  assert.deepEqual(play(4, 'effect', 'mai-splash'), ['splash', 'plop', 'plop'])
  const [, first, last] = log.map(({ options }) => options)
  assert(last.delay! - first.delay! > 0.09 && last.rate! > first.rate!)
})
