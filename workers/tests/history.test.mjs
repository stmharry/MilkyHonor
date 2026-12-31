import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { LanHistory } from '../../server/history-http.ts'
import { saveMatch } from '../../server/history-match.ts'
import { MatchHistory } from '../../server/history.ts'
import { Game } from '../../src/sim/game.ts'
import { D1History } from '../history.ts'

test('immutable archive retries, current handles, private fields and latest 200', async (t) => {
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
  const req = (path, method = 'GET') => new Request('https://example.org' + path, { method })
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
    await history.add({ ...match, id: i.toString(16).padStart(32, '0'), endedAt: match.endedAt + i })
  assert.equal((await history.serve(req(detail))).status, 404)
  assert.equal((await (await history.serve(req('/history'))).json()).matches.length, 200)
})
