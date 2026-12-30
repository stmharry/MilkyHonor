import assert from 'node:assert/strict'
import test from 'node:test'
import type { HistoryRow, PartyBoard, PartyPlayer } from '../src/broadcast/history.ts'
import { podium, slideLabel, slides, type Slide } from '../src/broadcast/podium.ts'
import type { Lang } from '../src/sim/types.ts'

const portrait = (id: string) => './portraits/' + id + '.webp'

function player(name: string, stats: Partial<PartyPlayer> = {}): PartyPlayer {
  return {
    name,
    hero: 'cat',
    games: 3,
    wins: 2,
    mvps: 1,
    svps: 0,
    kills: 13,
    deaths: 4,
    assists: 7,
    damage: 50000,
    bestKills: 7,
    bestDamage: 22000,
    bestMulti: 0,
    pentas: 0,
    lastMatch: name + '-last',
    killsMatch: name + '-kills',
    damageMatch: name + '-damage',
    ...stats,
  }
}

function board(...players: PartyPlayer[]): PartyBoard {
  return { players, since: 0, until: 86400000, games: players.length ? 4 : 0, feats: [] }
}

function match(id: string, endedAt: number): HistoryRow {
  return {
    id, endedAt, mode: 'classic', seconds: 723, winner: 1, kills: { blue: 21, red: 17 },
    mvp: { name: 'Winner', hero: 'frog', human: true },
  }
}

function render(slide: Slide, data: PartyBoard, matches: HistoryRow[] = [], lang: Lang = 'en') {
  return podium(lang, portrait, slide, data, { matches })
}

const reports = (html: string) => Array.from(html.matchAll(/data-past="([^"]+)"/g), (m) => m[1])

test('all six tabs and their empty states work in each locale without placeholder players', () => {
  assert.deepEqual(slides, ['mvp', 'wins', 'damage', 'kills', 'feats', 'history'])
  for (const lang of ['tw', 'en', 'cn'] as const) {
    assert.equal(new Set(slides.map((s) => slideLabel(lang, s))).size, 6)
    for (const slide of slides) {
      const html = render(slide, board(), [], lang)
      assert.match(html, /class="bpdm-empty"/)
      assert.doesNotMatch(html, /data-past|<img|undefined|NaN/)
      assert.match(html, lang === 'en' ? /No / : lang === 'tw' ? /尚無/ : /暂无/)
    }
  }
  assert.match(render('mvp', board(player('A', { mvps: 0 }))), /No player MVPs/)
})

test('record links follow single-match peaks, MVPs and win rates link to the latest result', () => {
  const data = board(
    player('A', { mvps: 2, damage: 78000, bestDamage: 28000 }),
    player('B', { wins: 3, bestDamage: 32000 }),
    player('C', { bestKills: 12 }),
  )
  const before = structuredClone(data)
  assert.equal(reports(render('mvp', data))[0], 'A-last')
  assert.equal(reports(render('wins', data))[0], 'B-last')
  assert.equal(reports(render('kills', data))[0], 'C-kills')
  const damage = render('damage', data, [match('B-damage', 1)])
  assert.deepEqual(reports(damage), ['B-damage', 'A-damage', 'C-damage'])
  assert.match(damage, /32,000/)
  assert.match(damage, /--bar:87.5%/)
  assert.match(damage, /Red wins/)
  assert.deepEqual(data, before)
})

test('equal rates share rank, show the larger sample first and omit players without games', () => {
  const data = board(
    player('A', { games: 2, wins: 1 }),
    player('B', { games: 4, wins: 2 }),
    player('C', { wins: 1 }),
    player('D', { games: 0, wins: 0 }),
  )
  const html = render('wins', data)
  assert.deepEqual(reports(html), ['B-last', 'A-last', 'C-last'])
  assert.match(html, /#1[\s\S]*#1[\s\S]*#3/)
  assert.match(html, /33.3%/)
  assert.doesNotMatch(html, /NaN|Infinity/)
})

test('multikills use the event portrait, game clock and source report', () => {
  const data = board(player('A'))
  data.feats = [
    { name: 'A', hero: 'cat', at: 9, endedAt: 2, multi: 2, matchId: 'later' },
    { name: 'A', hero: 'frog', at: 82.3, endedAt: 1, multi: 5, matchId: 'earlier' },
  ]
  const html = render('feats', data)
  assert.deepEqual(reports(html), ['earlier', 'later'])
  assert.match(html, /frog.webp[\s\S]*Pentakill[\s\S]*01:22[\s\S]*Double kill/)
  assert.match(render('feats', data, [], 'tw'), /五殺/)
  assert.match(render('feats', data, [], 'cn'), /五杀/)
})

test('history keeps all 200 reports newest first, highlighting the actual winner even when behind on kills', () => {
  const matches = Array.from({ length: 200 }, (_, i) => match(String(i), 1700000000000 + i))
  matches[0].mode = 'duel'
  matches[0].mvp = null
  matches[1].mvp = { name: 'BotName', hero: 'frog', human: false }
  const html = render('history', board(), matches)
  assert.deepEqual(reports(html), matches.map((m) => m.id).reverse())
  assert.equal(matches[0].id, '0')
  assert.match(html, /<time datetime="2023-11-14T22:13:20.000Z"/)
  assert.match(html, /5v5[\s\S]*12:03[\s\S]*Blue<\/small>21[\s\S]*Red wins<\/small>17[\s\S]*Winner/)
  assert.match(html, /Milky Frog[\s\S]*1v1[\s\S]*Winner<\/strong>—/)
  assert.doesNotMatch(html, /BotName/)
})

test('team history pairs MVP with SVP, localizes bots and escapes both names', () => {
  const row = match('team', 1)
  row.mvp = { name: 'Bot alias', hero: 'frog', human: false }
  row.svp = { name: 'A <B>', hero: 'cat', human: true }
  for (const mode of ['classic', 'aram'] as const) {
    const html = render('history', board(), [{ ...row, mode }])
    assert.match(html, /<strong>MVP<\/strong>.*Milky Frog.*<strong>SVP<\/strong>.*A &lt;B&gt;/)
    assert.doesNotMatch(html, /Bot alias|<B>/)
  }
})

test('new and legacy Duel summaries show the localized winner without team awards', () => {
  const row = match('duel', 1)
  row.mode = 'duel'
  const victor = { name: 'Red Player', hero: 'cat', human: true } as const
  for (const [lang, label] of [['tw', '勝者'], ['en', 'Winner'], ['cn', '胜者']] as const) {
    const legacy = render('history', board(), [{ ...row, mvp: victor }], lang)
    const current = render('history', board(), [{ ...row, mvp: null, duelWinner: victor }], lang)
    assert.equal(current, legacy)
    assert.ok(current.includes(`<strong>${label}</strong>`))
    assert.match(current, /Red Player/)
    assert.doesNotMatch(current, /MVP|SVP/)
  }
})

test('quoted report IDs, portrait URLs and full multilingual names remain inert', () => {
  const name = '雪山上的貓咪與白雲 "Long <name>" &'
  const id = 'private" data-other="'
  const row = match(id, 1)
  row.mvp = { name, hero: 'cat', human: true }
  for (const slide of ['history', 'mvp'] as const) {
    const html = podium('en', () => 'x" alt="bad', slide, board(player(name, { lastMatch: id })), { matches: [row] })
    assert.match(html, /<bdi title="雪山上的貓咪與白雲 &quot;Long &lt;name&gt;&quot; &amp;"/)
    assert.match(html, /src="x&quot; alt=&quot;bad"/)
    assert.doesNotMatch(html, /<name>|" data-other="|>private/)
  }
})

test('zero wins is a real rate, but zero MVPs, kills or damage do not award a rank', () => {
  const data = board(player('Ada'), player('Bo', { wins: 0, mvps: 0, bestDamage: 0, bestKills: 0 }))
  for (const slide of ['mvp', 'kills', 'damage'] as const)
    assert.equal(reports(render(slide, data)).length, 1)
  assert.deepEqual(reports(render('wins', data)), ['Ada-last', 'Bo-last'])
})
