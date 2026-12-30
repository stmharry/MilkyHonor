// After npm run build, run [MOBILE_WEBKIT=1] node --import tsx scripts/team-combat.mjs
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fixture } from './fixture.mjs'
import { playTest } from './play-test.mjs'

const webkit = process.env.MOBILE_WEBKIT === '1'
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import { Sound } from './src/view/audio.ts'
      import { installFields } from './src/ui/fields.ts'
      import { settings } from './src/ui/settings.ts'
      import { LocalSession } from './src/sim/game.ts'
      import { HERO_IDS, LANES } from './src/sim/types.ts'
      import { norm } from './src/sim/math.ts'
      import { Control } from './src/ui/control.ts'
      import { Hud } from './src/ui/hud.ts'
      import { guardTaps } from './src/ui/touch.ts'
      import { portrait } from './src/ui/words.ts'
      import { prefs } from './src/prefs.ts'
      prefs.lang = window.testLocale
      document.documentElement.lang = {tw:'zh-Hant',en:'en',cn:'zh-Hans'}[prefs.lang]
      installFields()
      const players = HERO_IDS.slice(0, 10).map((hero, i) => ({
        hero, team: i < 5 ? 0 : 1, lane: LANES[i % 5], name: hero, spell: 'flash',
      }))
      const session = new LocalSession({ mode: window.testMode, players, seed: 157 })
      const { id, team, arena } = session
      const rivals = session.game.world.roster.filter(u => u.team !== team)
      for (const u of rivals) u.buffs.reveal = { until: 600, value: 1, source: id }
      for (let i = 0; i < 36; i++) session.advance(.25)
      const frame = session.frame
      const allies = frame.roster.filter(u => u.team === team)
      allies.forEach((u,i) => { u.level = 10; u.cd[2] = i % 2 ? 8 : 0 })
      allies[4].name = '<i>Alice</i>'
      const me = () => allies.find(u => u.id === id)
      const inputs = [], votes = []
      const ids = allies.map(u => u.id)
      const vote = { until: frame.time + 15, yes: 1, no: 0, total: 4 }
      let blocked = false
      const bridge = {
        id, team, arena, mode: arena.mode, lang: prefs.lang, online: true, portrait, me,
        frame: () => frame, ping: signal => hud.sendSignal(signal), send(input) { if (input.action || input.signal) inputs.push(input) },
        blocked: () => blocked, modal(open) { blocked = open }, shopOpen: () => false,
        teamPlay: {
          humans: new Set(ids), takeovers: new Set([ids[4]]), vote,
          availableAt: 0, now: frame.time, surrender(yes) { votes.push(yes) },
        },
        get viewport() { return { width: innerWidth, height: innerHeight } },
        world: (x,y) => ({ x: me().x + (x-innerWidth/2)/24, z: me().z + (y-innerHeight/2)/18 }),
        vector: (x,y) => norm({ x, z:y }),
        focus: () => me(), aim() {}, sound() {}, toast() {}, peek() {},
      }
      const host = document.querySelector('#match')
      document.body.dataset.page = 'battle'
      guardTaps(document.querySelector('#scene'))
      const control = new Control(host, bridge, true)
      const hud = new Hud(host, bridge, { observeActivation: () => () => {} })
      function paint() {
        control.update(null, hud.handlePad(null))
        hud.update()
      }
      window.test = {
        ids, rivals: rivals.map(u => u.id), votes,
        drain: () => inputs.splice(0),
        cooldown(seconds, queued) {
          me().cd[2] = me().spellCd = seconds
          bridge.queued = queued
          paint()
        },
        menu() {
          blocked = true
          bridge.teamPlay.vote = undefined
          bridge.teamPlay.availableAt = 360
          settings(undefined, new Sound(false), { leave() {}, online:true, teamPlay:bridge.teamPlay })
          paint()
        },
        unlock() { bridge.teamPlay.availableAt = 0 },
        ballot() { bridge.teamPlay.vote = {...vote, until:frame.time+20}; paint() },
        advance(seconds) { frame.time += seconds; frame.tick += 20*seconds; paint() },
        changed(away) {
          const play = bridge.teamPlay
          if (away) play.takeovers.add(ids[4])
          else play.takeovers.delete(ids[4])
          play.onChange(ids[4],away ? 'away' : 'back')
          paint()
        },
        dispose() { hud.dispose(); control.dispose(); session.dispose() },
      }
      document.querySelector('#loading').hidden = true
      paint()
      host.addEventListener('click', () => queueMicrotask(paint))
    `,
  },
  bundle: true,
  format: 'esm',
  define: { __VERSION__: '"fixture"', 'import.meta.env.PROD': 'false' },
  write: false,
  loader: { '.css': 'empty' },
})

function geometry() {
  const pill = document.querySelector('[data-vote-pill]')
  const rect = pill.getBoundingClientRect()
  const overlap = (a, b) =>
    Math.min(a.right,b.right) - Math.max(a.left,b.left) > .5 &&
    Math.min(a.bottom,b.bottom) - Math.max(a.top,b.top) > .5
  const issues = []
  if (rect.left < 0 || rect.top < 0 || rect.right > innerWidth || rect.bottom > innerHeight)
    issues.push('clipped vote')
  for (const el of document.querySelectorAll('.mc-btn,.mc-stick,.mh-map,.mh-wallet,.mh-score,.mh-tools button,[data-lock],[data-signals-toggle],.mh-quick button')) {
    if (el.checkVisibility({ checkOpacity:true, checkVisibilityCSS:true }) && overlap(rect, el.getBoundingClientRect()))
      issues.push(el.outerHTML.slice(0,90))
  }
  const buttons = ['yes','no'].map(v => pill.querySelector('[data-vote="'+v+'"]'))
  const boxes = buttons.map(el => el.getBoundingClientRect())
  if (overlap(...boxes)) issues.push('vote buttons overlap')
  boxes.forEach((r,i) => {
    if (r.width < 43.9 || r.height < 43.9 || !buttons[i].contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
      issues.push('small or covered vote ' + i)
  })
  return issues
}

for (const [size, lang, mode = 'classic'] of [
  [[568,320],'en'], [[852,393],'tw'], [[852,393],'en'], [[568,320],'cn'], [[1280,800],'en'],
  [[568,320],'en','aram'], [[852,393],'cn','aram'],
]) {
  const mouse = size[0] >= 1000
  const name = (webkit ? 'webkit-' : 'chromium-') + size.join('x')+'-'+lang+'-'+mode
  await playTest('team-combat', async ({ page, site, shot }) => {
    await fixture(page,bundle)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript(([l, m]) => { window.testLocale = l; window.testMode = m }, [lang,mode])
    page.on('pageerror', err => console.error('combat runtime',err.message))
    await page.goto(site)
    await page.waitForFunction(() => window.test)
    await page.evaluate(() => document.fonts.ready.then(() => true))
    const press = selector => page.locator(selector)[mouse ? 'click' : 'tap']()
    const drain = () => page.evaluate(() => window.test.drain())
    const { ids, rivals } = await page.evaluate(() => ({ ids: test.ids, rivals: test.rivals }))
    assert.equal(ids.length,5)
    assert.equal(rivals.length,5)
    await shot(name+'-vote')
    assert.deepEqual(await page.evaluate(geometry),[])
    const yes = size[0] !== 852
    await press(yes ? '[data-vote=yes]' : '[data-vote=no]')
    assert.deepEqual(await page.evaluate(() => test.votes),[yes])
    for (const away of [false, true]) {
      await page.evaluate(v => test.changed(v), away)
      const notice = page.locator('[data-team-change="'+(away ? 'away' : 'back')+'"]')
      assert.equal(await notice.locator('bdi').textContent(), '<i>Alice</i>')
      assert.equal(await notice.locator('i').count(), 0)
      assert.equal(await page.locator('[data-ally-id][data-ai]').count(), Number(away))
    }
    await press('.mh-score b:first-of-type')
    await page.locator('[data-enemy-spell]').first().waitFor({ timeout: 3500 })
    assert.equal(await page.locator('[data-vote-pill]').isVisible(),false)
    await shot(name+'-score')
    const flag = v => ['', 'true', '1'].includes(v)
    for (const [i,id] of ids.entries()) {
      const row = page.locator('[data-ally-id="'+id+'"]')
      assert.equal(await row.count(),1)
      assert.equal(flag(await row.getAttribute('data-ult-ready')),i%2 === 0)
      assert.equal(flag(await row.getAttribute('data-ai')),i === 4)
    }
    for (const id of rivals)
      assert.equal(await page.locator('[data-enemy-spell="'+id+'"]').count(),1)
    assert.equal(await page.locator('.mh-board [data-ult-ready]').count(),5)
    assert.equal(await page.locator('.mh-player:has([data-enemy-spell]) .mh-ult').count(),0)
    const target = rivals[2]
    await press('[data-enemy-spell="'+target+'"]')
    assert.deepEqual((await drain()).map(x => [x.signal?.id,x.signal?.target]),[['enemySpell',target]])
    const close = page.locator('.mh-dialog [data-close]:visible')
    if (await close.count()) await close.first().click()

    for (const [key,signal,type] of [['r','ultimate','skill'],['spell','summoner','spell']]) {
      const selector = '[data-command="'+key+'"]'
      await page.evaluate(() => test.cooldown(2))
      await press(selector)
      assert.deepEqual((await drain()).map(x => x.signal?.id),[signal])
      await page.evaluate(() => test.cooldown(.1))
      await press(selector)
      const actions = (await drain()).map(x => x.action)
      assert.deepEqual(actions.map(a => a?.type),[type])
      if (key === 'r') assert.equal(actions[0].slot,2)
      if (mouse) {
        await page.evaluate(() => test.cooldown(0))
        if (key === 'spell') {
          await page.locator(selector).click({ modifiers:['Shift'] })
          assert.deepEqual(await drain(), [], 'fifth ping shares the team budget')
          await page.evaluate(() => test.advance(2))
        }
        await page.locator(selector).click({ modifiers:['Alt'] })
        assert.deepEqual((await drain()).map(x => x.signal?.id),[signal])
      }
    }
    const ultimate = page.locator('[data-command=r]')
    await page.evaluate(() => test.cooldown(.1))
    const isQueued = () => ultimate.evaluate(el => el.classList.contains('mc-queued'))
    assert.equal(await isQueued(), false)
    await page.evaluate(() => test.cooldown(.1,{ type:'skill',slot:2 }))
    assert.equal(await isQueued(),true,'queued ultimate indicator')
    await shot(name+'-queued')
    await page.evaluate(() => test.cooldown(.1))
    assert.equal(await isQueued(),false,'queue cleared')
    await page.evaluate(() => test.menu())
    const start = page.locator('dialog.preferences[open] [data-surrender]')
    await start.waitFor({timeout:4000})
    assert.equal(await start.isDisabled(),true)
    await page.evaluate(() => test.unlock())
    await page.locator('[data-surrender]:enabled').waitFor({ timeout: 1600 })
    if (mode === 'aram') {
      await press('[data-surrender]')
      assert.deepEqual(await page.evaluate(() => test.votes),[yes,true])
    } else {
      await page.evaluate(() => test.ballot())
      assert.equal(await start.isVisible(),false)
      await shot(name+'-settings-vote')
      await press('dialog.preferences[open] [data-vote=no]')
      assert.deepEqual(await page.evaluate(() => test.votes),[yes,false])
    }
    await page.evaluate(() => test.dispose())
  }, size, webkit, undefined, { mouse, skipBoot:true, softwareCompositing:true })
}
