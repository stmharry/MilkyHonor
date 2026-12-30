import assert from 'node:assert/strict'
import test from 'node:test'
import { historyRow, saveMatch } from '../server/history-match.ts'
import { Tape } from '../server/tape.ts'
import { isSavedMatch } from '../src/broadcast/history-valid.ts'
import { reportLog } from '../src/broadcast/report-data.ts'
import type { Timeline } from '../src/broadcast/types.ts'
import { decodeReply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'

const endedAt = 1_780_000_000_000

test('unfinished games have no history, even with kills on tape', () => {
  const game = new Game({ mode: 'duel', players: [] })
  const { roster, events } = game.world
  game.down(roster[1], roster[0])
  assert.equal(saveMatch(game.world, { gold: [], events }, new Set(game.players), endedAt), undefined)
})

test('classic saves the final report and tape with original seats, assists and one finale', () => {
  const game = new Game({
    mode: 'classic',
    players: [
      { team: 1, lane: 'mid', hero: 'bean', name: '夜奶 🥛', spell: 'flash' },
      { team: 0, lane: 'mid', hero: 'frog', name: '夜奶 🥛', spell: 'flash' },
    ],
  })
  const frame = game.world
  const [red, blue, ally] = frame.roster
  const humans = new Set([red.id, blue.id])
  const tape = new Tape()
  tape.capture(frame, 0)
  frame.time = 90
  frame.tick = 1800
  game.combat.damage(ally, red, 40)
  game.down(red, blue)
  tape.capture(frame, 90_000)
  frame.time = 91.05
  frame.tick = 1821
  for (const enemy of frame.roster.slice(2).filter((u) => u.team === 1)) game.down(enemy, blue)
  const tyrant = frame.units.find((u) => u.kind === 'tyrant')!
  tyrant.state.lastSide1 = frame.time
  tyrant.state.epic1 = 500
  game.down(tyrant, blue)
  game.down(frame.units.find((u) => u.kind === 'overlord')!, ally)
  game.down(frame.units.find((u) => u.kind === 'tower' && u.team === 1)!, blue)
  game.setBot(blue.id, true)
  game.setBot(ally.id, false)
  blue.items = ['axe', 'empty', 'edge']
  game.down(frame.units.find((u) => u.kind === 'crystal' && u.team === 1)!, blue)
  tape.capture(frame, 91_050)
  const packet = decodeReply(tape.packet('1234', tape.last!, -1))
  assert.equal(packet.type, 'broadcast')
  const { timeline } = packet
  // A corrupt local item can reach the history writer independently of the
  // closed wire vocabulary. The captured TV view must retain its own copy.
  blue.items.splice(2, 0, '__proto__')
  assert.deepEqual(tape.last!.frame.roster[1].items, ['axe', 'empty', 'edge'])
  const saved = saveMatch(frame, timeline, humans, endedAt)
  assert.ok(saved)
  assert.ok(isSavedMatch(saved))
  assert.match(saved.id, /^[a-f0-9]{32}$/)
  assert.equal(saved.players.length, 10)
  const report = reportLog({ frame, timeline, calls: [], code: 'HIDE' })
  assert.deepEqual(saved.players, report.players.map((p, i) => ({ ...p, human: i < 2 })))
  assert.equal(saved.players[0].deaths, 1)
  assert.equal(saved.players[2].assists, 1)
  assert.deepEqual(saved.players[1].items, ['axe', null, null, 'edge', null, null])
  const svp = saved.players.find((p) => p.medal === 'SVP')!
  assert.equal(svp.team, 1)
  assert.deepEqual(historyRow(saved), {
    id: saved.id, endedAt, mode: 'classic', seconds: 91.05, winner: 0,
    kills: { blue: 5, red: 0 }, mvp: { name: '夜奶 🥛', hero: 'frog', human: true },
    svp: { name: svp.name, hero: svp.hero, human: svp.human },
  })
  assert.deepEqual(saved.moments.map((m) => m.kind), [
    'kill', 'kill', 'kill', 'kill', 'kill', 'tyrant', 'overlord', 'tower', 'end',
  ])
  assert.deepEqual(saved.moments.slice(0, 5).map((m) => [m.actor, m.victim, m.multi]), [
    [1, 0, 1], [1, 6, 2], [1, 7, 3], [1, 8, 4], [1, 9, 5],
  ])
  assert.equal(saved.moments[0].first, true)
  assert.equal(saved.moments[4].ace, true)
  assert.equal(saved.moments[5].steal, true)
  assert.equal(saved.moments[6].actor, 2)
  assert.ok(saved.moments.slice(5).every((m) => m.victim === null))
  assert.deepEqual(saved.milestones.map((p) => p.kind), ['first', 'ace', 'tyrant', 'overlord', 'tower'])
})

test('duel preserves team kills by nonplayers, rounds gold and stores only public data', () => {
  const game = new Game({ mode: 'duel', players: [] })
  const frame = game.world
  const [blue, red] = frame.roster
  const tower = frame.units.find((u) => u.kind === 'tower' && u.team === 1)!
  frame.time = 17.65
  game.event('effect', red, red, { tag: 'lead' })
  game.event('objective', red, red, { tag: 'red' })
  game.down(blue, tower)
  game.down(frame.units.find((u) => u.kind === 'crystal' && u.team === 0)!, red)
  blue.build = ['PRIVATE']
  blue.runes = ['force']
  blue.items = ['axe', 'PRIVATE']
  blue.state.PRIVATE = 1
  blue.recap = { at: 1, rows: [], total: 100 }
  blue.score.earned = 405.25
  red.score.earned = 600.75
  Object.assign(frame, { token: 'PRIVATE', code: 'PRIVATE', flags: ['PRIVATE'] })
  Object.assign(red.score, { token: 'PRIVATE' })
  const kill = frame.events.find((e) => e.type === 'kill')!
  Object.assign(kill, { tag: 'PRIVATE', text: 'PRIVATE' })
  const gold = [{ time: 0, blue: 400, red: 400, token: 'PRIVATE' }, { time: frame.time, blue: 0, red: 0 }]
  const timeline = { events: frame.events, gold, seed: 1000, calls: ['PRIVATE'] }
  const saved = saveMatch(frame, timeline, new Set([blue.id]), endedAt)
  assert.ok(saved)
  assert.ok(isSavedMatch(saved))
  assert.deepEqual(saved.kills, { blue: 0, red: 1 })
  const summary = historyRow(saved)
  assert.deepEqual(summary, {
    id: saved.id, endedAt, mode: 'duel', seconds: frame.time, winner: 1, kills: saved.kills,
    mvp: null, duelWinner: { name: red.name, hero: red.hero, human: false },
  })
  assert.equal(saved.players[1].kills, 0)
  assert.deepEqual(saved.moments.map((m) => m.kind), ['kill', 'end'])
  assert.equal(saved.moments[0].actor, null)
  assert.equal(saved.moments[0].victim, 0)
  assert.deepEqual(saved.players.map((p) => p.earned), [405, 601])
  assert.deepEqual(saved.gold, [
    { time: 0, blue: 400, red: 400, lead: 0 },
    { time: 17.65, blue: 405, red: 601, lead: -196 },
  ])
  assert.doesNotMatch(JSON.stringify(saved), /PRIVATE|seed|token|flags|recap|state|build|runes|units|roster|calls|source|target/)
  assert.ok(saved.players.every((p) => !('id' in p)))
  blue.items[0] = 'PRIVATE'
  kill.time = 0
  gold[0].blue = 0
  assert.equal(saved.players[0].items[0], 'axe')
  assert.equal(saved.moments[0].time, 17.65)
  assert.equal(saved.gold[0].blue, 400)
})

test('long tapes stay bounded and chronological with chart endpoints, multikills and finale intact', () => {
  const frame = new Game({ mode: 'classic', players: [] }).world
  frame.time = 5000
  frame.winner = 0
  const timeline: Timeline = { gold: [], events: [] }
  for (let i = 0; i < 1000; i++) {
    timeline.gold.push({ time: i * 5, blue: 400 + i, red: 400 })
    timeline.events.push({
      id: i + 1, time: i * 5, x: 1, z: 2, team: 0, source: 1, target: 6,
      type: 'kill', first: i === 0, ace: i % 3 === 0, multi: i === 973 ? 5 : 1,
    })
  }
  timeline.events.push({ id: 1001, type: 'end', time: 5000, x: 1, z: 2, team: 0, source: 1, target: 22 })
  const save = () => saveMatch(frame, timeline, new Set([1]), endedAt)!
  const saved = save()
  assert.ok(isSavedMatch(saved))
  assert.equal(saved.gold.length, 512)
  assert.equal(saved.gold[0].time, 0)
  assert.equal(saved.gold.at(-1)?.time, frame.time)
  assert.equal(saved.milestones.length, 256)
  assert.equal(saved.moments.length, 512)
  assert.equal(saved.moments[0].first, true)
  assert.equal(saved.moments.at(-1)?.kind, 'end')
  assert.ok(saved.moments.some((m) => m.multi === 5))
  assert.ok(saved.milestones.every((p) => saved.moments.some((m) => m.id === p.id)))
  for (const rows of [saved.gold, saved.moments, saved.milestones])
    assert.ok(rows.every((row, i) => !i || row.time >= rows[i - 1].time))
  const again = save()
  assert.notEqual(again.id, saved.id)
  assert.deepEqual({ ...again, id: saved.id }, saved)

  timeline.events.fill(timeline.events[0], 0, -1)
  const repeated = save()
  assert.equal(repeated.moments.length, 512)
  assert.equal(repeated.moments.at(-1)?.kind, 'end')
})

test('older fractional input produces integer player totals, chart leads and saved match history', () => {
  const { world: frame } = new Game({ mode: 'duel', players: [] })
  frame.winner = 0
  frame.time = 65
  frame.roster[0].score.earned = 1560.75
  frame.roster[1].score.earned = 1042.25
  const timeline = { gold: [{ time: 5, blue: 85.25, red: 155.5 }], events: [] }
  const log = reportLog({ frame, timeline, code: '0123', calls: [] })
  const archive = saveMatch(frame, timeline, new Set([1]), endedAt)!
  for (const item of [log, archive]) {
    assert.deepEqual(item.players.map((p) => p.earned), [1561, 1042])
    assert.deepEqual(item.gold, [
      { time: 5, blue: 85, red: 156, lead: -71 },
      { time: 65, blue: 1561, red: 1042, lead: 519 },
    ])
  }
})
