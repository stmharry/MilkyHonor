import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test, { type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { runInNewContext } from 'node:vm'

const scope = 'https://example.test/MilkyHonor/'
const bank = 'voices/bank.bin'
const kill = 'voices/frog/kill.mp3'
const select = 'voices/frog/select.mp3'
type Entries = Map<string, Response>
const key = (request: Request | string) => typeof request === 'string' ? request : request.url

interface WorkerOptions {
  base?: string
  omit?: string
  previous?: Entries
  clients?: { matchAll: (options: unknown) => Promise<unknown> }
}

// Run the generated script with real Fetch and Web Crypto primitives and no network.
function worker(dist: string, source: string, saved = new Map<string, Response>(), options: WorkerOptions = {}) {
  const { base = scope, omit, previous, clients } = options
  const listeners: Record<string, (event: unknown) => void> = {}
  const downloads: string[] = []
  const requests: Request[] = []
  const network = { onLine: true, failures: 0 }
  const { revision, fingerprint } = JSON.parse(readFileSync(join(dist, 'build.json'), 'utf8'))
  const prefix = 'milky-honor/' + base + '/'
  const current = prefix + revision + '-' + fingerprint
  const stores = new Map<string, Entries>()
  if (saved.size) stores.set(current, saved)
  if (previous) stores.set(prefix + 'prior', previous)
  let ready = false
  runInNewContext(source, {
    URL,
    Date: { now: () => 0 }, // Exercise file-count throttling independently of host speed.
    setTimeout,
    AbortSignal,
    ArrayBuffer,
    crypto,
    Response,
    Headers,
    self: {
      clients: { ...clients, claim() {} },
      navigator: network,
      registration: { scope: base },
      location: { href: base + 'sw.js' },
      addEventListener: (name: string, fn: (event: unknown) => void) => (listeners[name] = fn),
      skipWaiting: () => (ready = true),
    },
    caches: {
      has: (name: string) => stores.has(name),
      keys: () => [...stores.keys()],
      match: (url: string, { cacheName }: { cacheName: string }) => stores.get(cacheName)?.get(url)?.clone(),
      delete: (name: string) => {
        stores.get(name)?.clear()
        return stores.delete(name)
      },
      open: (name: string) => {
        const entries = stores.get(name) ?? (name === current ? saved : new Map<string, Response>())
        stores.set(name, entries)
        return {
          keys: () => [...entries.keys()].map((url) => new Request(url)),
          put: async (url: string, response: Response) => {
            if (url !== omit) entries.set(url, response)
          },
          delete: (request: Request | string) => entries.delete(key(request)),
          match: (request: Request | string) => entries.get(key(request))?.clone(),
        }
      },
    },
    fetch: async (input: string | Request, init?: RequestInit) => {
      const request = typeof input === 'string' || init ? new Request(input, init) : input
      requests.push(request)
      if (typeof input !== 'string') return new Response('live')
      const path = input.slice(base.length).split('?')[0]
      downloads.push(path)
      if (network.failures > 0) {
        network.failures--
        throw TypeError('Failed to fetch')
      }
      return new Response(readFileSync(join(dist, path)))
    },
  })
  const dispatch = (type: string, data?: unknown) => {
    let job: Promise<unknown> | undefined
    listeners[type]({ source: { id: 'game' }, data, waitUntil: (p: Promise<unknown>) => { job = p } })
    return job
  }
  const handle = (request: Request, clientId = 'game') => {
    let reply: Promise<Response> | undefined
    listeners.fetch({ request, clientId, respondWith: (p: Promise<Response>) => { reply = p } })
    return reply
  }
  const get = (path: string, range?: string) => {
    const response = handle(new Request(base + path, { headers: range ? { Range: range } : {} }))
    assert(response, 'expected worker response for ' + path)
    return response
  }
  const heard = (path: string, bytes: ArrayBuffer) => dispatch('message', { type: 'heard', url: base + path, bytes })
  return {
    installed: dispatch('install')!, get, downloads, heard, network, ready: () => ready,
    requests, handle, dispatch, stores, current,
  }
}

const root = 'https://example.test/'
const entry = 'assets/index-aB_1-2.js'
const routes = ['lan', 'tts', 'history', 'history/game.json', 'leaderboard', 'ws', 'health', 'build.json']

function site(t: TestContext) {
  const dist = mkdtempSync(join(tmpdir(), 'scope-worker-'))
  t.after(() => rmSync(dist, { recursive: true, force: true }))
  const files = [
    'index.html', 'play.html', entry, 'assets/index-cD_3-4.css', 'manifest.webmanifest',
    'app-192.png', 'app-512.png', 'maskable-512.png', 'portraits/frog.webp', 'fonts/Daybreak.woff2',
  ]
  const assets = [...files, 'version.json'].map((path) => {
    mkdirSync(dirname(join(dist, path)), { recursive: true })
    writeFileSync(join(dist, path), path)
    return { path, bytes: path.length, sha256: createHash('sha256').update(path).digest('hex') }
  })
  const build = { version: 'test', revision: 'revision', fingerprint: 'fixture', assets }
  writeFileSync(join(dist, 'build.json'), JSON.stringify(build))
  const template = readFileSync('scripts/worker.js', 'utf8')
  const source = (...extra: string[]) => template.replace('__INVENTORY__', JSON.stringify({
    ...build, assets: [...assets, ...extra.map((path) => ({ ...assets[0], path }))],
  }))
  return { dist, files, source, build }
}

test('inventory keys must be literal relative paths before installation starts', t => {
  const { dist, source } = site(t)
  for (const path of [
    '', '/index.html', root + entry, 'https://other.test/index.html', '//example.test/index.html',
    './index.html', '../index.html', 'assets//app.js', 'assets\\app.js', 'assets%2Fapp.js',
    'index.html?room=0123', 'index.html#top',
  ]) assert.throws(() => worker(dist, source(path)), /Invalid offline asset path/, path)
})

test('a mixed release marker still prevents activation and leaves the prior install intact', async t => {
  const { dist, source } = site(t)
  const previous = new Map([[scope + 'index.html', new Response('prior')]])
  writeFileSync(join(dist, 'version.json'), 'other build!')
  const sw = worker(dist, source(), new Map(), { previous })
  await assert.rejects(sw.installed, /Incomplete deployment version\.json/)
  assert(!sw.ready())
  assert(!sw.stores.has(sw.current))
  assert.equal(await previous.get(scope + 'index.html')!.text(), 'prior')
})

for (const base of [root, scope]) {
  test('static install, live routes and verified cache repair under ' + base, async t => {
    const { dist, files, source, build } = site(t)
    const saved = new Map<string, Response>()
    const progress: number[] = []
    const clients = {
      async matchAll() {
        return [{ url: base, postMessage: ({ done }: { done: number }) => progress.push(done) }]
      },
    }
    const sw = worker(dist, source(...routes), saved, { clients, base })
    await sw.installed
    await setImmediate()
    assert.deepEqual(progress, [0, 5, 10, 11])
    assert.deepEqual([...saved.keys()].sort(), files.map(path => base + path).sort())
    assert.deepEqual(sw.downloads.sort(), [...files, 'version.json'].sort())
    for (const request of sw.requests) {
      assert.equal(request.mode, 'same-origin')
      assert.equal(request.redirect, 'error')
      if (request.url.startsWith(base + 'version.json?')) assert.equal(request.cache, 'no-store')
      assert(request.url.startsWith(base) && request.url.endsWith('?release=' + build.fingerprint))
    }
    for (const path of files) assert.equal(await (await sw.get(path + '?v=1')).text(), path)
    for (const path of [...routes, 'version.json']) {
      const reply = sw.handle(new Request(base + path + '?check=1'))
      if (path === 'build.json' || path === 'version.json' || (path === 'lan' && base === root))
        assert.equal(await (await reply!).text(), 'live')
      else assert.equal(reply, undefined)
      assert(!saved.has(base + path))
    }
    assert.equal(sw.handle(new Request('https://other.test/' + entry)), undefined)
    if (base !== root) assert.equal(sw.handle(new Request(root + entry)), undefined)

    saved.delete(base + entry)
    writeFileSync(join(dist, entry), 'x'.repeat(entry.length))
    assert.equal((await sw.get(entry)).status, 503)
    assert(!saved.has(base + entry))
    writeFileSync(join(dist, entry), entry)
    const slice = await sw.get(entry + '?v=1', 'bytes=0-5')
    assert.equal(slice.status, 206)
    assert.equal(await slice.text(), 'assets')
    assert.equal(await saved.get(base + entry)!.clone().text(), entry)
    for (const request of sw.requests.slice(-2)) {
      assert.equal(request.url, base + entry + '?release=' + build.fingerprint)
      assert.equal(request.redirect, 'error')
      assert(!request.headers.has('Range'))
    }

    const navigation = new Request(base + '?room=0123')
    Object.defineProperty(navigation, 'mode', { value: 'navigate' })
    assert.equal(await (await sw.handle(navigation)!).text(), 'index.html')
    saved.delete(base + 'index.html')
    assert.equal(await (await sw.handle(navigation)!).text(), 'live')
    assert.equal(sw.requests.at(-1), navigation)
    assert(!saved.has(base + 'index.html'))
  })

  test('pinned tabs retain their own lazy chunks without touching sibling caches under ' + base, async t => {
    const { dist, source, build } = site(t)
    const prefix = 'milky-honor/' + base + '/'
    const sibling = 'milky-honor/' + (base === root ? scope : root) + '/other'
    const prior = base + 'assets/draft-old.js'
    const previous = new Map([[prior, new Response('old draft')]])
    const windows = [{ id: 'game', url: base }, { id: 'old', url: base }]
    const clients = { matchAll: async () => windows }
    const sw = worker(dist, source(), new Map(), { previous, clients, base })
    await sw.installed
    const pins = new Map([[base + '.client/old', new Response(prefix + 'prior')]])
    sw.stores.set('milky-honor-tabs/' + base, pins)
    sw.stores.set(prefix + 'abandoned', new Map())
    for (const key of ['unrelated', sibling]) sw.stores.set(key, new Map([[prior, new Response('other')]]))
    await sw.dispatch('activate')
    assert(!sw.stores.has(prefix + 'abandoned'))
    await sw.dispatch('message', {
      type: 'using', version: build.version, fingerprint: build.fingerprint, entry: base + entry,
    })
    assert.equal(await pins.get(base + '.client/game')!.clone().text(), sw.current)
    assert.equal(await (await sw.handle(new Request(prior), 'old')!).text(), 'old draft')
    assert.equal(await (await sw.handle(new Request(prior))!).text(), 'live')
    assert.equal(sw.handle(new Request(base + 'assets/old%20draft.js'), 'old'), undefined)
    windows.pop()
    await sw.dispatch('activate')
    assert(!sw.stores.has(prefix + 'prior'))
    assert(sw.stores.has(sw.current))
    for (const key of ['unrelated', sibling])
      assert.equal(await sw.stores.get(key)!.get(prior)!.text(), 'other')
  })
}

test('install progress counts verified files in scope and reserves completion for a complete cache', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'progress-worker-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const dist = join(cwd, 'dist')
  mkdirSync(join(cwd, 'scripts'))
  copyFileSync('scripts/worker.js', join(cwd, 'scripts/worker.js'))
  writeFileSync(join(cwd, 'package.json'), '{"version":"test"}')
  mkdirSync(join(dist, 'voices/frog'), { recursive: true })
  mkdirSync(join(dist, 'audio'))
  writeFileSync(join(dist, 'index.html'), '<head></head>')
  writeFileSync(join(dist, 'audio/milky-swing.mp3'), 'optional')
  writeFileSync(join(dist, kill), 'hit')
  writeFileSync(join(dist, select), 'selected')
  for (let i = 0; i < 11; i++) writeFileSync(join(dist, i + '.js'), String(i))
  execFileSync(process.execPath, [resolve('scripts/offline.mjs')], { cwd })
  const source = readFileSync(join(dist, 'sw.js'), 'utf8')
  const { version, fingerprint } = JSON.parse(readFileSync(join(dist, 'build.json'), 'utf8'))
  const messages: unknown[] = []
  const queries: unknown[] = []
  const clients = {
    async matchAll(options: unknown) {
      queries.push(structuredClone(options))
      return [
        { url: scope, postMessage() { throw Error('closed tab') } },
        { url: scope + 'play.html', postMessage: (data: unknown) => messages.push(structuredClone(data)) },
        { url: 'https://example.test/elsewhere/', postMessage: () => messages.push('out of scope') },
      ]
    },
  }
  // Eleven scripts, the two pages, version marker and one bank. A final
  // count divisible by five also tests the last throttled update on failure.
  const expected = [0, 5, 10, 15].map(done => ({
    type: 'offline-progress', version, fingerprint, done, total: 15,
  }))
  const saved = new Map<string, Response>()
  await worker(dist, source, saved, { clients }).installed
  await setImmediate() // Client delivery runs independently of install.waitUntil.
  assert.deepEqual(messages, expected)
  assert.deepEqual(queries, expected.map(() => ({ type: 'window', includeUncontrolled: true })))
  messages.length = 0
  await worker(dist, source, saved, { clients }).installed
  await setImmediate()
  assert.deepEqual(messages, [expected[0], expected.at(-1)])
  messages.length = 0
  const missing = worker(dist, source, new Map(), { omit: scope + kill, clients })
  await assert.rejects(missing.installed, /Incomplete offline cache/)
  await setImmediate()
  assert.deepEqual(messages, expected.slice(0, -1))
  const stalled = worker(dist, source, saved, { clients: { matchAll: () => new Promise(() => {}) } })
  await stalled.installed
  assert(stalled.ready())
})

test('optional music verifies a single full response for concurrent ranges and survives a worker restart', async t=>{
  const cwd=mkdtempSync(join(tmpdir(),'music-worker-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const dist=join(cwd,'dist')
  mkdirSync(join(cwd,'scripts'))
  copyFileSync('scripts/worker.js',join(cwd,'scripts/worker.js'))
  writeFileSync(join(cwd,'package.json'),'{"version":"test"}')
  mkdirSync(join(dist,'audio'),{recursive:true})
  const song='audio/milky-swing.mp3', core='audio/milky-rollcall.mp3', sprite='audio/sfx-sprite.mp3'
  writeFileSync(join(dist,'index.html'),'<head></head>')
  writeFileSync(join(dist,core),'hello')
  writeFileSync(join(dist,sprite),'bank')
  writeFileSync(join(dist,song),'Swing!')
  execFileSync(process.execPath,[resolve('scripts/offline.mjs')],{cwd})
  const source=readFileSync(join(dist,'sw.js'),'utf8')
  const saved=new Map<string,Response>()
  const first=worker(dist,source,saved)
  await first.installed
  assert.deepEqual(first.downloads.sort(),[core,sprite,'index.html','play.html','version.json'].sort())
  const reused = worker(dist, source, new Map(), { previous: saved })
  await reused.installed
  assert.deepEqual(reused.downloads.sort(), ['index.html','play.html','version.json'])
  const damaged = new Map(saved)
  damaged.set(scope+core,new Response('bad local data'))
  const repaired = worker(dist, source, new Map(), { previous: damaged })
  await repaired.installed
  assert.deepEqual(repaired.downloads.sort(), [core,'index.html','play.html','version.json'].sort())
  assert.equal(await damaged.get(scope+core)!.clone().text(),'bad local data')
  assert(!saved.has(scope+song))
  // The first request can reach the worker before its network is back.
  // Parallel readers still share one retry, and a real outage is bounded.
  const recovered = worker(dist, source, new Map(saved))
  await recovered.installed
  recovered.network.failures = 1
  const slices = await Promise.all(['bytes=0-1', 'bytes=-2'].map(r => recovered.get(song, r)))
  assert.deepEqual(await Promise.all(slices.map(r => r.text())), ['Sw', 'g!'])
  assert.deepEqual(recovered.downloads, [song, song])
  assert(recovered.requests.every(request => request.redirect === 'error' && !request.headers.has('Range')))
  assert.equal(await (await recovered.get(song)).text(), 'Swing!')
  assert.equal(recovered.downloads.length, 2)
  const unavailable = worker(dist, source, new Map(saved))
  await unavailable.installed
  unavailable.network.failures = 3
  assert.equal((await unavailable.get(song)).status, 503)
  assert.equal(unavailable.downloads.length, 2)
  unavailable.network.onLine = false
  assert.equal((await unavailable.get(song)).status, 503)
  assert.equal(unavailable.downloads.length, 3)
  const ranges=await Promise.all(['bytes=0-1','bytes=-2','bytes=1-','bytes=3-99','bytes=6-'].map(r=>first.get(song,r)))
  assert.deepEqual(ranges.map(r=>r.status),[206,206,206,206,416])
  assert.deepEqual(ranges.map(r=>r.headers.get('Content-Range')),['bytes 0-1/6','bytes 4-5/6','bytes 1-5/6','bytes 3-5/6','bytes */6'])
  assert.deepEqual(await Promise.all(ranges.map(r=>r.text())),['Sw','g!','wing!','ng!',''])
  assert.equal(first.downloads.filter(f=>f===song).length,1)
  const full=await first.get(song)
  assert.equal(full.status,200)
  assert.equal(full.headers.get('Accept-Ranges'),'bytes')
  assert.equal(full.headers.get('Content-Type'),'audio/mpeg')
  assert.equal(await full.text(),'Swing!')
  const next=worker(dist,source,saved)
  await next.installed
  assert.equal(await(await next.get(song,'bytes=2-3')).text(),'in')
  assert.deepEqual(next.downloads,[])
  // A truncated or mixed deployment, even one of the correct size, cannot
  // poison the saved copy or trigger a reinstall of all required assets.
  saved.set(scope+song,new Response('broken'))
  const repair=worker(dist,source,saved)
  await repair.installed
  assert(!saved.has(scope+song))
  assert.deepEqual(repair.downloads,[])
  writeFileSync(join(dist,song),'broken')
  assert.equal((await repair.get(song,'bytes=0-1')).status,503)
  assert(!saved.has(scope+song))
  await repair.heard(song,new TextEncoder().encode('broken').buffer)
  assert(!saved.has(scope+song))
  await repair.heard(song,new TextEncoder().encode('Swing!').buffer)
  assert.equal(await (await repair.get(song)).text(),'Swing!')
  assert.deepEqual(repair.downloads,[song])
  saved.delete(scope+song)
  writeFileSync(join(dist,song),'Swing!')
  assert.equal(await(await repair.get(song)).text(),'Swing!')
  assert.deepEqual(repair.downloads,[song,song])
})

test('offline install verifies a single voice bank and serves its clips independently', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'voice-worker-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const dist = join(cwd, 'dist')
  mkdirSync(join(cwd, 'scripts'))
  copyFileSync('scripts/worker.js', join(cwd, 'scripts/worker.js'))
  writeFileSync(join(cwd, 'package.json'), '{"version":"test"}')
  mkdirSync(join(dist, 'voices/frog'), { recursive: true })
  mkdirSync(join(dist, 'voices/bean'))
  writeFileSync(join(dist, 'voices/bean/select.mp3'), 'silent')
  writeFileSync(join(dist, 'index.html'), '<head></head>hello')
  writeFileSync(join(dist, select), 'selected')
  writeFileSync(join(dist, kill), 'hit')
  const generate = () => {
    execFileSync(process.execPath, [resolve('scripts/offline.mjs')], { cwd })
    return readFileSync(join(dist, 'sw.js'), 'utf8')
  }
  const source = generate()
  assert(!existsSync(join(dist,'voices/bean/select.mp3')))
  assert(!source.includes('voices/bean/'))
  const manifest = () => JSON.parse(readFileSync(join(dist, 'build.json'), 'utf8'))
  const fingerprint = manifest().fingerprint
  const stamped = '<head><meta name="milky-build" content="' + fingerprint + '"></head>hello'
  assert.equal(readFileSync(join(dist, 'index.html'), 'utf8'), stamped)
  assert.equal(readFileSync(join(dist, 'play.html'), 'utf8'), stamped)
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
  assert.deepEqual(sw.downloads.sort(), ['index.html', 'play.html', 'version.json', bank])
  assert.deepEqual(JSON.parse(readFileSync(join(dist,'version.json'),'utf8')), {version:'test',fingerprint})

  // Simulate a successful Cache.put that left no readable entry. Neither a
  // partial cache nor an interrupted attempt may activate on the next try.
  const saved = new Map<string, Response>()
  const missing = worker(dist, source, saved, { omit: scope + kill })
  await assert.rejects(missing.installed, /Incomplete offline cache/)
  assert(!missing.ready())
  assert.equal(saved.size, 0)
  saved.set(scope + 'index.html', new Response('partial'))
  const retry = worker(dist, source, saved)
  await retry.installed
  assert(retry.ready())
  assert.equal(await (await retry.get('index.html')).text(), stamped)
  assert.equal(await (await retry.get(kill)).text(), 'hit')
  const same = worker(dist, source, saved)
  await same.installed
  assert(same.ready())
  assert.deepEqual(same.downloads, [])
  saved.set(scope + kill, new Response('bad'))
  const repair = worker(dist, source, saved)
  await repair.installed
  assert.equal(await (await repair.get(kill)).text(), 'hit')
  assert.deepEqual(repair.downloads.sort(), ['index.html', 'play.html', 'version.json', bank])

  const digest = createHash('sha256').update('selected').digest('hex')
  const rejected = new Map<string, Response>()
  const wrongClip = worker(dist, source.replace(digest, '0'.repeat(64)), rejected)
  await assert.rejects(wrongClip.installed, /Incomplete deployment voices\/frog\/select/)
  assert(!wrongClip.ready())
  assert.equal(rejected.size, 0)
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
  assert.notEqual(manifest().fingerprint, fingerprint, 'an audio-only rebuild must invalidate the page')
  await silent.installed
  assert(silent.ready())
  assert(!existsSync(join(dist, bank)))
  assert.deepEqual(silent.downloads.sort(), ['index.html', 'play.html', 'version.json'])
})
