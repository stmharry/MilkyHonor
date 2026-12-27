import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer } from 'node:net'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { serviceUnit, tailPlan } from './install-host.mjs'

test('service manager accepts the generated unit with its home-relative working directory', (t) => {
  const unit = serviceUnit(7865)
  assert.match(unit, /^WorkingDirectory=%h\/.+\/current$/m)
  assert.match(unit, /^ExecStart=".*" server\.mjs$/m)
  if (process.platform !== 'linux') return
  const temp = mkdtempSync(join(tmpdir(), 'milky-unit-'))
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  const path = join(temp, 'milky-honor.service')
  writeFileSync(path, unit)
  try {
    execFileSync('systemd-analyze', ['--user', 'verify', path], { stdio: 'pipe', timeout: 12000 })
  } catch (e) {
    if (e.code === 'ENOENT' || !process.env.XDG_RUNTIME_DIR) return
    throw e
  }
})

const name = 'example.tailnet.ts.net',
  target = 'http://127.0.0.1:7865'
const web = name + ':9445'
const existing = {
  TCP: { 443: { HTTPS: true } },
  Web: { [name + ':443']: { Handlers: { '/': { Proxy: 'http://127.0.0.1:3000' } } } },
}

test('a separate private HTTPS listener preserves unrelated routes and repeated installs are idempotent', () => {
  const original = structuredClone(existing)
  const plan = tailPlan(existing, name, 9445, target)
  assert(!plan.exact)
  assert.deepEqual(original, existing)
  assert.deepEqual(plan.next.Web[name + ':443'], existing.Web[name + ':443'])
  assert.equal(plan.next.Web[web].Handlers['/'].Proxy, target)
  assert(tailPlan(plan.next, name, 9445, target).exact)
})
test('refuse public Funnel, a different service, an extra path or an occupied port', () => {
  const next = tailPlan(existing, name, 9445, target).next
  assert.throws(() => tailPlan({ ...next, AllowFunnel: { [web]: true } }, name, 9445, target), /public/)
  assert.throws(() => tailPlan(existing, name, 443, target), /occupied/)
  assert.throws(
    () => tailPlan({ ...existing, TCP: { 9445: { TCPForward: 'localhost:9000' } } }, name, 9445, target),
    /occupied/,
  )
  next.Web[web].Handlers['/extra'] = { Text: 'keep' }
  assert.throws(() => tailPlan(next, name, 9445, target), /occupied/)
})

test(
  'portable launcher serves a built client, reports LAN and TV links, and releases its port on exit',
  { timeout: 19000 },
  async (t) => {
    const check = createServer()
    check.listen(0, '127.0.0.1')
    await once(check, 'listening')
    const port = check.address().port
    await new Promise((ok) => check.close(ok))
    const base = 'http://127.0.0.1:' + port
    const child = spawn(process.execPath, ['scripts/host.mjs', '--no-build'], {
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), QR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    t.after(() => {
      if (child.exitCode === null) child.kill('SIGTERM')
    })
    let out = ''
    await new Promise((resolve, reject) => {
      child.stdout.on('data', (b) => {
        out += b.toString()
        if (out.includes('Ctrl+C to stop')) resolve()
      })
      child.stderr.on('data', (b) => {
        out += b.toString()
      })
      child.once('exit', () => reject(Error('Unexpected exit ' + out)))
    })
    assert(out.includes(base + '/?spectate=1'))
    assert(out.includes('http://localhost:' + port + '/?spectate=1'))
    assert.match(out, /Scan to play/)
    assert.match(out, /[█▀▄]/)
    assert.equal((await fetch(base)).status, 200)
    await t.test('the LAN host serves every asset in both offline inventories', async () => {
      const hash = (data) => createHash('sha256').update(data).digest('hex')
      const { worker, ...inventory } = await (await fetch(base + '/build.json')).json()
      const script = await (await fetch(base + '/sw.js')).text()
      assert.equal(hash(script), worker)
      assert(script.includes('const inventory = ' + JSON.stringify(inventory)))
      assert(inventory.assets.length > 0)
      for (const { path, sha256 } of inventory.assets) {
        assert(!path.split('/').some((part) => part.startsWith('.')), path)
        const response = await fetch(base + '/' + path + '?release=' + inventory.fingerprint)
        assert.equal(response.status, 200, path)
        assert.match(response.headers.get('content-type') ?? '', /^[\w.+-]+\/[\w.+-]+(?:;|$)/, path)
        assert.equal(hash(await response.bytes()), sha256, path)
      }
    })
    const { rooms } = await (await fetch(base + '/lan')).json()
    assert.deepEqual(rooms, [])
    const stopped = once(child, 'exit')
    child.kill('SIGTERM')
    assert.equal((await stopped)[0], 0)
    check.listen(port, '127.0.0.1')
    await once(check, 'listening')
    check.close()
  },
)
