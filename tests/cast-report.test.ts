import assert from 'node:assert/strict'
import test from 'node:test'
import { goldChart, legend } from '../src/broadcast/report-chart.ts'
import { reportLog } from '../src/broadcast/report-data.ts'
import type { BroadcastResult, Highlight } from '../src/broadcast/types.ts'
import { Game } from '../src/sim/game.ts'
import type { Mode } from '../src/sim/types.ts'

function result(mode: Mode = 'duel'): BroadcastResult {
  const frame = new Game({ mode, players: [] }).world
  frame.time = 12
  frame.winner = 1
  frame.kills = [1, 2]
  return { frame, code: 'HIDE', timeline: { gold: [], events: [] }, calls: [] }
}

test('export uses the final roster, both team medals and actual six-slot inventory', () => {
  const match = result('classic')
  const { frame } = match
  const blue = frame.roster[2]
  const red = frame.roster[9]
  frame.units = []
  blue.name = '<img src=x>'
  blue.items = ['axe', 'treads', '__proto__', 'empty', 'edge']
  blue.score.damage = 1723.6
  red.score.healed = 812.1
  red.score.towers = 1300
  const calls = [
    { id: 7, team: 1 as const, time: 12, title: 'Victory', body: 'Crystal', priority: 3, token: 'SECRET' },
  ]
  const gold = [{ time: 0, blue: 2000, red: 2000, token: 'SECRET' }]
  Object.assign(blue.score, { token: 'SECRET' })
  const log = reportLog({ ...match, calls, timeline: { gold, events: [] } })
  assert.equal(log.players.length, 10)
  assert.equal(log.players[2].name, blue.name)
  assert.equal(log.players[2].damage, 1724)
  assert.equal(log.players[2].medal, 'SVP')
  assert.deepEqual(log.players[2].items, ['axe', 'treads', null, null, 'edge', null])
  assert.equal(log.players[9].medal, 'MVP')
  assert.equal(log.players[9].healed, 812)
  assert.equal(log.players[9].towers, 1300)
  assert.equal(log.calls[0].body, 'Crystal')
  assert.doesNotMatch(JSON.stringify(log), /SECRET|HIDE|state|units|build|runes|roster/)
})

test('chart crosses zero on a lead change and closes on earned totals, independent of unspent gold', () => {
  const match = result()
  match.timeline.gold = [
    { time: 0, blue: 400, red: 400 },
    { time: 5, blue: 700, red: 420 },
    { time: 10, blue: 720, red: 840 },
  ]
  const [blue, red] = match.frame.roster
  blue.score.earned = 810
  red.score.earned = 1010
  red.gold = 0
  const log = reportLog(match)
  assert.equal(log.players.length, 2)
  assert.deepEqual(
    log.gold.map((p) => p.lead),
    [0, 280, -120, -200],
  )
  const svg = goldChart('en', log, 640, 220)
  const [start, up, down, end] = svg
    .match(/<polyline points="([^"]+)"/)![1]
    .split(' ')
    .map((p) => Number(p.split(',')[1]))
  assert.ok(up < start && start < down && down < end)
  assert.match(svg, /00:12/)
  assert.doesNotMatch(svg, /NaN|Infinity/)
})

test('milestones preserve simultaneous honors, separate bosses, and exclude crystal and ordinary camps', () => {
  const match = result()
  const events: Partial<Highlight>[] = [
    { type: 'kill', first: true, ace: true },
    { type: 'tower', tag: 'tower' },
    { type: 'objective', tag: 'tyrant' },
    { type: 'objective', tag: 'overlord' },
    { type: 'objective', tag: 'red' },
    { type: 'tower', tag: 'crystal' },
  ]
  match.timeline.events = events.map((e, i) => ({
    type: 'kill',
    id: i + 1,
    time: i + 1,
    team: 0,
    x: 0,
    z: 0,
    source: 1,
    target: 2,
    ...e,
  }))
  const log = reportLog(match)
  assert.deepEqual(
    log.milestones.map((p) => p.kind),
    ['first', 'ace', 'tower', 'tyrant', 'overlord'],
  )
  assert.match(legend('tw', log.milestones), /團滅/)
  assert.match(legend('cn', log.milestones), /团灭/)
  const svg = goldChart('en', log, 320, 194)
  assert.equal(svg.match(/data-pin=/g)?.length, 5)
  assert.equal(svg.match(/width="44" height="44" fill="transparent"/g)?.length, 5)
  assert.doesNotMatch(svg, /NaN|Infinity/)
})
