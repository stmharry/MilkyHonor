// Exercise the production client against two real manifests and an isolated
// authoritative host. The second release changes the page without a version bump.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { devices, webkit } from 'playwright'
import { browser } from './browser.mjs'
import { setPlayMode } from './menu-actions.mjs'
import { createHost } from '../server/http.ts'
import { Game } from '../src/sim/game.ts'
import { itemList } from '../src/sim/items.ts'

if (process.env.SITE) throw Error('Use a local build for the release switch test')
const dir = mkdtempSync(join(tmpdir(), 'milky-updates-'))
const dist = join(dir, 'dist')
const out = resolve(process.env.SHOTS || 'test-results/updates')
const mobile = process.env.MOBILE_WEBKIT === '1'
const viewport = { width: 844, height: 390 }
const report = (folder) => JSON.parse(readFileSync(join(folder, 'build.json')))
const first = report('dist')
const files = ['index.html', 'play.html', 'sw.js', 'build.json', 'version.json']
const active = new Map()
let finish = false
const game = createHost(
  dist,
  (options) => {
    const sim = new Game({ ...options, seed: 234 })
    const step = sim.step.bind(sim)
    sim.step = () => {
      step()
      if (!finish) return
      finish = false
      const w = sim.world
      sim.down(
        w.units.find((u) => u.kind === 'crystal' && u.team === 1),
        w.roster.find((u) => u.team === 0),
      )
    }
    return sim
  },
  new Set(itemList.map((i) => i.id)),
)

function deploy(hot, staleHTML = false) {
  for (const name of files) {
    if (staleHTML && name.endsWith('.html')) continue
    writeFileSync(join(dist, name), hot ? active.get(name) : readFileSync(join('dist', name)))
  }
}

let b
try {
  mkdirSync(out, { recursive: true })
  // A verification checkout can link to a shared build. Copy its contents
  // so the simulated hotfix cannot rewrite the original release.
  cpSync('dist', dist, { recursive: true, dereference: true })
  mkdirSync(join(dir, 'scripts'))
  cpSync('scripts/worker.js', join(dir, 'scripts/worker.js'))
  cpSync('package.json', join(dir, 'package.json'))
  const index = join(dist, 'index.html')
  writeFileSync(index, readFileSync(index, 'utf8').replace('<body>', '<body data-hotfix="1">'))
  execFileSync(process.execPath, [resolve('scripts/offline.mjs')], { cwd: dir })
  const second = report(dist)
  assert.equal(second.version, first.version)
  assert.notEqual(second.fingerprint, first.fingerprint)
  for (const file of files) active.set(file, readFileSync(join(dist, file)))
  game.server.listen(0, '127.0.0.1')
  await once(game.server, 'listening')
  const site = 'http://127.0.0.1:' + game.server.address().port + '/'
  b = mobile
    ? await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
    : await browser()
  console.log(b.browserType().name(), b.version(), site, first.version, 'two fingerprints')
  const errors = []
  const navs = new Map()
  const contexts = []
  async function open(path = '', worker = false, hook) {
    const ctx = await b.newContext({
      ...(mobile ? { ...devices['iPhone 13'], screen: viewport } : {}),
      viewport,
      hasTouch: true,
      serviceWorkers: worker ? 'allow' : 'block',
    })
    contexts.push(ctx)
    // Browsers normally trust loopback HTTP. Exercise the LAN path on
    // localhost without a worker, then run unmodified worker checks below.
    await ctx.addInitScript((enable) => {
      if (!enable) {
        Object.defineProperty(navigator, 'serviceWorker', { value: undefined })
        Object.defineProperty(window, 'isSecureContext', { value: false })
      }
      localStorage.setItem(
        'milky-honor.preferences.1',
        JSON.stringify({
          quality: 'battery',
          lang: 'tw',
          mode: 'duel',
          name: '測試',
          muted: true,
        }),
      )
      addEventListener('pagehide', () => {
        const c = navigator.serviceWorker?.controller
        if (c) sessionStorage.setItem('worker-on-exit', c.state + ' ' + c.scriptURL)
      })
    }, worker)
    const page = await ctx.newPage()
    page.setDefaultTimeout(40000)
    const count = { pages: 0, checks: 0 }
    navs.set(page, count)
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('framenavigated', (f) => {
      if (f === page.mainFrame()) count.pages++
    })
    page.on('response', (res) => {
      if (res.url().startsWith(site + 'version.json?check=')) count.checks++
    })
    await hook?.(page)
    await page.goto(site + path)
    await page.locator('#loading').waitFor({ state: 'hidden' })
    if (!worker) assert.equal(await page.evaluate(() => isSecureContext), false)
    else await page.locator('.release .ready').waitFor()
    return page
  }
  async function shoot(p, name) {
    await p.screenshot({ path: join(out, name + '.png'), animations: 'disabled' })
  }
  async function changed(p) {
    await p.locator('body[data-hotfix]').waitFor()
    await p.locator('#loading').waitFor({ state: 'hidden' })
    assert.equal(navs.get(p).pages, 2)
    assert.equal(await p.locator('meta[name=milky-build]').getAttribute('content'), second.fingerprint)
    assert.ok(
      await p.evaluate(
        (id) => sessionStorage.getItem('honor-of-milky.reloadTarget')?.includes(id),
        second.fingerprint,
      ),
    )
  }
  const trigger = (p, type = 'online') =>
    p.evaluate((type) => {
      const target = type === 'visibilitychange' ? document : window
      target.dispatchEvent(new Event(type))
    }, type)
  async function scenario(name, fn) {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) return
    deploy(false)
    try {
      await fn()
      assert.deepEqual(errors, [])
      console.log('Passed', name)
    } catch (e) {
      for (const [i, ctx] of contexts.entries()) {
        const p = ctx.pages()[0]
        if (!p) continue
        console.log(
          name,
          navs.get(p),
          errors,
          await p
            .locator('#update-notice')
            .getAttribute('data-status')
            .catch(() => null),
        )
        await shoot(p, 'failed-' + name + i).catch(() => {})
      }
      throw e
    } finally {
      await Promise.all(contexts.splice(0).map((ctx) => ctx.close()))
    }
  }

  const tv = '?spectate=1&voice=0'
  async function mockSocket(spectator) {
    const socket = Promise.withResolvers()
    const page = await open(spectator ? tv : '?room=4816', false, (p) =>
      p.routeWebSocket('**/ws', (ws) => ws.onMessage(() => socket.resolve(ws))),
    )
    if (!spectator) await page.locator('.ml-join button').tap()
    const ws = await Promise.race([
      socket.promise,
      wait(10_000, undefined, { ref: false }).then(() => {
        throw Error('Missing room handshake')
      }),
    ])
    // The initial document and the socket opening each request a check.
    await page.waitForFunction(
      () =>
        performance.getEntriesByType('resource').filter((r) => r.name.includes('version.json?check=')).length >=
        2,
    )
    return { page, ws }
  }
  for (const [name, path, event, selector] of [
    ['home', '', 'visibilitychange', '[data-act=battlefields]'],
    ['lobby', '?room=4816', 'pageshow', '.ml-join input'],
    ['desk', tv, 'online', '[data-cast-exit]'],
  ])
    await scenario('http-' + name, async () => {
      const p = await open(path)
      await p.locator(selector).waitFor()
      deploy(true)
      await trigger(p, event)
      await changed(p)
      await p.locator(selector).waitFor()
      assert.equal(p.url(), site + path)
      if (name === 'lobby') assert.equal(await p.locator(selector).inputValue(), '4816')
    })

  for (const spectator of [false, true])
    for (const available of [false, true]) {
      const name = 'socket-' + (spectator ? 'tv' : 'player') + (available ? '-update' : '-waiting')
      await scenario(name, async () => {
        const { page: p, ws } = await mockSocket(spectator)
        if (available) deploy(true)
        ws.send(
          JSON.stringify({
            type: 'error',
            code: 'version',
            buildVersion: '99.0.0',
            buildFingerprint: 'f'.repeat(20),
          }),
        )
        if (available) return changed(p)
        const button = p.locator('#update-reload')
        await button.waitFor()
        assert.equal(await button.textContent(), '重新整理更新')
        await trigger(p)
        await trigger(p, 'pageshow')
        await p.waitForTimeout(300)
        assert.equal(navs.get(p).pages, 1)
        assert.equal(await p.evaluate(() => sessionStorage.getItem('honor-of-milky.reloadTarget')), null)
        if (spectator) await p.setViewportSize({ width: 320, height: 568 })
        await shoot(p, name)
        await button.tap()
        await p.waitForFunction(() => performance.getEntriesByType('navigation')[0]?.type === 'reload')
        assert.equal(navs.get(p).pages, 2)
      })
    }
  for (const reason of ['hello', 'watch', 'room', 'reconnect', 'starting']) {
    await scenario('notice-' + reason, async () => {
      const { page, ws } = await mockSocket(reason !== 'room' && reason !== 'starting')
      const key = 'guest'
      const member = {
        key,
        team: 0,
        name: '測試',
        hero: 'frog',
        lane: 'mid',
        spell: 'flash',
        ready: true,
        connected: true,
      }
      const room = { code: '4816', mode: 'duel', host: key, members: [member], phase: 'lobby', banned: [] }
      deploy(true)
      if (reason === 'reconnect') await ws.close()
      else if (reason === 'starting') {
        ws.send(JSON.stringify({ type: 'room', key, room: { ...room, phase: 'match' }, token: 'fixture' }))
        await page.locator('#update-notice[data-status=queued]').waitFor({ timeout: 8500 })
        assert.equal(navs.get(page).pages, 1)
        ws.send(JSON.stringify({ type: 'room', key, room: { ...room, phase: 'finished' } }))
      } else if (reason === 'room') ws.send(JSON.stringify({ type: reason, key, room, token: 'fixture' }))
      else ws.send(JSON.stringify({ type: reason, delay: 0 }))
      await page.locator('body[data-hotfix]').waitFor({ timeout: 8500 })
      await changed(page)
    })
  }
  await scenario('loop-guard', async () => {
    const p = await open()
    deploy(true, true)
    await trigger(p)
    await p.locator('#update-notice[data-status=blocked]').waitFor()
    // Even after the persisted guard expires, this stale page must wait
    // for an intentional reload instead of refreshing once a minute.
    await p.evaluate(() => {
      const now = Date.now
      Date.now = () => now() + 90_000
    })
    for (const e of ['pageshow', 'online', 'visibilitychange']) await trigger(p, e)
    await p.waitForTimeout(500)
    assert.equal(navs.get(p).pages, 2)
    assert.ok(navs.get(p).checks >= 3)
    await shoot(p, 'loop-guard')
    deploy(true)
    await p.locator('#update-reload').tap()
    await p.locator('body[data-hotfix]').waitFor()
    assert.equal(navs.get(p).pages, 3)
  })
  await scenario('disabled-storage', async () => {
    const p = await open('', false, (page) =>
      page.addInitScript(() => {
        Object.defineProperty(window, 'sessionStorage', {
          get() {
            throw Error('private mode')
          },
        })
      }),
    )
    deploy(true)
    await trigger(p)
    await p.locator('#update-notice[data-status=blocked]').waitFor()
    assert.equal(navs.get(p).pages, 1)
    await p.locator('#update-reload').tap()
    await p.locator('body[data-hotfix]').waitFor()
    assert.equal(navs.get(p).pages, 2)
  })
  for (const worker of [false, true])
    await scenario(worker ? 'worker-player-exit' : 'http-player-exit', async () => {
      const p = await open('', worker)
      await p.locator('[data-act=battlefields]').tap()
      await p.locator('.launch[data-act=play]').tap()
      await p.locator('.mh-root').waitFor()
      await p.locator('#loading').waitFor({ state: 'hidden' })
      deploy(true)
      await trigger(p)
      await p.locator('#update-notice[data-status=queued]').waitFor()
      assert.equal(navs.get(p).pages, 1)
      assert(await p.locator('#update-reload').isHidden())
      if (worker) {
        assert.equal(
          await p.evaluate(() => navigator.serviceWorker.controller.scriptURL),
          site + 'sw.js?release=' + second.fingerprint,
        )
        // Terminate connectivity after the replacement has activated. The
        // live battle and the transition to the new build must both survive.
        await p.context().setOffline(true)
      }
      await shoot(p, worker ? 'worker-queued' : 'queued')
      for (const sel of ['[data-menu]', '[data-abandon]', '[data-leave]']) await p.locator(sel).tap()
      await changed(p)
      if (worker) await p.locator('.release .ready').waitFor()
    })
  await scenario('live-result', async () => {
    const player = await open()
    await player.locator('[data-act=battlefields]').tap()
    await player.locator('[data-mode=duel]').tap()
    await setPlayMode(player, 'custom')
    await player.locator('.launch[data-act=create]').tap()
    const pin = await player.locator('.ml-code b').innerText()
    await player.locator('.ml-foot .ml-gold:enabled').tap()
    await player.locator('.mh-root').waitFor()
    const screen = await open(tv + '&room=' + pin)
    await screen.locator('[data-bc-hud]').waitFor()
    deploy(true)
    for (const p of [player, screen]) {
      await trigger(p)
      await p.locator('#update-notice[data-status=queued]').waitFor()
      assert.equal(navs.get(p).pages, 1)
    }
    await shoot(screen, 'live-queued')
    finish = true
    const proceed = player.locator('[data-outcome=win] [data-continue]')
    await proceed.waitFor()
    assert.equal(navs.get(player).pages, 1)
    await proceed.tap()
    await Promise.all([changed(player), changed(screen)])
    const saved = await player.evaluate(() => JSON.parse(localStorage.getItem('honor-of-milky.profile.v1')))
    assert.equal(saved.history.length, 1)
    assert(saved.history[0].won)
    assert.equal(screen.url(), site + tv + '&room=' + pin)
  })
  await scenario('worker-activation', async () => {
    const p = await open('', true)
    deploy(true)
    const bank = join(dist, 'voices/bank.bin')
    // An intact prior bank now satisfies this install without touching
    // the network. Exercise the case where neither source can be trusted.
    await p.evaluate(async id => {
      const name = (await caches.keys()).find(key => key.startsWith('milky-honor/') && key.endsWith(id))
      if (!name) throw Error('Missing active worker cache')
      await (await caches.open(name)).put('./voices/bank.bin', new Response('bad local bank'))
    }, first.fingerprint)
    writeFileSync(bank, 'partial deployment')
    await trigger(p)
    await p.locator('#update-notice[data-status=retry]').waitFor()
    assert.equal(navs.get(p).pages, 1)
    assert.equal(
      await p.evaluate(() => navigator.serviceWorker.controller.scriptURL),
      site + 'sw.js?release=' + first.fingerprint,
    )
    cpSync('dist/voices/bank.bin', bank)
    await p.locator('#update-reload').tap()
    await changed(p)
    await p.locator('.release .ready').waitFor()
    const next = site + 'sw.js?release=' + second.fingerprint
    assert.equal(await p.evaluate(() => sessionStorage.getItem('worker-on-exit')), 'activated ' + next)
    assert.equal(await p.evaluate(() => navigator.serviceWorker.controller.scriptURL), next)
    await p.context().setOffline(true)
    await p.reload()
    await p.locator('body[data-hotfix] .release .ready').waitFor()
    assert.equal(navs.get(p).pages, 3)
  })
  await scenario('idle-poll', async () => {
    const p = await open(tv)
    await p.locator('[data-cast-exit]').waitFor()
    // Keep the TV in the same foreground tab, with no input or reconnect.
    await p.waitForTimeout(600)
    deploy(true)
    await changed(p)
  })
} finally {
  await b?.close()
  await game.close()
  rmSync(dir, { recursive: true, force: true })
}
