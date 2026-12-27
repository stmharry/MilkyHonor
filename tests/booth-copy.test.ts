import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reaction, reply, type Beat } from '../src/broadcast/copy/booth.ts'
import { plainLine } from '../src/broadcast/voice-line.ts'

const beats: Beat[] = [
  'open', 'first', 'kill', 'ambush', 'multi', 'ace', 'revenge', 'bounty', 'shutdown',
  'tower', 'base', 'boss', 'steal', 'lead', 'comeback', 'augment', 'hats', 'gear',
  'wounds', 'save', 'quiet', 'pressure', 'rune', 'end',
]
const styles = ['balanced', 'analyst', 'deadpan', 'storyteller'] as const
const languages = ['tw', 'en', 'cn'] as const

test('each booth style has distinct, speech-ready replies for every beat in all three languages', () => {
  for (const beat of beats) {
    for (const lang of languages) {
      const texts = new Set<string>()
      for (const style of styles) {
        const first = reply(lang, style, beat, 0)
        let count = 0
        do {
          const line = reply(lang, style, beat, count)
          assert.equal(plainLine(line.text), line.text)
          assert.match(line.text, lang === 'en' ? /^[^\p{Script=Han}]+[.?]$/u : /^\p{Script=Han}+[\p{Script=Han}，。]*[。？]$/u)
          assert.ok(line.text.length <= (lang === 'en' ? 56 : 20), line.text)
          assert.ok(['calm', 'analytic', 'dry', 'somber', 'tense', 'playful'].includes(line.mood))
          assert.equal(line.mood, reply('tw', style, beat, count).mood)
          assert.ok(!texts.has(line.text), line.text)
          texts.add(line.text)
          count++
        } while (reply(lang, style, beat, count).text !== first.text)
        assert.ok(count >= (beat === 'quiet' || beat === 'kill' ? 6 : 2), style + ' ' + beat)
        assert.deepEqual(reply(lang, style, beat, -1), reply(lang, style, beat, count - 1))
      }
    }
  }
})

test('only peak calls and hats draw from the small shared set of reaction takes', () => {
  const peaks = new Set<Beat>(['first', 'multi', 'ace', 'shutdown', 'steal', 'comeback', 'hats'])
  for (const lang of languages) {
    const takes = new Set<string>()
    for (const beat of beats) {
      for (let i = 0; i < 8; i++) {
        const line = reaction(lang, beat, i)
        if (!peaks.has(beat)) {
          assert.equal(line, undefined)
          continue
        }
        assert.ok(line)
        assert.equal(plainLine(line.text), line.text)
        assert.match(line.text, lang === 'en' ? /^(?:[a-z]+ ){1,3}[a-z]+[.?]$/i : /^\p{Script=Han}{2,5}[。？]$/u)
        takes.add(JSON.stringify(line))
      }
    }
    assert.ok(takes.size <= 6)
  }
})
