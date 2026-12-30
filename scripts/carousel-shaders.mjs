// DIST=dist MOBILE_WEBKIT=1 REPORT_ONLY=1 node --import tsx scripts/carousel-shaders.mjs
import assert from 'node:assert/strict'
import { HERO_IDS } from '../src/sim/types.ts'
import { accountHost } from './account-host.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Carousel checks require a local build')

function instrument(hero) {
  localStorage.setItem('milky-honor.preferences.1', JSON.stringify({ hero, muted: true, lang: 'en' }))
  const counts = (window.shaderCounts = { compileShader: 0, linkProgram: 0, draws: 0, upgrades: 0 })
  const gl = WebGL2RenderingContext.prototype
  for (const key of ['compileShader', 'linkProgram']) {
    const original = gl[key]
    gl[key] = function (...args) {
      counts[key]++
      return original.apply(this, args)
    }
  }

  // Count the actual Home body, excluding shadow passes and offscreen warmups.
  const observed = new WeakSet()
  const devtools = (window.__THREE_DEVTOOLS__ = new EventTarget())
  devtools.addEventListener('observe', ({ detail: scene }) => {
    if (!scene.isScene) return
    const before = scene.onBeforeRender
    scene.onBeforeRender = function (...args) {
      before.apply(this, args)
      if (document.body.dataset.page !== 'home') return
      const root = scene.children.find((group) => group.children[0]?.userData.detail === 'showcase')?.children[0]
      const body = root?.getObjectByProperty('isSkinnedMesh', true)
      if (!body || observed.has(body)) return
      observed.add(body)
      const after = body.onAfterRender
      body.onAfterRender = function (renderer, ...rest) {
        after.call(this, renderer, ...rest)
        if (renderer.getRenderTarget() || !renderer.domElement.isConnected) return
        if (root.name !== document.querySelector('#menu')?.dataset.hero) return
        if (counts.hero !== root.name) {
          counts.hero = root.name
          counts.draws = counts.upgrades = 0
        }
        counts.draws++
        if (root.userData.sculpted && body.geometry.userData.sculpted) counts.upgrades++
      }
    }
  })
}

await playTest(
  'carousel-shaders',
  async ({ page, site, ready, tap }) => {
    // Start on Powder so Frog and Mai are both cold switches across the wrap.
    const start = HERO_IDS.indexOf('powder')
    await page.addInitScript(instrument, HERO_IDS[start])
    await page.goto(site)
    await ready()
    let previous = { compileShader: 0, linkProgram: 0 }
    const rows = []
    for (let step = 0; step <= HERO_IDS.length; step++) {
      const hero = HERO_IDS[(start - step + HERO_IDS.length) % HERO_IDS.length]
      if (step) await tap('.hero-reel [data-step="-1"]')
      await page.locator(`#menu[data-hero="${hero}"]`).waitFor()
      await page.waitForFunction(
        (hero) =>
          document.querySelector('#menu')?.dataset.hero === hero &&
          window.shaderCounts.hero === hero &&
          window.shaderCounts.upgrades > 0 &&
          window.shaderCounts.draws > window.shaderCounts.upgrades &&
          !document.querySelector('.hero-reel').getAnimations({ subtree: true }).length,
        hero,
        { timeout: 30000 },
      )
      const current = await page.evaluate(() => window.shaderCounts)
      const delta = {
        compileShader: current.compileShader - previous.compileShader,
        linkProgram: current.linkProgram - previous.linkProgram,
        draws: current.draws,
        upgrades: current.upgrades,
      }
      console.log(step ? hero : 'boot ' + hero, delta)
      if (step) rows.push({ hero, ...delta })
      else assert(delta.compileShader && delta.linkProgram, 'Missing startup WebGL instrumentation')
      previous = current
    }
    assert.equal(rows.at(-1).hero, HERO_IDS[start], 'Carousel did not return to the starting hero')
    for (const id of ['frog', 'rooster', 'dog', 'mai', 'sigma'])
      assert(rows.some(({ hero }) => hero === id), 'Missing carousel draw for ' + id)
    if (process.env.REPORT_ONLY !== '1')
      assert.deepEqual(rows.filter((row) => row.compileShader || row.linkProgram), [])
  },
  [390, 844],
  process.env.MOBILE_WEBKIT === '1',
  accountHost,
  { skipBoot: true },
)
