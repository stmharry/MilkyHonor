import assert from 'node:assert/strict'
import test from 'node:test'
import { historyRow } from '../server/history-match.ts'
import { isHistoryList, isPartyBoard, isSavedMatch } from '../src/broadcast/history-valid.ts'
import type { HistoryRow, PartyBoard, SavedMatch } from '../src/broadcast/history.ts'

const id = '0123456789abcdef0123456789abcdef'
const endedAt = 1_800_000_000_001
const identity = { name: '小 🐸', hero: 'frog' } as const
const summary = {
  id, endedAt, mode: 'duel', seconds: 0.25, winner: 1, kills: { blue: 0, red: 1 },
} as const
const row: HistoryRow = { ...summary, mvp: { ...identity, human: true } }
const stats = { kills: 1, deaths: 0, assists: 0, damage: 100 }
const player = {
  ...identity, ...stats, human: true, taken: 1, healed: 0, earned: 10.25, towers: 0,
  items: ['axe', 'treads', null, null, null, null],
}
const match: SavedMatch = {
  ...summary,
  players: [
    { ...player, team: 0, medal: 'SVP', human: false },
    { ...player, team: 1, medal: 'MVP' },
  ],
  gold: [{ time: 0.25, blue: 10.25, red: 10.5, lead: -0.25 }],
  milestones: [{ id: -1, time: 0, team: 1, kind: 'first' }],
  moments: [{
    id: 2, time: 0.1, team: 1, kind: 'kill', actor: null, victim: 0,
    first: true, ace: false, steal: false, multi: 0,
  }],
}
const board: PartyBoard = {
  since: endedAt - 1, until: endedAt + 1, games: 1,
  players: [{
    ...identity, ...stats, games: 1, wins: 1, mvps: 1, svps: 0, bestKills: 1, bestDamage: 100,
    bestMulti: 7, pentas: 1, lastMatch: id, killsMatch: id, damageMatch: id,
  }],
  feats: [{ ...identity, matchId: id, at: 0.1, endedAt, multi: 7 }],
}

test('accepts public duel and classic reports, short games, duplicate names and nullable roles', () => {
  assert.ok(isSavedMatch(JSON.parse(JSON.stringify(match))))
  assert.ok(isSavedMatch({ ...match, seconds: 0, gold: [{ ...match.gold[0], time: 0 }], moments: [] }))
  assert.ok(isSavedMatch({
    ...match, mode: 'classic', seconds: 86_400,
    players: Array.from({ length: 10 }, (_, i) => ({ ...match.players[i % 2], medal: '' })),
    moments: [{ ...match.moments[0], actor: 9, victim: null, multi: 7 }],
  }))
  assert.ok(isHistoryList({ matches: [row, { ...row, mvp: null }] }))
  assert.ok(isPartyBoard(board))
  assert.ok(isPartyBoard({ since: -72_000_000, until: 14_400_000, games: 0, players: [], feats: [] }))
})

test('summaries project only public identities from both teams and historical Duel winners', () => {
  const signedIn = match.players.map((p) => ({ ...p, human: true, accountId: 'f'.repeat(24) }))
  signedIn[0].name = 'Blue'
  const duel = { ...match, players: signedIn }
  const winner = { ...identity, human: true }
  assert.deepEqual(historyRow(duel), { ...summary, mvp: null, duelWinner: winner })
  const players = [...signedIn, ...Array.from({ length: 8 }, (_, i) => ({
    ...match.players[i % 2], medal: '' as const,
  }))]
  for (const mode of ['classic', 'aram'] as const) {
    const saved = { ...match, mode, players }
    assert.ok(isSavedMatch(saved))
    const projected = historyRow(saved)
    assert.deepEqual(projected, { ...summary, mode, mvp: winner, svp: { ...winner, name: 'Blue' } })
    assert.ok(isHistoryList({ matches: [projected] }))
  }
})

test('history accepts legacy rows and exact mode-specific summaries without private fields', () => {
  const duel = { ...row, mvp: null, duelWinner: row.mvp }
  const team = { ...row, mode: 'classic', svp: row.mvp }
  assert.ok(isHistoryList({ matches: [row, duel, team, { ...team, mode: 'aram' }, { ...row, mode: 'classic' }] }))
  for (const invalid of [
    { ...duel, mvp: row.mvp }, { ...duel, mode: 'classic' }, { ...team, mode: 'duel' },
    { ...team, duelWinner: row.mvp }, { ...duel, duelWinner: null }, { ...team, svp: undefined },
    { ...duel, duelWinner: { ...row.mvp, accountId: 'f'.repeat(24) } },
    { ...team, svp: { ...row.mvp, accountId: 'f'.repeat(24) } },
    { ...team, svp: { ...row.mvp, name: '<tag>' } },
    Object.defineProperty({ ...team }, 'svp', { get: () => row.mvp }),
  ]) assert.equal(isHistoryList({ matches: [invalid] }), false)
})

test('checks exact fields throughout reports and rejects legacy local storage and downloads', () => {
  const injected = { token: 'private' }
  for (const part of [match, match.kills, ...match.players, ...match.gold, ...match.milestones, ...match.moments]) {
    const copy = JSON.parse(JSON.stringify(match, (_, v) => v === part ? { ...v, ...injected } : v))
    assert.equal(isSavedMatch(copy), false)
  }
  assert.equal(isHistoryList({ matches: [row], ...injected }), false)
  assert.equal(isHistoryList({ matches: [{ ...row, code: '1234' }] }), false)
  assert.equal(isHistoryList({ matches: [{ ...row, mvp: { ...row.mvp, ...injected } }] }), false)
  assert.equal(isPartyBoard({ ...board, ...injected }), false)
  assert.equal(isPartyBoard({ ...board, players: [{ ...board.players[0], ...injected }] }), false)
  assert.equal(isPartyBoard({ ...board, feats: [{ ...board.feats[0], ...injected }] }), false)

  const legacy = { at: endedAt, hero: 'frog', mode: 'duel', won: true, seconds: 3, ...stats }
  assert.equal(isSavedMatch(legacy), false)
  assert.equal(isHistoryList({ version: 0, history: [legacy] }), false)
  assert.equal(isHistoryList({ version: 0, matches: [row] }), false)
  assert.equal(isHistoryList({ matches: [legacy] }), false)
  const { id: _id, endedAt: _ended, moments: _moments, ...report } = match
  assert.equal(isSavedMatch({ ...report, calls: [] }), false)
})

test('requires dense arrays and own data properties, including six real item slots', () => {
  const players = (patch: object) => [{ ...match.players[0], ...patch }, match.players[1]]
  const badSlots = ['empty', '__proto__', 'constructor', 'missing', {}, undefined]
  const inventories = badSlots.map((key) => [key, null, null, null, null, null])
  for (const items of [null, {}, [], new Array(6), Array(7).fill(null), ...inventories])
    assert.equal(isSavedMatch({ ...match, players: players({ items }) }), false)
  for (const value of [null, false, undefined, [], 1, '[]', Object.create(match)]) {
    assert.equal(isSavedMatch(value), false)
    assert.equal(isPartyBoard(value), false)
    assert.equal(isHistoryList(value), false)
  }
  assert.equal(isSavedMatch({ ...match, moments: new Array(3) }), false)
  assert.equal(isHistoryList({ matches: Object.assign([row], { extra: true }) }), false)
  assert.equal(isPartyBoard({ ...board, players: new Array(1) }), false)
  assert.equal(isSavedMatch(Object.defineProperty({ ...match }, 'id', { get: () => id })), false)
  assert.equal(isSavedMatch({ ...match, [Symbol()]: true }), false)
})

test('bounds arrays before accepting their contents', () => {
  for (const [key, max] of [['gold', 512], ['moments', 512], ['milestones', 256]] as const) {
    const entries = Array(max).fill(match[key][0])
    assert.ok(isSavedMatch({ ...match, [key]: entries }))
    assert.equal(isSavedMatch({ ...match, [key]: [...entries, entries[0]] }), false)
  }
  assert.equal(isSavedMatch({ ...match, gold: [] }), false)
  assert.ok(isHistoryList({ matches: Array(200).fill(row) }))
  assert.equal(isHistoryList({ matches: Array(201).fill(row) }), false)
  assert.ok(isPartyBoard({ ...board, players: Array(2000).fill(board.players[0]), feats: Array(100).fill(board.feats[0]) }))
  assert.equal(isPartyBoard({ ...board, players: Array(2001).fill(board.players[0]) }), false)
  assert.equal(isPartyBoard({ ...board, feats: Array(101).fill(board.feats[0]) }), false)
})

test('rejects invalid identities, numeric values, enums and player offsets', () => {
  const badNames = ['', '  ', '🦊'.repeat(25), '<tag>', 'A&B', '\nA', '\ud800', 'a\u200b', 'a\u202e', '\u200d']
  for (const name of badNames) {
    assert.equal(isHistoryList({ matches: [{ ...row, mvp: { ...row.mvp, name } }] }), false)
    assert.equal(isPartyBoard({ ...board, feats: [{ ...board.feats[0], name }] }), false)
  }
  for (const patch of [
    { id: id.toUpperCase() }, { id: id.slice(1) }, { endedAt: 0 }, { endedAt: 0.5 }, { winner: 2 },
    { seconds: NaN }, { seconds: Infinity }, { seconds: 86_401 }, { seconds: -1 }, { mode: 'other' },
    { kills: { blue: -1, red: 0 } },
  ]) {
    assert.equal(isSavedMatch({ ...match, ...patch }), false)
    assert.equal(isHistoryList({ matches: [{ ...row, ...patch }] }), false)
  }
  assert.equal(isSavedMatch({ ...match, mode: 'classic' }), false)
  for (const patch of [
    { team: 1 }, { hero: 'constructor' }, { medal: 'Gold' }, { name: 'A\u2028B' }, { earned: 0.3 },
    { human: 1 }, { damage: 0.5 }, { assists: -1 }, { towers: 2 ** 53 },
  ]) assert.equal(isSavedMatch({ ...match, players: [{ ...match.players[0], ...patch }, match.players[1]] }), false)
  for (const patch of [
    { actor: -1 }, { victim: 2 }, { actor: 0.5 }, { time: 1 }, { kind: 'effect' }, { multi: -1 }, { ace: 0 },
  ]) assert.equal(isSavedMatch({ ...match, moments: [{ ...match.moments[0], ...patch }] }), false)
  assert.equal(isSavedMatch({ ...match, gold: [{ ...match.gold[0], lead: NaN }] }), false)
  assert.equal(isSavedMatch({ ...match, milestones: [{ ...match.milestones[0], kind: 'kill' }] }), false)
  assert.equal(isPartyBoard({ ...board, until: 0 }), false)
  assert.equal(isPartyBoard({ ...board, players: [{ ...board.players[0], bestMulti: 1.5 }] }), false)
  assert.equal(isPartyBoard({ ...board, feats: [{ ...board.feats[0], matchId: 'bad' }] }), false)
})
