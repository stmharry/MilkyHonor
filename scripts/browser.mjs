import { chromium } from 'playwright'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const webkitBlock =
  /^Refused to load https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js\/v[a-f0-9]+ because it does not appear in the script-src directive of the Content Security Policy\.$/
const chromiumBlock =
  /^Loading the script 'https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js\/v[a-f0-9]+' violates the following Content Security Policy directive: "script-src 'self'(?: 'wasm-unsafe-eval')?"/

// The app may still probe its account API during a simulated outage.
// Allow one unavailable account check only while this page boots offline.
const offlineBoots = new WeakSet()
export async function reloadOffline(page, ready) {
  await page.context().setOffline(true)
  offlineBoots.add(page)
  try {
    const response = await page.reload()
    await ready()
    return response
  } finally {
    offlineBoots.delete(page)
  }
}

// The public site's CDN may append its analytics tag to navigations. The
// game's self-only script policy must block that tag. Treat an actual load,
// every other CSP violation and every runtime error as failures.
export function watchBrowser(page, site, errors) {
  const origin = new URL(site).origin
  const reported = (message) => {
    errors.push(message)
    console.error(message)
  }
  page.on('pageerror', (error) => reported(error.message))
  page.on('response', (response) => {
    if (response.request().resourceType() === 'script' && new URL(response.url()).origin !== origin)
      reported('Unexpected third-party script response from ' + new URL(response.url()).origin)
  })
  page.on('console', (entry) => {
    if (entry.type() !== 'error') return
    const message = entry.text()
    if (
      (message === 'Failed to load resource: net::ERR_INTERNET_DISCONNECTED' ||
        message === 'Failed to load resource: WebKit encountered an internal error') &&
      entry.location().url === origin + '/auth/status' &&
      offlineBoots.delete(page)
    ) {
      console.log('The offline account check could not reach its host')
      return
    }
    if (
      site.startsWith('https://www.stmharry.io/MilkyHonor/') &&
      (webkitBlock.test(message) ||
        (chromiumBlock.test(message) && message.endsWith('The action has been blocked.')))
    ) {
      console.log('Self-only script policy blocked the edge analytics tag')
      return
    }
    reported(message)
  })
}

export function browser({ softwareCompositing = false } = {}) {
  let executablePath = process.env.CHROMIUM
  const cache = join(homedir(), '.cache', 'ms-playwright')
  if (!executablePath && !existsSync(chromium.executablePath()) && existsSync(cache)) {
    executablePath = readdirSync(cache)
      .filter((p) => p.startsWith('chromium_headless_shell-'))
      .sort()
      .reverse()
      .map((p) => join(cache, p, 'chrome-headless-shell-linux64', 'chrome-headless-shell'))
      .find(existsSync)
  }
  return chromium.launch({
    executablePath,
    headless: true,
    args: [
      '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader',
      ...(softwareCompositing ? ['--disable-gpu-compositing'] : []),
      '--disable-dev-shm-usage',
      '--num-raster-threads=2',
      '--disable-background-timer-throttling',
    ],
  })
}
