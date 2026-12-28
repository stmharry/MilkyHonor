import { openPractice } from './match-hub.mjs'
import { setPlayMode } from './menu-actions.mjs'
// Drive the built app, including its real service worker. An inventory alone
// cannot prove that Vite can import a panel's JavaScript and styles offline.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { playTest } from './play-test.mjs'

if (process.env.SITE) throw Error('Use the local release for the offline chunk test')
const release = JSON.parse(readFileSync(join(process.env.DIST || 'dist', 'build.json')))
const layers = ['engine', 'player', 'lobby', 'draft', 'aram-draft', 'screens', 'broadcast', 'coverage', 'match', 'game', 'pad-ui']
const chunks = Object.fromEntries(
  layers.map((layer) => {
    const entries = release.assets.filter(
      ({ path }) => path.startsWith('assets/' + layer + '-') && path.endsWith('.js'),
    )
    assert.equal(entries.length, 1, layer + ' must have its own entry')
    return [layer, entries[0].path]
  }),
)

await playTest(
  'split-check',
  async ({ page, context, site, tap, ready, shot, game }) => {
    page.setDefaultTimeout(35000)
    page.on('requestfailed', (request) =>
      console.log('Unserved', request.url(), request.failure()?.errorText),
    )
    const loaded = async () => {
      const paths = await page.evaluate(() =>
        performance.getEntriesByType('resource').map((entry) => new URL(entry.name).pathname),
      )
      return layers.filter((layer) => paths.some((p) => p.endsWith('/' + chunks[layer])))
    }
    const home = async () => {
      await page.locator('#menu [data-act=battlefields]').waitFor()
      await ready()
    }
    const exit = async (selector) => {
      console.log('Checking offline panel', selector)
      await ready()
      await tap(selector)
      await home()
    }

    await page.locator('.release .ready').waitFor()
    assert.deepEqual(await loaded(), ['engine', 'player'], 'home eagerly fetched a feature')
    const cached = await page.evaluate(
      async (paths) => {
        return Promise.all(paths.map(async (path) => !!(await caches.match(path))))
      },
      release.assets.filter((a) => /\.(css|js)$/.test(a.path)).map((a) => a.path),
    )
    assert.ok(cached.length && cached.every(Boolean), 'a script or style was not precached')
    // Some browser builds still expose navigator.onLine after a reload in
    // offline mode. Close the origin as well so no fallback can reach it.
    await game.close()
    assert.equal(game.server.listening, false)
    await context.setOffline(true)
    await page.goto(site + '?spectate=1&server=wss%3A%2F%2Fexample.invalid%2Fws')
    await page.locator('[data-cast-exit]').waitFor()
    await ready()
    assert.deepEqual(await loaded(), ['broadcast'], 'the TV loaded player-only features')
    await exit('[data-cast-exit]')
    await page.goto(site + '?test=split&server=wss%3A%2F%2Fexample.invalid%2Fws')
    await home()
    await page.locator('.release .ready').waitFor()
    assert.deepEqual(await loaded(), ['engine', 'player'])
    assert.equal(await page.evaluate(() => !!navigator.serviceWorker.controller), true)
    await tap('#menu .tools [data-meta=prep]')
    await page.locator('.mh-meta[open]').waitFor()
    await exit('.mh-meta .close')
    await tap('[data-act=rooms]')
    await exit('.ml-back')
    await openPractice(page)
    await exit('.bp [data-exit]')
    await tap('[data-act=battlefields]')
    await tap('[data-mode=aram]')
    await setPlayMode(page, 'solo')
    await tap('.launch[data-act=play]')
    await tap('[data-aram-back]')
    await page.locator('.battlefields').waitFor()
    assert.deepEqual(await loaded(), ['engine', 'player', 'lobby', 'draft', 'aram-draft', 'screens'])
    await tap('[data-mode=duel]')
    await tap('.launch[data-act=play]')
    await page.locator('#match .mc-r').waitFor()
    await ready()
    assert.deepEqual(
      await loaded(),
      layers.filter((k) => k !== 'broadcast' && k !== 'coverage' && k !== 'pad-ui'),
    )
    const control = await page.locator('.mc-r').boundingBox()
    assert(control && control.width >= 35 && control.height >= 35, 'missing match CSS')
    await tap('.mc-r')
    await page.locator('.mc-r.mc-cooling').waitFor()
    await shot('offline-cast')
    // The lazy controller guide must work even when the user pairs a
    // controller for the first time after the origin has disappeared.
    await page.evaluate(() => {
      const pad = {
        connected: true,
        index: 0,
        mapping: 'standard',
        id: 'Joy-Con (L/R)',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 16 }, () => ({ value: 0, pressed: false })),
      }
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] })
      window.dispatchEvent(new Event('gamepadconnected'))
    })
    await page.locator('.mh-root .pad-badge').waitFor()
    await page.waitForFunction(() => document.querySelector('.mc-q kbd')?.textContent === 'R')
    assert.ok((await loaded()).includes('pad-ui'))
    await tap('.pad-badge')
    await tap('[data-pad-check]')
    await page.locator('.pad-orbit').first().waitFor()
    await shot('offline-gamepad')
    await tap('.pad-guide [data-dismiss]')
    await page.locator('.pad-guide').waitFor({ state: 'detached' })
    console.log(
      'All',
      cached.length,
      'JS/CSS assets cached. Offline Home, TV, prep, rooms, draft, bridge draw, duel cast and first gamepad connection passed.',
    )
  },
  [844, 390],
  process.env.MOBILE_WEBKIT === '1',
)
