import { FIRST_WIN_COINS, freshCareer } from '../src/career.ts'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { Accounts, validClaim } from '../server/accounts.ts'
import { initialRanked } from '../server/season.ts'
import { defaults, MAX_BYTES, Profile, type Save } from '../src/meta/profile.ts'
import type { Claim, Outcome } from '../src/progression.ts'

const id = 'b'.repeat(24)
const other = 'c'.repeat(24)
const epoch = 1_800_000_000_000
const claim = (): Claim => ({
  id: randomUUID(),
  at: epoch,
  seconds: 300,
  mode: 'duel',
  hero: 'frog',
  won: true,
})
const outcome = (): Outcome => ({
  id: randomUUID(),
  name: 'Green',
  hero: 'frog',
  ranked: true,
  won: true,
  medal: 'MVP',
  afk: false,
  underdog: false,
  opponentMmr: 1000,
})
const save = (): Save => ({
  ...new Profile().save,
  coins: 999_999,
  stars: 80,
  protection: 98,
  owned: ['classic', 'mint', 'crown'],
  heroes: { frog: { ...defaults('frog'), skin: 'mint', head: 'crown', preset: 1 } },
})

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'authority-'))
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

test('only the first explicit legacy seed can import validated outfits, never a balance or online rank', async (t) => {
  const { store } = fixture(t)
  const seeded = await store.write(id, save(), 0)
  assert.equal(seeded.welcomeGranted, true)
  assert.deepEqual(seeded.ranked, initialRanked())
  assert.deepEqual(seeded.profile, {
    ...save(),
    coins: 480,
    owned: ['classic'],
    heroes: { frog: { ...defaults('frog'), preset: 1 } },
  })
  const retried = await store.write(id, save(), 1, true)
  assert.deepEqual(retried.profile, seeded.profile)
  const legacy = await store.write(other, save(), 0, true)
  assert.deepEqual(legacy.profile, { ...save(), coins: 480 })
  await assert.rejects(store.write(id, Object.assign(save(), { ranked: { stars: 99 } }), 2))
  assert.deepEqual(await store.read(id), retried)
})

test('a v2.7 cloud account retains its balance and inventory across migration and spending', async (t) => {
  const { file, store, restart } = fixture(t)
  const old = { profile: { ...save(), coins: 140 }, revision: 7, updatedAt: epoch - 5000 }
  writeFileSync(file, JSON.stringify(old), { mode: 0o600 })
  assert.deepEqual(await store.read(id), {
    ...old, career: freshCareer(epoch), ranked: initialRanked(), online: { matches: 0, wins: 0 }, welcomeGranted: true,
  })
  const paid = await store.unlock(id, 'frog', { skin: 'mint', face: 'shades' }, 7)
  assert.equal(paid.profile?.coins, 0)
  assert.deepEqual(paid.profile?.owned, [...old.profile.owned, 'shades'])
  assert.deepEqual(paid.profile?.heroes.frog, {
    ...defaults('frog'),
    skin: 'mint',
    face: 'shades',
    preset: 1,
  })
  const next = await restart().write(id, save(), paid.revision, true)
  assert.equal(next.profile?.coins, 0)
  assert.deepEqual(next.profile?.owned, paid.profile?.owned)
})

test('outfit purchases check all slots and funds atomically, detach inputs and serialize against other devices', async (t) => {
  const { store, restart } = fixture(t)
  const seed = await store.write(id, save(), 0)
  await assert.rejects(store.unlock(id, 'frog', { head: 'shades' } as never, 1))
  await assert.rejects(store.unlock(id, 'frog', { skin: 'mint', cost: 0 } as never, 1))
  await assert.rejects(store.unlock(id, 'bad' as never, {}, 1))
  const denied = await store.unlock(id, 'frog', { skin: 'gold', head: 'crown' }, 1)
  assert.deepEqual(denied, { ...seed, insufficient: true })
  const outfit = { skin: 'mint', head: 'crown' } as const
  const first = store.unlock(id, 'frog', outfit, 1)
  Object.assign(outfit, { skin: 'gold' })
  const concurrent = restart().unlock(id, 'frog', { skin: 'peach' }, 1)
  const paid = await first
  assert.equal(paid.profile?.coins, 0)
  assert.deepEqual(paid.profile?.owned, ['classic', 'mint', 'crown'])
  assert.deepEqual(await concurrent, { ...paid, conflict: true })
  assert.deepEqual(await store.unlock(id, 'frog', { skin: 'mint', head: 'crown' }, 2), paid)
  assert.deepEqual(await store.read(id), paid)
})

test('claims validate a strict completion shape before issuing a reward', async (t) => {
  const { store } = fixture(t)
  const week = 7 * 24 * 3600_000
  const request = claim()
  assert.ok(validClaim({ ...request, at: epoch - week, seconds: 15, id: 'x'.repeat(16) }, epoch))
  assert.ok(validClaim({ ...request, at: epoch + 300_000, seconds: 5400, id: '_-'.repeat(32) }, epoch))
  for (const patch of [
    { id: 'short' },
    { id: 'a'.repeat(65) },
    { id: 'bad path'.repeat(4) },
    { at: epoch - week - 1 },
    { at: epoch + 300_001 },
    { at: epoch - 0.5 },
    { seconds: 14 },
    { seconds: 5401 },
    { seconds: 30.5 },
    { mode: 'ranked' },
    { hero: 'unknown' },
    { won: 1 },
    { coins: 100 },
    { ranked: true },
  ]) {
    const invalid = { ...request, ...patch }
    assert.equal(validClaim(invalid, epoch), false)
    await assert.rejects(store.claim(id, invalid as Claim))
  }
  assert.deepEqual(await store.read(id), { profile: null, revision: 0, updatedAt: 0 })
})

test('claim IDs and rate limits survive restarts and use server receipt time per account', async (t) => {
  const { store, restart, advance } = fixture(t)
  const first = claim()
  const results = await Promise.all([store.claim(id, first), restart().claim(id, first)])
  const one = await store.read(id)
  assert.ok(!Object.hasOwn(one, 'rewardCoins'))
  assert.deepEqual(results.filter((r) => r.rewardCoins), [{ ...one, rewardCoins: 100 }])
  assert.deepEqual(results.filter((r) => !r.rewardCoins), [one])
  assert.equal(one.profile?.coins, 580)
  const loss = await store.claim(other, { ...first, won: false })
  assert.equal(loss.rewardCoins, 50)
  assert.equal(loss.profile?.coins, 530)
  advance(44_999)
  assert.deepEqual(await restart().claim(id, claim()), { ...one, limited: true })
  advance(1)
  for (let i = 1; i < 12; i++) {
    const result = await store.claim(id, { ...claim(), won: false })
    assert.equal(result.profile?.coins, 580 + 50 * i)
    advance(45_000)
  }
  const latest = await store.read(id)
  assert.deepEqual(await restart().claim(id, first), latest)
  const next = claim()
  assert.deepEqual(await restart().claim(id, next), { ...latest, limited: true })
  advance(3_600_000 - 12 * 45_000)
  assert.equal((await restart().claim(id, next)).profile?.coins, 1230)
  assert.deepEqual(Object.keys(latest).sort(), [
    'career',
    'online',
    'profile',
    'ranked',
    'revision',
    'updatedAt',
    'welcomeGranted',
  ])
})

test('host results alone update online stats, reconnect state and ladder, with one grant per match', async (t) => {
  const { store, restart } = fixture(t)
  const active = await store.setActive(id, '0123')
  assert.equal(active.ranked?.activeMatchCode, '0123')
  const penalty = await store.penalize(id, epoch + 20_000)
  assert.deepEqual(await store.penalize(id, epoch), penalty)
  const unranked = await store.settle(id, { ...outcome(), ranked: false, won: false, medal: '' })
  assert.deepEqual(unranked.ranked, penalty.ranked)
  assert.equal(unranked.profile?.coins, 530)
  assert.deepEqual((await store.leaderboard()).top, [])
  const result = outcome()
  const win = await store.settle(id, result)
  const [mine, guest, otherAccount] = await Promise.all([
    store.leaderboard(id),
    store.leaderboard(),
    store.leaderboard(other),
  ])
  assert.equal(mine.me?.position, 1)
  assert.deepEqual(guest.top, mine.top)
  assert.equal(guest.me, undefined)
  assert.equal(otherAccount.me, undefined)
  assert.deepEqual(await restart().settle(id, result), win)
  assert.deepEqual(await restart().claim(id, { ...claim(), id: result.id }), win)
  assert.equal(win.profile?.coins, 630 + FIRST_WIN_COINS)
  assert.equal(win.ranked?.stars, 1)
  assert.equal(win.ranked?.protection, 70)
  assert.equal(win.ranked?.activeMatchCode, undefined)
  assert.equal(win.ranked?.cooldownUntil, epoch + 20_000)
  assert.equal(win.lastRanked?.id, result.id)
  assert.deepEqual(Object.keys(win).sort(), [
    'career',
    'lastMastery',
    'lastRanked',
    'online',
    'profile',
    'ranked',
    'revision',
    'updatedAt',
    'welcomeGranted',
  ])
  const edited = await store.write(id, save(), win.revision)
  assert.deepEqual(edited.ranked, win.ranked)
  assert.deepEqual(edited.lastRanked, win.lastRanked)
  assert.equal(edited.profile?.stars, 80)
  assert.equal(edited.profile?.coins, 630 + FIRST_WIN_COINS)
  const board = await restart().leaderboard(id)
  assert.equal(board.me?.name, 'Green')
  assert.equal(board.me?.avatar, 'frog')
  assert.deepEqual(board.top, [board.me])
  assert.ok(!JSON.stringify(board).includes(id))
  const loss = await store.settle(id, { ...outcome(), won: false, afk: true, medal: 'SVP' })
  assert.equal(loss.ranked?.stars, 0)
  assert.equal(loss.ranked?.protection, 70)
  assert.equal(loss.lastRanked?.afk, true)
  assert.deepEqual(await restart().settle(id, result), loss)
})

test('an earlier claim cannot suppress ranked settlement or earn a duplicate room reward', async (t) => {
  const { store } = fixture(t)
  const result = outcome()
  const reward = await store.claim(id, { ...claim(), id: result.id })
  const settled = await store.settle(id, result)
  assert.equal(settled.profile?.coins, reward.profile!.coins + FIRST_WIN_COINS)
  assert.equal(settled.ranked?.wins, 1)
  const direct = await store.settle(other, result)
  assert.equal(direct.profile?.coins, 580 + FIRST_WIN_COINS)
  assert.deepEqual(direct.ranked, settled.ranked)
})

test('full private ledgers roll over under the account file cap and retain the newest grants', async (t) => {
  const { file, store, restart } = fixture(t)
  await store.write(id, save(), 0, true)
  const record = JSON.parse(readFileSync(file, 'utf8'))
  record.claims = Array.from({ length: 2048 }, (_, i) => String(i).padStart(20, 'a'))
  record.results = Array.from({ length: 128 }, (_, i) => String(i).padStart(20, 'b'))
  writeFileSync(file, JSON.stringify(record))
  const request = claim()
  const result = outcome()
  await store.claim(id, request)
  const latest = await store.settle(id, result)
  assert.equal(latest.profile?.coins, 680 + FIRST_WIN_COINS)
  assert.deepEqual(await restart().claim(id, request), latest)
  assert.deepEqual(await restart().settle(id, result), latest)
  const bytes = readFileSync(file)
  assert.ok(bytes.length <= MAX_BYTES)
  const saved = JSON.parse(bytes.toString())
  assert.equal(saved.claims.length, record.claims.length)
  assert.equal(saved.results.length, record.results.length)
  assert.equal(saved.claims[0], record.claims[1])
  assert.equal(saved.results[0], record.results[1])
})
