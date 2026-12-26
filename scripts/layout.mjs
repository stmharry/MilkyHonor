// Rehearse the complete release on a loopback room. The host supplies the
// final hit and sample history, with no script injected into the game build.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { playTest } from './play-test.mjs'
import { Game } from '../src/sim/game.ts'
import { itemList } from '../src/sim/items.ts'
import { createHost } from '../server/http.ts'
import { exampleHistory } from './example-history.mjs'
import { checkLegend, installPads } from './pad-fixture.mjs'

if (process.env.SITE || process.env.ROOM_SERVER) throw Error('Layout capture requires a local build')
const viewports = {
  landscape: [852, 393],
  portrait: [393, 852],
  desktop: [1440, 900],
  tv: [1600, 900],
  compact: [568, 320],
  tiny: [320, 568],
  narrow: [360, 740],
  phone: [390, 844],
  plus: [430, 932],
  inset: [852, 393, 59, 0, 21],
  installed: [393, 852, 0, 59, 34],
  hd: [1280, 720],
}
const sizes = (process.env.VIEWS || 'landscape,portrait,desktop,tv').split(',')
const locales = (process.env.LANGS || 'tw,en,cn').split(',')
const range = (process.env.SCREENS || 'home,prep,draft,lobby,battle,tv').split(',')
const webkit = process.env.MOBILE_WEBKIT === '1'
const controller = process.env.PAD_LAYOUT === '1'
const active = (key) => range.includes(key)
const focus = process.env.CAPTURE?.split(',')
const start = [852, 393]
const games = []
const makeHost = () =>
  createHost(
    resolve(process.env.DIST || 'dist'),
    (options) => {
      const g = new Game({ ...options, seed: 121 })
      const entry = { game: g }
      games.push(entry)
      const step = g.step.bind(g)
      g.step = () => {
        // Keep the match alive across slow CPU-rendered captures and rotations.
        // Only this in-memory test host can supply the winning blow.
        for (const u of g.world.units) if (u.kind === 'crystal') u.hp = u.stats.hp
        step()
        if (entry.respawning) entry.respawning.deadUntil = g.world.time + 20
        const act = entry.act
        entry.act = undefined
        act?.(g)
      }
      return g
    },
    new Set(itemList.map((it) => it.id)),
    undefined,
    exampleHistory(),
  )

function layout() {
  const text = (el) =>
    String(el.getAttribute('aria-label') || el.getAttribute('title') || el.innerText || el.tagName)
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 60)
  const show = (el) =>
    el.getClientRects().length &&
    !el.closest('[hidden]') &&
    getComputedStyle(el).visibility === 'visible'
  const rect = (el) => {
    const r = el.getBoundingClientRect()
    return [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10)
  }
  const id = (el) => [el.tagName, ...el.classList, ...Object.keys(el.dataset).slice(0, 2)].join('.')
  const target =
    [...document.querySelectorAll('dialog[open]')].at(-1) ||
    document.querySelector('.mh-shade:not([hidden]) .mh-dialog') ||
    document.body
  const buttons = [...target.querySelectorAll('button,select,input:not([type=hidden]),[role=button]')]
    .filter(show)
    .map((el) => {
      const touch = el.matches('input[type=checkbox],input[type=radio]') ? el.closest('label') || el : el
      const [x, y, w, h] = rect(touch)
      const hit = document.elementFromPoint(x + w / 2, y + h / 2)
      return {
        label: text(el),
        key: id(el),
        x,
        y,
        w,
        h,
        disabled: !!el.disabled,
        center: !!hit && touch.contains(hit),
      }
    })
    .filter((b) => b.w && b.h && b.x < innerWidth && b.y < innerHeight && b.x + b.w > 0 && b.y + b.h > 0)
  const overflow = []
  for (const el of target.querySelectorAll(
    'header,nav,main,aside,section,footer,button,label,small,strong,span,h1,h2,h3,p,b,em,div,li',
  )) {
    if (!el.clientWidth || !show(el) || el.matches('[aria-hidden=true]') || el.closest('svg')) continue
    const s = getComputedStyle(el)
    const dx = el.scrollWidth - el.clientWidth
    const dy = el.scrollHeight - el.clientHeight
    if (
      (dx > 2 && !['auto', 'scroll'].includes(s.overflowX)) ||
      (dy > 2 && ['hidden', 'clip'].includes(s.overflowY))
    ) {
      overflow.push({
        key: id(el),
        label: text(el),
        box: rect(el),
        dx,
        dy,
        overflowX: s.overflowX,
        overflowY: s.overflowY,
      })
    }
  }
  return {
    page: document.body.dataset.page,
    wide: document.documentElement.scrollWidth - innerWidth,
    tall: document.documentElement.scrollHeight - innerHeight,
    buttons,
    overflow,
  }
}

await playTest(
  'layout',
  async ({ page, site, context, out, ready, tap, resize, watch }) => {
    page.setDefaultTimeout(30000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await context.route('**/tts', (route) => route.fulfill({ status: 503 }))
    const connectPad = async (p) => {
      if (!(await p.evaluate(() => !!window.plug))) {
        await p.evaluate(installPads)
        await p.evaluate(() => window.plug(['Joy-Con (L/R)']))
        await p.locator('.pad-badge').first().waitFor({ state: 'attached' })
        await p.waitForFunction(() => !document.getElementById('toast')?.textContent)
      }
    }
    const measure = async (name, p = page, views = sizes) => {
      if (!active(name.split('-')[0])) return
      if (focus && !focus.includes(name)) return
      console.log('Capturing', name)
      let surface
      if (controller) {
        await connectPad(p)
        surface = await p.evaluate(async () => {
          const battle =
            document.body.dataset.page === 'battle' && !document.querySelector('.mh-result[open]')
          const modal = document.querySelector('dialog[open],.mh-shade:not([hidden]) [aria-modal=true]')
          if (!battle || modal) await window.stroke(3)
          if (battle || document.querySelector('[data-pad-lab]:not([hidden])')) return null
          return document.querySelector('dialog[open]') ? 'dialog[open]' : 'body'
        })
      }
      for (const view of views) {
        const [width, height, side = 0, top = 0, bottom = 0] = viewports[view]
        await p.setViewportSize({ width, height })
        await p.evaluate(
          ([x, t, b]) => {
            const root = document.documentElement.style
            for (const [edge, value] of Object.entries({ left: x, right: x, top: t, bottom: b }))
              root.setProperty('--safe-' + edge, value + 'px')
          },
          [side, top, bottom],
        )
        await ready(p)
        await p.evaluate(async () => {
          await document.fonts.ready
          await new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))),
          )
        })
        const dir = join(out, lang, view)
        mkdirSync(dir, { recursive: true })
        const path = join(dir, name)
        const report = await p.evaluate(layout)
        writeFileSync(path + '.json', JSON.stringify(report, null, 2) + '\n')
        await p.screenshot({ path: path + '.png', animations: 'disabled', scale: 'css', timeout: 30000 })
        if (surface) await checkLegend(p, surface)
        assert(report.wide <= 1 && report.tall <= 1, 'Document exceeds viewport at ' + path)
        // WebKit can round a fractional border-box down by a tenth of a
        // pixel. Report the actual control instead of a generic screenshot diff.
        const undersized = report.buttons.filter((b) => !b.disabled && Math.min(b.w, b.h) < 43.88)
        assert.deepEqual(
          undersized,
          [],
          'Small touch targets at ' + path + ' ' + JSON.stringify(undersized),
        )
        console.log(
          lang,
          view,
          name,
          report.buttons.length,
          'controls,',
          report.overflow.length,
          'overflow candidates',
        )
      }
      await p.evaluate(() => {
        for (const edge of ['left', 'right', 'top', 'bottom'])
          document.documentElement.style.removeProperty('--safe-' + edge)
      })
      await p.setViewportSize({ width: start[0], height: start[1] })
      await ready(p)
    }
    const wait = async (sel, p = page) => p.locator(sel).first().waitFor({ timeout: 45000 })
    const exit = async (sel) => {
      await tap(sel)
      await wait('#menu .launch')
      await ready()
    }
    const dismiss = 'dialog.prompt[open] header [data-dismiss]'
    const go = async (p, url) => {
      await p.goto(url)
      await ready(p)
    }
    let lang
    for (lang of locales) {
      assert(['tw', 'en', 'cn'].includes(lang))
      await resize(...start)
      await go(page, site)
      await tap('[data-lang=' + lang + ']')
      await tap('[data-mode=classic]')
      if (active('home')) {
        await measure('home')
        if (controller && (!focus || focus.some((name) => name.startsWith('home-pad')))) {
          await connectPad(page)
          await tap('#menu .pad-badge')
          await wait('[data-pad-manual]')
          await measure('home-pad')
          await tap('[data-pad-check]')
          await wait('[data-pad-lab]')
          await measure('home-pad-test')
          await tap(dismiss)
        }
        for (const action of ['roster', 'skills', 'spell', 'settings', 'help']) {
          if (focus && !focus.some((name) => name.startsWith('home-' + action))) continue
          await tap('#menu [data-act=' + action + ']')
          await wait(dismiss)
          await measure('home-' + action)
          if (action === 'settings') {
            for (const tab of ['display', 'controls']) {
              const selector = '[data-settings-tab=' + tab + ']'
              if (await page.locator(selector).count()) {
                await tap(selector)
                await measure('home-settings-' + tab)
              }
            }
          }
          await tap(dismiss)
        }
      }
      if (active('prep')) {
        for (const tab of ['rank', 'prep', 'wardrobe', 'backup']) {
          await tap('#menu .tools [data-meta=' + tab + ']')
          await wait('.mh-meta[open]')
          await measure('prep-' + tab)
          if (tab === 'prep') {
            const alt = '.mh-meta .tabs button'
            if ((await page.locator(alt).count()) >= 2) {
              await tap(alt, 1)
              await measure('prep-runes')
            }
          }
          await exit('.mh-meta .close')
        }
      }
      if (active('draft')) {
        await tap('[data-act=draft]')
        await tap('.bp [data-card=egg]')
        await measure('draft-ban')
        await tap('.bp [data-confirm=ban]')
        await tap('.bp [data-card=frog]:enabled')
        await measure('draft-pick')
        await tap('[data-confirm=pick]')
        await wait('.bp [data-confirm=ready]')
        await measure('draft-ready')
        await exit('.bp [data-exit]')
        await tap('[data-mode=aram]')
        await tap('[data-act=play]')
        await wait('[data-aram-start]')
        await tap('[data-aram-reroll]')
        await measure('draft-aram')
        await exit('[data-aram-back]')
      }
      if (active('lobby') || active('battle') || active('tv')) {
        const foot = '.ml-foot .ml-gold:enabled'
        const first = await context.newPage()
        first.setDefaultTimeout(30000)
        await first.emulateMedia({ reducedMotion: 'reduce' })
        watch(first)
        const button = (p, sel) => p.locator(sel).first().tap()
        try {
          if (
            active('tv') &&
            (!focus || focus.some((n) => ['tv-standings', 'tv-history', 'tv-archive'].includes(n)))
          ) {
            await go(first, new URL('?spectate=1&voice=0', site).href)
            await wait('[data-party=mvp]', first)
            await button(first, '[data-party=mvp]')
            await wait('.bpdm[data-slide=mvp]', first)
            await measure('tv-standings', first)
            await button(first, '[data-party=history]')
            await wait('[data-past]', first)
            await measure('tv-history', first)
            await button(first, '[data-past]')
            await wait('[data-archived]', first)
            await measure('tv-archive', first)
            await first.goto('about:blank')
          }
          await tap('[data-act=rooms]')
          await wait('.ml-player input')
          await page.locator('.ml-player input').fill('小綠 Milky')
          await tap('.ml-arena[data-mode=classic]')
          await measure('lobby-enter')
          await tap('.ml-actions .ml-gold')
          const code = await page.locator('.ml-code b').innerText()
          assert.match(code, /^[0-9]{4}$/)
          await wait(foot)
          await tap('[data-tier=easy]')
          await measure('lobby-teams')
          if (active('lobby') && (!focus || focus.includes('lobby-qr'))) {
            await wait('.ml-qr-open')
            await tap('.ml-qr-open')
            await wait('.ml-qr-dialog[open]')
            await measure(
              'lobby-qr',
              page,
              sizes.filter((key) => key === 'portrait' || key === 'landscape'),
            )
            await tap('.ml-qr-dialog button')
          }
          if (active('tv')) {
            await go(first, new URL('?spectate=1&room=' + code + '&voice=0', site).href)
            await wait('[data-cast-seat]', first)
            await measure('tv-desk', first)
          }
          if (active('battle') || active('tv')) {
            await tap(foot)
            await wait('.mh-root')
            await ready()
            const room = games.at(-1)
            if (active('tv')) {
              await wait('[data-bc-hud]', first)
              await measure('tv-live', first)
              await button(first, '[data-bc-delay]')
              await wait('[data-bc-delay="10"]', first)
              await measure('tv-delay', first)
              await button(first, '[data-bc-delay]')
              await wait('[data-bc-delay="0"]', first)
              await first.setViewportSize({ width: 480, height: 270 })
            }
            if (active('battle')) {
              await measure('battle-hud')
              const close = async () => {
                await tap('.mh-dialog [data-close]')
                await page.locator('.mh-dialog').waitFor({ state: 'hidden' })
              }
              await tap('.mh-wallet')
              await wait('.mh-market')
              await measure('battle-shop')
              await tap('[data-group=physical]')
              await tap('.mh-shelf [data-item]:enabled')
              await wait('.mh-order')
              await tap('.mh-order')
              await measure('battle-order')
              await close()
              for (const [key, selector] of [
                ['score', '.mh-board'],
                ['skills', '.mh-skills'],
              ]) {
                await tap('[data-open=' + key + ']' + (key === 'score' ? ' b:first-of-type' : ''))
                await wait(selector)
                await measure('battle-' + key)
                await close()
              }
              await tap('[data-menu]')
              await wait(dismiss)
              await measure('battle-settings')
              await tap(dismiss)
              room.act = (g) => {
                const victim = g.world.roster.find((u) => !u.bot)
                const actor = g.world.roster.find((u) => u.team !== victim.team)
                const tower = g.world.units.find((u) => u.kind === 'tower' && u.team === actor.team)
                g.combat.damage(actor, victim, 110, { type: 'true', basic: true })
                g.combat.damage(actor, victim, 280, { type: 'true', tag: 'coin' }, 0)
                g.combat.damage(tower, victim, 99999, { type: 'true' })
                victim.deadUntil = g.world.time + 20
                room.respawning = victim
              }
              await tap('[data-recap-toggle]')
              await wait('[data-recap] .mh-damage')
              await measure('battle-recap')
              room.respawning = undefined
              await tap('[data-recap-toggle]')
            }
            room.act = (g) =>
              g.down(
                g.world.units.find((u) => u.kind === 'crystal' && u.team === 1),
                g.world.roster[0],
              )
            await wait('[data-rematch]')
            await measure('battle-result')
            if (active('tv')) {
              await first.locator('[data-broadcast-report]').waitFor({ timeout: 120000 })
              await measure('tv-report', first)
            }
            await tap('[data-rematch]')
            await wait('.ml-code')
            await measure('lobby-rematch')
          }
          await tap('.ml-back')
          await wait('.ml-actions')
          if (active('lobby')) {
            await tap('.ml-arena[data-mode=aram]')
            await tap('.ml-actions .ml-gold')
            await wait(foot)
            await tap(foot)
            await wait('[data-aram-reroll]')
            await tap('[data-aram-reroll]')
            await measure('lobby-aram')
            await tap('.ml-back')
            await wait('.ml-actions')
          }
        } finally {
          await first.close()
        }
      }
    }
  },
  start,
  webkit,
  makeHost,
)
