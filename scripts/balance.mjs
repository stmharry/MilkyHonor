/** Seeded AI benchmarks. No browser, server or wall clock feeds match decisions. */
import { Game } from '../src/sim/game.ts'
import { HERO_IDS, LANES } from '../src/sim/types.ts'
import { heroes } from '../src/sim/heroes.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const bot = (hero, team, lane = 'mid') => ({
  hero,
  team,
  lane,
  bot: true,
  name: hero,
  spell:
    lane === 'jungle' ? 'smite' : lane === 'roam' ? 'heal' : heroes[hero].range < 4 ? 'execute' : 'flash',
})

function fixtures() {
  const games = []
  function pair(mode, blue, red) {
    const seed = 725408 + games.length
    const add = (a, b) =>
      games.push({
        mode,
        seed,
        players: [
          ...a.map((hero, i) => bot(hero, 0, mode === 'duel' ? 'mid' : LANES[i])),
          ...b.map((hero, i) => bot(hero, 1, mode === 'duel' ? 'mid' : LANES[i])),
        ],
      })
    add(blue, red)
    add(red, blue)
  }
  for (let i = 0; i < HERO_IDS.length; i++)
    for (let j = i + 1; j < HERO_IDS.length; j++) pair('duel', [HERO_IDS[i]], [HERO_IDS[j]])
  const selection = [
    ['frog', 'soy', 'mouse', 'cat', 'egg'],
    ['powder', 'tea', 'rabbit', 'veil', 'bottle'],
    ['bean', 'little', 'rooster', 'sigma', 'bottle'],
    ['sigma', 'fish', 'mouse', 'cat', 'trickster'],
    ['frog', 'trickster', 'fish', 'rabbit', 'egg'],
    ['powder', 'soy', 'rooster', 'veil', 'bottle'],
    ['bean', 'tea', 'fish', 'dog', 'egg'],
    ['sigma', 'little', 'rabbit', 'cat', 'trickster'],
  ]
  for (const [i, a] of selection.entries()) {
    for (const [j, lane] of LANES.entries()) assert.ok(heroes[a[j]].lanes.includes(lane))
    pair('classic', a, selection[(i + 1) % selection.length])
  }
  return games
}
function play(options) {
  const g = new Game(options),
    f = g.world
  const end = (options.mode === 'duel' ? 780 : 1200) * 20
  const casts = new Map(),
    camps = {},
    seen = new Set()
  while (f.winner === null && f.tick < end) {
    g.step()
    if (f.tick % 20 === 0 || f.winner !== null) {
      for (const u of f.units) {
        assert.ok(Number.isFinite(u.x + u.z + u.hp + u.mp + u.stats.ad + u.stats.hp + u.gold))
        assert.ok(u.hp >= 0 && u.hp <= u.stats.hp + 0.01 && u.gold >= 0 && u.items.length <= 6)
      }
      for (const e of f.events) {
        if (seen.has(e.id)) continue
        seen.add(e.id)
        if (e.type === 'cast') {
          const slots = casts.get(e.source) ?? [0, 0, 0]
          slots[e.slot]++
          casts.set(e.source, slots)
        }
        if (e.type === 'objective') camps[e.tag] = (camps[e.tag] ?? 0) + 1
      }
    }
  }
  const players = f.roster.map((u) => ({
    hero: u.hero,
    team: u.team,
    lane: u.lane,
    level: u.level,
    score: u.score,
    items: u.items,
    casts: casts.get(u.id) ?? [0, 0, 0],
  }))
  const structures = f.units.filter((u) => u.kind === 'crystal' || u.kind === 'tower')
  assert.ok(
    f.winner === null || structures.some((u) => u.kind === 'crystal' && u.team !== f.winner && u.hp === 0),
  )
  return {
    mode: f.mode,
    seed: options.seed,
    winner: f.winner,
    seconds: f.time,
    kills: f.kills,
    camps,
    players,
    fortifications: structures
      .filter((u) => u.hp > 0)
      .map((u) => [u.team, u.kind, u.lane, u.tier, Math.round(u.hp)]),
  }
}
function summarize(results) {
  const run = results.map((r) => [r.mode, r.seed, ...r.players.map((u) => u.hero)].join('/'))
  const expect = fixtures().map((o) => [o.mode, o.seed, ...o.players.map((u) => u.hero)].join('/'))
  assert.deepEqual(run.sort(), expect.sort(), 'every matchup and reverse fixture must run exactly once')
  for (const mode of ['duel', 'classic']) {
    const rows = results.filter((r) => r.mode === mode)
    const times = rows.map((r) => r.seconds).sort((a, b) => a - b)
    const count = (team) => rows.filter((r) => r.winner === team).length
    const epic = (k) => rows.reduce((n, r) => n + (r.camps[k] ?? 0), 0)
    const summary = {
      mode,
      matches: rows.length,
      blue: count(0),
      red: count(1),
      unfinished: count(null),
      medianSeconds: times[Math.floor(times.length / 2)],
      p90Seconds: times[Math.floor(times.length * 0.9)],
      tyrant: epic('tyrant'),
      overlord: epic('overlord'),
    }
    console.log(JSON.stringify(summary))
    for (const id of HERO_IDS) {
      const games = rows.flatMap((r) =>
        r.players.filter((u) => u.hero === id).map((u) => ({ ...u, won: u.team === r.winner })),
      )
      const average = (k) => Math.round(games.reduce((n, u) => n + u.score[k], 0) / games.length)
      const casts = [0, 1, 2].map((k) => games.reduce((n, u) => n + u.casts[k], 0))
      console.log(
        JSON.stringify({
          hero: id,
          games: games.length,
          wins: games.filter((u) => u.won).length,
          damage: average('damage'),
          towers: average('towers'),
          heals: average('healed'),
          earned: average('earned'),
          casts,
        }),
      )
    }
  }
}
if (process.argv[2] === 'report') {
  const results = process.argv.slice(3).flatMap((file) =>
    readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line)),
  )
  summarize(results)
} else {
  const index = Number(process.argv[2] ?? 0),
    count = Number(process.argv[3] ?? 1)
  assert.ok(Number.isInteger(index) && Number.isInteger(count) && index >= 0 && index < count)
  for (const [i, game] of fixtures().entries())
    if (i % count === index) console.log(JSON.stringify(play(game)))
}
