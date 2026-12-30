import { openPractice } from './match-hub.mjs'
// Test-only entry point, served inside a single isolated Chromium context.
// Accelerate just the simulation and give the local seat to the actual AI.
// The production client ships with no test code or force-win command.
import { build } from 'esbuild'
import { fixture } from './fixture.mjs'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { playTest } from './play-test.mjs'

if (process.env.SITE) throw Error('The accelerated simulation is for local tests only')
const bundle = await build({
  stdin: {
    contents: `
      import { LocalSession } from './src/sim/game.ts'
      import './src/main.ts'
      const step=LocalSession.prototype.advance
      LocalSession.prototype.advance=function(dt){
        if(!dt)return
        if(this.frame.tick===0)this.game.setBot(this.id,true)
        for(let i=0;i<36&&this.frame.winner===null;i++)step.call(this,.25)
      }
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  write: false,
  loader: { '.css': 'empty' },
  define: {
    'import.meta.env.PROD': 'false',
    __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json')).version),
  },
})
await playTest(
  'settlement',
  async ({ context, page, site, shot, ready }) => {
    // Use a clean origin context and the actual release stylesheet and assets.
    const match = await context
      .browser()
      .newContext({ hasTouch: true, viewport: { width: 844, height: 390 }, serviceWorkers: 'block' })
    const p = await match.newPage()
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    await fixture(p, bundle)
    const original = page
    await original.close()
    await p.addInitScript(() => {
      const fill = crypto.getRandomValues.bind(crypto)
      crypto.getRandomValues = (a) => (a instanceof Uint32Array && a.length === 1 ? a.fill(70262) : fill(a))
    })
    await p.goto(site)
    await ready(p)
    const press = (sel) => p.locator(sel).first().tap()
    await openPractice(p)
    await press('[data-card=tea]')
    await press('[data-confirm=ban]')
    await press('[data-confirm=pick]')
    await press('[data-confirm=ready]')
    await p.locator('.mh-classic').waitFor()
    const outcome = p.locator('[data-outcome]')
    await outcome.waitFor({ timeout: 150000 })
    const result = await outcome.getAttribute('data-outcome')
    await press('[data-continue]')
    await p.locator('.mh-result .radar').waitFor()
    assert.equal(await p.locator('.radar tspan').count(), 6)
    assert.equal(await p.locator(".compare-row").count(), 5)
    assert.match(await p.locator(".lead-line").getAttribute("d"), /^M.*L/)
    const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('honor-of-milky.profile.v1')))
    const profile = await state(),
      record = profile.history[0]
    console.log('AI played to the end', record)
    assert.equal(profile.history.length, 1)
    assert.ok(record.ranked && record.seconds > 60)
    assert.equal(result, record.won ? 'win' : 'loss')
    assert.equal(profile.stars, record.won ? 1 : 0)
    assert.equal(profile.coins, record.won ? 280 : 230)
    await shot('radar', p)
    await p.setViewportSize({ width: 568, height: 320 })
    await shot('radar-compact', p)
    await p.locator('.mh-result .tabs button').last().tap()
    assert.equal(await p.locator('.board tr:not(.team-label)').count(), 11)
    assert.deepEqual((await p.locator('.board [data-crown]').allInnerTexts()).sort(), ['MVP', 'SVP'])
    await shot('score', p)
    await press('.mh-result footer .primary')
    await p.locator('[data-confirm=ban]').waitFor()
    await press('[data-exit]')
    assert.deepEqual(await state(), profile)
    await press('#menu [data-meta=rank]')
    await shot('history', p)
    assert.equal(await p.locator('.mh-meta .match').count(), 1)
    assert.deepEqual(errors, [])
    await match.close()
  },
  [568, 320],
)
