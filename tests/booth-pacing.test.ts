import assert from 'node:assert/strict'
import test from 'node:test'
import { Reporter } from '../src/broadcast/reporter.ts'
import type { BoothStyle, Highlight, Timeline } from '../src/broadcast/types.ts'
import { Game } from '../src/sim/game.ts'
import type { Lang } from '../src/sim/types.ts'
import { plainLine } from '../src/broadcast/voice-line.ts'

// A single tape walks through a match from the opening to the last tower.
// No real-time timers, audio provider or balance run needed for this test.
function studio(lang: Lang, style: BoothStyle, seed = 612) {
  const desk = new Reporter(lang, undefined, seed, style)
  const frame = new Game({ mode: 'classic', players: [] }).world
  const timeline: Timeline = { gold: [], events: [] }
  const blue = frame.roster.find((r) => r.team === 0)!
  const red = frame.roster.find((r) => r.team === 1)!
  blue.bot = red.bot = false
  blue.name = 'Kit'
  red.name = 'Sky'
  const calls = desk.update(frame, timeline)
  function play(changes: Partial<Highlight>, seconds = 14) {
    frame.time += seconds
    const event: Highlight = {
      id: timeline.events.length + 1,
      time: frame.time,
      type: 'kill',
      team: 0,
      source: blue.id,
      target: red.id,
      x: 0,
      z: 0,
      ...changes,
    }
    if (event.type === 'end') frame.winner = 0
    timeline.events.push(event)
    return desk.update(frame, timeline).at(-1)!
  }
  return { desk, frame, timeline, calls, play }
}

for (const lang of ['tw', 'cn', 'en'] as const) {
  for (const style of ['balanced', 'analyst', 'deadpan', 'storyteller'] as const) {
    test(`${lang} ${style} holds a measured baseline, trades the floor and saves the biggest calls`, () => {
      const { calls, frame, play } = studio(lang, style)
      const peaks = new Set<number>()
      const tower = (tier: number) =>
        ({
          type: 'tower',
          target: frame.units.find((u) => u.kind === 'tower' && u.tier === tier)!.id,
        }) as const
      for (let i = 0; i < 3; i++) {
        const first = play({ first: i === 0 })
        if (!i) peaks.add(first.id)
        play({ solo: true })
        play(tower(1))
        play({ type: 'objective', tag: 'tyrant' })
        play({ type: 'effect', tag: 'lead', swing: 500 })
        const big = play({ shutdown: 4, bounty: 160 })
        peaks.add(big.id)
        assert.match(big.turns![0].text, /160/)
        assert.equal(big.mood, 'hype')
        play({ multi: 2 }, 1)
        const rush = play({ multi: 3, ace: true }, 1)
        assert.equal(rush.turns!.length, 1)
        assert.equal(rush.peak, true)
        play({ ambush: true })
        peaks.add(play({ type: 'objective', tag: 'overlord', steal: true }).id)
        play({ type: 'effect', tag: 'lead', swing: -550 })
        play({ solo: true }, 40)
        peaks.add(play(tower(3)).id)
      }
      play({ type: 'effect', tag: 'lead', swing: 1250, comeback: true })
      peaks.add(play({ type: 'end' }).id)
      let duets = 0
      let lead = 0
      let total = 0
      let quiet = 0
      let last = -Infinity
      let crest = false
      for (const c of calls) {
        const turns = c.turns!
        const high = c.mood === 'hype' || c.mood === 'shock'
        if (high) {
          assert(peaks.has(c.id))
          assert(c.time - last >= 12)
          last = c.time
        } else assert.doesNotMatch(c.spoken!, /[!！]/)
        if (crest) assert.match(c.mood!, /^(calm|analytic|dry)$/)
        crest = high
        if (['calm', 'analytic', 'dry', 'somber'].includes(c.mood!)) quiet++
        if (turns.length === 2) {
          duets++
          assert.notEqual(turns[0].speaker, turns[1].speaker)
          assert.notEqual(turns[0].text, turns[1].text)
        }
        for (const t of turns) {
          assert.equal(plainLine(t.text), t.text)
          total++
          if (t.speaker === 'lead') lead++
        }
      }
      assert(quiet > calls.length / 2)
      assert(Math.abs(2 * lead - total) <= 1)
      assert(duets / calls.length >= 0.45 && duets / calls.length <= 0.55)
      assert(calls.some((c) => c.reaction && c.reaction.speaker !== c.turns![0].speaker))
    })
  }
}

test('Auto is reproducible per round and switching styles preserves earlier copy', () => {
  const opening = (seed: number) => studio('tw', 'auto', seed).calls[0].turns![1].text
  assert.equal(opening(27), opening(27))
  assert(new Set(Array.from({ length: 32 }, (_, i) => opening(i))).size >= 4)
  const { calls, desk, play, timeline } = studio('en', 'analyst')
  const saved = structuredClone(calls[0])
  desk.setStyle('deadpan')
  play({ solo: true })
  const later = play({ type: 'tower' })
  assert.match(later.turns![1].mood, /dry|playful/)
  assert.deepEqual(calls[0], saved)
  timeline.gold.push({ time: later.time, blue: 10200, red: 8500 })
  assert.equal(play({ solo: true }, 50).mood, 'somber')
})
