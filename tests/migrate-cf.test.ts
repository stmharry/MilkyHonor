import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash, createHmac } from 'node:crypto'
import {
  chmodSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test, { type TestContext } from 'node:test'
import { freshAccount } from '../server/account-rules.ts'
import { packTake } from '../server/live-take.ts'
import { utcDay } from '../src/career.ts'

const moduleAt = (name: string) => import(new URL('../scripts/migration/' + name + '.mjs', import.meta.url).href)
const { exportBackup, readBackup, readerProgram } = await moduleAt('backup')
const { migrate } = await moduleAt('import')
const { project } = await moduleAt('records')
const { assets } = await moduleAt('staging')
const [a, b, c] = ['a', 'b', 'c'].map(s => s.repeat(24))
const secret = 'local-only-session-fixture'
const sessionKey = '9'.repeat(64)
const user = { id: a, name: 'Private Fixture', picture: '' }
const pathA = 'accounts/' + a + '.json'
const mailA = 'accounts/gifts/' + a + '.json'
const history = '.local/share/milky-honor/matches.json'
const matchId = '3'.repeat(32)
const settlement = 's'.repeat(20)
const archived = 'matches/' + matchId + '.json'

function fixture(t: TestContext) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'cf-migration-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const source = join(root, 'data')
  const at = Date.now()
  function write(name: string, value: unknown) {
    const path = join(source, name)
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    writeFileSync(path, Buffer.isBuffer(value) ? value : JSON.stringify(value), { mode: 0o600 })
  }
  function sessions(rows: unknown[]) {
    const body = Buffer.from(JSON.stringify(rows))
    const mac = createHmac('sha256', secret).update('session-v1:store:').update(body).digest()
    write('accounts/sessions/sessions.bin', Buffer.concat([mac, body]))
  }
  const account = (name: string) => {
    const value = freshAccount()
    value.handle = name
    value.revision = 1
    value.profile.coins = 500
    value.ranked.stars = value.ranked.peakStars = 2
    return value
  }
  const first = account('Mint')
  first.results.push(settlement)
  write(pathA, first)
  write('accounts/' + b + '.json', account('Bean'))
  write('accounts/' + c + '.json', account('Pear'))
  const friend = (id: string) => 'accounts/friends/' + id + '.json'
  write(friend(a), [b, c])
  write(friend(b), [a])
  const gift = { id: '11111111-1111-4111-8111-111111111111', name: 'Bean', at, kind: 'coins', opened: false }
  const mail = { day: utcDay(at), claims: 2, paid: 1, targets: [b], sent: [gift], received: [] }
  write(mailA, mail)
  write('accounts/gifts/' + b + '.json', { ...mail, day: mail.day - 1, targets: [a], sent: [], received: [{ ...gift, name: 'Mint' }] })
  sessions([{ key: sessionKey, user, expires: at + 60_000 }, { key: '0'.repeat(64), user, expires: at - 1 }])
  const player = {
    name: 'Private Player', hero: 'frog', human: true, medal: '', kills: 0, deaths: 0, assists: 0,
    taken: 0, damage: 0, healed: 0, earned: 100, towers: 0, items: Array(6).fill(null),
  }
  const match = {
    id: matchId, endedAt: at, seconds: 10, mode: 'duel', winner: 1, kills: { blue: 0, red: 0 },
    players: [{ ...player, team: 0, accountId: a }, { ...player, team: 1 }],
    gold: [{ time: 1, blue: 100, red: 100, lead: 0 }], milestones: [], moments: [],
  }
  write(history, { version: 1, matches: [match] })
  const mp3 = Buffer.alloc(288)
  for (const start of [0, 144]) mp3.set([0xff, 0xf3, 0x64], start)
  write('tts/' + '5'.repeat(64) + '.mp3', mp3)
  const key = 'opus:v1:fixture'
  const packet = Buffer.alloc(90)
  packet[0] = 0xf8
  write('tts/' + createHash('sha256').update(key).digest('hex') + '.opus', packTake(key, 0, [packet]))
  write('.env', 'ignored fixture')
  let n = 0
  async function save() {
    const backup = join(root, 'backup-' + n++)
    const receipt = await exportBackup({ source, backup, tts: true })
    const snapshot = readBackup(backup)
    assert.equal(statSync(backup).mode & 0o777, 0o600)
    assert.equal(snapshot.summary.sha256, receipt.sha256)
    assert(!snapshot.files.has('.env'))
    return { backup, snapshot, data: project(snapshot, secret) }
  }
  const cli = (...args: string[]) => spawnSync(process.execPath,
    ['--import', 'tsx', 'scripts/migrate-fly-to-cf.mjs', ...args], {
      cwd: join(import.meta.dirname, '..'), encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: root, TMPDIR: root, AUTH_SESSION_SECRET: secret },
    })
  return { root, source, write, first, friend, mail, match, sessions, save, cli }
}

function storage(t: TestContext) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(readFileSync(new URL('../workers/migrations/0001_edge.sql', import.meta.url), 'utf8'))
  const objects = new Map<string, Buffer>()
  const local = {
    beforeWrite: () => {},
    connect: () => ({
      db: {
        batch(queries: { sql: string; params: string[] }[]) {
          if (queries.some(q => q.sql.startsWith('INSERT'))) local.beforeWrite()
          db.exec('BEGIN')
          try {
            const result = queries.map(q => db.prepare(q.sql).all(...q.params))
            db.exec('COMMIT')
            return result
          } catch (error) {
            db.exec('ROLLBACK')
            throw error
          }
        },
      },
      bucket: {
        get: (key: string) => objects.get(key),
        create(key: string, bytes: Buffer) {
          assert.equal(objects.has(key), false)
          objects.set(key, Buffer.from(bytes))
          return true
        },
      },
    }),
  }
  const get = (query: string, ...values: string[]) => db.prepare(query).get(...values)!
  return { db, objects, local, get }
}

test('self-contained export reader streams only allowed files and the CLI redacts invalid input', async t => {
  const f = fixture(t)
  const backup = join(f.root, 'stream')
  const reader = spawnSync(process.execPath, ['--input-type=module', '-e', readerProgram(false), f.source], {
    env: { HOME: f.root, TMPDIR: f.root },
  })
  assert.equal(reader.status, 0)
  writeFileSync(backup, reader.stdout, { mode: 0o600 })
  const { files } = readBackup(backup)
  assert.equal(files.size, 9)
  assert(!files.has('.env'))
  assert(![...files.keys()].some(name => name.startsWith('tts/')))
  assert.equal(JSON.parse(files.get(pathA)).handle, 'Mint')
  f.write(pathA, Buffer.from('{"private":"Private Fixture" invalid'))
  const malformed = join(f.root, 'invalid')
  assert.equal(f.cli('export', '--source', f.source, '--backup', malformed).status, 0)
  const result = f.cli('import', '--backup', malformed, '--dry-run')
  assert.equal(result.status, 1)
  assert.equal(result.stdout, '')
  for (const text of [f.root, user.name, a, secret]) assert(!result.stderr.includes(text))
})

test('private export, authenticated local dry run, UTC roll and exact D1/R2 replay', async t => {
  const f = fixture(t)
  const { backup, snapshot, data } = await f.save()
  assert.throws(() => project(snapshot, 'wrong'), /authentication/)
  assert.throws(() => project(snapshot), /AUTH_SESSION_SECRET/)
  const dry = f.cli('import', '--backup', backup)
  assert.equal(dry.status, 0, dry.stderr)
  const report = JSON.parse(dry.stdout)
  assert.equal(report.dryRun, true)
  assert.equal(report.recordsSha256, data.report.recordsSha256)
  assert.deepEqual([report.accounts, report.handles, report.coins, report.stars, report.mmr], [3, 3, 1500, 6, 3000])
  assert.deepEqual([report.sessions, report.expiredSessions, report.friends, report.friend_requests], [1, 1, 1, 1])
  assert.deepEqual([report.giftPaid, report.giftClaims, report.giftTargets, report.unopenedCoins], [1, 2, 1, 1])
  assert.deepEqual([report.settlements, report.matches, report.clips], [1, 1, 2])
  for (const text of [secret, a, sessionKey, user.name, 'Mint', 'Private Player']) assert(!dry.stdout.includes(text))
  const { get, local, objects } = storage(t)
  const first = await migrate(data, undefined, local)
  assert.equal(first.verified, true)
  assert.equal(first.uploaded, 3)
  assert.equal(get('SELECT data FROM sessions').data, JSON.stringify(user))
  assert.equal(get('SELECT name FROM handles WHERE key=?', 'mint').name, 'Mint')
  assert.equal(get('SELECT match_id FROM settlements').match_id, settlement)
  assert.equal(get('SELECT data FROM matches').data, JSON.stringify(f.match))
  assert.deepEqual(JSON.parse(objects.get(archived)!.toString()), f.match)
  const replay = await migrate(data, undefined, local)
  assert(replay.replay && !replay.uploaded)
  assert.equal(get('SELECT count(*) AS n FROM mutation_guard').n, 0)
})

test('delta handles revocation, rename, reciprocal changes and gift revisions without replacing unrelated rows', async t => {
  const f = fixture(t)
  const { data: initial } = await f.save()
  const { db, local, get } = storage(t)
  db.exec("INSERT INTO sessions VALUES ('staging', 0, '{}'); INSERT INTO friend_requests VALUES ('stage','other')")
  await migrate(initial, undefined, local)
  f.sessions([])
  f.write(f.friend(a), [c])
  f.write(f.friend(c), [a])
  f.write(mailA, { ...f.mail, claims: 3 })
  f.write(pathA, { ...f.first, revision: 2, handle: 'Tea', results: [] })
  f.write(history, { version: 1, matches: [] })
  const { data: next } = await f.save()
  await assert.rejects(migrate(next, undefined, local), /previous/)
  const report = await migrate(next, initial, local)
  assert.equal(report.delta.sessions.removed, 1)
  assert.equal(report.delta.friends.removed, 1)
  assert.equal(report.delta.friends.added, 1)
  assert.equal(get('SELECT key FROM sessions').key, 'staging')
  assert.equal(get('SELECT count(*) AS n FROM friend_requests').n, 2)
  assert.equal(get('SELECT recipient FROM friend_requests WHERE sender=?', b).recipient, a)
  assert.equal(get('SELECT b FROM friends WHERE a=?', a).b, c)
  assert.equal(get('SELECT key FROM handles WHERE account_id=?', a).key, 'tea')
  assert.equal(get('SELECT revision FROM gifts WHERE account_id=?', a).revision, 2)
  assert.equal(get('SELECT revision FROM gifts WHERE account_id=?', b).revision, 1)
  assert.equal(get('SELECT match_id FROM settlements').match_id, settlement)
  assert.equal(get('SELECT id FROM matches').id, matchId)
  assert.equal(get("SELECT value FROM runtime_state WHERE key='ACTIVE_ROOM_SLOT'").value, 'a')
  assert((await migrate(next, initial, local)).replay)
  await assert.rejects(migrate(initial, undefined, local), /previous/)
})

test('D1 guard rejects an intervening write, leaves the baseline and all other tables intact', async t => {
  const f = fixture(t)
  const { data: initial } = await f.save()
  const { db, local, get } = storage(t)
  await migrate(initial, undefined, local)
  f.write(pathA, { ...f.first, revision: 2, handle: 'New' })
  f.sessions([])
  const { data: next } = await f.save()
  const marker = () => get("SELECT value FROM runtime_state WHERE key='FLY_IMPORT_V1'").value
  const saved = marker()
  local.beforeWrite = () => { db.prepare('UPDATE gifts SET revision = revision + 1 WHERE account_id=?').run(a) }
  await assert.rejects(migrate(next, initial, local), /CHECK/)
  assert.equal(get('SELECT key FROM sessions').key, sessionKey)
  assert.equal(get('SELECT revision FROM accounts WHERE id=?', a).revision, 1)
  assert.equal(marker(), saved)
  await assert.rejects(migrate(next, initial, local), /mail revision/)
})

test('replay tolerates expired sessions swept by staging and refuses to resurrect a live revocation', async t => {
  const f = fixture(t)
  const { data } = await f.save()
  const { db, local, get } = storage(t)
  await migrate(data, undefined, local)
  db.exec('DELETE FROM sessions')
  await assert.rejects(migrate(data, undefined, local), /Staging row/)
  const replay = await migrate(data, undefined, { ...local, now: Date.now() + 86_400_000 })
  assert(replay.replay && !replay.sessions)
  assert.equal(get('SELECT count(*) AS n FROM sessions').n, 0)
})

test('validates archived reports, clip framing, session identities, consent and ledger revisions', async t => {
  const f = fixture(t)
  const { data } = await f.save()
  f.write(pathA, { ...f.first, handle: 'Changed' })
  await assert.rejects(migrate((await f.save()).data, data), /revision/)
  f.write(pathA, f.first)
  f.write(history, { version: 1, matches: [f.match, f.match] })
  await assert.rejects(f.save(), /duplicate match/)
  f.write(history, { version: 1, matches: [] })
  f.write(f.friend(a), [a])
  await assert.rejects(f.save(), /friend/)
  f.write(f.friend(a), [b])
  f.sessions([{ key: sessionKey, expires: Date.now() + 1000, user: { ...user, name: 'bad@name' } }])
  await assert.rejects(f.save(), /session record/)
  f.sessions([])
  f.write('tts/' + '5'.repeat(64) + '.mp3', Buffer.from('invalid'))
  await assert.rejects(f.save(), /TTS/)
})

test('lease acquisition after R2 upload aborts publication and the same backup retries safely', async t => {
  const f = fixture(t)
  const { data } = await f.save()
  const { db, local, objects, get } = storage(t)
  local.beforeWrite = () => {
    assert(objects.has(archived))
    db.exec("INSERT INTO room_leases VALUES ('1234','g','b',9000000000000)")
  }
  await assert.rejects(migrate(data, undefined, local), /CHECK/)
  assert.equal(get('SELECT count(*) AS n FROM matches').n, 0)
  assert.equal(get('SELECT count(*) AS n FROM accounts').n, 0)
  db.exec('DELETE FROM room_leases')
  local.beforeWrite = () => {}
  const report = await migrate(data, undefined, local)
  assert.equal(report.uploaded, 0)
  assert.equal(get('SELECT id FROM matches').id, matchId)
})

test('refuses occupied staging, active ranked source, conflicting object and unowned D1 identity', async t => {
  const f = fixture(t)
  const { data } = await f.save()
  const { db, objects, local, get } = storage(t)
  db.exec("INSERT INTO room_leases VALUES ('1234','g','a',9000000000000)")
  await assert.rejects(migrate(data, undefined, local), /leases/)
  db.exec('DELETE FROM room_leases')
  objects.set(archived, Buffer.from('unrelated'))
  await assert.rejects(migrate(data, undefined, local), /R2/)
  assert.equal(get('SELECT count(*) AS n FROM accounts').n, 0)
  db.prepare("INSERT INTO accounts VALUES (?, '{}', 99)").run(a)
  await assert.rejects(migrate(data, undefined, local), /Unexpected staging/)
  f.first.ranked.activeMatchCode = '1234'
  f.write(pathA, f.first)
  await assert.rejects(migrate((await f.save()).data, undefined, local), /drain/)
})

test('rejects damaged files, duplicate handles, partial social writes, links and missing approval', async t => {
  const f = fixture(t)
  const { backup } = await f.save()
  const bytes = readFileSync(backup)
  bytes[Math.floor(bytes.length / 2)] ^= 1
  writeFileSync(backup, bytes)
  assert.throws(() => readBackup(backup))
  chmodSync(backup, 0o644)
  assert.throws(() => readBackup(backup), /Unsafe/)
  assert.notEqual(f.cli('import', '--backup', backup, '--apply').status, 0)
  await assert.rejects(exportBackup({ backup: join(f.root, 'unused'), flyApp: 'honor-of-naiwa' }), /authorized/)
  f.write(pathA, { ...f.first, handle: 'beAn' })
  await assert.rejects(f.save(), /normalized/)
  f.write(pathA, f.first)
  f.write(mailA, { ...f.mail, claims: 6 })
  await assert.rejects(f.save())
  f.write(mailA, f.mail)
  f.write('accounts/.social-pending.json', [])
  await assert.rejects(f.save(), /Unsafe/)
  rmSync(join(f.source, 'accounts/.social-pending.json'))
  const path = join(f.source, pathA)
  linkSync(path, join(f.root, 'linked'))
  await assert.rejects(f.save(), /Unsafe/)
  rmSync(path)
  symlinkSync(join(f.root, 'linked'), path)
  await assert.rejects(f.save(), /Unsafe/)
})

test('R2 adapter uses create-only writes, restricted keys, signed headers and no URL credentials', async () => {
  const fake = { R2_ACCESS_KEY_ID: 'fixture-access', R2_SECRET_ACCESS_KEY: 'fixture-secret' }
  const store = assets('0'.repeat(32), fake, (url: string, init: RequestInit) => {
    assert.equal(url, 'https://' + '0'.repeat(32) + '.r2.cloudflarestorage.com/milky-assets/' + archived)
    const headers = new Headers(init.headers)
    assert.equal(headers.get('if-none-match'), '*')
    assert.match(headers.get('authorization')!, /^AWS4-HMAC-SHA256 /)
    assert.equal(init.redirect, 'error')
    return new Response(null, { status: 412 })
  })
  assert.equal(await store.create(archived, Buffer.from('{}')), false)
  await assert.rejects(store.get('matches/../invalid'))
})
