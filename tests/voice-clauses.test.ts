import assert from 'node:assert/strict'
import test from 'node:test'
import { isDeliveryCue, joinClauses, readClause, readClauses } from '../src/broadcast/voice-line.ts'

const first = { text: 'Go', mood: 'hype' } as const
const last = { text: 'now!', mood: 'tense', cue: 'urgent' } as const

test('clauses admit only own plain copy, mood and optional delivery cue', () => {
  for (const cue of ['whisper', 'deadpan', 'amused', 'urgent', 'gasp', 'cheer', 'sigh', 'fast']) {
    assert.ok(isDeliveryCue(cue))
    assert.deepEqual(readClause({ ...first, cue }), { ...first, cue })
  }
  assert.deepEqual(readClause(first), first)
  for (const value of [
    null, [], Object.create(first), Object.assign([], first), { text: 'Go' }, { mood: 'dry' },
    { ...first, mood: 'urgent' }, { ...first, cue: undefined }, { ...first, cue: 'HYPE' },
    { ...first, speaker: 'lead' }, { ...first, [Symbol()]: true },
    Object.defineProperty({ ...first }, 'text', { get: () => 'Go' }),
  ]) assert.equal(readClause(value), undefined)
  for (const text of ['!', 'Go [fast]', 'Go ＜break＞', 'Go\ud800', '\udfffGo', 'Go\u202e', 'Go\n', 'a'.repeat(32)]) {
    assert.equal(readClause({ ...first, text }), undefined)
  }
})

test('canonical multilingual copy must match any supplied text after normalization', () => {
  const beats = [{ ...first, text: '  Cafe\u0301  ' }, last]
  const clean = [{ ...first, text: 'Café' }, last]
  assert.deepEqual(readClauses('en', beats), clean)
  assert.deepEqual(readClauses('en', beats, ' Café   now! '), clean)
  for (const text of [null, 1, '', 'Café now! [urgent]', 'Cafénow!', 'Café now!\ud800']) {
    assert.equal(readClauses('en', beats, text), undefined)
  }
  const end = { ...first, text: '勝！' }
  for (const lang of ['tw', 'cn'] as const) {
    assert.equal(joinClauses(lang, [...clean, end]), 'Café now!勝！')
    assert.equal(joinClauses(lang, [first, end, first]), 'Go勝！Go')
    assert.deepEqual(readClauses(lang, [first, end, first], 'Go勝！Go'), [first, end, first])
  }
})

test('reject malformed arrays and enforce the aggregate code point limit including spaces', () => {
  for (const value of [
    null, {}, [], [first], [first, last, first, last], [first, , last], [first, null],
    Object.assign([first, last], { extra: true }), [first, { ...last, text: '[fast]' }],
  ]) assert.equal(readClauses('en', value), undefined)
  const long = { ...first, text: '𐐀'.repeat(120) }
  const short = { ...first, text: 'z'.repeat(119) }
  assert.ok(readClauses('en', [long, short]))
  assert.equal(readClauses('en', [long, long]), undefined)
  assert.ok(readClauses('tw', [long, long]))
  assert.equal(readClauses('tw', [long, long, first]), undefined)
})
