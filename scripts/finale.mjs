// Browser-only instrumentation. No forced result, clock control or alternate
// network handler is included in the production client.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'
import { fixture } from './fixture.mjs'
import { playTest } from './play-test.mjs'
import { checkLoops } from './result-loop.mjs'
import { joyCon } from './pad-fixture.mjs'
import { openingGate } from '../src/sim/rules.ts'
import { Game } from '../src/sim/game.ts'
import { decodeCommand, encodeReply } from '../src/net/protocol.ts'

if (process.env.SITE) throw Error('Local browser fixture only')
const bundle = await build({
  stdin: {
    contents: `
      import { LocalSession } from './src/sim/game.ts'
      import { Battle } from './src/view/battle.ts'
      import { Sfx } from './src/view/sfx.ts'
      import { Soundtrack } from './src/view/music.ts'

      const select=Soundtrack.prototype.select
      Soundtrack.prototype.select=function(battle) {
        window.soundtrack=this
        return select.call(this,battle)
      }
      window.cues=[]
      const audio=Sfx.prototype.finale
      Sfx.prototype.finale=function(stage) {
        window.cues.push(stage)
        return audio.call(this,stage)
      }
      const finish=Battle.prototype.finish
      Battle.prototype.finish=function(winner,dt) {
        // The rematches exercise another input with the same camera path.
        const step=this.ending?.age===2.4 ? dt : Math.max(0, Math.min(window.rematch ? .4 : .05, (window.goal || 0) - (this.ending?.age ?? 0)))
        const age=finish.call(this,winner,step)
        const {at,effect}=this.ending
        window.wreckageActive=()=>!this.released && !effect.disposed && effect.ruin.parent?.parent===this.scene &&
          effect.ruin.visible && !effect.core.root.visible
        window.sceneSample={age, phase:document.body.dataset.finale, x:this.focus.x-at.x,
          z:this.focus.z-at.z, core:effect.core.root.visible, ruin:effect.ruin.visible,
          count:effect.shards.count, low:this.surface.low}
        return age
      }
      window.orders=0
      const input=LocalSession.prototype.input
      LocalSession.prototype.input=function(cmd) {
        if(this.frame.winner!==null) window.orders++
        return input.call(this,cmd)
      }
      const step=LocalSession.prototype.advance
      LocalSession.prototype.advance=function(dt) {
        if (window.knockout) {
          window.knockout=false
          const hero=this.game.get(this.id)
          this.game.down(hero, this.game.world.roster.find(u=>u.team!==this.team))
          hero.deadUntil=this.game.world.time+60
          this.frame=this.game.view(this.team)
        }
        if(window.destroy && this.frame.winner===null) {
          const side=window.destroy==='loss' ? this.team : 1-this.team
          const crystal=this.game.world.units.find(u=>u.kind==='crystal' && u.team===side)
          this.game.down(crystal,this.game.world.roster.find(u=>u.team!==side))
          this.frame=this.game.view(this.team)
        } else step.call(this,dt)
      }
      await import('./src/main.ts')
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

// Observe real result sources in both the clock-controlled scene and the
// unmodified production entry. Ordinary songs have no intro loop points.
function trackThemes() {
  window.themes = []
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (this.loopStart > 0 && this.loopEnd > 15) {
      const theme = { range: [this.loopStart, this.loopEnd, this.loop, args[1] || 0], ended: false }
      window.themes.push(theme)
      this.addEventListener('ended', () => { theme.ended = true })
      window.playing = () =>
        !theme.ended && this.context.state === 'running' && this.context.currentTime > args[0]
    }
    return start.apply(this, args)
  }
}

async function checkTheme(p, loss, round) {
  await p.waitForFunction((n) => window.themes.length >= n && window.playing(), round)
  const themes = await p.evaluate(() => window.themes)
  assert.equal(themes.length, round)
  const [loopStart, loopEnd, repeats, offset] = themes.at(-1).range
  assert(Math.abs(loopStart - offset - (loss ? 4 : 2)) < 1e-6)
  assert(Math.abs(loopEnd - offset - (loss ? 28 : 29)) < 1e-4)
  assert.equal(repeats, true)
  assert.equal(await p.locator('audio').count(), 0)
}

const banner = '#panels [data-outcome]'
const stats = '.mh-result, [data-broadcast-report]'
const words = {
  tw: { win: /勝利/, loss: /落敗/, next: /繼續/ },
  en: { win: /victory/i, loss: /defeat/i, next: /continue/i },
  cn: { win: /胜利/, loss: /落败/, next: /继续/ },
}

async function checkHold(p, loss, lang, round) {
  const verdict = loss ? 'loss' : 'win'
  const outcome = p.locator(banner)
  const next = outcome.locator('button[data-continue]')
  await next.waitFor()
  await checkTheme(p, loss, round)
  assert.equal(await outcome.getAttribute('data-outcome'), verdict)
  const title = loss && lang !== 'en' ? (lang === 'tw' ? /敗北/ : /败北/) : words[lang][verdict]
  assert.match(await outcome.innerText(), title)
  assert.match(await next.innerText(), words[lang].next)
  assert.equal(await p.locator(stats).count(), 0)
  // Playwright considers opacity-zero elements visible. Check ancestors too
  // because the match host may fade out while its children stay mounted.
  const visible = (el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
  assert.equal(await p.locator('#scene').evaluate(visible), true)
  assert.equal(await p.locator('#scene').evaluate((el) => getComputedStyle(el).filter), 'none')
  for (const root of await p.locator('.mh-root, .mc-controls').all()) {
    assert.equal(await root.evaluate(visible), false)
  }
  assert.equal(await p.locator('dialog.prompt[open], .mh-shade:not([hidden])').count(), 0)
  return next
}

async function checkResult(p, loss, lang, round) {
  assert.equal(await p.locator(banner).count(), 0)
  assert.match(await p.locator('.mh-result .verdict').innerText(), words[lang][loss ? 'loss' : 'win'])
  const history = await p.evaluate(() => JSON.parse(localStorage.getItem('honor-of-milky.profile.v1')).history)
  assert.equal(history.length, round)
  assert.equal(history[0].won, !loss)
  await checkTheme(p, loss, round)
}

// Exercise the actual lazy-loaded match, pad driver and report. Only the
// loopback transport supplies a scripted baseline and terminal snapshot.
async function onlineWin(p, site, ready, shot) {
  const code = '7404'
  const key = 'guest'
  const mode = 'duel'
  const member = {
    key, name: 'Guest', team: 1, hero: 'frog', lane: 'mid', spell: 'flash', ready: true, connected: true,
  }
  const room = { code, mode, phase: 'match', banned: [], host: key, members: [member] }
  const game = new Game({ mode, players: [member], seed: 42 })
  while (game.world.time < openingGate(mode)) game.step()
  const packet = () => Buffer.from(encodeReply({ type: 'frame', id: game.players[0], ack: 0, frame: game.view(member.team) }))
  let connection
  await p.routeWebSocket('**/ws', (ws) => {
    ws.onMessage((payload) => {
      const request = decodeCommand(payload)
      if (request.type !== 'join') return
      assert.equal(request.code, code)
      connection = ws
      ws.send(encodeReply({ type: 'room', key, room, token: 'fixture' }))
      ws.send(packet())
    })
  })
  await p.goto(site + '?room=' + code)
  await ready(p)
  await p.evaluate(() => {
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args)
        this.addEventListener('close', (e) => { window.closeCode = e.code })
      }
    }
  })
  await p.locator('.ml-join button').tap()
  await p.locator('.mh-duel').waitFor()
  await ready(p)
  const pad = await joyCon(p)
  game.step()
  game.down(game.world.units.find((u) => u.kind === 'crystal' && u.team === 0), game.world.roster[0])
  connection.send(packet())
  await checkHold(p, false, 'cn', 1)
  await connection.close({ code: 4001, reason: 'Seat closed after victory' })
  await p.waitForFunction(() => window.closeCode === 4001)
  await shot('online-hold', p)
  await checkHold(p, false, 'cn', 1)
  await pad.rawPress(pad.face.A)
  await p.locator('.mh-result .radar').waitFor()
  await shot('online-result', p)
  await checkResult(p, false, 'cn', 1)
}

await playTest('finale', async ({ page, site, b, watch, ready, shot }) => {
  await checkLoops(page)
  await page.close()
  for (const kind of ['player', 'loss', 'online', 'spectator']) {
    const tv = kind === 'spectator'
    const loss = kind === 'loss'
    const lang = loss ? 'en' : kind === 'online' ? 'cn' : 'tw'
    const context = await b.newContext({
      serviceWorkers: 'block',
      hasTouch: true,
      viewport: tv ? { width: 1024, height: 576 } : { width: 844, height: 390 },
    })
    const p = await context.newPage()
    p.setDefaultTimeout(38000)
    watch(p)
    await p.addInitScript(trackThemes)
    await p.addInitScript(
      ({ quality, lang }) =>
        localStorage.setItem(
          'milky-honor.preferences.1',
          JSON.stringify({ quality, mode: 'classic', lang }),
        ),
      { quality: tv ? 'detail' : 'battery', lang },
    )
    if (kind === 'online') {
      await onlineWin(p, site, ready, shot)
      await context.close()
      continue
    }
    await fixture(p, bundle)
    if (tv) {
      let connection
      const code = '7403'
      const g = new Game({ mode: 'classic', players: [], seed: 42 })
      const world = g.world
      const timeline = { gold: [{ time: 0, blue: 2000, red: 2000 }], events: [] }
      while (world.time < openingGate(world.mode) + 1.5) g.step()
      const packet = () => Buffer.from(encodeReply({ type: 'broadcast', code, frame: world, timeline }))
      await p.routeWebSocket('**/ws', (ws) => {
        ws.onMessage((payload) => {
          const request = decodeCommand(payload)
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
      // This case measures the crystal, SFX and result theme. Keep it
      // independent of the host's external speech services. The TV tests
      // exercise commentary through the last frame separately.
      await p.goto(site + '?spectate=1&voice=0')
      await p.locator('[data-bc-hud]').waitFor()
      await ready(p)
      assert.deepEqual(await p.evaluate(() => window.themes), [])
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
      await p.locator('[data-act=battlefields]').tap()
      await p.locator('[data-mode=classic]').tap()
      await p.locator('[data-act=play]').tap()
      await p.locator('.mh-classic').waitFor()
      await ready(p)
      if (loss) {
        await p.evaluate(() => { window.knockout = true })
        await p.locator('#scene[data-respawning]').waitFor()
        await p.waitForFunction(() => getComputedStyle(document.querySelector('#scene')).filter.includes('grayscale(0.9'))
        await shot('loss-dead', p)
      }
      await p.evaluate((kind) => (window.destroy = kind), kind)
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
      assert.equal(await p.locator('#scene').evaluate((el) => getComputedStyle(el).filter), 'none')
      assert.equal(s.core, age < 0.45)
      assert.equal(s.ruin, age >= 0.45)
      assert(Math.abs(s.x) < 0.4 && Math.abs(s.z) < 2)
      assert.equal(s.low, !tv)
      if (phase === 'impact') assert(s.count >= 40)
      assert.equal(await p.locator(stats).count(), 0)
      assert.equal(await p.locator(banner).count(), 0)
      await shot(kind + '-' + phase, p)
    }
    await p.evaluate(() => (window.goal = 2.39))
    await p.waitForFunction(() => window.sceneSample.age === 2.39)
    if (!tv) await p.keyboard.press('Enter')
    assert.equal(await p.locator(stats).count(), 0)
    assert.equal(await p.locator(banner).count(), 0)
    const ending = loss ? 'milky-defeat' : 'milky-victory'
    const actions = tv ? ['auto'] : loss ? ['Enter', 'Space'] : ['tap', 'click']
    for (const [index, action] of actions.entries()) {
      const round = index + 1
      const name = index ? kind + '-rematch' : kind
      await p.evaluate(() => (window.goal = 2.4))
      if (!tv) {
        await checkHold(p, loss, lang, round)
        assert.equal(await p.evaluate(() => window.sceneSample.age), 2.4)
        await p.keyboard.press('w')
        await p.keyboard.press('Escape')
        // Leave one banner untouched for longer than the whole animation.
        if (name === 'player') await p.waitForTimeout(2600)
        await shot(name + '-hold', p)
        const next = await checkHold(p, loss, lang, round)
        assert.equal(await p.evaluate(() => window.wreckageActive()), true)
        assert.equal(await p.evaluate(() => window.orders), 0)
        if (action === 'tap') await next.tap()
        else if (action === 'click') await next.click()
        else await p.keyboard.press(action)
      }
      await panel.waitFor()
      assert.equal(await p.evaluate(() => window.sceneSample.age), 2.4)
      assert.deepEqual(await p.evaluate(() => window.cues), ['overload', 'detonate'])
      await shot(name + '-result', p)
      if (tv) {
        assert.equal(await p.locator('[data-outcome]').count(), 0)
        await checkTheme(p, loss, round)
      } else await checkResult(p, loss, lang, round)
      const track = await p.evaluate(() => window.soundtrack.current)
      assert.equal(track.id, ending)
      assert.equal(track.playing, true)
      console.log(name, action, ending)
      if (tv) break
      await p.evaluate(() => {
        window.destroy = false
        window.goal = 0
        window.cues = []
      })
      await p.locator(index ? '.mh-result footer button:first-child' : '[data-rematch]').tap()
      await p.locator(index ? '#menu [data-act=battlefields]' : '.mh-classic').waitFor()
      await ready(p)
      await p.waitForFunction(
        (t) => window.soundtrack.current.id !== t && window.soundtrack.current.playing,
        ending,
      )
      assert.equal(await p.evaluate(() => window.themes.length), round)
      if (!index) await p.evaluate((kind) => {
        window.rematch = true
        window.destroy = kind
      }, kind)
    }
    await context.close()
  }
}, [844, 390], process.env.MOBILE_WEBKIT === '1')
