import { chromium } from 'playwright'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export function browser() {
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
      '--disable-dev-shm-usage',
      '--num-raster-threads=2',
      '--disable-background-timer-throttling',
    ],
  })
}
