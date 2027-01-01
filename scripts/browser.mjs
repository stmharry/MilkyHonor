import { chromium } from 'playwright'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const beacon = /^https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js(?:\/v[a-f0-9]+)?$/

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

// The CDN injects the Web Analytics beacon on public hosts. Always report CSP violations.
export function watchBrowser(page, site, errors) {
  const { origin, href } = new URL(site)
  const publicGame =
    href.startsWith('https://www.stmharry.io/MilkyHonor/') ||
    origin === 'https://honor-of-naiwa.stmharry.io' ||
    origin === 'https://cf.honor-of-naiwa.stmharry.io'
  const reported = (message) => {
    errors.push(message)
    console.error(message)
  }
  page.on('pageerror', (error) => reported(error.message))
  page.on('response', (response) => {
    if (response.request().resourceType() !== 'script') return
    const url = response.url()
    if (publicGame && beacon.test(url)) return
    const source = new URL(url).origin
    if (source !== origin) reported('Unexpected third-party script response from ' + source)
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
