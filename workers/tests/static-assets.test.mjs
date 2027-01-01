import { strict as assert } from 'node:assert'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { project, read, root, verifyAssets } from '../../scripts/cf-project.mjs'
import { staticCache, staticType } from '../../server/static-headers.ts'
import { assetHeaders, securityHeaders, workerRoutes } from '../asset-policy.ts'
import { runtime } from './runtime.mjs'

const stage = join(project, '.cloudflare/output/v1/workers/default')
const dist = join(root, 'dist')

test('only verified Cloudflare assets receive _headers and Worker-first routing covers dynamic paths', () => {
  const build = read(join(dist, 'build.json'))
  const policy = assetHeaders(build)
  const assets = join(stage, 'assets')
  assert.equal(existsSync(join(dist, '_headers')), false)
  assert.equal(readFileSync(join(assets, '_headers'), 'utf8'), policy)
  assert.deepEqual(verifyAssets(assets, build.revision, policy), build)
  assert.throws(() => verifyAssets(assets, build.revision, policy + '\n'), /changed staging asset/)
  assert.throws(() => verifyAssets(dist, build.revision, policy), /Wrong asset stage/)
  assert.throws(() =>
    assetHeaders({ assets: Array.from({ length: 100 }, (_, i) => ({ path: 'assets/chunk' + i + '.js' })) }),
  )
  const { runWorkerFirst } = read(join(stage, 'worker.config.json')).assets
  assert.deepEqual(runWorkerFirst, workerRoutes)
  for (const r of [
    '/',
    '/index.html',
    '/play.html',
    '/sw.js',
    '/build.json',
    '/version.json',
    '/privacy',
    '/health',
    '/api/*',
    '/auth/*',
    '/ws',
    '/lan',
    '/tts',
    '/tts/*',
    '/voices/*',
    '/history',
    '/leaderboard',
  ]) {
    assert.ok(runWorkerFirst.includes(r), r)
  }
})

test('the static router serves public files directly and the Worker still owns voice ranges', async (t) => {
  const { origin, mf } = await runtime()
  t.after(() => mf.dispose())
  const build = read(join(dist, 'build.json'))
  // A foreign Origin is rejected by the user Worker. A successful file proves direct asset dispatch.
  const headers = { Origin: 'https://other.invalid' }
  for (const dir of ['assets', 'art', 'models', 'portraits', 'fonts', 'audio']) {
    const paths = build.assets.filter((file) => file.path.startsWith(dir + '/'))
    const samples = new Map(
      paths.map((file) => [staticType('/' + file.path) + staticCache('/' + file.path), file.path]),
    )
    assert.ok(samples.size)
    for (const path of samples.values()) {
      const res = await fetch(origin + '/' + path, { headers })
      assert.equal(res.status, 200, path)
      securityHeaders((key, value) => assert.equal(res.headers.get(key), value, path + ' ' + key))
      assert.equal(res.headers.get('Cache-Control'), staticCache('/' + path), path)
      assert.equal(res.headers.get('Content-Type'), staticType('/' + path), path)
      assert.equal(res.headers.has('Access-Control-Allow-Origin'), false)
      await res.body.cancel()
    }
  }
  for (const path of ['/', '/index.html', '/play.html', '/version.json', '/voices/bank.bin', '/lan', '/api/profile']) {
    const res = await fetch(origin + path, { headers })
    assert.equal(res.status, 403, path)
    await res.body?.cancel()
  }
  assert.equal((await fetch(origin + '/_headers')).status, 404)
  const bank = readFileSync(join(dist, 'voices/bank.bin'))
  const partial = await fetch(origin + '/voices/bank.bin', { headers: { Range: 'bytes=11-23' } })
  assert.equal(partial.status, 206)
  assert.equal(partial.headers.get('Content-Range'), 'bytes 11-23/' + bank.length)
  assert.deepEqual(Buffer.from(await partial.bytes()), bank.subarray(11, 24))
})
