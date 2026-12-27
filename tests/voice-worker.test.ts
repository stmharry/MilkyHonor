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
import { join, resolve } from 'node:path'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { runInNewContext } from 'node:vm'

const scope = 'https://example.test/MilkyHonor/'
const bank = 'voices/bank.bin'
const kill = 'voices/frog/kill.mp3'
const select = 'voices/frog/select.mp3'

// Run the generated script with real Fetch and Web Crypto primitives and no network.
function worker(dist: string, source: string, saved = new Map<string, Response>(), omit?: string,
  previous?: Map<string, Response>, clients?: { matchAll: (options: unknown) => Promise<unknown> }) {
  const listeners: Record<string, (event: unknown) => void> = {}
  const downloads: string[] = []
  const network = { onLine: true, failures: 0 }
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
      clients,
      navigator: network,
      registration: { scope },
      location: { href: scope + 'sw.js' },
      addEventListener: (name: string, fn: (event: unknown) => void) => (listeners[name] = fn),
      skipWaiting: () => (ready = true),
    },
    caches: {
      has: () => saved.size > 0,
      keys: () => previous ? ['unrelated', 'milky-honor/'+scope+'/prior'] : [],
      match: (url:string, {cacheName}:{cacheName:string}) => {
        assert.equal(cacheName, 'milky-honor/'+scope+'/prior')
        return previous?.get(url)?.clone()
      },
      delete: () => saved.clear(),
      open: () => ({
        keys: () => [...saved.keys()].map((url) => new Request(url)),
        put: async (url: string, response: Response) => {
          if (url !== omit) saved.set(url, response)
        },
        delete:(url:string)=>saved.delete(url),
        match: (url: string) => saved.get(url)?.clone(),
      }),
    },
    fetch: (url: string) => {
      const path = url.slice(scope.length).split('?')[0]
      downloads.push(path)
      if (network.failures > 0) {
        network.failures--
        throw TypeError('Failed to fetch')
      }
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
  const heard = async (path:string,bytes:ArrayBuffer)=>{
    let job:Promise<unknown>|undefined
    listeners.message({source:{id:'game'},data:{type:'heard',url:scope+path,bytes},waitUntil:(p:Promise<unknown>)=>{job=p}})
    await job
  }
  return { installed, get, downloads, heard, network, ready: () => ready }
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
  await worker(dist, source, saved, undefined, undefined, clients).installed
  await setImmediate() // Client delivery runs independently of install.waitUntil.
  assert.deepEqual(messages, expected)
  assert.deepEqual(queries, expected.map(() => ({ type: 'window', includeUncontrolled: true })))
  messages.length = 0
  await worker(dist, source, saved, undefined, undefined, clients).installed
  await setImmediate()
  assert.deepEqual(messages, [expected[0], expected.at(-1)])
  messages.length = 0
  const missing = worker(dist, source, new Map(), scope + kill, undefined, clients)
  await assert.rejects(missing.installed, /Incomplete offline cache/)
  await setImmediate()
  assert.deepEqual(messages, expected.slice(0, -1))
  const stalled = worker(dist, source, saved, undefined, undefined, { matchAll: () => new Promise(() => {}) })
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
  const reused = worker(dist, source, new Map(), undefined, saved)
  await reused.installed
  assert.deepEqual(reused.downloads.sort(), ['index.html','play.html','version.json'])
  const damaged = new Map(saved)
  damaged.set(scope+core,new Response('bad local data'))
  const repaired = worker(dist, source, new Map(), undefined, damaged)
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
  const missing = worker(dist, source, saved, scope + kill)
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
