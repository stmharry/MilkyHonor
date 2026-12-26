// Browser-only instrumentation. No forced result, clock control or alternate
// network handler is included in the production client.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'
import { fixture } from './fixture.mjs'
import { playTest } from './play-test.mjs'
import { Game } from '../src/sim/game.ts'
import { encodeReply } from '../src/net/protocol.ts'

if (process.env.SITE) throw Error('Local browser fixture only')
const bundle = await build({
  stdin: {
    contents: `
      import { LocalSession } from './src/sim/game.ts'
      import { Battle } from './src/view/battle.ts'
      import { Sfx } from './src/view/sfx.ts'
      import './src/main.ts'

      window.cues=[]
      const audio=Sfx.prototype.finale
      Sfx.prototype.finale=function(stage) {
        window.cues.push(stage)
        return audio.call(this,stage)
      }
      const finish=Battle.prototype.finish
      Battle.prototype.finish=function(winner,dt) {
        const step=Math.max(0, Math.min(.05, (window.goal || 0) - (this.ending?.age ?? 0)))
        const age=finish.call(this,winner,step)
        const {at,effect}=this.ending
        window.sceneSample={age, phase:document.body.dataset.finale, x:this.focus.x-at.x,
          z:this.focus.z-at.z, core:effect.core.root.visible, ruin:effect.ruin.visible,
          count:effect.shards.count, low:this.surface.low}
        return age
      }
      const step=LocalSession.prototype.advance
      LocalSession.prototype.advance=function(dt) {
        if(window.destroy && this.frame.winner===null) {
          const crystal=this.game.world.units.find(u=>u.kind==='crystal' && u.team!==this.team)
          this.game.down(crystal,this.game.world.roster[0])
          this.frame=this.game.view(this.team)
        } else step.call(this,dt)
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

await playTest('finale', async ({ page, site, b, watch, ready, shot }) => {
  await page.close()
  for (const kind of ['player', 'spectator']) {
    const tv = kind === 'spectator'
    const context = await b.newContext({
      serviceWorkers: 'block',
      hasTouch: true,
      viewport: tv ? { width: 1024, height: 576 } : { width: 844, height: 390 },
    })
    const p = await context.newPage()
    p.setDefaultTimeout(38000)
    watch(p)
    await p.addInitScript(
      (quality) =>
        localStorage.setItem(
          'milky-honor.preferences.1',
          JSON.stringify({ quality, mode: 'classic', lang: 'tw' }),
        ),
      tv ? 'detail' : 'battery',
    )
    await fixture(p, bundle)
    if (tv) {
      let connection
      const code = '7403'
      const g = new Game({ mode: 'classic', players: [], seed: 42 })
      const world = g.world
      const timeline = { gold: [{ time: 0, blue: 2000, red: 2000 }], events: [] }
      for (let i = 0; i < 130; i++) g.step()
      const packet = () => encodeReply({ type: 'broadcast', code, frame: world, timeline })
      await p.routeWebSocket('**/ws', (ws) => {
        ws.onMessage((payload) => {
          const request = JSON.parse(payload)
          assert.equal(request.type, 'spectate')
          assert.equal(request.delay, 0, 'the default TV feed is live')
          connection = ws
          ws.send(
            encodeReply({
              type: 'watch',
              auto: true,
              delay: request.delay,
              room: { code, mode: 'classic', phase: 'match', banned: [], host: 'x', members: [] },
            }),
          )
          ws.send(packet())
        })
      })
      await p.goto(site + '?spectate=1')
      await p.locator('[data-bc-hud]').waitFor()
      await ready(p)
      // A red player wins while the director is locked far from the blue crystal.
      await p.locator('[data-bc-hero]').last().tap()
      g.step()
      g.down(
        world.units.find((u) => u.kind === 'crystal' && u.team === 0),
        world.roster.find((u) => u.team === 1),
      )
      timeline.events.push(...world.events.filter((e) => e.type === 'tower' || e.type === 'end'))
      timeline.gold.push({ time: world.time, blue: 2000, red: 2800 })
      connection.send(packet())
    } else {
      await p.goto(site)
      await ready(p)
      await p.locator('[data-mode=classic]').tap()
      await p.locator('[data-act=play]').tap()
      await p.locator('.mh-classic').waitFor()
      await ready(p)
      await p.evaluate(() => (window.destroy = true))
    }
    const panel = p.locator(tv ? '[data-broadcast-report]' : '.mh-result .radar')
    for (const [age, phase] of [
      [0.25, 'overload'],
      [0.85, 'impact'],
      [2.1, 'embers'],
    ]) {
      await p.evaluate((t) => (window.goal = t), age)
      await p.waitForFunction((t) => window.sceneSample?.age === t, age)
      const s = await p.evaluate(() => window.sceneSample)
      console.log(kind, JSON.stringify(s))
      assert.equal(s.phase, phase)
      assert.equal(s.core, age < 0.45)
      assert.equal(s.ruin, age >= 0.45)
      assert(Math.abs(s.x) < 0.4 && Math.abs(s.z) < 2)
      assert.equal(s.low, !tv)
      if (phase === 'impact') assert(s.count >= 40)
      assert.equal(await panel.count(), 0)
      await shot(kind + '-' + phase, p)
    }
    await p.evaluate(() => (window.goal = 2.4))
    await panel.waitFor()
    assert.equal(await p.evaluate(() => window.sceneSample.age), 2.4)
    assert.deepEqual(await p.evaluate(() => window.cues), ['overload', 'detonate'])
    await shot(kind + '-result', p)
    await context.close()
  }
})
