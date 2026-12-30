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
      import { VotePill } from './src/ui/hud/vote.ts'
      import { LocalSession } from './src/sim/game.ts'
      import { HERO_IDS, LANES } from './src/sim/types.ts'
      import { norm } from './src/sim/math.ts'
      import { Control } from './src/ui/control.ts'
      import { Hud } from './src/ui/hud.ts'
      import { guardTaps } from './src/ui/touch.ts'
      import { portrait } from './src/ui/words.ts'
      import { prefs } from './src/prefs.ts'
      const players = HERO_IDS.slice(0, 10).map((hero, i) => ({
        hero, team: i < 5 ? 0 : 1, lane: LANES[i % 5], name: hero, spell: 'flash',
      }))
      const session = new LocalSession({ mode: 'classic', players, seed: 157 })
      const { id, team, arena } = session
      const rivals = session.game.world.roster.filter(u => u.team !== team)
      for (const u of rivals) u.buffs.reveal = { until: 600, value: 1, source: id }
      for (let i = 0; i < 36; i++) session.advance(.25)
      const frame = session.frame
      const allies = frame.roster.filter(u => u.team === team)
      allies.forEach((u,i) => { u.level = 10; u.cd[2] = i % 2 ? 8 : 0 })
      const me = () => allies.find(u => u.id === id)
      const inputs = [], votes = []
      const ids = allies.map(u => u.id)
      const vote = { until: frame.time + 15, yes: 1, no: 0, total: 4 }
      let blocked = false
      const bridge = {
        id, team, arena, mode: arena.mode, lang: prefs.lang, online: true, portrait, me,
        frame: () => frame, send(input) { if (input.action || input.signal) inputs.push(input) },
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
      const pill = new VotePill(host, bridge)
      function paint() {
        control.update(null, hud.handlePad(null))
        hud.update()
        pill.update()
      }
      window.test = {
        ids, rivals: rivals.map(u => u.id), votes,
        drain: () => inputs.splice(0),
        cooldown(seconds, queued) {
          me().cd[2] = me().spellCd = seconds
          bridge.queued = queued
          paint()
        },
        dispose() { pill.dispose(); hud.dispose(); control.dispose(); session.dispose() },
      }
      document.querySelector('#loading').hidden = true
      paint()
      host.addEventListener('click', () => queueMicrotask(paint))
    `,
  },
  bundle: true,
  format: 'esm',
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

for (const size of [[568,320],[852,393],[1280,800]]) {
  const mouse = size[0] >= 1000
  const name = (webkit ? 'webkit-' : 'chromium-') + size.join('x')
  await playTest('team-combat', async ({ page, site, shot }) => {
    await fixture(page,bundle)
    await page.emulateMedia({ reducedMotion: 'reduce' })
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
    await press('[data-open=score]')
    await page.locator('[data-enemy-spell]').first().waitFor()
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
        await page.locator(selector).click({ modifiers:['Alt'] })
        assert.deepEqual((await drain()).map(x => x.signal?.id),[signal])
      }
    }
    const ultimate = page.locator('[data-command=r]')
    await page.evaluate(() => test.cooldown(.1))
    const idle = await ultimate.evaluate(el => el.outerHTML)
    await page.evaluate(() => test.cooldown(.1,{ type:'skill',slot:2 }))
    assert.notEqual(await ultimate.evaluate(el => el.outerHTML),idle,'queued ultimate indicator')
    await shot(name+'-queued')
    await page.evaluate(() => test.cooldown(.1))
    assert.equal(await ultimate.evaluate(el => el.outerHTML),idle,'queue cleared')
    await page.evaluate(() => test.dispose())
  }, size, webkit, undefined, { mouse, skipBoot:true })
}
