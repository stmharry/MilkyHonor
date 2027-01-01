import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { LanHistory } from '../../server/history-http.ts'
import { saveMatch } from '../../server/history-match.ts'
import { MatchHistory } from '../../server/history.ts'
import { Game } from '../../src/sim/game.ts'
import { D1History } from '../history.ts'

const req = (path, method = 'GET') => new Request('https://example.org' + path, { method })
const matchId = (n) => n.toString(16).padStart(32, '0')

function fixture(t) {
  t.mock.method(Date, 'now', () => 1800000000000)
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec('CREATE TABLE handles(account_id TEXT PRIMARY KEY, name TEXT)')
  const objects = new Map()
  const history = new D1History({
    prepare(sql) {
      const stmt = db.prepare(sql)
      let args = []
      return {
        bind(...values) { args = values; return this },
        all: () => ({ results: stmt.all(...args) }),
        run: () => stmt.run(...args),
      }
    },
  }, {
    put(key, body, options) {
      assert.equal(options.onlyIf.etagDoesNotMatch, '*')
      if (objects.has(key)) return null
      objects.set(key, body)
      return {}
    },
    get: (key) => new Response(objects.get(key)),
  })
  const account = 'a'.repeat(24)
  const pick = { name: 'Old', hero: 'frog', team: 0, lane: 'mid', spell: 'flash' }
  const game = new Game({ mode: 'duel', players: [pick, { ...pick, team: 1, hero: 'bean' }] })
  game.world.winner = 0
  const timeline = { gold: [], events: [] }
  const match = saveMatch(game.world, timeline, new Set(game.players), Date.now(), new Map([[game.players[0], account]]))
  return { db, history, objects, account, timeline, match }
}

test('immutable archive retries, current handles, private fields and latest 200', async (t) => {
  const { db, history, objects, account, timeline, match } = fixture(t)
  await assert.rejects(history.add(match, timeline), /no such table/)
  const key = 'matches/' + match.id + '.json'
  assert.deepEqual(JSON.parse(objects.get(key)).timeline, timeline)
  db.exec('CREATE TABLE matches(id TEXT PRIMARY KEY, ended_at INTEGER, data TEXT)')
  await assert.rejects(history.add({ ...match, endedAt: 1 }), /Conflicting/)
  await history.add(match)
  await history.add(match)
  assert.equal(db.prepare('SELECT count(*) AS n FROM matches').get().n, 1)
  const lan = new LanHistory(new MatchHistory(null), { handleFor: () => 'New' })
  await lan.add(match)
  const detail = '/history?id=' + match.id
  assert.match(await (await history.serve(req(detail))).text(), /Old/)
  db.prepare('INSERT INTO handles VALUES (?, ?)').run(account, 'New')
  for (const path of [detail, '/history', '/leaderboard']) {
    const response = await history.serve(req(path))
    const body = await response.text()
    assert.match(body, /New/)
    assert.doesNotMatch(body, /accountId|timeline/)
    assert.equal(body, await (await lan.serve(req(path))).text())
    const head = await history.serve(req(path, 'HEAD'))
    assert.equal(head.headers.get('content-length'), String(Buffer.byteLength(body)))
    assert.equal(head.headers.get('cache-control'), 'private, no-store')
    assert.equal(await head.text(), '')
  }
  assert.equal((await history.serve(req('/history?', 'GET'))).status, 400)
  assert.equal((await history.serve(req('/history', 'OPTIONS'))).status, 204)
  assert.equal((await history.serve(req('/history', 'POST'))).status, 405)
  for (let i = 1; i <= 200; i++)
    await history.add({ ...match, id: matchId(i), endedAt: match.endedAt + i })
  assert.equal((await history.serve(req(detail))).status, 404)
  assert.equal((await (await history.serve(req('/history'))).json()).matches.length, 200)
})

test('detail reads one payload and uses the same ID tie break as the latest 200 list', async (t) => {
  const { db, history, match } = fixture(t)
  let reads = 0
  db.function('payload', data => { reads++; return data })
  db.exec(`CREATE TABLE reports(id TEXT PRIMARY KEY, ended_at INTEGER, data TEXT);
    CREATE INDEX recent_matches ON reports(ended_at DESC, id);
    CREATE VIEW matches AS SELECT id, ended_at, payload(data) AS data FROM reports`)
  const insert = db.prepare('INSERT INTO reports VALUES (?, ?, ?)')
  for (let i = 201; i >= 1; i--) {
    const id = matchId(i)
    insert.run(id, match.endedAt, JSON.stringify({ ...match, id }))
  }
  const detail = n => history.serve(req('/history?id=' + matchId(n)))
  assert.equal((await (await detail(200)).json()).id, matchId(200))
  assert.equal((await detail(201)).status, 404)
  assert.equal((await detail(202)).status, 404)
  assert.equal(reads, 1)
  const { matches } = await (await history.serve(req('/history'))).json()
  assert.deepEqual(matches.map(m => m.id), Array.from({ length: 200 }, (_, i) => matchId(i + 1)))
})

test('corrupt reports are skipped and logged without IDs, account data or parser diagnostics', async (t) => {
  const { db, history, match } = fixture(t)
  const log = t.mock.method(console, 'error', () => {})
  db.exec('CREATE TABLE matches(id TEXT PRIMARY KEY, ended_at INTEGER, data TEXT)')
  await history.add(match)
  const insert = db.prepare('INSERT INTO matches VALUES (?, ?, ?)')
  insert.run(matchId(1), match.endedAt, 'private malformed text')
  insert.run(matchId(2), match.endedAt, JSON.stringify({ ...match, id: matchId(2), timeline: {} }))
  insert.run(matchId(3), match.endedAt, JSON.stringify(match))
  insert.run(matchId(4), match.endedAt - 1, JSON.stringify({ ...match, id: matchId(4) }))
  const list = await (await history.serve(req('/history'))).json()
  assert.deepEqual(list.matches.map(m => m.id), [match.id])
  assert.equal((await (await history.serve(req('/leaderboard'))).json()).games, 1)
  assert.equal((await history.serve(req('/history?id=' + matchId(1)))).status, 404)
  assert.equal(log.mock.calls.length, 9)
  for (const call of log.mock.calls) assert.deepEqual(call.arguments, [{ event: 'history.invalid' }])
})
