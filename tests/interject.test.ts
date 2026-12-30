import assert from 'node:assert/strict'
import test from 'node:test'
import { Interjections } from '../src/broadcast/copy/interject.ts'
import type { Callout, FightCue } from '../src/broadcast/types.ts'
import { readClause, readClauses } from '../src/broadcast/voice-line.ts'

const routine: Callout = { id: 1, time: 0, team: 0, title: '', body: '', priority: 0 }
function fight(kind: FightCue['kind'], cue: 'cheer' | 'fast' = 'cheer'): Callout {
  return { ...routine, fight: { kind, next: { text: 'Go!', mood: 'hype', cue } } }
}

test('prefix and reaction have independent cooldowns and reset together', () => {
  const desk = new Interjections('en')
  assert.equal(desk.prefix(649, 0), undefined)
  const first = desk.prefix(650, 0)
  assert.ok(first)
  assert.ok(desk.reaction(fight('ace'), false, 0))
  assert.equal(desk.reaction(routine, true, 13_999), undefined)
  assert.ok(desk.reaction(routine, true, 14_000))
  assert.equal(desk.prefix(800, 14_999), undefined)
  const second = desk.prefix(650, 15_000)
  assert.ok(second)
  assert.notEqual(second.text, first.text)
  desk.reset()
  assert.deepEqual(desk.prefix(650, 0), first)
  assert.ok(desk.reaction(fight('ace'), false, 0))
})

test('routine calls, doubles and small stacks leave room for an actual reversal', () => {
  const desk = new Interjections('en')
  for (const call of [routine, fight('kill'), fight('secure'), fight('multi', 'fast'),
    { ...routine, topic: 'hats' }, { ...routine, peak: true, priority: 3 }]) {
    assert.equal(desk.reaction(call, false, 0), undefined)
  }
  assert.match(desk.reaction(fight('multi', 'fast'), true, 0)!.text, /turned/)
})

for (const lang of ['tw', 'en', 'cn'] as const) {
  test(`plain validated openings and two-clause peak turns in ${lang}`, () => {
    const desk = new Interjections(lang)
    const lines = new Set<string>()
    let now = 0
    for (const call of [fight('multi'), fight('ace'), fight('steal'), fight('comeback'),
      { ...routine, topic: 'hats', priority: 1 }, routine]) {
      const prefix = desk.prefix(650, now)
      assert.ok(readClause(prefix))
      const turn = desk.reaction(call, call === routine, now)
      assert.equal(turn?.speaker, 'cohost')
      assert.ok(turn)
      assert.equal(readClauses(lang, turn.clauses, turn.text)?.length, 2)
      lines.add(turn.text)
      now += 15_000
    }
    assert.equal(lines.size, 6)
    assert.ok(lines.has({ tw: '哇！搶到了！', en: 'Whoa! Stolen!', cn: '哇！抢到了！' }[lang]))
  })
}
