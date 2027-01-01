import assert from 'node:assert/strict'
import test from 'node:test'
import { initialRanked, ladder, settleRanked, validRanked } from '../server/season.ts'
import type { Outcome } from '../src/progression.ts'

const win: Outcome = {
  id: 'season-match-001',
  won: true,
  hero: 'frog',
  name: 'Sprout',
  medal: '',
  ranked: true,
  afk: false,
  underdog: false,
  opponentMmr: 1000,
}
const loss = { ...win, won: false }

test('Season 1 starts independently and accepts only valid ranked records', () => {
  const initial = initialRanked()
  assert.deepEqual(initial, {
    season: 1,
    stars: 0,
    protection: 50,
    mmr: 1000,
    wins: 0,
    losses: 0,
    peakStars: 0,
    streak: 0,
    mvps: 0,
    cooldownUntil: 0,
  })
  assert.notEqual(initialRanked(), initial)
  assert.ok(validRanked(initial))
  for (const activeMatchCode of ['0123', '01234', 'X0R2', '0Z92XH'])
    assert.ok(validRanked({ ...initial, activeMatchCode, cooldownUntil: 1_900_000_000_000 }))
  for (const patch of [
    { season: 2 },
    { protection: 101 },
    { mmr: 5001 },
    { stars: -1 },
    { wins: 0.5 },
    { losses: NaN },
    { peakStars: -1 },
    { streak: Infinity },
    { mvps: undefined },
    { cooldownUntil: -1 },
    { activeMatchCode: 1234 },
    { activeMatchCode: '0123456' },
    { activeMatchCode: 'a123' },
    { extra: true },
  ])
    assert.equal(validRanked({ ...initial, ...patch }), false)
  for (const value of [null, [], {}, 1]) assert.equal(validRanked(value), false)
})

test('only online ranked games advance the season and clear the active match', () => {
  const current = Object.freeze({ ...initialRanked(), activeMatchCode: '0123', cooldownUntil: 12345 })
  assert.deepEqual(settleRanked(current, { ...win, ranked: false, underdog: true, medal: 'MVP' }), {
    ranked: current,
    change: { id: win.id, delta: 0, protected: false, afk: false, bonus: 0 },
  })
  const first = settleRanked(current, win)
  assert.deepEqual(first, {
    ranked: {
      ...initialRanked(),
      stars: 1,
      peakStars: 1,
      wins: 1,
      streak: 1,
      mmr: 1016,
      cooldownUntil: 12345,
    },
    change: { id: win.id, delta: 1, protected: false, afk: false, bonus: 0 },
  })
  assert.deepEqual(settleRanked(current, win), first)
  const second = settleRanked(first.ranked, { ...win, medal: 'MVP', underdog: true, opponentMmr: 1416 })
  assert.equal(second.ranked.mmr, 1045)
  assert.equal(second.ranked.streak, 2)
  assert.equal(second.ranked.mvps, 1)
  assert.equal(second.change.bonus, 35)
  assert.equal(second.ranked.protection, 85)
  const third = settleRanked(second.ranked, { ...loss, medal: 'SVP', underdog: true })
  assert.equal(third.ranked.stars, 1)
  assert.equal(third.ranked.peakStars, 2)
  assert.equal(third.ranked.streak, 0)
  assert.equal(third.ranked.losses, 1)
  assert.equal(third.ranked.mvps, 1)
  assert.equal(third.ranked.protection, 100)
  assert.equal(third.change.bonus, 15)
})

test('a full shield saves one star, and AFK bypasses the shield and forfeits gains', () => {
  const current = { ...initialRanked(), wins: 1, stars: 1, peakStars: 1, protection: 100 }
  const saved = settleRanked(current, loss)
  assert.deepEqual(saved.change, { id: loss.id, delta: 0, protected: true, afk: false, bonus: 0 })
  assert.equal(saved.ranked.protection, 0)
  assert.equal(saved.ranked.stars, 1)
  assert.equal(saved.ranked.mmr, 984)
  const next = settleRanked(saved.ranked, { ...loss, medal: 'SVP' })
  assert.equal(next.change.delta, -1)
  assert.equal(next.change.bonus, 20)
  assert.equal(next.ranked.protection, 20)
  const absent = settleRanked(current, { ...loss, afk: true, medal: 'SVP' })
  assert.deepEqual(absent.change, { id: loss.id, delta: -1, protected: false, afk: true, bonus: 0 })
  assert.equal(absent.ranked.protection, 100)
  assert.equal(absent.ranked.stars, 0)
  const carried = settleRanked(initialRanked(), { ...win, afk: true, medal: 'MVP', underdog: true })
  assert.equal(carried.ranked.stars, 0)
  assert.equal(carried.ranked.protection, 50)
  assert.equal(carried.change.bonus, 0)
})

test('star and Elo bounds apply to the resulting ledger', () => {
  const floor = settleRanked({ ...initialRanked(), mmr: 0 }, { ...loss, opponentMmr: 0 })
  assert.equal(floor.ranked.stars, 0)
  assert.equal(floor.change.delta, 0)
  assert.equal(floor.ranked.mmr, 0)
  assert.equal(floor.ranked.protection, 50)
  const ceiling = settleRanked({ ...initialRanked(), mmr: 5000 }, { ...win, opponentMmr: 5000 })
  assert.equal(ceiling.ranked.mmr, 5000)
})

const entry = (name: string, stars = 1, wins = 2, mmr = 1000) => ({
  id: 'private-' + name,
  name,
  avatar: 'frog' as const,
  ranked: { ...initialRanked(), stars, peakStars: stars, wins, mmr, activeMatchCode: '9999' },
})

test('ladder sorts by stars, wins and Elo with stable ties and only projects public fields', () => {
  const idle = entry('idle', 0, 0)
  const entries = Object.freeze([
    entry('A'),
    entry('B', 1, 2, 1016),
    entry('C', 2),
    idle,
    entry('D', 1, 3),
    entry('E'),
  ])
  const board = ladder(entries, entries[0].id)
  assert.equal(board.season, 1)
  assert.deepEqual(
    board.top.map((row) => row.name),
    ['C', 'D', 'B', 'A', 'E'],
  )
  assert.deepEqual(board.me, {
    position: 4,
    name: 'A',
    avatar: 'frog',
    stars: 1,
    wins: 2,
    losses: 0,
    mvps: 0,
  })
  assert.deepEqual(board.top[3], board.me)
  assert.equal(ladder(entries, idle.id).me, undefined)
  assert.doesNotMatch(JSON.stringify(board), /private-|9999|mmr|protection|cooldownUntil/)
})

test('top 50 and the caller outside it share nickname and avatar safeguards', () => {
  const entries = Array.from({ length: 51 }, (_, i) => entry('Player ' + i))
  entries[0].name = 'secret@example.org'
  entries[1].name = 'secret\u0000'
  entries[2].name = '0123456789abcdef01234567'
  entries[3].name = '  Friendly  '
  Object.assign(entries[3], { avatar: 'secret@example.org' })
  entries[50].name = entries[50].id
  const board = ladder(entries, entries[50].id)
  assert.equal(board.top.length, 50)
  assert.equal(board.me?.position, 51)
  assert.equal(board.top[3].name, 'Friendly')
  assert.equal(board.top[3].avatar, 'frog')
  assert.doesNotMatch(JSON.stringify(board), /secret|@|0123456789abcdef01234567|private-/)
  assert.equal(ladder(entries).me, undefined)
})
