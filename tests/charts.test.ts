import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import type { Frame } from '../src/sim/types.ts'
import type { Standing } from '../src/meta/report.ts'
import type { Match } from '../src/meta/profile.ts'
import { GoldTrace } from '../src/meta/gold.ts'
import { comparison, goldPlot, measure, metrics, momentum, percent, recentForm } from '../src/meta/charts.ts'

test('the public roster supplies one sample per five seconds, plus the final frame only once', () => {
  const trace = new GoldTrace()
  const frame = {
    time: 0,
    winner: null,
    units: [],
    roster: [
      { team: 0, score: { earned: 300 } },
      { team: 0, score: { earned: 300 } },
      { team: 1, score: { earned: 600 } },
    ],
  } as unknown as Frame
  trace.observe(frame)
  for (let i = 0; i <= 160; i++) {
    frame.time = i / 20
    frame.roster[2].score.earned = 600 + i
    trace.observe(frame)
  }
  frame.time = 20.05
  trace.observe(frame)
  frame.winner = 1
  frame.roster[2].score.earned = 903.76
  trace.observe(frame)
  trace.observe(frame)
  assert.deepEqual(trace.points, [
    { time: 0, blue: 600, red: 600 },
    { time: 5, blue: 600, red: 700 },
    { time: 20.05, blue: 600, red: 904 },
  ])
  assert.equal(new GoldTrace().points.length, 0)
})

test('lead signs follow the player, gaps never invent a connecting line and one-sided matches keep their baseline', () => {
  const data = [
    { time: 8, blue: 20, red: 20 },
    { time: 10, blue: 50, red: 30 },
    { time: 25, blue: 60, red: 99 },
    { time: 26, blue: 90, red: 141 },
  ]
  const blue = momentum(data, 0),
    red = momentum(data, 1)
  assert.equal(blue.lead, -51)
  assert.equal(red.lead, 51)
  assert.equal(blue.start, 8)
  assert.equal(blue.end, 26)
  assert.equal(red.peak, 51)
  assert.equal(blue.line.split('M').length, 3)
  assert.equal(blue.area.split('Z').length, 3)
  assert.equal((blue.line.match(/L/g) ?? []).length, 2)
  assert.equal(momentum([data[0], data[3]], 1).line, '')
  assert.match(momentum([data[0], data[3]], 1).isolated, /M0 50.*M500 /)
  assert.equal(goldPlot('tw', [], 0), '')
  assert.equal(goldPlot('en', [data[0]], 1), '')
  const tied = data.map((p) => ({ ...p, red: p.blue }))
  assert.doesNotMatch(goldPlot('cn', tied, 0), /NaN|Infinity|undefined/)
  assert.match(goldPlot('en', data, 1), />\+51</)
})

test('score totals reconcile with the rounded players on both sides, even without a heal', () => {
  const players = [0, 1, 2, 3].map((i) => ({
    team: i % 2,
    score: { damage: i * 13.25, earned: 5, towers: 1, taken: 0, healed: 0 },
  })) as Standing[]
  const { max, totals } = measure(players, 'damage')
  assert.equal(max, 40)
  assert.deepEqual(totals, [27, 53])
  assert.deepEqual(measure(players, 'healed'), { totals: [0, 0], max: 0 })
  assert.equal(percent(0, 0), 0)
  assert.equal(percent(2, 8), 25)
  assert.equal(percent(123, 123), 100)
  for (const lang of ['tw', 'en', 'cn'] as const) {
    const html = comparison(lang, players, 1)
    assert.equal(html.match(/data-compare/g)?.length, metrics.length)
    assert.match(html, /data-compare="damage">\s*<b>53<\/b>.*<b>27<\/b>/)
    assert.doesNotMatch(html, /NaN|Infinity|undefined/)
  }
})

test('recent games keep newest at the right edge without changing the stored order', () => {
  const games = [
    { won: true, kills: 2, deaths: 0, assists: 8 },
    { won: false, kills: 1, deaths: 3, assists: 2 },
  ] as Match[]
  assert.equal(recentForm('tw', games.slice(0, 1)), '')
  const html = recentForm('en', games)
  assert.match(html, /aria-label="L W"/)
  assert.match(html, /KDA · 1.0, 10.0/)
  assert.equal(games[0].won, true)
})
