// Exercise the actual simulation, delayed highlight recorder, ticker and
// speech selection without using a provider or opening a real room.
import assert from 'node:assert/strict'
import { Tape } from '../server/tape.ts'
import { Game } from '../src/sim/game.ts'
import * as copy from '../src/broadcast/banter.ts'
import { styleOf } from '../src/broadcast/copy/pool.ts'
import { signatures } from '../src/broadcast/variety.ts'
import { Reporter } from '../src/broadcast/reporter.ts'
import { CommentarySpeech } from '../src/broadcast/speech.ts'
import { plainLine } from '../src/broadcast/voice-line.ts'

const { camps, multiKills, ...groups } = copy
const lines = [
  ...Object.values(groups).flat(),
  ...multiKills.flat(),
  ...Object.values(signatures).flatMap(({ kill, skill, ultimate }) => [...kill, ...skill, ...ultimate]),
]
const reporters = ['tw', 'en', 'cn'].map((lang, index) => {
  const reported = []
  const speech = new CommentarySpeech(lang)
  speech.speak = (call) => reported.push(call.spoken)
  function check() {
    const styles = { hype: 0, tactics: 0, roast: 0, signature: 0, tea: 0 }
    let reactions = 0
    for (const line of reported) {
      assert.ok(line)
      assert.equal(plainLine(line), line)
      const choice = lines.find((words) => line.includes(words[index]))
      if (!choice) continue
      styles[styleOf(choice)]++
      reactions++
    }
    const unique = new Set(reported).size / reported.length
    console.log(
      lang,
      reported.length,
      'utterances,',
      reactions,
      'classified reactions,',
      Math.round(100 * unique) + '% distinct',
      styles,
    )
    assert.ok(reactions > 100)
    assert.ok(unique > 0.86)
    assert.ok(styles.tea / reactions < 0.3)
    assert.ok(Object.values(styles).every((n) => n > 0))
  }
  return { check, start: (seed) => new Reporter(lang, speech, seed) }
})
for (const [mode, seed] of [
  ['classic', 38],
  ['duel', 79],
  ['classic', 186],
]) {
  const game = new Game({ mode, players: [], seed })
  const tape = new Tape()
  const timeline = { gold: [], events: [] }
  const desks = reporters.map((r) => r.start(seed))
  const frame = game.world
  const capture = () => {
    tape.capture(frame, frame.time * 1000)
    const { add, frame: snapshot } = tape.last
    timeline.gold.push(...add.gold)
    timeline.events.push(...add.events)
    for (const desk of desks) desk.update(snapshot, timeline)
  }
  capture()
  while (frame.winner === null && frame.time < 1560) {
    game.step()
    if (frame.tick % 2 === 0 || frame.winner !== null) capture()
  }
  assert.notEqual(frame.winner, null)
  console.log(mode, seed, frame.time + 's', frame.kills.join('–'), timeline.events.length, 'highlights')
}
for (const reporter of reporters) reporter.check()
