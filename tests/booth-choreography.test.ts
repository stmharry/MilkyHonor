import assert from 'node:assert/strict'
import test from 'node:test'
import { Booth } from '../src/broadcast/booth.ts'
import { styleReply } from '../src/broadcast/copy/choreography.ts'
import { Reporter } from '../src/broadcast/reporter.ts'
import type { Callout, Highlight, Timeline, VoiceTurn } from '../src/broadcast/types.ts'
import { joinClauses, plainLine, readClauses } from '../src/broadcast/voice-line.ts'
import { tx } from '../src/i18n.ts'
import { Game } from '../src/sim/game.ts'
import type { Lang } from '../src/sim/types.ts'

const styles = ['balanced', 'analyst', 'deadpan', 'storyteller'] as const
const attacker = 'Dr. A! 2.5'
const victim = 'Wait? Me.'

function beats(lang: Lang, turn: Omit<VoiceTurn, 'speaker'>) {
  const { clauses, text } = turn
  assert.ok(clauses)
  assert.equal(clauses.length, 2)
  assert.equal(joinClauses(lang, clauses), text)
  assert.deepEqual(readClauses(lang, clauses, text), clauses)
  return clauses
}

function call(body: string, id = 1): Callout {
  return { id, team: 0, time: id, priority: 1, title: 'TV', body }
}

for (const lang of ['tw', 'en', 'cn'] as const) {
  for (const style of styles) {
    test(`${lang} ${style} keeps the credit, medals and gold together through the reveal`, () => {
      const frame = new Game({ mode: 'classic', players: [] }).world
      const a = frame.roster.find((u) => u.team === 0)!
      const b = frame.roster.find((u) => u.team === 1)!
      a.bot = b.bot = false
      a.name = attacker
      b.name = victim
      const reporter = new Reporter(lang, undefined, 17, style)
      const timeline: Timeline = { gold: [], events: [] }
      const opening = reporter.update(frame, timeline)[0].turns!
      assert.equal(opening.length, 2)
      if (style === 'deadpan' || style === 'storyteller') {
        const [, payoff] = beats(lang, opening[1])
        assert.equal(payoff.cue, style === 'deadpan' ? 'deadpan' : 'amused')
      } else assert.ok(opening.every((turn) => !turn.clauses))

      function play(fields: Partial<Highlight>) {
        frame.time += 14
        timeline.events.push({
          type: 'kill',
          id: timeline.events.length + 1,
          time: frame.time,
          team: 0,
          source: a.id,
          target: b.id,
          x: 0,
          z: 0,
          ...fields,
        })
        return reporter.update(frame, timeline).at(-1)!
      }
      function reveal(line: Callout, cue: 'cheer' | 'gasp', ...facts: string[]) {
        const [setup, payoff] = beats(lang, line.turns![0])
        assert.equal(setup.cue, 'whisper')
        assert.equal(payoff.cue, cue)
        assert.equal(payoff.mood, line.mood)
        for (const fact of facts) {
          assert.ok((line.title + line.body).includes(fact), fact)
          assert.ok(!setup.text.includes(fact))
          assert.equal(payoff.text.split(fact).length, 2, payoff.text)
        }
      }
      const steal = play({ type: 'objective', tag: 'overlord', steal: true })
      reveal(steal, 'cheer', attacker, tx(lang, '主宰', 'Overlord'))
      const cool = play({ type: 'objective', tag: 'tyrant' })
      assert.ok(!cool.turns![0].clauses)
      const shutdown = play({ shutdown: 4, bounty: 160, streak: 4 })
      reveal(shutdown, 'gasp', attacker, victim, '160', tx(lang, '勢不可擋', 'Unstoppable', '势不可挡'))
      play({ type: 'tower' })
      reveal(play({ type: 'effect', tag: 'lead', comeback: true, swing: 1290 }), 'cheer', '1290')
    })

    test(`${lang} ${style} lets a big hat stack land without losing the count or the display cap`, () => {
      for (const hats of [3, 10, 24]) {
        const frame = new Game({ mode: 'aram', players: [] }).world
        const hero = frame.roster[0]
        hero.bot = false
        hero.name = attacker
        const reporter = new Reporter(lang, undefined, 17, style)
        const timeline = { gold: [], events: [] }
        reporter.update(frame, timeline)
        hero.hats = hats
        frame.time = 1
        const line = reporter.update(frame, timeline).at(-1)!
        assert.equal(line.topic, 'hats')
        const turn = line.turns![0]
        if (hats === 3) {
          assert.equal(turn.clauses, undefined)
          continue
        }
        const [count, joke] = beats(lang, turn)
        assert.ok(count.text.includes(attacker) && count.text.includes(String(hats)))
        if (hats > 22) assert.ok(count.text.includes(tx(lang, '二十二', '22')))
        assert.equal(joke.cue, 'deadpan')
        assert.ok(!line.body.includes(joke.text))
        assert.ok(!line.peak)
      }
    })
  }

  test(lang + ' keeps style replies short, localized and below the peak delivery', () => {
    for (const style of ['deadpan', 'storyteller'] as const) {
      for (const beat of ['open', 'kill', 'quiet', 'end'] as const) {
        const texts = new Set<string>()
        for (let i = 0; i < 6; i++) {
          const line = styleReply(lang, style, beat, i)
          if (!line) continue
          for (const clause of beats(lang, line)) {
            assert.doesNotMatch(clause.mood, /hype|shock/)
            assert.equal(/\p{Script=Han}/u.test(clause.text), lang !== 'en')
          }
          assert.ok(line.text.length <= (lang === 'en' ? 56 : 20), line.text)
          texts.add(line.text)
        }
        assert.equal(texts.size, beat === 'open' ? 3 : beat === 'end' ? 1 : 2)
      }
    }
  })

  test(lang + ' follows either authored aside boundary and never guesses from a punctuated name', () => {
    const fact = tx(lang, '小明？是我。拿到擊殺。', 'Dr. A? Yes. gets the kill.', '小明？是我。拿到击杀。')
    const aside = tx(lang, '回家吧。', 'Time to go home.', '回家吧。')
    for (const style of styles) {
      for (const order of [[fact, aside], [aside, fact], [fact]]) {
        const text = order.join(lang === 'en' ? ' ' : '')
        const line = call(text)
        new Booth(lang, 0, style).arrange(line, undefined, aside)
        assert.equal(line.turns![0].text, text)
        if (order.length === 2 && (style === 'deadpan' || style === 'storyteller'))
          assert.deepEqual(
            beats(lang, line.turns![0]).map((part) => part.text),
            order,
          )
        else assert.equal(line.turns![0].clauses, undefined)
      }
    }
  })
}

test('a rapid shutdown stays short and a second highlight inside the cooldown cannot cheer', () => {
  const booth = new Booth('en', 42, 'deadpan')
  booth.arrange(call('First blood.'), 'first', '', true)
  const rush = call('Kit stops River. Shutdown at 4 kills, +160 bounty gold.', 2)
  rush.peak = true
  booth.arrange(rush, 'shutdown', '', true)
  assert.equal(rush.turns!.length, 1)
  assert.equal(rush.turns![0].clauses, undefined)
  assert.equal(rush.turns![0].text, rush.body)
  const steal = call('Dr. A! 2.5 steals the Tyrant!', 3)
  booth.arrange(steal, 'steal')
  const [setup, payoff] = beats('en', steal.turns![0])
  assert.equal(setup.mood, 'calm')
  assert.equal(payoff.text, 'Dr. A! 2.5 steals the Tyrant.')
  assert.equal(payoff.cue, undefined)
  assert.equal(payoff.mood, 'tense')
})

test('a short kill can start with the omitted aside as part of a name', () => {
  const line = call('No way. Jr. drops Kit. Shutdown at 4 kills, +160 bounty gold.')
  line.peak = true
  new Booth('en', 0, 'deadpan').arrange(line, 'shutdown', 'No way.', true)
  assert.equal(beats('en', line.turns![0])[1].text, line.body)
})

test('a setup that would overflow the speech limit yields to the whole credit', () => {
  const line = call('Z'.repeat(218) + ' steals the Tyrant!')
  assert.equal(plainLine(line.body), line.body)
  new Booth('en', 0, 'storyteller').arrange(line, 'steal')
  assert.equal(line.turns![0].text, line.body)
  assert.equal(line.turns![0].clauses, undefined)
})
