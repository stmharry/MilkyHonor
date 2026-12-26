// Exercise a Pages-style path with two real distributions and a partial CDN rollout.
import { browser } from './browser.mjs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { resolve, extname } from 'node:path'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const [before, after = 'dist'] = process.argv.slice(2)
if (!before) throw Error('Pass the directory of the preceding release as the first argument')
const get = (dir, path) => readFileSync(resolve(dir, path))
const release = (dir) => JSON.parse(get(dir, 'build.json'))
const old = release(before),
  next = release(after)
assert.notEqual(old.version, next.version)
const clips = next.assets.filter((a) => a.path.startsWith('voices/') && a.path.endsWith('.mp3'))
const bank = 'voices/bank.bin'
const voiceDownloads = []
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
  '.webmanifest': 'application/manifest+json',
}
let folder = before,
  bad = false
let corruptDownloads = 0
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname
  if (!path.startsWith(prefix)) return res.writeHead(404).end()
  const file = path.slice(prefix.length) || 'index.html'
  if (file.startsWith('/') || file.includes('..')) return res.writeHead(400).end()
  try {
    // Simulate a proxy that returns the old worker for the lifetime of its URL.
    const sticky = file === 'sw.js' && !req.url.endsWith('?release=' + next.fingerprint)
    const broken = bad && file === (clips.length ? bank : 'art/duel.webp')
    if (broken) corruptDownloads++
    if (!bad && file.startsWith('voices/') && req.url.endsWith('?release=' + next.fingerprint))
      voiceDownloads.push(file)
    const data = broken ? Buffer.from('mixed deployment') : get(sticky ? before : folder, file)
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
const b = await browser()
try {
  const context = await b.newContext({ viewport: { width: 660, height: 360 } })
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
      await page.locator('.ml-back').click()
    }
    await page.locator('.release .ready').waitFor()
    const current = await page.locator('.release').textContent()
    assert.ok(current.includes('v' + version), current)
  }
  await page.goto(site)
  await load(old.version)
  await page.evaluate(() =>
    caches.open('unrelated-cache').then((c) => c.put('/outside', new Response('other app'))),
  )
  folder = after
  bad = true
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
  assert.ok(corruptDownloads > 0)
  await context.setOffline(true)
  await page.goto(site + '?room=0123')
  await load(old.version)
  bad = false
  await context.setOffline(false)
  if (!old.assets.some((e) => e.path === 'play.html')) {
    // Old clients know only the bare script, which is still pinned upstream.
    await page.goto(site + 'play.html')
  } else {
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  }
  await page.waitForFunction(
    (v) => document.querySelector('.release')?.textContent.includes('v' + v),
    next.version,
  )
  await load(next.version)
  assert.equal(
    await page.evaluate(() => navigator.serviceWorker.controller.scriptURL),
    site + 'sw.js?release=' + next.fingerprint,
  )
  await context.setOffline(true)
  await page.goto(site + '?test=upgrade')
  await load(next.version)
  assert.deepEqual(voiceDownloads, clips.length ? [bank] : [])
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
    next.assets.length,
  ])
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
