import assert from 'node:assert/strict'
import { type IncomingMessage, ServerResponse } from 'node:http'
import test from 'node:test'
import { HistoryFeeds } from '../server/history-http.ts'
import { saveMatch } from '../server/history-match.ts'
import { MatchHistory } from '../server/history.ts'
import { isHistoryList, isPartyBoard, isSavedMatch } from '../src/broadcast/history-valid.ts'
import { Game } from '../src/sim/game.ts'

const alice = 'a'.repeat(24)
const bob = 'b'.repeat(24)
const now = new Date(2026, 2, 3, 12).getTime()

function duel(endedAt: number, second?: string) {
  const pick = { name: 'Old', hero: 'frog', team: 0, lane: 'mid', spell: 'flash' } as const
  const game = new Game({ mode: 'duel', players: [pick, { ...pick, team: 1, hero: 'bean' }] })
  const [blue, red] = game.players
  const accounts = new Map([[blue, alice]])
  if (second) accounts.set(red, second)
  game.world.winner = 0
  return saveMatch(game.world, { gold: [], events: [] }, new Set(game.players), endedAt, accounts)!
}

function get(feeds: HistoryFeeds, url: string) {
  const req = { method: 'GET', url, headers: {} } as IncomingMessage
  let body: Buffer | undefined
  const res = new ServerResponse(req)
  res.end = (data?: unknown) => {
    assert.ok(Buffer.isBuffer(data))
    body = data
    return res
  }
  feeds.serve(req, res, true)
  assert.equal(res.statusCode, 200)
  assert.ok(body)
  return body
}

test('renames refresh cached Duel winners, scoreboards, standings and feats without changing archived reports', (t) => {
  t.mock.method(Date, 'now', () => now)
  const history = new MatchHistory(null)
  const earlier = duel(now - 1, bob)
  earlier.moments.push({
    id: 1,
    time: 0,
    kind: 'kill',
    team: 0,
    actor: 0,
    victim: 1,
    first: false,
    ace: false,
    steal: false,
    multi: 3,
  })
  const recent = duel(now)
  recent.players[0].name = 'Other'
  history.add(earlier)
  history.add(recent)
  const handles = new Map([
    [alice, 'Alice'],
    [bob, 'Bob'],
  ])
  const accounts = { handleVersion: 0, handleFor: (id: string) => handles.get(id) }
  const lookup = t.mock.method(accounts, 'handleFor')
  const feeds = new HistoryFeeds(history, accounts)
  const read = () => ['/history', '/history?id=' + earlier.id, '/leaderboard'].map((url) => get(feeds, url))

  for (const name of ['Alice', 'Renamed']) {
    handles.set(alice, name)
    accounts.handleVersion++
    const buffers = read()
    const [list, detail, board] = buffers.map((body) => JSON.parse(body.toString()))
    assert.ok(isHistoryList(list) && isSavedMatch(detail) && isPartyBoard(board))
    assert.deepEqual(
      list.matches.map((m) => m.duelWinner?.name),
      [name, name],
    )
    assert.doesNotMatch(buffers[0].toString(), /accountId/)
    assert.deepEqual(
      detail.players.map((p) => p.name),
      [name, 'Bob'],
    )
    assert.deepEqual(
      board.players.map((p) => [p.accountId, p.name, p.games]),
      [
        [alice, name, 2],
        [bob, 'Bob', 1],
        [undefined, 'Old', 1],
      ],
    )
    assert.deepEqual(
      board.feats.map((f) => [f.accountId, f.name]),
      [[alice, name]],
    )
    const count = lookup.mock.callCount()
    read().forEach((body, i) => assert.equal(body, buffers[i]))
    assert.equal(lookup.mock.callCount(), count)
  }
  assert.deepEqual(history.matches, [recent, earlier])
})

test('missing handles keep the saved names and a later claim updates only the attributed seat', () => {
  const history = new MatchHistory(null)
  const match = duel(now)
  history.add(match)
  const url = '/history?id=' + match.id
  const handles = new Map<string, string>()
  const accounts = { handleVersion: 0, handleFor: (id: string) => handles.get(id) }
  const feeds = new HistoryFeeds(history, accounts)
  assert.deepEqual(JSON.parse(get(feeds, url).toString()), match)
  handles.set(alice, 'Claimed')
  accounts.handleVersion++
  const result = JSON.parse(get(feeds, url).toString())
  assert.deepEqual(result, {
    ...match,
    players: [{ ...match.players[0], name: 'Claimed' }, match.players[1]],
  })
  assert.deepEqual(JSON.parse(get(new HistoryFeeds(history), url).toString()), match)
})
