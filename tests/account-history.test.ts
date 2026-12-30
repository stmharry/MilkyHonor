import assert from 'node:assert/strict'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { MatchHistory } from '../server/history.ts'
import { saveMatch } from '../server/history-match.ts'
import { leaderboard } from '../server/leaderboard.ts'
import { Rooms, type Peer } from '../server/rooms.ts'
import { validate } from '../server/validation.ts'
import type { SavedMatch } from '../src/broadcast/history.ts'
import { isPartyBoard, isSavedMatch } from '../src/broadcast/history-valid.ts'
import { VERSION, decodeReply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'

const alice = 'a'.repeat(24)
const bob = 'b'.repeat(24)
const now = new Date(2026, 2, 3, 12).getTime()
const pick = { name: 'Same', hero: 'frog', team: 0, lane: 'mid', spell: 'flash' } as const

test('a round credits the verified starting peer even after a resume or disconnect, then rebinds on rematch', () => {
  const matches: SavedMatch[] = []
  const rooms = new Rooms(
    (options) => {
      const game = new Game(options)
      const step = game.step.bind(game)
      game.step = () => {
        step()
        game.down(
          game.world.units.find((u) => u.kind === 'crystal' && u.team === 1)!,
          game.world.roster[0],
        )
      }
      return game
    },
    (frame, timeline, seats, accounts) => {
      matches.push(saveMatch(frame, timeline, seats, now, accounts)!)
    },
  )
  const packets: string[] = []
  const peer = (accountId?: string): Peer => ({
    accountId,
    send: (data) => packets.push(typeof data === 'string' ? data : JSON.stringify(decodeReply(data)) + Buffer.from(data).toString()),
    close() {},
    buffered: () => 0,
  })
  const a = peer(alice),
    b = peer(bob),
    guest = peer()
  const create = { type: 'create', mode: 'duel', pick } as const
  assert(!validate({ ...create, v: VERSION, accountId: bob }, new Set()))
  assert(!validate({ ...create, v: VERSION, pick: { ...pick, accountId: bob } }, new Set()))
  assert.equal(rooms.handle(a, create, 0), undefined)
  const {
    room: { code },
    token,
  } = JSON.parse(packets[0])
  assert.equal(rooms.handle(peer(), { type: 'spectate', code }, 1), undefined)
  assert.equal(rooms.handle(a, { type: 'start' }, 2), undefined)
  assert.equal(rooms.handle(b, { type: 'resume', code, token }, 3), undefined)
  rooms.disconnect(a, 4)
  rooms.update(52)
  assert.equal(rooms.handle(b, { type: 'rematch' }, 53), undefined)
  assert.equal(rooms.handle(b, { type: 'start' }, 54), undefined)
  rooms.disconnect(b, 55)
  rooms.update(104)
  assert.equal(rooms.handle(guest, { type: 'resume', code, token }, 105), undefined)
  assert.equal(rooms.handle(guest, { type: 'rematch' }, 106), undefined)
  assert.equal(rooms.handle(guest, { type: 'start' }, 107), undefined)
  rooms.update(157)
  assert.deepEqual(
    matches.map((m) => m.players.find((p) => p.human)?.accountId),
    [alice, bob, undefined],
  )
  assert.ok(matches.every(isSavedMatch))
  assert.doesNotMatch(packets.join(''), new RegExp('accountId|' + alice + '|' + bob))
})

function duel(endedAt: number, a?: string, b?: string) {
  const game = new Game({ mode: 'duel', players: [pick, { ...pick, team: 1, hero: 'bean' }] })
  const [first, second] = game.players
  const accounts = new Map<number, string>()
  if (a) accounts.set(first, a)
  if (b) accounts.set(second, b)
  game.world.winner = 0
  return saveMatch(game.world, { gold: [], events: [] }, new Set(game.players), endedAt, accounts)!
}

test('restored history separates namesakes, combines an account across renames and retains legacy guests', async (t) => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'account-history-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const path = join(root, 'matches.json')
  const history = new MatchHistory(path)
  const earlier = duel(now - 2, alice, bob)
  earlier.moments.push({
    kind: 'kill',
    actor: 0,
    victim: 1,
    multi: 3,
    team: 0,
    time: 0,
    id: 1,
    first: false,
    ace: false,
    steal: false,
  })
  const recent = duel(now - 1, alice)
  recent.players[0].name = 'New'
  const legacy = duel(now)
  legacy.players[0].name = 'new'
  legacy.players[1].name = 'SAME'
  for (const match of [earlier, recent, legacy]) history.add(match)
  await history.flush()
  const { matches } = new MatchHistory(path)
  assert.deepEqual(matches, [legacy, recent, earlier])
  const board = leaderboard(matches, now)
  assert.ok(isPartyBoard(board))
  assert.equal(board.players.length, 4)
  const row = board.players.find((p) => p.accountId === alice)!
  assert.deepEqual([row.name, row.lastMatch, row.games, row.bestMulti], ['New', recent.id, 2, 3])
  assert.equal(board.players.find((p) => p.accountId === bob)?.games, 1)
  assert.equal(board.players.find((p) => p.name === 'SAME')?.games, 2)
  assert.equal(board.feats[0].accountId, alice)
  assert.equal(board.feats[0].name, 'New')
  assert(!isPartyBoard({ ...board, feats: [{ ...board.feats[0], accountId: 'invalid' }] }))
  assert.equal(leaderboard([duel(now, alice)], now).players.length, 2)
  assert.equal(leaderboard([duel(now, alice, alice)], now).players.length, 0)
})

test('only human seats can carry opaque account IDs and exact public schemas reject private fields', () => {
  const frame = new Game({ mode: 'duel', players: [pick] }).world
  const [human, bot] = frame.roster
  frame.winner = 0
  Object.assign(human, { accountId: alice })
  const accounts = new Map([
    [human.id, 'invalid'],
    [bot.id, bob],
  ])
  const match = saveMatch(frame, { events: [], gold: [] }, new Set([human.id]), now, accounts)!
  assert.ok(isSavedMatch(match))
  assert.ok(match.players.every((p) => !('accountId' in p)))
  const board = leaderboard([match], now)
  for (const patch of [
    { accountId: undefined },
    { accountId: alice.toUpperCase() },
    { accountId: alice + '0' },
    { accountId: 'private@example.invalid' },
    { accountId: [alice] },
    { accountId: alice, token: 'private' },
  ]) {
    assert(!isSavedMatch({ ...match, players: [{ ...match.players[0], ...patch }, match.players[1]] }))
    assert(!isPartyBoard({ ...board, players: [{ ...board.players[0], ...patch }] }))
  }
  match.players[1].accountId = bob
  assert(!isSavedMatch(match))
})
