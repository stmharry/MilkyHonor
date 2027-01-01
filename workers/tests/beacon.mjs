import assert from 'node:assert/strict'
import { browser as launch, watchBrowser } from '../../scripts/browser.mjs'
import { runtime } from './runtime.mjs'
import { accountOrigins } from '../../src/account-types.ts'

// Serve the compiled Workers and intercept the simulated analytics script
// and its POST in Chromium. Never send test data to a real collector.
const { mf } = await runtime({ secrets: { STAGE: 'production' } })
let browser
try {
  browser = await launch()
  console.log('Chromium', browser.version(), 'local fixtures only')
  const context = await browser.newContext({ serviceWorkers: 'block' })
  await context.routeWebSocket('**/*', (sock) => sock.close())
  await context.addInitScript(() => {
    window.violations = []
    document.addEventListener('securitypolicyviolation', (e) =>
      window.violations.push([e.effectiveDirective, e.blockedURI]),
    )
  })
  const scriptURL = 'https://static.cloudflareinsights.com/beacon.min.js/v1234abcd'
  for (const host of accountOrigins)
    for (const path of ['/', '/play.html', '/privacy']) {
      const collectURL = host + '/cdn-cgi/rum'
      const page = await context.newPage()
      const errors = []
      watchBrowser(page, host + path, errors)
      let script = 0,
        post = 0
      const response = await mf.dispatchFetch(host + path)
      assert.equal(response.status, 200)
      const csp = response.headers.get('content-security-policy')
      assert(csp)
      const html = (await response.text()).replace(/<\/head>/i, `<script defer src="${scriptURL}"></script></head>`)
      await page.route('**/*', async (route) => {
        const req = route.request()
        if (req.url() === host + path)
          return route.fulfill({
            status: 200,
            contentType: 'text/html',
            headers: { 'Content-Security-Policy': csp },
            body: html,
          })
        if (req.url() === scriptURL) {
          script++
          return route.fulfill({
            contentType: 'application/javascript',
            body: 'fetch("/cdn-cgi/rum",{method:"POST",body:"fixture"}).then(r=>window.rumResult=r.status).catch(()=>window.rumResult=-1)',
          })
        }
        if (req.url() === collectURL && req.method() === 'POST') {
          post++
          return route.fulfill({ status: 204, body: '' })
        }
        if (req.url().startsWith(host + '/')) {
          const asset = await mf.dispatchFetch(req.url())
          return route.fulfill({
            status: asset.status,
            headers: Object.fromEntries(asset.headers),
            body: Buffer.from(await asset.arrayBuffer()),
          })
        }
        return route.abort()
      })
      await page.goto(host + path, { waitUntil: 'load', timeout: 15000 })
      await page.waitForFunction(() => window.rumResult || window.violations.length, null, { timeout: 10000 })
      if (path !== '/privacy')
        await page.waitForFunction(() => document.querySelector('#menu:not([hidden])') !== null, null, {
          timeout: 10000,
        })
      const actual = await page.evaluate(() => [window.rumResult, window.violations])
      assert.deepEqual(actual, [204, []])
      assert.deepEqual([script, post], [1, 1])
      assert.deepEqual(errors, [])
      console.log(host + path, 'script 1, POST 204, CSP violations 0')
      await page.close()
    }
} finally {
  await browser?.close()
  await mf.dispose()
}
