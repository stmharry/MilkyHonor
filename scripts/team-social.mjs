// After building dist: [MOBILE_WEBKIT=1] node --import tsx scripts/team-social.mjs
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fixture } from './fixture.mjs'
import { playTest } from './play-test.mjs'
import { socialFixture } from './social-fixture.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Local fixture only')
const webkit = process.env.MOBILE_WEBKIT === '1'
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import { Game } from './src/sim/game.ts'
      import { LANES } from './src/sim/types.ts'
      import { Lobby } from './src/ui/lobby.ts'
      import { portrait } from './src/ui/words.ts'
      import { Meta } from './src/meta/index.ts'
      import { Panels } from './src/meta/screens.ts'
      import { startSocial } from './src/meta/social.ts'

      const host = document.querySelector('#panels')
      const noop = () => {}
      const meta = new Meta(host, portrait, noop, mount => mount(Panels), {})
      meta.lang = document.documentElement.lang = window.testLocale
      startSocial()
      await meta.startAccount()
      const names = ['MoonReed','Sprout','Guest','RiverMint','Rain','Lake','Cloud','Mist','Pond','Fern']
      const members = ['frog','soy','cat','dog','veil','little','bean','rabbit','fish','rooster']
        .map((hero, i) => ({
          key: 'seat' + i, hero, name: names[i], team: i < 5 ? 0 : 1, lane: LANES[i % 5],
          connected: true, ready: false, spell: 'flash',
        }))
      const room = {
        members, host: members[0].key, code: '2468', mode: 'classic', phase: 'lobby',
        banned: [], rules: { draft: false, difficulty: 'hard' },
      }
      window.calls = []
      window.messages = []
      const client = {
        rematch(events) {
          window.events = events
          events.room(room, room.host)
        },
        host(action, key) { calls.push([action, key ?? null]) },
        leave: noop, dispose: noop,
      }
      document.body.dataset.page = 'lobby'
      const lobby = new Lobby(host, {
        lang: meta.lang, portrait, hero: 'frog', prep: noop, quickLook: noop,
        loadout: meta.loadout.bind(meta), toast: text => messages.push(text),
        exit: () => window.exited = true,
        returning: { client, name: names[0], url: 'ws://' + location.host, mode: room.mode, code: room.code },
      })
      window.demote = () => events.room({ ...room, host: members[1].key }, members[0].key)
      window.results = () => {
        lobby.dispose()
        document.body.dataset.page = 'result'
        const game = new Game({ mode: 'classic', seed: 157, players: members.map(m => ({ ...m, bot: false })) })
        const frame = game.view(0)
        frame.winner = 0
        frame.time = 360
        const players = game.players.map((id, i) => ({
          id, likes: i === 0 ? 3 : 0, liked: false, ...(i !== 2 && { handle: names[i] }),
        }))
        const listeners = new Set()
        window.ids = game.players
        window.likes = []
        const honors = {
          players,
          subscribe(refresh) { listeners.add(refresh); return () => listeners.delete(refresh) },
          like(id) {
            likes.push(id)
            const player = players.find(p => p.id === id)
            player.liked = true
            player.likes++
            for (const refresh of [...listeners]) refresh()
          },
        }
        meta.result(frame, game.players[0], false, noop, noop, [], true, undefined, false, false, 'team-social', honors)
        return game.players
      }
      document.querySelector('#loading').hidden = true
    `,
  },
  bundle: true,
  write: false,
  format: 'esm',
  loader: { '.css': 'empty' },
  define: { __VERSION__: '"fixture"' },
})

// Rows can scroll vertically. Check each target after bringing it into view.
async function geometry(page, selector) {
  const targets = page.locator(selector)
  assert(await targets.count(), selector)
  for (const target of await targets.all()) {
    await target.scrollIntoViewIfNeeded()
    const errors = await target.evaluate((node) => {
      const r = node.getBoundingClientRect()
      const issues = []
      if (r.width < 43.5 || r.height < 43.5 || r.left < -1 || r.right > innerWidth + 1)
        issues.push([r.x, r.y, r.width, r.height])
      if (!node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
        issues.push('covered')
      for (const other of document.querySelectorAll('button')) {
        if (other === node || other.contains(node) || node.contains(other)) continue
        if (!other.checkVisibility({ checkOpacity:true, checkVisibilityCSS:true })) continue
        const b = other.getBoundingClientRect()
        const l = Math.max(r.left,b.left), t = Math.max(r.top,b.top)
        const right = Math.min(r.right,b.right), bottom = Math.min(r.bottom,b.bottom)
        if (right - l <= 1 || bottom - t <= 1) continue
        // Bounding boxes include content clipped by the scrolling picker and
        // team rows. Only count a collision if both controls reach that point.
        const stack = document.elementsFromPoint((l+right)/2,(t+bottom)/2)
        if (stack.includes(other) && stack.includes(node)) issues.push(other.outerHTML.slice(0,120))
      }
      return issues
    })
    assert.deepEqual(errors, [], String(target))
  }
}

for (const [mouse, lang] of [[false,'en'],[false,'tw'],[false,'cn'],[true,'en']]) {
  const cloud = socialFixture()
  cloud.signIn()
  const sizes = mouse ? [[1280, 800]] : [[568, 320], [852, 393]]
  await playTest(
    'team-social-' + (webkit ? 'webkit' : 'chromium'),
    async ({ page, site, shot, resize, tap, ready }) => {
      await fixture(page, bundle)
      page.on('dialog', dialog => dialog.accept())
      await page.addInitScript(l => { window.testLocale = l }, lang)
      page.on('pageerror', err => console.error('social runtime',err.message))
      await page.goto(site)
      await ready()
      const tools = '[data-host-action]'
      await page.locator(tools).first().waitFor()
      assert.equal(await page.locator('.ml-team .ml-seat').count(), 10)
      for (const [w, h] of sizes) {
        await resize(w, h)
        await shot('host-' + w + '-' + lang)
        const overflow = await page.locator('.ml-configure').evaluate(el => el.scrollWidth - el.clientWidth)
        assert(overflow <= 1, 'host buttons need ' + overflow + 'px scrolling at ' + w + '/' + lang)
        await geometry(page, tools)
      }
      for (const action of ['nudge', 'shuffle', 'transfer', 'kick']) {
        const seat = ['transfer', 'kick'].includes(action) ? 'seat1' : null
        if (seat) await tap(`[data-host-seat="${seat}"]`)
        await tap(`[data-host-action="${action}"]`)
        if (seat) {
          if (action === 'transfer') await shot('handoff-' + sizes.at(-1)[0] + '-' + lang)
          await tap(`[data-host-confirm="${action}"]`)
          await page.locator('.ml-host-dialog[open]').waitFor({ state: 'detached' })
        }
        assert.deepEqual(await page.evaluate(() => calls.at(-1)), [action, seat])
      }
      await page.evaluate(() => demote())
      assert.equal(await page.locator(tools).count(), 0)
      await page.evaluate(() => { messages.length = 0; events.nudge() })
      assert(await page.evaluate(() => messages.some(Boolean)))
      await page.locator('.ml-nudged').waitFor()
      await page.evaluate(() => events.kicked())
      await page.waitForFunction(() => window.exited)
      const [self, other, guest] = await page.evaluate(() => results())
      await tap('[data-result-tab="teams"]')
      const like = id => `[data-like="${id}"]`
      const friend = id => `[data-friend-seat="${id}"]`
      await page.locator(friend(other)).waitFor({timeout:3500})
      const buddy = await page.evaluate(() => window.ids[3])
      await page.locator(friend(buddy) + ':disabled[data-friend-state="friends"]').waitFor({timeout:4000})
      for (const selector of [like(self), friend(self), friend(guest)])
        assert.equal(await page.locator(selector + ':enabled').count(), 0, selector)
      for (const [w, h] of mouse ? sizes : [...sizes, [390, 844]]) {
        await resize(w, h)
        await page.locator('.board').evaluate(board => board.scrollTo(0,0))
        await shot('teams-' + w + '-' + lang)
        await geometry(page, '[data-like]:enabled, [data-friend-seat]:enabled')
      }
      for (const id of [other, guest]) {
        await tap(like(id))
        await page.locator(like(id) + ':enabled').waitFor({ state: 'detached' })
      }
      assert.deepEqual(await page.evaluate(() => likes), [other, guest])
      const response = page.waitForResponse(r =>
        r.url().endsWith('/api/account/social') && r.request().method() === 'POST')
      await tap(friend(other))
      const reply = await response
      assert.deepEqual(reply.request().postDataJSON(), { kind: 'request', name: 'Sprout' })
      assert(reply.ok())
      await page.locator(friend(other) + ':disabled[data-friend-state="requested"]').waitFor({ timeout: 4000 })
      assert.equal((await page.locator(friend(other)).textContent()).trim(), { tw:'已申請', cn:'已申请', en:'Requested' }[lang])
      cloud.check()
      assert(cloud.state.outgoing.includes('Sprout'))
    },
    sizes[0], webkit, cloud.start, { mouse, skipBoot: true, softwareCompositing: true },
  )
}
