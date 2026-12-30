import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { Accounts } from '../server/accounts.ts'
import { outcomes } from '../server/online.ts'
import { LocalSession } from '../src/sim/game.ts'
import type { PickConfig } from '../src/sim/types.ts'
import { dailyMissions, FIRST_WIN_COINS, utcDay, type Career } from '../src/career.ts'
import { Profile, type Save } from '../src/meta/profile.ts'
import type { Claim, Outcome } from '../src/progression.ts'

const id = 'b'.repeat(24)
const epoch = Date.UTC(2026, 11, 31) - 1
const day = utcDay(epoch)
const outcome = (patch: Partial<Outcome> = {}): Outcome => ({
  id: randomUUID(),
  name: 'Green',
  hero: 'frog',
  ranked: true,
  won: true,
  medal: 'MVP',
  afk: false,
  underdog: false,
  opponentMmr: 1000,
  mode: 'classic',
  takedowns: 18,
  damage: 80_000,
  towers: 3,
  ...patch,
})

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'career-accounts-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  let now = epoch
  const restart = () => new Accounts(dir, () => now)
  return {
    file: join(dir, id + '.json'),
    store: restart(),
    restart,
    advance: (ms: number) => {
      now += ms
    },
  }
}

function completeMission(career: Career) {
  const { day, progress } = career.daily
  const mission = dailyMissions(day).find((m) => (progress[m.id] ?? 0) >= m.target)
  assert.ok(mission, 'the completed wins should satisfy a daily mission')
  return mission
}

test('concurrent ranked wins with the same ID award mastery and coins once', async (t) => {
  const { store, restart } = fixture(t)
  const win = outcome()
  const [first, replay] = await Promise.all([store.settle(id, win), restart().settle(id, win)])
  assert.deepEqual(replay, first)
  assert.deepEqual(first.online, { matches: 1, wins: 1 })
  assert.equal(first.ranked?.wins, 1)
  assert.equal(FIRST_WIN_COINS, 80)
  assert.ok(first.career && first.profile)
  assert.equal(first.profile.coins, 480 + 100 + FIRST_WIN_COINS)
  assert.equal(first.career.daily.firstWin, true)
  assert.deepEqual(first.career.mastery, { frog: 80 })
  assert.deepEqual(first.lastMastery, { id: win.id, hero: 'frog', before: 0, after: 80, firstWin: 80 })

  const loss = outcome({ mode: 'aram', ranked: false, won: false, medal: 'SVP' })
  const second = await store.settle(id, loss)
  assert.deepEqual(second.lastMastery, { id: loss.id, hero: 'frog', before: 80, after: 140, firstWin: 0 })
  assert.equal(second.profile?.coins, first.profile.coins + 50)
  assert.deepEqual(second.career?.mastery, { frog: 140 })
  assert.deepEqual(await restart().settle(id, win), second)
  assert.deepEqual(await restart().read(id), second)
})

test('only one device can collect a completed mission and a replay cannot refill the wallet', async (t) => {
  const { store, restart } = fixture(t)
  const other = restart()
  const seed = await store.write(id, new Profile().save, 0)
  for (const mission of dailyMissions(day)) {
    assert.deepEqual(await store.claimDaily(id, day, mission.id), seed)
  }
  await store.settle(id, outcome())
  await store.settle(id, outcome({ mode: 'duel', ranked: false }))
  const ready = await store.settle(id, outcome({ mode: 'aram', ranked: false }))
  assert.ok(ready.career && ready.profile)
  const mission = completeMission(ready.career)
  for (const wrongDay of [day - 1, day + 1]) {
    assert.deepEqual(await other.claimDaily(id, wrongDay, mission.id), ready)
  }
  const claims = await Promise.all([store, other].map((s) => s.claimDaily(id, day, mission.id)))
  const saved = await restart().read(id)
  assert.deepEqual(claims.filter((r) => r.rewardCoins), [{ ...saved, rewardCoins: mission.coins }])
  assert.deepEqual(claims.filter((r) => !r.rewardCoins), [saved])
  assert.equal(saved.revision, ready.revision + 1)
  assert.equal(saved.profile?.coins, ready.profile.coins + mission.coins)
  assert.ok(saved.career)
  assert.deepEqual(saved.career.daily.claimed, [mission.id])
  assert.deepEqual(saved.career.mastery, ready.career.mastery)
  assert.deepEqual(saved.lastMastery, ready.lastMastery)
  assert.deepEqual(await restart().claimDaily(id, day, mission.id), saved)
  assert.deepEqual(await store.read(id), saved)
})

test('UTC midnight expires old missions and clock rollback cannot renew first win', async (t) => {
  const { store, restart, advance } = fixture(t)
  await store.settle(id, outcome())
  const repeat = await store.settle(id, outcome({ ranked: false, mode: 'aram', medal: '' }))
  assert.ok(repeat.career && repeat.profile)
  const mission = completeMission(repeat.career)
  assert.equal(repeat.profile.coins, 480 + 200 + FIRST_WIN_COINS)
  assert.equal(repeat.lastMastery?.firstWin, 0)
  assert.equal(repeat.career.mastery.frog, 140)
  advance(1)
  const stale = await restart().claimDaily(id, day, mission.id)
  assert.equal(stale.rewardCoins, undefined)
  assert.equal(stale.profile?.coins, repeat.profile.coins)
  const next = await store.settle(id, outcome({ mode: 'duel', ranked: false, hero: 'mai', medal: '' }))
  assert.ok(next.career && next.profile)
  assert.equal(next.career.daily.day, day + 1)
  assert.deepEqual(next.career.daily.claimed, [])
  assert.deepEqual(next.career.mastery, { frog: 140, mai: 60 })
  assert.equal(next.lastMastery?.firstWin, FIRST_WIN_COINS)
  assert.equal(next.profile.coins, repeat.profile.coins + 100 + FIRST_WIN_COINS)
  advance(-1)
  const back = await restart().settle(id, outcome())
  assert.equal(back.career?.daily.day, day + 1)
  assert.equal(back.lastMastery?.firstWin, 0)
  advance(1)
  const restored = await store.settle(id, outcome())
  assert.equal(restored.profile?.coins, next.profile.coins + 200)
  assert.equal(restored.lastMastery?.firstWin, 0)
  assert.deepEqual(await restart().read(id), restored)
})

test('guest history, solo claims, uploads and AFK results cannot advance a career', async (t) => {
  const { store, restart } = fixture(t)
  const claim: Claim = { id: randomUUID(), at: epoch, seconds: 300, mode: 'duel', hero: 'frog', won: true }
  const guest: Save = {
    ...new Profile().save,
    coins: 999_999,
    history: [{
      at: epoch, seconds: 300, mode: 'duel', hero: 'frog', won: true, ranked: false,
      kills: 12, assists: 2, deaths: 0, medal: 'MVP', delta: 0, protected: false, reward: 100,
    }],
  }
  const seeded = await store.write(id, guest, 0, true)
  assert.equal(seeded.profile?.coins, 480)
  assert.ok(seeded.career)
  assert.deepEqual(seeded.career.mastery, {})
  assert.equal(seeded.career.daily.firstWin, false)
  assert.ok(Object.values(seeded.career.daily.progress).every((value) => value === 0))
  const solo = await store.claim(id, claim)
  assert.equal(solo.rewardCoins, 100)
  assert.deepEqual(solo.career, seeded.career)
  const afk = await store.settle(id, outcome({ afk: true }))
  assert.deepEqual(afk.career, seeded.career)
  assert.equal(afk.lastMastery, undefined)
  const loss = await store.settle(id, outcome({ won: false, medal: '' }))
  assert.ok(loss.career)
  assert.deepEqual(loss.career.mastery, { frog: 40 })
  assert.equal(loss.career.daily.firstWin, false)
  const uploaded = await store.write(id, guest, loss.revision)
  assert.deepEqual(uploaded.career, loss.career)
  assert.deepEqual(uploaded.lastMastery, loss.lastMastery)
  assert.equal(uploaded.profile?.coins, loss.profile?.coins)
  for (const patch of [
    { career: { ...loss.career, mastery: { frog: 999_999 } } },
    { lastMastery: { ...loss.lastMastery, firstWin: 999_999 } },
  ]) {
    await assert.rejects(store.write(id, { ...guest, ...patch }, uploaded.revision))
  }
  assert.deepEqual(await restart().read(id), uploaded)
})

test('pre-career records retain wallet, rank, inventory and replay ledgers', async (t) => {
  const { store, restart, file } = fixture(t)
  const claim: Claim = { id: randomUUID(), at: epoch, seconds: 300, mode: 'duel', hero: 'mai', won: true }
  await store.claim(id, claim)
  const win = outcome()
  const original = await store.settle(id, win)
  const record = JSON.parse(readFileSync(file, 'utf8'))
  delete record.career
  delete record.lastMastery
  writeFileSync(file, JSON.stringify(record))

  const reopened = restart()
  const migrated = await reopened.read(id)
  assert.deepEqual(migrated.profile, original.profile)
  assert.deepEqual(migrated.online, original.online)
  assert.deepEqual(migrated.ranked, original.ranked)
  assert.deepEqual(migrated.lastRanked, original.lastRanked)
  assert.ok(migrated.career)
  assert.deepEqual(migrated.career.mastery, {})
  assert.equal(migrated.career.daily.firstWin, false)
  assert.equal(migrated.lastMastery, undefined)
  assert.deepEqual(await reopened.claim(id, claim), migrated)
  assert.deepEqual(await reopened.settle(id, win), migrated)
  const settled = await reopened.settle(id, outcome())
  assert.equal(settled.profile?.coins, original.profile!.coins + 100 + FIRST_WIN_COINS)
  assert.deepEqual(settled.career?.mastery, { frog: 80 })
  assert.deepEqual(await restart().read(id), settled)
  assert.deepEqual(await restart().settle(id, win), settled)
})

test('sandbox and unfinished rounds cannot produce a career or wallet settlement', () => {
  const player: PickConfig = { hero: 'frog', team: 0, lane: 'mid', spell: 'heal', name: 'Pond' }
  const profile = new Profile()
  const before = profile.encode()
  const completion = { id: randomUUID(), code: '0001', afk: new Set<number>(), ratings: new Map() }
  for (const variant of ['practice', undefined] as const) {
    const session = new LocalSession({ mode: 'duel', players: [player] }, variant)
    if (variant) {
      assert(session.practice)
      // Even a fabricated terminal flag must not turn the dummy into a real opponent.
      session.game.world.winner = 0
    }
    const frame = session.game.view(0)
    assert.equal(profile.finish(frame, session.id, false), undefined)
    assert.equal(outcomes(frame, new Map([[session.id, id]]), completion).size, 0)
    assert.equal(profile.encode(), before)
  }
})

test('host uses hero damage, kills plus assists and destroyed enemy turrets only', async (t) => {
  const { store, restart } = fixture(t)
  const session = new LocalSession({
    mode: 'classic', players: [{ hero: 'frog', team: 1, lane: 'mid', spell: 'heal', name: 'Rain' }],
  })
  const frame = session.game.world
  const me = frame.roster.find((u) => u.id === session.id)!
  Object.assign(me.score, { kills: 4, assists: 7, damage: 8_350.9, towers: 9_000 })
  const enemy = frame.units.filter((u) => u.team === 0 && u.kind === 'tower')
  enemy[0].hp = enemy[1].hp = 0
  frame.units.find((u) => u.team === 1 && u.kind === 'tower')!.hp = 0
  frame.units.find((u) => u.team === 0 && u.kind === 'crystal')!.hp = 0
  frame.winner = 1
  const completion = { id: randomUUID(), code: '0001', afk: new Set<number>(), ratings: new Map() }
  const result = outcomes(frame, new Map([[session.id, id]]), completion).get(id)!
  assert.equal(result.damage, 8350)
  assert.equal(result.takedowns, 11)
  assert.equal(result.towers, 2)
  assert.equal(result.won, true)
  await store.settle(id, result)
  await store.settle(id, { ...result, id: randomUUID() })
  assert.equal(store.masteryFor(id, 'frog'), 2)
  assert.equal(store.masteryFor(id, 'cat'), 1)
  const reopened = restart()
  await reopened.ready()
  assert.equal(reopened.masteryFor(id, 'frog'), 2)
})
