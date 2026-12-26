import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const scope = 'https://example.test/MilkyHonor/'
const bank = 'voices/bank.bin'
const kill = 'voices/frog/kill.mp3'
const select = 'voices/frog/select.mp3'

// Run the generated script with real Fetch and Web Crypto primitives and no network.
function worker(dist: string, source: string) {
  const listeners: Record<string, (event: unknown) => void> = {}
  const saved = new Map<string, Response>()
  const downloads: string[] = []
  let ready = false
  runInNewContext(source, {
    URL,
    crypto,
    Response,
    Headers,
    self: {
      registration: { scope },
      location: { href: scope + 'sw.js' },
      addEventListener: (name: string, fn: (event: unknown) => void) => (listeners[name] = fn),
      skipWaiting: () => (ready = true),
    },
    caches: {
      open: () => ({
        put: (url: string, response: Response) => saved.set(url, response),
        match: (url: string) => saved.get(url)?.clone(),
      }),
    },
    fetch: (url: string) => {
      const path = url.slice(scope.length).split('?')[0]
      downloads.push(path)
      return new Response(readFileSync(join(dist, path)))
    },
  })
  let installed!: Promise<void>
  listeners.install({ waitUntil: (p: Promise<void>) => (installed = p) })
  const get = (path: string, range?: string) =>
    new Promise<Response>((respondWith) => {
      const request = new Request(scope + path, { headers: range ? { Range: range } : {} })
      listeners.fetch({ request, respondWith })
    })
  return { installed, get, downloads, ready: () => ready }
}

test('offline install verifies a single voice bank and serves its clips independently', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'voice-worker-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const dist = join(cwd, 'dist')
  mkdirSync(join(cwd, 'scripts'))
  copyFileSync('scripts/worker.js', join(cwd, 'scripts/worker.js'))
  writeFileSync(join(cwd, 'package.json'), '{"version":"test"}')
  mkdirSync(join(dist, 'voices/frog'), { recursive: true })
  writeFileSync(join(dist, 'index.html'), 'hello')
  writeFileSync(join(dist, select), 'selected')
  writeFileSync(join(dist, kill), 'hit')
  const generate = () => {
    execFileSync(process.execPath, [resolve('scripts/offline.mjs')], { cwd })
    return readFileSync(join(dist, 'sw.js'), 'utf8')
  }
  const source = generate()
  assert.equal(readFileSync(join(dist, bank), 'utf8'), 'hitselected')
  const sw = worker(dist, source)
  await sw.installed
  assert(sw.ready())
  assert.equal(await (await sw.get(kill)).text(), 'hit')
  const full = await sw.get(select)
  assert.equal(full.headers.get('Content-Type'), 'audio/mpeg')
  assert.equal(full.headers.get('Content-Length'), '8')
  assert.equal(await full.text(), 'selected')
  const partial = await sw.get(select, 'bytes=-3')
  assert.equal(partial.status, 206)
  assert.equal(partial.headers.get('Content-Range'), 'bytes 5-7/8')
  assert.equal(await partial.text(), 'ted')
  assert.equal((await sw.get(kill, 'bytes=3-')).status, 416)
  assert.deepEqual(sw.downloads.sort(), ['index.html', 'play.html', bank])

  const digest = createHash('sha256').update('selected').digest('hex')
  const wrongClip = worker(dist, source.replace(digest, '0'.repeat(64)))
  await assert.rejects(wrongClip.installed, /Incomplete deployment voices\/frog\/select/)
  assert(!wrongClip.ready())
  const wrongLength = worker(dist, source.replace('"bytes":8,', '"bytes":7,'))
  await assert.rejects(wrongLength.installed, /Unexpected voice bank length/)
  assert(!wrongLength.ready())
  writeFileSync(join(dist, bank), 'hitrejected')
  const stale = worker(dist, source)
  await assert.rejects(stale.installed, /Incomplete deployment voices\/bank/)
  assert(!stale.ready())
  assert.equal(generate(), source)

  rmSync(join(dist, 'voices/frog'), { recursive: true })
  const silent = worker(dist, generate())
  await silent.installed
  assert(silent.ready())
  assert(!existsSync(join(dist, bank)))
  assert.deepEqual(silent.downloads.sort(), ['index.html', 'play.html'])
})
