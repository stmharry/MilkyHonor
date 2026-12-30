import assert from 'node:assert/strict'
import test from 'node:test'
import type { Moment, SavedMatch, SavedPlayer } from '../src/broadcast/history.ts'
import { pastReportExport, pastReportLog, reportLabel } from '../src/broadcast/past-report.ts'
import { goldChart } from '../src/broadcast/report-chart.ts'

function moment(id: number, kind: Moment['kind'], changes: Partial<Moment> = {}): Moment {
  return {
    id, kind, time: id, team: 0, actor: null, victim: null,
    first: false, ace: false, steal: false, multi: 0, ...changes,
  }
}

function match(): SavedMatch {
  const player: SavedPlayer = {
    name: '奶蛙', hero: 'frog', human: true, team: 0, medal: 'MVP',
    kills: 1, deaths: 0, assists: 0, damage: 520, taken: 80, healed: 23, earned: 710, towers: 210,
    items: ['grip', 'axe', null, 'sky', 'double', 'glaive'],
  }
  return {
    id: 'a'.repeat(32),
    endedAt: 1785600000000,
    mode: 'duel',
    seconds: 12,
    winner: 0,
    kills: { blue: 1, red: 0 },
    players: [
      player,
      {
        ...player, name: 'Bot alias', hero: 'cat', human: false, team: 1, medal: 'SVP',
        kills: 0, deaths: 1, earned: 540,
      },
    ],
    gold: [
      { time: 0, blue: 400, red: 400, lead: 0 },
      { time: 12, blue: 710, red: 540, lead: 170 },
    ],
    milestones: [
      { id: 4, time: 4, team: 0, kind: 'first' },
      { id: 4, time: 4, team: 0, kind: 'ace' },
      { id: 5, time: 4, team: 0, kind: 'tower' },
    ],
    moments: [
      moment(4, 'kill', { actor: 0, victim: 1, first: true, ace: true }),
      moment(5, 'tower', { time: 4 }),
      moment(12, 'end'),
    ],
  }
}

test('saved report preserves scores, six slots, chart data and simultaneous pin targets', () => {
  const saved = match()
  const before = structuredClone(saved)
  const log = pastReportLog(saved, 'en')
  assert.deepEqual(saved, before)
  assert.deepEqual(log.kills, saved.kills)
  assert.equal(log.winner, saved.winner)
  assert.deepEqual(log.players.map((p) => p.medal), ['MVP', 'SVP'])
  assert.deepEqual(log.players.map((p) => p.items), saved.players.map((p) => p.items))
  assert.deepEqual(log.gold, saved.gold)
  assert.deepEqual(log.milestones, saved.milestones)
  assert.deepEqual(log.milestones.map((pin) => log.calls.findIndex((c) => c.id === pin.id)), [0, 0, 1])
  const chart = goldChart('en', log, 320, 194)
  assert.equal(chart.match(/data-pin=/g)?.length, 3)
  assert.doesNotMatch(chart, /NaN|Infinity/)
})

test('Duel labels follow the winning side with or without historical medals', () => {
  const saved = match()
  const log = pastReportLog(saved, 'en')
  const labels = () => log.players.map((p) => reportLabel('en', log, p))
  assert.deepEqual(labels(), ['Winner', ''])
  for (const p of log.players) p.medal = ''
  log.winner = 1
  assert.deepEqual(labels(), ['', 'Winner'])
})

test('localizes bot heroes, awards, objectives and finish while preserving a human hero namesake', () => {
  const saved = match()
  saved.moments[0].multi = 2
  saved.moments.splice(
    2,
    0,
    moment(7, 'tyrant', { actor: 1, team: 1 }),
    moment(8, 'overlord', { actor: 0, steal: true }),
  )
  for (const [lang, bot, awards, ...bodies] of [
    [
      'tw', '奶貓', '一血 · 雙殺 · 團滅',
      '藍方摧毀了一座防禦塔。', '奶貓拿下了暴君。', '奶蛙搶到了主宰。', '藍方獲勝！',
    ],
    [
      'en', 'Milky Cat', 'First blood · Double kill · Ace',
      'Blue destroyed a tower.', 'Milky Cat secured the Tyrant.', '奶蛙 stole the Overlord.', 'Blue wins!',
    ],
    [
      'cn', '奶猫', '一血 · 双杀 · 团灭',
      '蓝方摧毁了一座防御塔。', '奶猫拿下了暴君。', '奶蛙抢到了主宰。', '蓝方获胜！',
    ],
  ] as const) {
    const { players, calls } = pastReportLog(saved, lang)
    assert.deepEqual(players.map((p) => p.name), ['奶蛙', bot])
    assert.ok(calls[0].title.endsWith(awards))
    assert.ok(calls[0].body.startsWith('奶蛙') && calls[0].body.includes(bot))
    assert.deepEqual(calls.slice(1).map((c) => c.body), bodies)
    assert.equal(calls[2].team, 1)
    assert.ok(calls[3].priority > calls[2].priority)
  }
})

test('handles null participants, zero indices and literal names in plain text', () => {
  const saved = match()
  saved.players[0].name = '$& "{a}" <tag>'
  saved.moments = [
    moment(1, 'kill', { team: 1, victim: 0 }),
    moment(2, 'kill', { actor: 0 }),
    moment(3, 'kill', { multi: 5 }),
  ]
  const { calls } = pastReportLog(saved, 'en')
  assert.equal(calls[0].title, 'Red · Kill')
  assert.equal(calls[0].body, 'Red defeated $& "{a}" <tag>.')
  assert.equal(calls[1].body, '$& "{a}" <tag> defeated an enemy hero.')
  assert.equal(calls[2].title, 'Blue · Penta kill')
  assert.equal(calls[2].body, 'Blue defeated an enemy hero.')
})

test('archive JSON omits storage, event and player identifiers and unrelated fields', () => {
  const saved = match()
  for (const part of [saved, saved.players[0], saved.moments[0], saved.gold[0], saved.kills, saved.milestones[0]]) {
    Object.assign(part, { token: 'SECRET', code: 'HIDE', seatId: 42 })
  }
  const log = pastReportLog(saved, 'en')
  const output = pastReportExport(log)
  assert.doesNotMatch(
    JSON.stringify(output),
    /SECRET|HIDE|Bot alias|"(id|seatId|actor|victim|human|endedAt|moments)":/,
  )
  assert.equal(output.calls[0].body, log.calls[0].body)
  assert.equal(output.milestones[0].kind, 'first')
  assert.equal(log.calls[0].id, 4)
})
