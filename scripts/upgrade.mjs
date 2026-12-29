// Exercise a Pages-style path with two real distributions and a partial CDN rollout.
import { browser } from './browser.mjs'
import { setPlayMode } from './menu-actions.mjs'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { resolve, extname } from 'node:path'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { devices, webkit } from 'playwright'
const [before, after = 'dist'] = process.argv.slice(2)
if (!before) throw Error('Pass the directory of the preceding release as the first argument')
const get = (dir, path) => readFileSync(resolve(dir, path))
const release = (dir) => JSON.parse(get(dir, 'build.json'))
const old = release(before),
  next = release(after)
assert.notEqual(old.version, next.version)
const clips = next.assets.filter((a) => a.path.startsWith('voices/') && a.path.endsWith('.mp3'))
const bank = 'voices/bank.bin'
const replacement = new Map()
const voiceDownloads = []
const songDownloads = []
const kept = new Set(next.assets.filter(file =>
  old.assets.some(a => a.path === file.path && a.sha256 === file.sha256 && !a.optional)
).map(file => file.path))
const redownloaded = new Set()
const optional = next.assets.filter(a=>a.optional && a.path.startsWith('audio/'))
// Users upgrading from an all-offline release already have some extended
// tracks. Later releases should carry only tracks that were really heard.
const heard = old.assets.find(a=>a.optional && optional.some(f=>f.path===a.path && f.sha256===a.sha256))
// A previously heard song may have a different performance at the same path.
const newMasters = optional.filter((file) =>
  old.assets.some((a) => a.optional && a.path === file.path && a.sha256 !== file.sha256),
)
// The worker verifies the release marker at install time, but only reads it live.
const expected = next.assets.filter(a => a.path !== 'version.json' && (!a.optional ||
  old.assets.some(o=>o.path===a.path && o.sha256===a.sha256 && (!o.optional || o===heard))))
const prefix = '/MilkyHonor/'
const types = {
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.html': 'text/html',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.bin': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.webmanifest': 'application/manifest+json',
}
let folder = before
let bad
let staleSong = ''
let unreachable = false
let corruptDownloads = 0
const server = createServer((req, res) => {
  if (unreachable) return res.writeHead(503, { 'Cache-Control': 'no-store' }).end()
  const path = new URL(req.url, 'http://127.0.0.1').pathname
  if (!path.startsWith(prefix)) return res.writeHead(404).end()
  const file = path.slice(prefix.length) || 'index.html'
  if (file.startsWith('/') || file.includes('..')) return res.writeHead(400).end()
  try {
    if (replacement.size) {
      const data = replacement.get(file)
      if (!data) return res.writeHead(404).end()
      return res
        .writeHead(200, { 'Content-Type': types[extname(file)], 'Cache-Control': 'no-store' })
        .end(data)
    }
    // Simulate a proxy that returns the old worker for the lifetime of its URL.
    const sticky = file === 'sw.js' && !req.url.endsWith('?release=' + next.fingerprint)
    const broken = file === bad
    if (broken) corruptDownloads++
    if (!bad && file.startsWith('voices/') && req.url.endsWith('?release=' + next.fingerprint))
      voiceDownloads.push(file)
    if (!bad && folder===after && kept.has(file) && req.url.endsWith('?release=' + next.fingerprint))
      redownloaded.add(file)
    if (folder===after && optional.some(a=>a.path===file)) songDownloads.push(file)
    const data = broken ? Buffer.from('mixed deployment') : get(sticky || staleSong === file ? before : folder, file)
    res
      .writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain', 'Cache-Control': 'no-store' })
      .end(data)
  } catch {
    res.writeHead(404).end()
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const site = 'http://127.0.0.1:' + server.address().port + prefix
const mobile = process.env.MOBILE_WEBKIT === '1'
const b = mobile
  ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
  : await browser()
try {
  console.log('upgrade', b.browserType().name(), b.version())
  const viewport = { width: 660, height: 360 }
  const context = await b.newContext({
    ...(mobile ? { ...devices['iPhone 13'], screen: viewport } : {}),
    viewport,
    hasTouch: true,
  })
  // A browser's emulated network switch may leave its worker online.
  // Refuse every origin fetch as well, including requests for earlier files.
  async function disconnect(value) {
    unreachable = value
    await context.setOffline(value)
  }
  const page = await context.newPage()
  page.setDefaultTimeout(35000)
  const load = async (version) => {
    // Since 0.5 a valid invitation goes directly to the room screen, which
    // hides the menu. Check its code before returning to the ready marker.
    if (
      new URL(page.url()).searchParams.has('room') &&
      version.localeCompare('0.5.0', 'en', { numeric: true }) >= 0
    ) {
      const code = page.locator('.ml-join input')
      await code.waitFor()
      assert.equal(await code.inputValue(), '0123')
      await page.locator('#loading').waitFor({ state: 'hidden' })
      if (mobile) await page.locator('.ml-back').tap()
      else await page.locator('.ml-back').click()
      await page.locator('#menu [data-act=battlefields],#menu [data-act=play]').first().waitFor()
    }
    try {
      await page.locator('.release .ready').waitFor()
    } catch (error) {
      console.error(
        'Missing offline readiness for',
        version,
        await page.evaluate(() => ({
          document: document.querySelector('meta[name=milky-build]')?.content,
          release: document.querySelector('.release')?.innerText,
          controller: navigator.serviceWorker.controller?.scriptURL,
          state: navigator.serviceWorker.controller?.state,
          page: document.body.dataset.page,
        })),
      )
      throw error
    }
    const current = await page.locator('.release').textContent()
    assert.ok(current.includes('v' + version), current)
  }
  await page.goto(site)
  await load(old.version)
  for (const file of [heard, ...newMasters].filter(Boolean)) {
    const played=await page.evaluate(async path=>{
      const response=await fetch(path,{headers:{Range:'bytes=0-7'}})
      return [response.status, (await response.arrayBuffer()).byteLength]
    },file.path)
    assert.deepEqual(played,[206,8])
  }
  const active = await page.evaluate(() => navigator.serviceWorker.controller.scriptURL)
  await page.evaluate(() =>
    caches.open('unrelated-cache').then((c) => c.put('/outside', new Response('other app'))),
  )
  folder = after
  // A resource that can be verified locally should never hit this broken CDN.
  const chunks = next.assets.filter((a) => /^assets\/match-.*\.js$/.test(a.path) && !kept.has(a.path))
  for (const file of [...chunks.map((a) => a.path), clips.length && !kept.has(bank) ? bank : 'play.html']) {
    bad = file
    const downloads = corruptDownloads
    const refused = await page.evaluate(async (newId) => {
      const r = await navigator.serviceWorker.getRegistration()
      const tried = new Promise((resolve) =>
        r.addEventListener(
          'updatefound',
          () => {
            const sw = r.installing
            sw.addEventListener('statechange', () => {
              if (['redundant', 'activated'].includes(sw.state)) resolve(sw.state)
            })
          },
          { once: true },
        ),
      )
      await navigator.serviceWorker.register('./sw.js?release=' + newId, {
        scope: './',
        updateViaCache: 'none',
      })
      return tried
    }, next.fingerprint)
    assert.equal(refused, 'redundant')
    assert.ok(corruptDownloads > downloads, file + ' was not exercised')
    assert.equal(await page.evaluate(() => navigator.serviceWorker.controller.scriptURL), active)
    const staged = 'milky-honor/' + site + '/' + next.revision + '-' + next.fingerprint
    assert.equal(await page.evaluate((key) => caches.has(key), staged), false, 'abandoned partial cache')
  }
  await disconnect(true)
  await page.goto(site + '?room=0123')
  await load(old.version)
  bad = undefined
  await disconnect(false)
  if (!old.assets.some((e) => e.path === 'play.html')) {
    // Old clients know only the bare script, which is still pinned upstream.
    await page.goto(site + 'play.html')
  } else {
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  }
  // The new room invitation route mounts directly into the lobby. The Home
  // version label only exists after leaving it. Require the new navigation
  // and its actual hashed entry before exercising the invitation again.
  const entry = get(after, 'index.html')
    .toString()
    .match(/src="\.\/(assets\/index-[^"]+\.js)"/)?.[1]
  assert.ok(entry)
  await page.waitForFunction(
    (url) => Array.from(document.scripts).some((s) => s.type === 'module' && s.src === url),
    new URL(entry, site).href,
  )
  await load(next.version)
  assert.equal(
    await page.evaluate(() => navigator.serviceWorker.controller.scriptURL),
    site + 'sw.js?release=' + next.fingerprint,
  )
  const available = await page.evaluate(
    async (key) => {
      const cache = await caches.open(key)
      return (await cache.keys()).map((request) => request.url).sort()
    },
    'milky-honor/' + site + '/' + next.revision + '-' + next.fingerprint,
  )
  assert.deepEqual(available, expected.map(({ path }) => new URL(path, site).href).sort())
  assert.deepEqual(songDownloads, [],'upgrading should never fetch optional music')
  console.log(expected.filter(a=>a.optional).length,'extended tracks reused locally, no music pack downloads')
  await disconnect(true)
  await page.goto(site + '?test=upgrade')
  await load(next.version)
  for(const file of expected.filter(a=>a.optional)){
    const result=await page.evaluate(async path=>{
      const response=await fetch(path,{headers:{Range:'bytes=-13'}})
      return [response.status,...new Uint8Array(await response.arrayBuffer())]
    },file.path)
    assert.deepEqual(result,[206,...get(after,file.path).subarray(-13)])
  }
  assert.deepEqual(voiceDownloads, clips.length && !kept.has(bank) ? [bank] : [])
  assert.deepEqual([...redownloaded], [])
  console.log('Verified unchanged assets remained local, including the voice bank when identical')
  if (clips.length) {
    const clip = clips[0]
    const result = await page.evaluate(async (path) => {
      const response = await fetch(path, { headers: { Range: 'bytes=0-15' } })
      const audio = new Audio(path)
      audio.muted = true
      await audio.play()
      audio.pause()
      return [
        response.status,
        response.headers.get('Content-Type'),
        response.headers.get('Content-Range'),
        Array.from(new Uint8Array(await response.arrayBuffer())),
      ]
    }, clip.path)
    assert.deepEqual(result, [
      206,
      'audio/mpeg',
      'bytes 0-15/' + clip.bytes,
      Array.from(get(after, clip.path).subarray(0, 16)),
    ])
  }
  const scope = await page.evaluate(async () => {
    const keys = await caches.keys()
    const root = await navigator.serviceWorker.getRegistration()
    const current = keys.filter((k) => k.startsWith('milky-honor/'))
    return [
      root.scope,
      keys.includes('unrelated-cache'),
      current.length,
      current[0],
      (await (await caches.open(current[0])).keys()).length,
    ]
  })
  assert.deepEqual(scope, [
    site,
    true,
    1,
    'milky-honor/' + site + '/' + next.revision + '-' + next.fingerprint,
    expected.length,
  ])
  if (newMasters.length) {
    // Never serve a retired recording under a new title, even if a CDN
    // briefly answers the new URL with the previous performance.
    const request = (file) => page.evaluate(async (path) => {
      const reply = await fetch(path)
      if (reply.status !== 200) return reply.status
      const hash = await crypto.subtle.digest('SHA-256', await reply.arrayBuffer())
      return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
    }, file.path)
    for (const file of newMasters) assert.equal(await request(file), 503)
    await disconnect(false)
    const first = newMasters[0]
    staleSong = first.path
    assert.equal(await request(first), 503)
    staleSong = ''
    for (const file of newMasters) assert.equal(await request(file), file.sha256)
    assert.deepEqual(songDownloads, [first.path, ...newMasters.map(f => f.path)])
    await disconnect(true)
    for (const file of newMasters) assert.equal(await request(file), file.sha256)
    console.log(newMasters.length, 'replaced masters retired. Stale audio rejected, verified downloads replayed offline.')
  }
  if (chunks.length) {
    const unavailable = []
    page.on('pageerror', (error) => unavailable.push(error.message))
    page.on('requestfailed', (r) => {
      if (
        /\/(assets|audio|art|voices|portraits|fonts)\//.test(r.url()) &&
        !r.failure()?.errorText.includes('ABORTED')
      )
        unavailable.push(r.url())
    })
    // Simulate a new branch deployment while an old tab is still drafting.
    // Its new shell has no old modules. No request for the previous release
    // can succeed over the network once this replacement is active.
    await page.locator('[data-act=battlefields]').click()
    await page.locator('[data-mode=aram]').click()
    await setPlayMode(page, 'solo')
    await page.locator('.launch[data-act=play]').click()
    await page.locator('[data-aram-prep]').waitFor()
    const modules = '/assets/(screens|game|match)-'
    const imports = () =>
      page.evaluate(
        (pattern) =>
          performance
            .getEntriesByType('resource')
            .filter((entry) => new RegExp(pattern).test(entry.name) && entry.name.endsWith('.js'))
            .map((entry) => entry.name),
        modules,
      )
    assert.deepEqual(await imports(), [])
    await disconnect(false)
    const version = '99.0.0'
    const script = 'assets/next-entry.js'
    const html = '<title>Next release</title><script type=module src="./' + script + '"></script>'
    const boot =
      'navigator.serviceWorker.controller.postMessage({type:"using",version:"' +
      version +
      '",entry:import.meta.url.split("?")[0]})'
    replacement.set('index.html', Buffer.from(html))
    replacement.set(script, Buffer.from(boot))
    const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
    const assets = [...replacement].map(([path, bytes]) => ({
      path,
      bytes: bytes.length,
      sha256: digest(bytes),
    }))
    const fingerprint = digest(JSON.stringify(assets)).slice(0, 20)
    const fixture = JSON.stringify({ version, revision: 'upgrade-test', fingerprint, assets })
    replacement.set('build.json', Buffer.from(fixture))
    replacement.set('version.json', Buffer.from(JSON.stringify({version, fingerprint})))
    replacement.set(
      'sw.js',
      Buffer.from(readFileSync('scripts/worker.js', 'utf8').replace('__INVENTORY__', fixture)),
    )
    await page.evaluate(
      (id) =>
        navigator.serviceWorker
          .register('./sw.js?release=' + id, { scope: './', updateViaCache: 'none' })
          .then(() => true),
      fingerprint,
    )
    await page.waitForFunction(
      (id) => navigator.serviceWorker.controller?.scriptURL.endsWith(id),
      fingerprint,
    )
    await disconnect(true)
    // A fresh tab on the replacement must not retire the files needed by
    // the draft, even if it is the only tab left using the previous game.
    const sibling = await context.newPage()
    await sibling.goto(site)
    assert.equal(await sibling.title(), 'Next release')
    await sibling.waitForFunction(async (key) => {
      const pins = await caches.open(key)
      const releases = await Promise.all((await pins.keys()).map(async (k) => (await pins.match(k)).text()))
      return new Set(releases).size === 2
    }, 'milky-honor-tabs/' + site)
    await sibling.close()
    await page.bringToFront()
    await page.locator('[data-aram-prep]').click()
    await page.locator('.mh-prep header .close').click()
    await page.locator('[data-aram-start]').click()
    await page.locator('.mh-root.mh-aram').waitFor()
    assert.equal((await imports()).length, 3)
    const ranges = await page.evaluate(async () => {
      const image = new Image()
      image.src = './portraits/frog.webp'
      await image.decode()
      const clip = await fetch('./voices/frog/kill.mp3', { headers: { Range: 'bytes=8-15' } })
      return [image.naturalWidth > 0, clip.status, (await clip.arrayBuffer()).byteLength]
    })
    assert.deepEqual(ranges, [true, 206, 8])
    assert.deepEqual(unavailable, [])
    await page.reload()
    await page.waitForFunction(
      async () =>
        document.title === 'Next release' &&
        (await caches.keys()).filter((k) => k.startsWith('milky-honor/')).length === 1,
    )
    const keys = await page.evaluate(() => caches.keys())
    assert(keys.includes('unrelated-cache'))
    assert(keys.includes('milky-honor/' + site + '/upgrade-test-' + fingerprint))
    console.log(
      'A draft survived an update and a new offline tab. Previous prep, match, simulation, portraits and ranged audio loaded offline and retired on reload.',
    )
  }
  console.log(
    'Passed',
    old.version,
    'to',
    next.version,
    'including sticky worker recovery, mixed-CDN rejection, scoped cache cleanup and offline invitation navigation',
    clips.length ? 'plus single-bank install and offline voice playback' : '',
  )
} finally {
  await b.close()
  server.closeAllConnections()
  server.close()
}
