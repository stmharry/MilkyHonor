import assert from 'node:assert/strict'
import test from 'node:test'
import { privacyHTML } from '../../server/privacy.ts'
import { secure, serveAsset } from '../assets.ts'

async function get(path, fetch = assert.fail, init) {
  return secure(await serveAsset(new Request('https://example.org' + path, init), { fetch }))
}

test('public documents, privacy and release markers', async () => {
  assert.equal(await (await get('/privacy')).text(), privacyHTML)
  assert.equal((await get('/privacy', assert.fail, { method: 'HEAD' })).body, null)
  for (const path of ['/', '/index.html', '/play.html', '/sw.js', '/version.json', '/build.json']) {
    const marker = path.endsWith('.json')
    const response = await get(path + '?x=1', request => {
      assert.equal(request.url, 'https://example.org' + (path === '/' ? '/index.html' : path))
      assert.equal(request.redirect, 'manual')
      assert.equal(request.headers.has('If-None-Match'), !marker)
      return new Response('bytes', { headers: { ETag: '"v"', 'Access-Control-Allow-Origin': '*' } })
    }, { headers: { 'If-None-Match': '"old"' } })
    assert.equal(response.headers.get('Cache-Control'), marker ? 'no-store' : 'no-cache')
    assert.equal(response.headers.has('ETag'), !marker)
    assert.equal(response.headers.has('Access-Control-Allow-Origin'), false)
    assert.equal(response.headers.has('Content-Security-Policy'), path === '/' || path.endsWith('.html'))
    assert.equal(await response.text(), 'bytes')
  }
})

test('game and privacy CSP allow Cloudflare Insights to POST to same-origin /cdn-cgi/rum', async () => {
  const script = 'https://static.cloudflareinsights.com'
  function directives(response) {
    const policy = response.headers.get('Content-Security-Policy')
    assert.ok(policy)
    return policy.split(';').map(part => part.trim()).filter(Boolean)
  }

  for (const path of ['/', '/index.html', '/play.html']) {
    const game = directives(await get(path, () => new Response('game')))
    assert.deepEqual(game.filter(rule => /^(script|connect)-src\b/.test(rule)), [
      `script-src 'self' 'wasm-unsafe-eval' ${script}`,
      "connect-src 'self' http: https: ws: wss:",
    ])
  }

  assert.deepEqual(directives(await get('/privacy')), [
    "default-src 'none'", "base-uri 'none'", "frame-ancestors 'none'",
    "img-src 'self'", "font-src 'self'", "style-src 'unsafe-inline'",
    `script-src ${script}`, "connect-src 'self' https://cloudflareinsights.com",
  ])
})

test('privacy explains cookieless Web Analytics in each language', async () => {
  const html = await (await get('/privacy')).text()
  for (const [locale, disclosure] of [
    ['tw', /Cloudflare Web Analytics.*網頁效能與可靠性.*不使用 Cookie，也不追蹤個別訪客/],
    ['en', /Cloudflare Web Analytics.*page performance and reliability without using cookies or tracking individual visitors/],
    ['cn', /Cloudflare Web Analytics.*网页性能与可靠性.*不使用 Cookie，也不跟踪单个访客/],
  ]) {
    const article = html.split(`<article id="${locale}"`)[1]?.split('</article>')[0]
    assert.match(article, disclosure)
  }
})

test('reject invalid paths, redirects, missing files and writes', async () => {
  for (const path of ['/private.json', '/assets/%2esecret.js', '/assets%2fa.js', '/art/a%5cb.png',
    '/assets/a%252fb.js', '/models/a.glb', '/api/account.json', '/assets/a.map', '/art//a.png']) {
    assert.equal((await get(path)).status, 404)
  }
  assert.equal((await get('/assets/%zz.js')).status, 400)
  assert.equal((await get('/', assert.fail, { method: 'POST' })).status, 405)
  for (const status of [302, 404]) {
    const result = await get('/assets/a.js', () => new Response('fallback', { status }))
    assert.equal(result.status, 404)
    assert.equal(result.body, null)
  }
})

test('forward only asset validators and ranges, preserve metadata and HEAD', async () => {
  const headers = { Cookie: 'a=b', Authorization: 'secret', 'X-Client': 'fake', Range: 'bytes=0-1' }
  const response = await get('/audio/a.mp3', request => {
    assert.deepEqual([...request.headers], [['range', 'bytes=0-1']])
    return new Response('ab', { status: 206, headers: { 'Content-Range': 'bytes 0-1/3' } })
  }, { headers })
  assert.equal(response.status, 206)
  assert.equal(response.headers.get('Content-Range'), 'bytes 0-1/3')
  assert.equal(await response.text(), 'ab')
  const head = await get('/assets/app-abcdefgh.js', request => {
    assert.equal(request.method, 'HEAD')
    assert.equal(request.headers.has('Range'), false)
    return new Response(null, { status: 304 })
  }, { method: 'HEAD', headers })
  assert.equal(head.status, 304)
  assert.match(head.headers.get('Cache-Control'), /immutable/)
  assert.equal(head.body, null)
})

test('secure retains distinct cookies and route cache policy', () => {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  headers.append('Set-Cookie', 'a=b')
  headers.append('Set-Cookie', 'c=d')
  const result = secure(new Response(null, { headers })).headers
  assert.deepEqual(result.getSetCookie(), ['a=b', 'c=d'])
  assert.equal(result.get('Cache-Control'), 'no-store')
  assert.equal(result.get('X-Frame-Options'), 'DENY')
  assert.ok(result.has('Strict-Transport-Security'))
})
