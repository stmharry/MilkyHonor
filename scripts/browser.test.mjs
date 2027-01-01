import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import { reloadOffline, watchBrowser } from './browser.mjs'

const site = 'https://www.stmharry.io/MilkyHonor/'
const beacon = 'https://static.cloudflareinsights.com/beacon.min.js/v1234abcd'
const webkit =
  'Refused to load ' +
  beacon +
  ' because it does not appear in the script-src directive of the Content Security Policy.'
const chromium = `Loading the script '${beacon}' violates the following Content Security Policy directive: "script-src 'self'". The action has been blocked.`

function report(page, message, url = '') {
  page.emit('console', { type: () => 'error', text: () => message, location: () => ({ url }) })
}

test('only one local account probe may miss during an intentional offline boot', async (t) => {
  t.mock.method(console, 'log', () => {})
  t.mock.method(console, 'error', () => {})
  const page = new EventEmitter()
  const errors = []
  const origin = 'http://127.0.0.1:7865'
  const url = origin + '/auth/status'
  const message = 'Failed to load resource: net::ERR_INTERNET_DISCONNECTED'
  watchBrowser(page, origin, errors)
  report(page, message, url)
  assert.deepEqual(errors, [message])
  page.context = () => ({ setOffline: async (offline) => assert.equal(offline, true) })
  page.reload = async () => {
    report(page, message, origin + '/assets/main.js')
    report(page, message, 'https://unrelated.invalid/auth/status')
    report(page, 'Failed to load resource: net::ERR_FAILED', url)
    assert.equal(errors.length, 4)
    report(page, message, url)
    assert.equal(errors.length, 4)
    report(page, message, url)
    assert.equal(errors.length, 5)
  }
  await reloadOffline(page, async () => {})
  const webkitOffline = 'Failed to load resource: WebKit encountered an internal error'
  page.reload = async () => {
    report(page, webkitOffline, origin + '/models/showcase/mai.glb')
    report(page, webkitOffline, url)
    report(page, webkitOffline, url)
  }
  await reloadOffline(page, async () => {})
  assert.deepEqual(errors.slice(5), [webkitOffline, webkitOffline])
  page.reload = async () => { throw new Error('Navigation failed') }
  await assert.rejects(reloadOffline(page, async () => {}), /Navigation failed/)
  report(page, message, url)
  assert.equal(errors.length, 8)
})

function script(page, url) {
  page.emit('response', { url: () => url, request: () => ({ resourceType: () => 'script' }) })
}

test('public hosts permit only the injected beacon and report CSP failures', (t) => {
  t.mock.method(console, 'error', () => {})
  for (const url of [site, 'https://honor-of-naiwa.stmharry.io/', 'https://cf.honor-of-naiwa.stmharry.io/']) {
    const page = new EventEmitter()
    const errors = []
    watchBrowser(page, url, errors)
    script(page, beacon)
    script(page, 'https://static.cloudflareinsights.com/beacon.min.js')
    assert.deepEqual(errors, [])
    report(page, webkit)
    report(page, chromium)
    assert.deepEqual(errors, [webkit, chromium])
  }
})

test('an actual third-party response, other violations and uncaught errors still fail', (t) => {
  t.mock.method(console, 'error', () => {})
  const page = new EventEmitter()
  const errors = []
  watchBrowser(page, site, errors)
  const other = webkit.replace('beacon.min.js', 'other.js')
  const directive = webkit.replace('script-src', 'connect-src')
  report(page, other)
  report(page, directive)
  page.emit('pageerror', new Error(webkit))
  script(page, beacon.replace('beacon.min.js', 'other.js'))
  assert.deepEqual(errors, [
    other,
    directive,
    webkit,
    'Unexpected third-party script response from https://static.cloudflareinsights.com',
  ])
  const local = new EventEmitter()
  const localErrors = []
  watchBrowser(local, 'http://127.0.0.1:7865/', localErrors)
  report(local, webkit)
  script(local, beacon)
  assert.deepEqual(localErrors, [webkit, 'Unexpected third-party script response from https://static.cloudflareinsights.com'])
})
