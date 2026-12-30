import assert from 'node:assert/strict'
import test from 'node:test'
import {
  advanceCareer,
  type CareerResult,
  claimMission,
  dailyMissions,
  FIRST_WIN_COINS,
  freshCareer,
  isCareer,
  isMissionId,
  masteryLevel,
  masteryProgress,
  rollCareer,
  utcDay,
} from '../src/career.ts'

const dayMs = 86_400_000
const loss: CareerResult = {
  hero: 'frog',
  mode: 'classic',
  won: false,
  medal: '',
  takedowns: 0,
  damage: 0,
  towers: 0,
}
const win: CareerResult = { ...loss, won: true }

test('mastery progress uses the current level interval and stays full at level four', () => {
  assert.deepEqual([-1, 0, 99, 100, 349, 350, 899, 900, 901].map(masteryLevel), [1, 1, 1, 2, 2, 3, 3, 4, 4])
  assert.deepEqual(masteryProgress(-1), { level: 1, floor: 0, next: 100, fraction: 0 })
  assert.deepEqual(masteryProgress(100), { level: 2, floor: 100, next: 350, fraction: 0 })
  assert.deepEqual(masteryProgress(225), { level: 2, floor: 100, next: 350, fraction: 0.5 })
  assert.deepEqual(masteryProgress(625), { level: 3, floor: 350, next: 900, fraction: 0.5 })
  assert.deepEqual(masteryProgress(900), { level: 4, floor: 900, next: null, fraction: 1 })
  assert.deepEqual(masteryProgress(12_000), masteryProgress(900))
})

test('each UTC week pairs every two missions once and returns independent goal data', () => {
  const targets = { play: 1, win: 1, takedowns: 10, damage: 10_000, towers: 2, medal: 1, aram: 1 }
  const pairs = new Set<string>()
  for (let day = 20_000; day < 20_007; day++) {
    const goals = dailyMissions(day)
    assert.equal(goals.length, 3)
    assert.equal(new Set(goals.map((g) => g.id)).size, 3)
    assert.deepEqual(goals, dailyMissions(day + 7))
    for (const { id, target, coins } of goals) {
      assert.ok(isMissionId(id))
      assert.equal(target, targets[id])
      assert.ok(Number.isInteger(coins) && coins > 0)
      for (const other of goals) if (id < other.id) pairs.add(id + '/' + other.id)
    }
    goals[0].coins = -1
    assert.ok(dailyMissions(day)[0].coins > 0)
  }
  assert.equal(pairs.size, 21)
  for (const id of [null, {}, ['win'], 'WIN', 'coins', 'constructor', '__proto__'])
    assert.equal(isMissionId(id), false)
})

test('XP belongs to the hero, first win belongs to the whole career for the day', () => {
  const c = freshCareer(0)
  assert.equal(FIRST_WIN_COINS, 80)
  assert.deepEqual(advanceCareer(c, loss, 0), { hero: 'frog', before: 0, after: 40, firstWin: 0 })
  assert.deepEqual(advanceCareer(c, { ...loss, medal: 'SVP' }, 1), {
    hero: 'frog',
    before: 40,
    after: 100,
    firstWin: 0,
  })
  assert.deepEqual(advanceCareer(c, { ...win, medal: 'MVP' }, 2), {
    hero: 'frog',
    before: 100,
    after: 180,
    firstWin: 80,
  })
  assert.deepEqual(advanceCareer(c, { ...win, hero: 'mai' }, dayMs - 1), {
    hero: 'mai',
    before: 0,
    after: 60,
    firstWin: 0,
  })
  assert.equal(advanceCareer(c, win, dayMs).firstWin, 80)
  assert.deepEqual(c.mastery, { frog: 240, mai: 60 })
  c.mastery.mai = 999_999_980
  assert.equal(advanceCareer(c, { ...win, hero: 'mai' }, dayMs).after, 1_000_000_000)
  assert.ok(isCareer(c))
})

test('only active goals accumulate, cap at target and pay once on explicit claim', () => {
  for (let day = 0; day < 7; day++) {
    const now = day * dayMs
    const c = freshCareer(now)
    const goals = dailyMissions(day)
    advanceCareer(c, { ...loss, mode: 'duel', damage: 4500.9, takedowns: 7, towers: 1 }, now)
    const partial = { play: 1, win: 0, damage: 4500, takedowns: 7, towers: 1, medal: 0, aram: 0 }
    for (const { id } of goals) {
      assert.equal(c.daily.progress[id] ?? 0, partial[id])
      if (id !== 'play') assert.equal(claimMission(c, day, id, now), 0)
    }
    advanceCareer(c, { ...win, medal: 'MVP', mode: 'aram', damage: 6000, takedowns: 6, towers: 2 }, now)
    assert.deepEqual(c.daily.progress, Object.fromEntries(goals.map((g) => [g.id, g.target])))
    assert.deepEqual(c.daily.claimed, [])
    for (const { id, coins } of goals) {
      assert.equal(claimMission(c, day + 7, id, now), 0)
      assert.equal(claimMission(c, day, id, now), coins)
      assert.equal(claimMission(c, day, id, now), 0)
    }
    assert.deepEqual(
      c.daily.claimed,
      goals.map((g) => g.id),
    )
    assert.ok(isCareer(JSON.parse(JSON.stringify(c))))
  }
})

test('an SVP completes the medal goal without spending the first win', () => {
  const now = 6 * dayMs
  const c = freshCareer(now)
  advanceCareer(c, { ...loss, medal: 'SVP' }, now)
  assert.ok(claimMission(c, 6, 'medal', now) > 0)
  assert.equal(c.daily.firstWin, false)
  assert.equal(advanceCareer(c, win, now).firstWin, 80)
  assert.ok(isCareer(c))
})

test('midnight expires unclaimed goals even when the same rotation returns', () => {
  assert.equal(utcDay(-1), -1)
  assert.equal(utcDay(dayMs - 1), 0)
  assert.equal(utcDay(dayMs), 1)
  const c = freshCareer(0)
  advanceCareer(c, win, dayMs - 1)
  assert.equal(claimMission(c, 0, 'play', 7 * dayMs), 0)
  assert.deepEqual(c.daily, freshCareer(7 * dayMs).daily)
  assert.equal(advanceCareer(c, win, 7 * dayMs).firstWin, 80)
  assert.equal(claimMission(c, 0, 'play', 7 * dayMs), 0)
  assert.ok(claimMission(c, 7, 'play', 7 * dayMs) > 0)
  assert.equal(rollCareer(c, 8 * dayMs), true)
  assert.deepEqual(c.daily, freshCareer(8 * dayMs).daily)
  assert.deepEqual(c.mastery, { frog: 120 })
})

test('a clock rollback neither resets nor grants daily credit or claims', () => {
  const now = 7 * dayMs
  const c = freshCareer(now)
  advanceCareer(c, loss, now)
  const saved = structuredClone(c.daily)
  assert.equal(rollCareer(c, now), false)
  assert.equal(rollCareer(c, 0), false)
  assert.equal(rollCareer(c, NaN), false)
  assert.equal(claimMission(c, 7, 'play', 0), 0)
  assert.deepEqual(advanceCareer(c, win, 0), { hero: 'frog', before: 40, after: 100, firstWin: 0 })
  assert.deepEqual(c.daily, saved)
  assert.equal(advanceCareer(c, win, now).firstWin, 80)
  assert.ok(claimMission(c, 7, 'play', now) > 0)
})

test('disk validation rejects forged fields, invalid counts, inactive goals and impossible claims', () => {
  const c = freshCareer(0)
  assert.ok(isCareer(c))
  for (const raw of [null, [], {}, { ...c, coins: 80 }, { ...c, daily: null }, { mastery: {} }])
    assert.equal(isCareer(raw), false)
  for (const mastery of [
    null,
    [],
    { unknown: 40 },
    { constructor: 0 },
    JSON.parse('{"__proto__":40}'),
    ...[-1, 1.5, 1_000_000_001, NaN, Infinity, '40'].map((frog) => ({ frog })),
  ])
    assert.equal(isCareer({ ...c, mastery }), false)
  for (const patch of [
    { day: -1 },
    { day: 0.5 },
    { day: 100_000_001 },
    { firstWin: 1 },
    { reward: 80 },
    { progress: [] },
    { progress: { coins: 1 } },
    { progress: { aram: 1 } },
    { progress: { win: 1 } },
    { firstWin: true },
    { progress: { takedowns: 11 } },
    { progress: { takedowns: -1 } },
    { progress: { play: 0.5 } },
    { claimed: 'play' },
    { claimed: ['play'] },
    { claimed: ['aram'] },
    { claimed: ['coins'] },
    { claimed: ['play', 'play'], progress: { play: 1 } },
  ])
    assert.equal(isCareer({ ...c, daily: { ...c.daily, ...patch } }), false, JSON.stringify(patch))
})
