import assert from 'node:assert/strict'
import test from 'node:test'
import { accountHost, stagingHost } from '../../src/account-types.ts'
import { scenarioOrigin } from './room-scenario.mjs'
import { cfTarget, prefix, read, stagingInventory, stagingOrigin } from '../../scripts/cf-project.mjs'

test('cf scripts search selects a rolling update only for the complete service graph', () => {
  const scripts = ['lobby', 'rooms-a', 'rooms-b', 'edge'].map((unit, i) => ({
    id: String(i),
    script_name: prefix + unit,
  }))
  assert.deepEqual(stagingInventory(scripts), { bootstrap: false, hasLobby: true })
  assert.deepEqual(stagingInventory([]), { bootstrap: true, hasLobby: false })
  assert.deepEqual(stagingInventory(scripts.slice(0, 1)), { bootstrap: true, hasLobby: true })
  assert.throws(() => stagingInventory(scripts.slice(1)), /Incomplete existing/)
  assert.throws(() => stagingInventory([{ name: prefix + 'edge' }]), /inventory/)
  assert.throws(() => stagingInventory(Array(100).fill(scripts[0])), /inventory/)
})

test('only the public edge binds both domains in production', () => {
  for (const name of ['default', prefix + 'lobby', prefix + 'rooms-a', prefix + 'rooms-b']) {
    const config = read(new URL(`../.cloudflare/output/v1/workers/${name}/worker.config.json`, import.meta.url))
    if (name === 'default') {
      assert.deepEqual(config.domains, ['honor-of-naiwa.stmharry.io', 'cf.honor-of-naiwa.stmharry.io'])
      assert.equal(config.env.STAGE.value, 'production')
    } else assert.deepEqual(config.domains ?? [], [])
  }
})

test('production is the default and every verification request stays on the selected origin', async (t) => {
  assert.equal(scenarioOrigin(), accountHost)
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([url.href, options.redirect])
    return Response.json({
      ok: true,
      lobby: { ok: true, active: 'a' },
      rooms: { a: { slot: 'a', ok: true }, b: { slot: 'b', ok: true } },
    })
  })
  for (const [target, expected] of [
    [cfTarget(), accountHost],
    [cfTarget(stagingOrigin), stagingHost],
  ]) {
    assert.equal(target.origin, expected)
    assert.equal(target.domain, new URL(expected).hostname)
    await target.health()
    await target.request('/lan')
    assert.deepEqual(calls.splice(0), [
      [expected + '/health', 'error'],
      [expected + '/lan', 'error'],
    ])
    await assert.rejects(target.request(expected === accountHost ? stagingHost : accountHost), /Unexpected/)
    assert.equal(scenarioOrigin(expected), expected)
  }
  for (const other of [accountHost + '.invalid', stagingHost + ':8443', accountHost.replace('https:', 'http:')]) {
    assert.throws(() => cfTarget(other), /Expected/)
    assert.throws(() => scenarioOrigin(other), /Expected/)
  }
  assert.equal(calls.length, 0)
})
