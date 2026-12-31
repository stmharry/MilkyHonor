import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { saveMatch } from '../../server/history-match.ts'
import { csp, hsts, staticCache, staticType } from '../../server/static-headers.ts'
import { Game } from '../../src/sim/game.ts'
import { D1Accounts } from '../accounts.ts'
import { D1History } from '../history.ts'
import { runtime } from './runtime.mjs'
import { pick } from './support.mjs'

test('D1 catalog retries preserve a private R2 timeline and current public names', async (t) => {
  const { db, bucket, origin, mf } = await runtime()
  t.after(() => mf.dispose())
  const history = new D1History(db, bucket)
  const account = 'a'.repeat(24)
  const game = new Game({ mode: 'duel', players: [pick, { ...pick, team: 1, hero: 'bean' }] })
  game.world.winner = 0
  const timeline = { events: [], gold: [{ time: 0, values: [500, 500] }] }
  const match = saveMatch(
    game.world,
    timeline,
    new Set(game.players),
    Date.now(),
    new Map([[game.players[0], account]]),
  )
  await Promise.all([history.add(match, timeline), history.add(match, timeline)])
  assert.equal(await db.prepare('SELECT count(*) FROM matches').first('count(*)'), 1)
  const key = 'matches/' + match.id + '.json'
  assert.deepEqual((await (await bucket.get(key)).json()).timeline, timeline)
  await assert.rejects(history.add({ ...match, endedAt: match.endedAt + 1 }), /Conflicting/)
  await new D1Accounts(db).claimHandle(account, 'Cloud')
  for (const path of ['/history', '/history?id=' + match.id, '/leaderboard']) {
    const response = await fetch(origin + path)
    assert.equal(response.status, 200)
    const body = await response.text()
    assert.match(body, /Cloud/)
    assert.doesNotMatch(body, /accountId|aaaaaaaaaaaaaaaaaaaaaaaa|timeline/)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
  }
  assert.equal((await fetch(origin + '/' + key)).status, 404)
})

test('assembled edge serves the LAN bytes and headers, disables auth without secrets, and rejects foreign origins', async (t) => {
  const { mf, origin } = await runtime()
  t.after(() => mf.dispose())
  const get = (path, options) => fetch(origin + path, { redirect: 'manual', ...options })
  const build = await (await get('/build.json')).json()
  const marker = await (await get('/version.json')).json()
  assert.equal(marker.fingerprint, build.fingerprint)
  for (const name of ['index.html', 'play.html', 'sw.js', 'version.json', 'build.json']) {
    const path = '/' + name
    const response = await get(path)
    assert.equal(response.status, 200, path)
    assert.equal(response.headers.get('Cache-Control'), staticCache(path))
    assert.equal(response.headers.get('Strict-Transport-Security'), hsts)
    if (name.endsWith('.html')) assert.equal(response.headers.get('Content-Security-Policy'), csp)
    if (name === 'sw.js')
      assert.equal(
        createHash('sha256')
          .update(await response.bytes())
          .digest('hex'),
        build.worker,
      )
    else await response.body.cancel()
  }
  for (const folder of ['models', 'audio', 'portraits', 'voices', 'assets']) {
    const asset = build.assets.find((entry) => entry.path.startsWith(folder + '/'))
    const path = '/' + asset.path
    const response = await get(path)
    assert.equal(response.status, 200, path)
    assert.equal(response.headers.get('Cache-Control'), staticCache(path))
    assert.equal(response.headers.get('Content-Type'), staticType(path))
    assert.equal(
      createHash('sha256')
        .update(await response.bytes())
        .digest('hex'),
      asset.sha256,
    )
    const head = await get(path, { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.equal(head.body, null)
    if (folder === 'audio') {
      const range = await get(path, { headers: { Range: 'bytes=0-7' } })
      assert.equal(range.status, 206)
      assert.equal((await range.bytes()).length, 8)
    }
  }
  assert.equal((await get('/')).status, 200)
  assert.equal((await get('/privacy')).status, 200)
  assert.deepEqual(await (await get('/auth/status')).json(), { enabled: false, user: null })
  assert.equal((await get('/api/profile')).status, 401)
  assert.equal((await get('/api/ranked/status')).status, 200)
  assert.equal((await get('/api/ranked/leaderboard')).status, 200)
  assert.equal((await get('/ws')).status, 426)
  assert.equal((await get('/tts/live?token=impossible')).status, 400)
  assert.equal((await get('/health', { headers: { Origin: 'https://example.invalid' } })).status, 403)
  assert.equal(
    (
      await get('/api/profile', {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://www.stmharry.io',
          'Access-Control-Request-Method': 'GET',
        },
      })
    ).status,
    204,
  )
})
