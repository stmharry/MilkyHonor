import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { Miniflare } from 'miniflare'
import { dailyMissions, utcDay } from '../../src/career.ts'
import { Profile } from '../../src/meta/profile.ts'
import { D1Accounts } from '../accounts.ts'

const epoch = 1_800_000_000_000
const now = () => epoch
const id = 'a'.repeat(24)
const other = 'b'.repeat(24)
const outcome = {
  id: 'match-0123456789abcdef', hero: 'frog', name: 'Guest', ranked: true, afk: false,
  won: true, medal: 'MVP', underdog: false, opponentMmr: 1000, mode: 'classic',
  takedowns: 18, damage: 80000, towers: 3,
}
const claim = { id: outcome.id, hero: 'frog', won: true, at: epoch, mode: 'classic', seconds: 300 }
let runtime, db, accounts

before(async () => {
  runtime = new Miniflare({
    host: '127.0.0.1', cf: false, telemetry: { enabled: false }, enableDevRegistry: false,
    workers: [{
      config: {
        name: 'accounts', compatibilityDate: '2026-12-01',
        manifest: { mainModule: 'test.mjs', modules: { 'test.mjs': { type: 'esm', contents: 'export default {}' } } },
        env: { DB: { type: 'd1', id: 'accounts-test' } },
      },
    }],
  })
  db = await runtime.getD1Database('DB')
  // D1 exec treats newlines as statement separators. Keep the migration's
  // multiline definitions and the trigger body together.
  const sql = readFileSync(new URL('../migrations/0001_edge.sql', import.meta.url), 'utf8')
  await db.exec(sql.replace(/^--.*$/gm, '').replace(/\n/g, ' '))
  accounts = new D1Accounts(db, now)
})
after(async () => runtime?.dispose())

// Force the competing transaction between the first read and the guarded
// batch, without depending on how the local runtime schedules two requests.
function interleave(job) {
  let first = true
  return new D1Accounts({
    prepare: sql => db.prepare(sql),
    async batch(statements) {
      if (first) {
        first = false
        await job(statements)
      }
      return db.batch(statements)
    },
  }, now)
}

test('a normalized handle has one owner, including stale claims and renames', async () => {
  const competing = interleave(async () => {
    assert.deepEqual(await accounts.claimHandle(id, ' Green '), { handle: 'Green' })
  })
  assert.deepEqual(await competing.claimHandle(other, 'ＧＲＥＥＮ'), { error: 'taken' })
  assert.deepEqual(await accounts.read(other), { revision: 0, updatedAt: 0, profile: null })
  assert.equal((await accounts.checkHandle(other, 'green')).reason, 'taken')
  assert.deepEqual(await accounts.claimHandle(id, 'GREEN'), { handle: 'GREEN' })
  assert.deepEqual(await accounts.claimHandle(id, 'Blue'), { handle: 'Blue' })
  assert.deepEqual(await accounts.claimHandle(other, 'Green'), { handle: 'Green' })
  assert.equal((await accounts.read(id)).handle, 'Blue')
  assert.equal((await accounts.read(other)).handle, 'Green')
})

test('a stale explicit purchase conflicts, while a host update recomputes on the winning wallet', async () => {
  const player = 'c'.repeat(24)
  const first = await accounts.write(player, new Profile().save, 0)
  const stale = interleave(() => accounts.unlock(player, 'frog', { skin: 'mint' }, first.revision))
  const result = await stale.unlock(player, 'frog', { skin: 'peach' }, first.revision)
  const winner = await accounts.read(player)
  assert.deepEqual(result, { ...winner, conflict: true })
  assert.deepEqual(winner.profile.owned, ['classic', 'mint'])
  const host = interleave(() => accounts.penalize(player, epoch + 5000))
  const settled = await host.settle(player, outcome)
  assert.equal(settled.ranked.cooldownUntil, epoch + 5000)
  assert.equal(settled.profile.coins, winner.profile.coins + 180)
  assert.equal(settled.revision, winner.revision + 2)
  assert.deepEqual(await accounts.write(player, first.profile, first.revision), { ...settled, conflict: true })
})

test('a repair race never turns an explicit revision refusal into a valid edit', async () => {
  const player = '2'.repeat(24)
  const before = await accounts.write(player, new Profile().save, 0)
  await db.prepare("UPDATE accounts SET data = json_set(data, '$.ranked.peakStars', 5) WHERE id = ?")
    .bind(player).run()
  const competing = interleave(() => accounts.read(player))
  const refused = await competing.write(player, { ...before.profile, stars: 20 }, before.revision + 1)
  const repaired = await accounts.read(player)
  assert.deepEqual(refused, { ...repaired, conflict: true })
  assert.equal(repaired.revision, before.revision + 1)
  assert.equal(repaired.profile.stars, before.profile.stars)
  assert.ok(repaired.profile.owned.includes('silverMist'))
})

test('concurrent claims, daily rewards and settlement return only committed receipts', async () => {
  const player = 'd'.repeat(24)
  const replay = interleave(() => accounts.claim(player, claim))
  const claimed = await replay.claim(player, claim)
  assert.equal(claimed.rewardCoins, undefined)
  assert.equal(claimed.profile.coins, 580)
  const competing = interleave(() => accounts.settle(player, outcome))
  const win = await competing.settle(player, outcome)
  assert.equal(win.ranked.wins, 1)
  assert.equal(win.profile.coins, 660)
  assert.deepEqual(win.online, { matches: 1, wins: 1 })
  assert.equal(win.career.mastery.frog, 80)
  assert.equal('claims' in win || 'results' in win || 'player' in win, false)
  const day = utcDay(epoch)
  const mission = dailyMissions(day).find(m => win.career.daily.progress[m.id] >= m.target)
  assert.ok(mission)
  const daily = interleave(() => accounts.claimDaily(player, day, mission.id))
  const collected = await daily.claimDaily(player, day, mission.id)
  assert.equal(collected.rewardCoins, undefined)
  assert.equal(collected.profile.coins, win.profile.coins + mission.coins)
})

test('persistent digests block host and solo replay after the bounded ledger rolls over', async () => {
  const player = 'e'.repeat(24)
  const win = await accounts.settle(player, outcome)
  const key = createHash('sha256').update(outcome.id).digest('base64url').slice(0, 20)
  assert.equal(await db.prepare('SELECT match_id FROM settlements WHERE account_id = ?').bind(player).first('match_id'), key)
  await db.prepare("UPDATE accounts SET data = json_set(data, '$.results', json('[]')) WHERE id = ?")
    .bind(player).run()
  const restart = new D1Accounts(db, now)
  assert.deepEqual(await restart.settle(player, outcome), win)
  assert.deepEqual(await restart.claim(player, claim), win)
  assert.deepEqual(await restart.read(player), win)
})

test('a delayed cleanup or settlement cannot clear a different ranked room', async () => {
  const player = 'f'.repeat(24)
  await accounts.setActive(player, '0123')
  const old = interleave(() => accounts.setActive(player, '4321'))
  const current = await old.clearActive(player, '0123')
  assert.equal(current.ranked.activeMatchCode, '4321')
  assert.deepEqual(await accounts.clearActive(player, '0123'), current)
  await assert.rejects(accounts.clearActive(player, undefined))
  const win = await accounts.settle(player, outcome, '0123')
  assert.equal(win.ranked.activeMatchCode, '4321')
  const unattributed = await accounts.settle(player, { ...outcome, id: 'unattributed-match' })
  assert.equal(unattributed.ranked.activeMatchCode, '4321')
  const ended = await accounts.settle(player, { ...outcome, id: 'current-room-match' }, '4321')
  assert.equal(ended.ranked.activeMatchCode, undefined)
  await accounts.setActive(player, '9999')
  assert.equal((await accounts.clearActive(player, '9999')).ranked.activeMatchCode, undefined)
  await accounts.claimHandle(player, 'Pond')
  const board = await accounts.leaderboard(player)
  assert.equal(board.me.name, 'Pond')
  assert.equal(board.me.position, 1)
  assert.ok(!JSON.stringify(board).includes(player))
})

test('late SQL failure rolls back account and indexes, and damaged records fail closed', async () => {
  const player = '1'.repeat(24)
  const failing = () => interleave(statements => statements.push(
    db.prepare('INSERT INTO accounts(id, data, revision) VALUES (?, ?, ?)').bind(player, '{}', 1),
  ))
  await assert.rejects(failing().claimHandle(player, 'Mint'), /UNIQUE/)
  assert.equal((await accounts.checkHandle(id, 'Mint')).available, true)
  await assert.rejects(failing().settle(player, outcome), /UNIQUE/)
  assert.equal((await accounts.read(player)).revision, 0)
  assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM settlements WHERE account_id = ?').bind(player).first('n'), 0)
  assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM mutation_guard').first('n'), 0)
  await accounts.claimHandle(player, 'Mint')
  await db.prepare("UPDATE handles SET name = 'Drift' WHERE account_id = ?").bind(player).run()
  await assert.rejects(accounts.read(player), /handle mismatch/)
  await db.prepare("UPDATE handles SET name = 'Mint' WHERE account_id = ?").bind(player).run()
  await db.prepare('UPDATE accounts SET revision = revision + 1 WHERE id = ?').bind(player).run()
  await assert.rejects(accounts.penalize(player, epoch), /revision mismatch/)
  await db.prepare("UPDATE accounts SET data = json_object('private', 'invalid record') WHERE id = ?")
    .bind(player).run()
  await assert.rejects(accounts.write(player, new Profile().save, 0), { message: 'Invalid account snapshot' })
  await assert.rejects(accounts.read('bad-id'), /Invalid account ID/)
})
