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
import { moods as deliveries, plainLine } from '../src/broadcast/voice-line.ts'

const { camps, multiKills, ...groups } = copy
const lines = [
  ...Object.values(groups).flat(),
  ...multiKills.flat(),
  ...Object.values(signatures).flatMap(({ kill, skill, ultimate }) => [...kill, ...skill, ...ultimate]),
]
const reporters = ['tw', 'en', 'cn'].map((lang, index) => {
  const reported = []
  const speech = new CommentarySpeech(lang)
  const round = []
  speech.speak = (call) => {
    if (process.env.TRACE && lang === 'tw')
      console.log(call.time, call.topic ?? '', call.turns.map((t) => t.mood + ' ' + t.text).join(' / '))
    reported.push(call.spoken)
    round.push(call)
  }
  function summarize(mode, seed) {
    const calls = round.splice(0)
    const moods = Object.fromEntries(deliveries.map((mood) => [mood, 0]))
    const speakers = { lead: 0, cohost: 0 }
    let duets = 0
    let peak = -Infinity
    for (const call of calls) {
      moods[call.mood]++
      if (call.mood === 'hype' || call.mood === 'shock') {
        assert.ok(call.time - peak >= 12)
        peak = call.time
      }
      if (call.turns.length === 2) {
        assert.notEqual(call.turns[0].speaker, call.turns[1].speaker)
        duets++
      }
      for (const { speaker, text } of call.turns) {
        speakers[speaker]++
        assert.equal(plainLine(text), text)
      }
    }
    const ratio = duets / calls.length
    console.log(
      lang,
      speakers,
      duets,
      'exchanges',
      Math.round(100 * ratio) + '%',
      calls.filter((c) => c.reaction).length,
      'reaction cues',
    )
    assert.ok(ratio >= 0.45 && ratio <= 0.55)
    assert.ok(Math.abs(speakers.lead - speakers.cohost) <= 6)
    const counts = {}
    for (const [topic, seconds] of Object.entries({ gold: 38, kda: 43, wave: 55 })) {
      const entries = calls.filter((c) => c.topic === topic)
      counts[topic] = entries.length
      for (let i = 1; i < entries.length; i++)
        assert.ok(entries[i].time - entries[i - 1].time >= seconds, lang + ' ' + topic + ' cooldown')
      if (mode === 'classic')
        assert.ok(entries.length <= 0.2 * calls.length, topic + ' monopolized ' + mode + ' ' + seed)
    }
    // Normalize numbers before checking the first sentence so changing
    // a score, timestamp or wave number alone cannot inflate the result.
    const openings = new Set(
      calls.map((c) =>
        c.spoken
          .split(/[。！？.!?]/u, 1)[0]
          .replace(/\d+/g, '#')
          .trim(),
      ),
    )
    const diversity = openings.size / calls.length
    console.log(
      lang,
      calls.length,
      'calls',
      counts,
      moods,
      Math.round(100 * diversity) + '% distinct openings',
    )
    if (mode === 'classic') {
      assert.ok(
        moods.hype > 0 && moods.analytic + moods.calm + moods.somber + moods.dry > calls.length / 2,
        lang + ' missing mood',
      )
      assert.ok(diversity >= 0.75, lang + ' opening variety ' + diversity)
    }
  }
  function check() {
    const styles = { hype: 0, tactics: 0, roast: 0, signature: 0, banter: 0 }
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
    assert.ok(reactions > reported.length / 3)
    assert.ok(unique > 0.86)
    assert.ok(styles.banter / reactions < 0.3)
    assert.ok(Object.values(styles).every((n) => n > 0))
  }
  return { check, summarize, start: (seed) => new Reporter(lang, speech, seed) }
})
// One match, shared by three desks. No provider or player names leave the host.
{
  const mode = 'classic',
    seed = 38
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
  for (const desk of reporters) desk.summarize(mode, seed)
}
for (const reporter of reporters) reporter.check()
