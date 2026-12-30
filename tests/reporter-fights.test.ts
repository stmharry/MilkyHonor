import assert from 'node:assert/strict'
import test from 'node:test'
import { Reporter } from '../src/broadcast/reporter.ts'
import { CommentarySpeech, aceRank, victoryRank } from '../src/broadcast/speech.ts'
import type { Callout, Highlight, Timeline } from '../src/broadcast/types.ts'
import { plainLine } from '../src/broadcast/voice-line.ts'
import { Game } from '../src/sim/game.ts'
import type { Lang, Mode } from '../src/sim/types.ts'

function studio(lang: Lang = 'en', mode: Mode = 'classic') {
  const frame = new Game({ mode, players: [], seed: 32 }).world
  const blue = frame.roster[0]
  const red = frame.roster.find((u) => u.team === 1)!
  Object.assign(blue, { name: '[urgent]Kai.9', bot: false, hero: 'frog' })
  Object.assign(red, { name: '<angry>Sky', bot: false, hero: 'mouse' })
  const speech = new CommentarySpeech(lang)
  const heard: { best: Callout; rank: number; fights: Callout[] }[] = []
  speech.speak = (best, rank, fights: Callout[] = []) => {
    heard.push({ best, rank, fights })
  }
  const reporter = new Reporter(lang, speech)
  const timeline: Timeline = { events: [], gold: [] }
  let id = 0
  const event = (time: number, fields: Partial<Highlight> = {}): Highlight => ({
    id: ++id,
    time,
    type: 'kill',
    team: 0,
    source: blue.id,
    target: red.id,
    x: 0,
    z: 0,
    ...fields,
  })
  const at = (time: number, ...hits: Highlight[]) => {
    frame.time = time
    frame.events = [...frame.events.filter((e) => time - e.time <= 2.4), ...hits]
    return reporter.update(frame, timeline)
  }
  return { blue, red, frame, heard, event, at, tape: timeline.events }
}

for (const [lang, first, double, triple, quadra, penta, ace] of [
  ['tw', '一血', '雙殺', '三殺', '四殺', '五殺', '團滅'],
  ['en', 'First blood', 'Double kill', 'Triple kill', 'Quadra kill', 'Penta kill', 'Ace'],
  ['cn', '一血', '双杀', '三杀', '四杀', '五杀', '团灭'],
] as const) {
  test(`${lang} preserves every simultaneous medal and its source before choosing the best headline`, () => {
    const { at, tape, event, heard } = studio(lang)
    at(0)
    tape.push(event(1, { first: true }))
    at(1)
    assert.ok(heard.at(-1)!.best.fight!.open!.text.includes(first))
    const plays = [1, 2, 3, 4, 5].map((multi) => event(12, { multi, ace: multi === 5 }))
    tape.push(...plays, plays[4])
    const calls = at(12)
    const { best, rank, fights } = heard.at(-1)!
    assert.equal(rank, aceRank)
    assert.equal(best, fights[4])
    assert.deepEqual(
      fights.map((c) => c.id),
      plays.map((e) => e.id),
    )
    assert.deepEqual(
      fights.map((c) => c.fight!.kind),
      ['kill', 'multi', 'multi', 'multi', 'ace'],
    )
    assert.match(fights[0].fight!.open!.text, /Kai\.9/)
    for (const [i, label] of [double, triple, quadra, penta].entries()) {
      const cue = fights[i + 1].fight!
      assert.equal(cue.open, undefined)
      assert.ok(cue.next.text.includes(label))
      assert.ok(['fast', 'cheer'].includes(cue.next.cue!))
      assert.equal(cue.next.mood, 'hype')
    }
    assert.ok(best.fight!.next.text.includes(ace))
    for (const c of fights) {
      assert.ok(calls.includes(c) && c.turns?.length)
      for (const clause of [c.fight!.open, c.fight!.next, c.fight!.reversal]) {
        if (!clause) continue
        assert.equal(plainLine(clause.text), clause.text)
        assert.match(clause.text, /Kai\.9/)
        assert.doesNotMatch(clause.text, /urgent|angry/)
      }
    }
    at(12)
    assert.equal(heard.length, 3)
  })
}

test('a team flip keeps the victim and the new killer, and a shutdown alone keeps the authored script', () => {
  const { at, tape, blue, red, event, heard } = studio()
  at(0)
  tape.push(event(2), event(2.2, { team: 1, source: red.id, target: blue.id, shutdown: 4, bounty: 160 }))
  at(2.2)
  const [opener, shutdown] = heard.at(-1)!.fights
  assert.equal(shutdown.fight!.target, opener.fight!.source)
  assert.equal(shutdown.fight!.source, red.id)
  assert.equal(shutdown.team, 1)
  assert.equal(shutdown.fight!.open, undefined)
  assert.match(shutdown.turns![0].text, /160/)
  assert.deepEqual(shutdown.fight!.reversal, {
    text: 'Wait! Sky shuts down Kai.9!',
    mood: 'shock',
    cue: 'gasp',
  })
  tape.push(event(6, { multi: 3, ace: true }))
  at(6)
  const flip = heard.at(-1)!.best.fight!
  assert.match(flip.next.text, /Triple kill.*Kai\.9.*Ace/)
  assert.match(flip.reversal!.text, /Kai\.9.*Sky.*Triple kill.*Ace/)
  assert.equal(flip.reversal!.cue, 'gasp')
})

test('late join and stale IDs are silent, future events wait for the feed and the winner still takes priority', () => {
  const { at, frame, heard, event, tape } = studio()
  const join = event(10)
  const next = event(11, { multi: 2 })
  tape.push(join, join, event(10.1), next)
  const calls = at(10)
  at(10)
  assert.equal(heard.length, 0)
  assert.deepEqual(
    calls.map((c) => c.id),
    [0, join.id],
  )
  at(10.2)
  assert.deepEqual(
    heard[0].fights.map((c) => c.id),
    [tape[2].id],
  )
  at(12)
  assert.equal(heard.length, 1)
  assert.equal(calls.at(-1)!.id, next.id)
  frame.winner = 0
  const ace = event(13, { ace: true })
  const win = event(13, { type: 'end' })
  tape.push(ace, win, event(13, { id: -1, type: 'effect', tag: 'lead', comeback: true, swing: 1200 }))
  at(13)
  const { best, rank, fights } = heard.at(-1)!
  assert.equal(best.id, win.id)
  assert.equal(rank, victoryRank)
  assert.equal(best, calls.at(-1))
  assert.deepEqual(
    fights.map((c) => c.fight!.kind),
    ['ace', 'comeback'],
  )
  assert.match(fights[1].fight!.next.text, /Blue.*gold/)
})

test('only recent opposing hits on the same boss open a contest, even during the ordinary pit call cooldown', () => {
  const { at, frame, heard, event, tape, red } = studio()
  const tyrant = frame.units.find((u) => u.kind === 'tyrant')!
  const overlord = frame.units.find((u) => u.kind === 'overlord')!
  tyrant.hp = overlord.hp = 1000
  const hit = (time: number, target: number, rival = false) =>
    event(time, { type: 'hit', target, ...(rival ? { source: red.id, team: 1 } : {}) })
  at(0)
  at(2, hit(2, tyrant.id), hit(2, tyrant.id), hit(2, overlord.id, true))
  const rival = hit(2.3, tyrant.id, true)
  at(2.2, rival)
  assert.ok(heard.every((h) => !h.fights.length))
  at(2.3)
  const contest = heard.at(-1)!.best
  assert.equal(contest.id, rival.id)
  assert.equal(contest.fight!.kind, 'contest')
  assert.match(contest.fight!.open!.text, /Sky.*Tyrant/)
  const count = heard.length
  at(2.4, rival, hit(2.4, tyrant.id))
  assert.equal(heard.length, count)
  tape.push(event(2.5, { type: 'objective', tag: 'tyrant', target: tyrant.id, steal: true }))
  at(2.5)
  const steal = heard.at(-1)!.best.fight!
  assert.equal(steal.open, undefined)
  assert.match(steal.next.text, /Kai\.9 steals Tyrant/)
  assert.equal(steal.kind, 'steal')
  at(5, hit(5, overlord.id))
  assert.equal(heard.at(-1)!.best.fight, steal)
  tape.push(event(5.1, { type: 'objective', tag: 'overlord', target: overlord.id }))
  at(5.1)
  assert.equal(heard.at(-1)!.best.fight!.kind, 'secure')
})

test('a chase requires pursuit under 30%, a dive needs a live enemy tower, and crystal hits keep feed order', () => {
  const { at, frame, heard, event, tape, blue, red } = studio()
  const tower = frame.units.find((u) => u.kind === 'tower' && u.team === 1)!
  const crystal = frame.units.find((u) => u.kind === 'crystal' && u.team === 1)!
  const hit = (time: number) => event(time, { type: 'hit' })
  at(0)
  for (const u of [blue, red]) Object.assign(u, { x: 50, z: 50, moving: true, dir: { x: 1, z: 0 } })
  red.x += 3
  red.hp = red.stats.hp * 0.3
  at(1, hit(1))
  red.hp = red.stats.hp * 0.2
  red.moving = false
  at(1.1, hit(1.1))
  assert.ok(heard.every((h) => !h.fights.length))
  red.moving = true
  at(1.2, hit(1.2))
  const chase = heard.at(-1)!.best
  assert.equal(chase.fight!.kind, 'chase')
  assert.match(chase.fight!.open!.text, /Kai\.9 chases Sky/)
  assert.match(chase.body, /20%/)
  red.hp = red.stats.hp
  for (const u of [blue, red]) Object.assign(u, { x: tower.x, z: tower.z })
  tower.hp = 0
  at(1.3, hit(1.3))
  assert.equal(heard.at(-1)!.best, chase)
  tower.hp = tower.stats.hp
  const dive = hit(1.4)
  tape.push(event(1.4), event(1.4, { multi: 2 }))
  const siege = event(1.4, { type: 'hit', target: crystal.id })
  tape.push(event(1.4, { id: -1, type: 'effect', tag: 'lead', comeback: true }))
  at(1.4, dive, siege)
  const { fights } = heard.at(-1)!
  assert.deepEqual(
    fights.map((c) => c.fight!.kind),
    ['dive', 'kill', 'multi', 'base', 'comeback'],
  )
  assert.match(fights[0].fight!.open!.text, /Kai\.9 dives/)
  assert.match(fights[3].fight!.next.text, /Kai\.9 hits the crystal/)
})

test('only towers exposing the crystal get a base continuation in each mode', () => {
  for (const [mode, tier] of [
    ['classic', 3],
    ['aram', 2],
    ['duel', 1],
  ] as const) {
    const { at, frame, event, tape, heard } = studio('en', mode)
    at(0)
    for (const tower of frame.units.filter((u) => u.kind === 'tower' && u.team === 1 && u.lane === 'mid'))
      tape.push(event(1, { type: 'tower', target: tower.id }))
    at(1)
    const { fights } = heard.at(-1)!
    assert.equal(fights.length, 1)
    assert.equal(frame.units.find((u) => u.id === fights[0].fight!.target)!.tier, tier)
    assert.equal(fights[0].fight!.kind, 'base')
    assert.match(fights[0].fight!.next.text, /Kai\.9 exposes the crystal/)
  }
})
