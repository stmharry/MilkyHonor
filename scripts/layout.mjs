import { openPractice, homeEntry, legacyHome, openHub, closeHub, hostRoom } from './match-hub.mjs'
import { openFieldGuide, openHomeSettings, selectHomeHero, setHomeLanguage, setPlayMode } from './menu-actions.mjs'
import { rotateCheck } from './rotation.mjs'
import { chooseField, noNative } from './fields.mjs'
// Rehearse the complete release on a loopback room. The host supplies the
// final hit and sample history, with no script injected into the game build.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { needsLandscape, playTest } from './play-test.mjs'
import { Game } from '../src/sim/game.ts'
import { itemList, recommended } from '../src/sim/items.ts'
import { refresh } from '../src/sim/units.ts'
import { Profile, SAVE_KEY } from '../src/meta/profile.ts'
// A v2.0 baseline uses the matching v8 server, isolated from the release under test.
const { createHost } = await import(
  (process.env.PREVIOUS_CLIENT === '1' && process.env.PREVIOUS_SERVER) || '../server/http.ts'
)
import { exampleHistory } from './example-history.mjs'
import { checkLegend, combinedFace, installPads, navigateByPad } from './pad-fixture.mjs'

if (process.env.SITE || process.env.ROOM_SERVER) throw Error('Layout capture requires a local build')
const desktop = process.argv.includes('--desktop')
const viewports = {
  laptop: [1280, 800],
  mac: [1512, 982],
  fhd: [1920, 1080],
  landscape: [852, 393],
  maxPhone: [932, 430],
  portrait: [393, 852],
  desktop: [1440, 900],
  tv: [1600, 900],
  compact: [568, 320],
  short: [480, 270],
  tiny: [320, 568],
  narrow: [360, 740],
  phone: [390, 844],
  plus: [430, 932],
  inset: [852, 393, 59, 0, 21],
  installed: [393, 852, 0, 59, 34],
  hd: [1280, 720],
  tablet: [1024, 768],
  tabletTall: [768, 1024],
}
const defaults = desktop ? 'laptop,desktop,mac,fhd' : 'landscape,portrait,tiny,desktop,tv'
const sizes = (process.env.VIEWS || defaults).split(',')
const locales = (process.env.LANGS || (desktop ? 'tw,en' : 'tw,en,cn')).split(',')
for (const size of sizes) assert(Object.hasOwn(viewports, size), 'Unknown viewport ' + size)
const extended = desktop || process.env.EXTENDED_LAYOUT === '1'
const range = (
  process.env.SCREENS ||
  'home,prep,draft,lobby,battle,tv' + (desktop ? ',bridge,duel' : extended ? ',bridge' : '')
).split(',')
const webkit = process.env.MOBILE_WEBKIT === '1'
const controller = process.env.PAD_LAYOUT === '1'
const active = (key) => range.includes(key)
const focus = process.env.CAPTURE ? process.env.CAPTURE.split(',') : null
const start = desktop ? viewports.desktop : viewports.landscape
const games = []

// The test origin is disposable. Populate a full timeline through the same
// versioned save format that a returning player would open.
function returningProfile() {
  const profile = new Profile({ getItem: () => null, setItem: () => {} })
  const history = Array.from({ length: 12 }, (_, i) => {
    const won = i % 3 !== 1
    const mode = ['classic', 'classic', 'duel', 'aram'][i % 4]
    const ranked = mode === 'classic'
    return {
      at: Date.UTC(2026, 10, 22 - i, 12),
      hero: ['sigma', 'little', 'veil', 'egg'][i % 4],
      mode,
      ranked,
      won,
      seconds: 605 + 29 * i,
      kills: 12 - i,
      deaths: i,
      assists: 18 - i,
      medal: i % 3 === 2 ? '' : won ? 'MVP' : 'SVP',
      delta: ranked ? (won ? 1 : -1) : 0,
      protected: false,
      reward: won ? 100 : 50,
    }
  })
  return JSON.stringify({ ...profile.save, history, stars: process.env.LONG_RANK ? 513 : 23, protection: 75, coins: 12580 })
}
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
        if (options.mode === 'aram') {
          // Pin the level through rotations. Leave the real hand rules intact.
          for (const u of g.world.roster) {
            if (u.bot) g.setBot(u.id, false)
            u.xp = 0
          }
        }
        step()
        // Keep the lock row populated during desktop HUD captures. This uses
        // the same short scout reveal and fog rules as a match.
        if (entry.scouting) {
          const me = g.world.roster.find((u) => !u.bot)
          for (const u of g.world.roster)
            if (u.team !== me.team)
              u.buffs.reveal = { until: g.world.time + 0.5, source: me.id, value: 1 }
        }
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
    el.getClientRects().length && !el.closest('[hidden], .hero-reel [aria-hidden=true]') && getComputedStyle(el).visibility === 'visible'
  const rect = (el) => {
    const r = el.getBoundingClientRect()
    return [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10)
  }
  const id = (el) => [el.tagName, ...el.classList, ...Object.keys(el.dataset).slice(0, 2)].join('.')
  const target =
    [...document.querySelectorAll('dialog[open]')].at(-1) ||
    document.querySelector('.mh-shade:not([hidden]) .mh-dialog') ||
    document.body
  const buttons = [...target.querySelectorAll('button,[role=slider],input:not([type=hidden]),[role=button]')]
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
  const landmarks = {}
  for (const selector of [
    '#spot',
    '.home-head > .brand',
    '#menu .tools',
    '.utility',
    '.hero-copy',
    '.hero-carousel',
    '.hero-reel > button[data-step="-1"]',
    '.hero-reel > button[data-step="0"][aria-pressed=true]',
    '.hero-reel > button[data-step="1"]',
    '.playbook',
    '.entry-battle',
    '.entry-rank',
    '.rank-level',
    '.rank-queue',
    '.rank-crest',
    '.entry-party',
    '.hub-maps',
    '.hub-options',
    '.hub-actions',
    '.hub-actions .launch',
    '.hub-options .ui-segmented',
    '.hub-options [data-play-mode][aria-pressed=true]',
    '.hub-hero',
    '.hub-roll',
    'dialog[open]',
    '.mh-meta .surface',
    '.mh-meta .history .scroll',
    '.mh-meta .catalog',
    '.boutique',
    '.bp',
    '.aram-draft',
    '[data-aram-bench]',
    '.aram-rules',
    '.ml-head',
    '.ml-key',
    '.ml-to-hub',
    '.ml-join button',
    '.ml-join input',
    '.ml-battlefield',
    '.ml-code b',
    '.ml-invite',
    '.ml-roster',
    '.ml-spells',
    '.ml-table',
    '.ml-invitation',
    '.ml-foot',
    '.mh-score',
    '.mh-timers',
    '.mh-feed',
    '.mh-respawn',
    '[data-recap-toggle]',
    '[data-recap]',
    '[data-fold-hand]',
    '.solo-ai',
    '.mh-wallet',
    '.mh-quick',
    '.mc-stick',
    '.ma-options',
    '.mh-board',
    '.mh-market',
    '.mh-shelf',
    '.mh-details',
    '.mh-filter-row',
    '.mh-attributes',
    '.mh-market nav',
    '.mh-market footer',
    '.mh-market section',
    '.mh-shop-actions',
    '.mh-dialog',
    '.mh-map',
    '.mc-fan',
    '.mc-belt',
    '.mh-result .board',
    '.mh-result .overview',
    '.mh-result .radar',
    '.mh-meta .hero-result',
    '.mh-result .board tbody:last-child tr:last-child',
    '.mh-result footer',
    '.ml-grid',
    '.pad-legend',
    '[data-bc-hud]',
    '.bc-roster',
    '.bd-desk',
    '.bpdm',
  ]) {
    const el = selector === 'dialog[open]' ? target.closest(selector) : document.querySelector(selector)
    if (el && show(el)) {
      landmarks[selector] = {
        rect: rect(el),
        scroll: [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight],
      }
    }
  }
  const clearance = {}
  if (document.body.dataset.page === 'home' && innerWidth > innerHeight) {
    const names = ['.home-head > .brand', '#menu .tools', '.hero-copy', '.utility']
    for (const [i, first] of names.entries()) {
      for (const second of names.slice(i + 1)) {
        if (!landmarks[first] || !landmarks[second]) continue
        const [x, y, w, h] = landmarks[first].rect
        const [u, v, a, b] = landmarks[second].rect
        clearance[first + ' to ' + second] = Math.round(10 * Math.max(x - u - a, u - x - w, y - v - b, v - y - h)) / 10
      }
    }
  }
  return {
    clearance,
    page: document.body.dataset.page,
    wide: document.documentElement.scrollWidth - innerWidth,
    tall: document.documentElement.scrollHeight - innerHeight,
    buttons,
    overflow,
    landmarks,
  }
}

await playTest(
  desktop ? 'desktop' : 'layout',
  async ({ page, site, context, out, ready, tap, resize, watch }) => {
    page.setDefaultTimeout(60000)
    if (desktop) {
      const coarse = await page.evaluate(
        () => navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches,
      )
      assert(!coarse, 'Desktop capture must use a mouse')
    }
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
    const measure = async (name, p = page, views = sizes, openAfterResize) => {
      if (!active(name.split('-')[0])) return
      if (focus && !focus.includes(name)) return
      console.log('Capturing', name)
      // The ARAM spectator view shares the same portrait exemption as the
      // broadcast desk, even though its capture lives in the bridge group.
      const spectator = name.startsWith('tv-') || name === 'bridge-tv'
      if (spectator) assert.equal(await p.locator('body').getAttribute('data-page'), 'broadcast')
      let surface
      if (controller) {
        await connectPad(p)
        surface = await p.evaluate(async ({ B, Y }) => {
          const battle =
            document.body.dataset.page === 'battle' && !document.querySelector('.mh-result[open]')
          const modal = document.querySelector('dialog[open],.mh-shade:not([hidden]) [aria-modal=true]')
          if (document.activeElement?.matches('.ml-entry input')) await window.stroke(B)
          if (!battle || modal) await window.stroke(Y)
          if (battle || document.querySelector('[data-pad-lab]:not([hidden])')) return null
          return document.querySelector('dialog[open]') ? 'dialog[open]' : 'body'
        }, await combinedFace(p))
      }
      for (const view of views) {
        const [width, height, side = 0, top = 0, bottom = 0] = viewports[view]
        await p.setViewportSize({ width, height })
        // A real mouse movement hands navigation back to the pointer.
        // Leave the pad cursor intact while rotating controller captures.
        if (desktop && !controller) await p.mouse.move(width - 1, height - 1)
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
        // Capture Home and its panels at the requested portrait size. The
        // home-* group also includes the landscape-only battlefield pickers.
        const upright = !desktop && width <= height && !spectator
        if (upright && (await needsLandscape(p))) {
          await rotateCheck(p, lang)
          await p.screenshot({ path: path + '-rotate.png', animations: 'disabled', scale: 'css', timeout: 60000 })
          // Real touch actions resume only after returning to landscape.
          await p.setViewportSize({ width: height, height: width })
          await p.locator('.rotate-view[open]').waitFor({ state: 'detached' })
          await p.evaluate(() => {
            for (const edge of ['left', 'right', 'top', 'bottom'])
              document.documentElement.style.removeProperty('--safe-' + edge)
          })
          await ready(p)
        }
        if (openAfterResize) await openAfterResize()
        // Blink can keep the last tapped tab :active through the first few
        // frames. Read its resting target, after the press transition ends.
        if (name.startsWith('home-settings')) {
          await p.waitForFunction(() => !document.querySelector('[data-settings-tab]:active'))
          await p.evaluate(() => Promise.allSettled(
            [...document.querySelectorAll('[data-settings-tab]')].flatMap(tab => tab.getAnimations().map(a => a.finished)),
          ))
        }
        assert.equal(await p.locator('body[data-rotate], .rotate-view[open]').count(), 0, path)
        if(!process.env.PREVIOUS_CLIENT)await noNative(p)
        const report = await p.evaluate(layout)
        writeFileSync(path + '.json', JSON.stringify(report, null, 2) + '\n')
        await p.screenshot({ path: path + '.png', animations: 'disabled', scale: 'css', timeout: 60000 })
        if (!process.env.PREVIOUS_CLIENT && ['home', 'home-sigma', 'home-little'].includes(name)) {
          const stage = report.landmarks['#spot'].rect
          const carousel = report.landmarks['.hero-carousel'].rect
          const center = ([x, , w]) => x + w / 2
          const active = report.landmarks['.hero-reel > button[data-step="0"][aria-pressed=true]']?.rect
          assert(Math.abs(center(stage) - center(carousel)) <= 1, 'Carousel off center at ' + path)
          assert(active && Math.abs(center(active) - center(carousel)) <= 1, 'Active portrait off center at ' + path)
          for (const step of [-1, 1]) {
            const neighbor = report.landmarks[`.hero-reel > button[data-step="${step}"]`]?.rect
            assert(neighbor && step * (center(neighbor) - center(active)) >= (neighbor[2] + active[2]) / 2 - 0.2,
              'Missing or overlapping neighbor at ' + path)
          }
          const copy = p.locator('#menu .hero-copy')
          assert.equal(await copy.count(), 1, path)
          for (const control of ['h2', '.gallery[data-act=roster]', '.moves [data-act=skills]'])
            assert(await copy.locator(control).isVisible(), 'Missing hero control ' + control + ' at ' + path)
          const [, copyTop, , copyHeight] = report.landmarks['.hero-copy'].rect
          assert(stage[3] > 0 && copyTop >= stage[1] + stage[3] - 1, 'Hero intro covers the stage at ' + path)
          assert(carousel[1] >= copyTop + copyHeight - 1, 'Hero controls cover the carousel at ' + path)
          const [left, dockTop] = report.landmarks['.playbook'].rect
          if (width > height) {
            assert.equal(Object.keys(report.clearance).length, 6, 'Missing header at ' + path)
            const [tx, ty, tw, th] = report.landmarks['#menu .tools'].rect
            const [x, y, w, h] = report.landmarks['.utility'].rect
            if (width >= 720) {
              assert(tx + tw < x && Math.abs(ty + th / 2 - y - h / 2) <= 1, 'Shortcuts off the top row at ' + path)
            } else {
              assert(ty > y + h && Math.abs(tx - left) <= 1, 'Shortcuts off the right dock at ' + path)
            }
            assert(dockTop > Math.max(ty + th, y + h), 'Header covers dock at ' + path)
            assert(x + w <= width - side + 0.5, 'Header extends into the safe inset at ' + path)
            assert(left >= carousel[0] + carousel[2] - 1, 'Cards cover carousel at ' + path)
          } else assert(dockTop >= carousel[1] + carousel[3] - 1, 'Cards cover hero controls at ' + path)
          const [rankX, , rankW] = (report.landmarks['.rank-queue'] ?? report.landmarks['.rank-level']).rect
          const [crestX] = report.landmarks['.rank-crest'].rect
          assert(rankX + rankW < crestX, 'Rank stars touch the crest at ' + path)
          const clipped = await p.locator('#menu .tools button span').evaluateAll((nodes) =>
            nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.innerText))
          assert.deepEqual(clipped, [], 'Truncated Home shortcut at ' + path)
        }
        if (!process.env.PREVIOUS_CLIENT && /^home-(classic|duel)$/.test(name)) {
          const loadout = report.landmarks['.hub-hero']
          assert(loadout?.scroll.every(delta => delta <= 1), 'Hero or loadout link clipped at ' + path)
        }
        if (!process.env.PREVIOUS_CLIENT && name.startsWith('home-settings'))
          assert(!report.overflow.some(item => item.key.startsWith('BUTTON.settingsTab')), 'Clipped tab at ' + path)
        if (!process.env.PREVIOUS_CLIENT && name === 'draft-aram') {
          const [, y, , h] = report.landmarks['[data-aram-bench]'].rect
          assert(report.landmarks['.aram-rules'].rect[1] >= y + h, 'Rules cover the ARAM bench at ' + path)
        }
        if (!process.env.PREVIOUS_CLIENT && ['lobby-teams', 'lobby-aram', 'lobby-duel'].includes(name)) {
          const digits = report.landmarks['.ml-code b']
          const [x, , w] = digits.rect
          assert(digits.scroll[0] <= 1 && x + w <= report.landmarks['.ml-invite'].rect[0],
            'Room number touches the invitation at ' + path)
          const roster = report.landmarks['.ml-roster']
          const spells = report.landmarks['.ml-spells']
          if (roster && spells) {
            const [, y, , h] = roster.rect
            assert(y + h <= spells.rect[1], 'Spells cover heroes at ' + path)
          }
        }
        if (!process.env.PREVIOUS_CLIENT) {
          for (const [pair, gap] of Object.entries(report.clearance)) {
            const minimum = pair === '#menu .tools to .utility' ? 4 : 12
            assert(gap >= minimum - 0.1, path + ' ' + pair + ' has only ' + gap + 'px clearance')
          }
          if (/^(battle|bridge|duel)-(down|recap)$/.test(name)) {
            const [x, y, w, h] = report.landmarks['.mh-respawn'].rect
            const [u, v, a, b] = report.landmarks['[data-recap-toggle]'].rect
            const gap = v - y - h
            assert(Math.abs(x + w / 2 - u - a / 2) < 1 && gap >= 2.9 && gap <= 8, 'Unstacked death controls ' + path)
            assert(a >= 44 && b >= 44, 'Undersized recap toggle ' + path)
            for (const tag of ['.mh-timers', '.mh-feed']) {
              const marker = report.landmarks[tag]
              if (!marker) continue
              const [tx, ty, tw, th] = marker.rect
              if (!tw || !th) continue
              for (const key of ['.mh-respawn', '[data-recap-toggle]', '[data-recap]']) {
                if (!report.landmarks[key]) continue
                const [cx, cy, cw, ch] = report.landmarks[key].rect
                assert(tx + tw <= cx || cx + cw <= tx || ty + th <= cy || cy + ch <= ty,
                  tag + ' covers ' + key + ' at ' + path)
              }
            }
            const below = report.landmarks[name.endsWith('down') ? '[data-fold-hand]' : '[data-recap]']
            if (below) assert(below.rect[1] > v + b, 'Overlapping hand or damage breakdown ' + path)
          }
        }
        if (surface) {
          const scope = await p.locator('.field-popup[open]').count() ? '.field-popup[open]' : surface
          await checkLegend(p, scope)
        }
        assert(report.wide <= 1 && report.tall <= 1, 'Document exceeds viewport at ' + path)
        // WebKit can round a fractional border-box down by a tenth of a
        // pixel. Report the actual control instead of a generic screenshot diff.
        const undersized = report.buttons.filter((b) => !b.disabled && Math.min(b.w, b.h) < 43.88)
        assert.deepEqual(undersized, [], 'Small touch targets at ' + path + ' ' + JSON.stringify(undersized))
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
    const openResults = async () => {
      // Older comparison builds open the report directly.
      if (process.env.PREVIOUS_CLIENT === '1') {
        await wait('[data-continue]:visible,[data-rematch]:visible')
        if (await page.locator('.mh-result [data-rematch]').isVisible()) return
      }
      await tap('[data-outcome=win] [data-continue]')
      await wait('[data-rematch]')
    }
    const exit = async (sel) => {
      await tap(sel)
      await wait(homeEntry)
      await ready()
    }
    const dismiss = 'dialog.prompt[open] header [data-dismiss]'
    const go = async (p, url) => {
      await p.goto(url)
      await ready(p)
    }
    const chooseHero = async (id) => {
      if (!process.env.PREVIOUS_CLIENT) return selectHomeHero(page, id)
      // Older builds have the same roster dialog but no hero id on #menu.
      await tap('#menu [data-act=roster]')
      await tap('dialog.family[open] [data-card=' + id + ']')
      await page.locator('dialog.family[open]').waitFor({ state: 'hidden' })
    }
    let lang
    for (lang of locales) {
      assert(['tw', 'en', 'cn'].includes(lang))
      await resize(...start)
      if (extended || process.env.LONG_RANK)
        await page.evaluate(([key, data]) => localStorage.setItem(key, data), [SAVE_KEY, returningProfile()])
      await go(page, site)
      await setHomeLanguage(page, lang)
      await openHub(page, 'classic')
      await closeHub(page)
      if (extended) await chooseHero('frog')
      if (active('home')) {
        await measure('home')
        if (!focus || focus.some((n) => /^home-(sigma|classic|duel|aram|spell|lane|ai)$/.test(n))) {
          await chooseHero('sigma')
          if (extended) await measure('home-sigma')
          for (const mode of ['duel', 'aram', 'classic']) {
            await openHub(page, mode)
            await measure('home-' + mode)
          }
          if (!legacyHome) {
            for (const [field, name] of [['spell','spell'],['lane','lane'],['difficulty','ai']]) {
              if (focus && !focus.includes('home-' + name)) continue
              await measure('home-' + name, page, sizes, async () => {
                if (!await page.locator('.field-popup[open]').count()) {
                  // A touch hands focus to the pointer. Exercise the paired
                  // controller path when capturing the pad's legend.
                  const trigger = '.hub-options [name=' + field + ']'
                  if (controller) {
                    await navigateByPad(page)(trigger)
                    await page.evaluate((key) => window.stroke(key), (await combinedFace(page)).A)
                  } else await tap(trigger)
                  await wait('.field-popup[open]')
                }
              })
              if (await page.locator('.field-popup[open]').count()) {
                if (controller) await page.evaluate((key) => window.stroke(key), (await combinedFace(page)).B)
                else await tap('.field-popup[open] [data-dismiss]')
                await page.locator('.field-popup[open]').waitFor({ state: 'detached' })
              }
            }
          }
          await closeHub(page)
          await chooseHero('frog')
        }
        if (extended && (!focus || focus.includes('home-little'))) {
          await chooseHero('little')
          await measure('home-little')
          await chooseHero('frog')
        }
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
        for (const action of ['roster', 'skills', ...(legacyHome ? ['spell'] : []), 'settings', 'help']) {
          if (focus && !focus.some((name) => name.startsWith('home-' + action))) continue
          if (action === 'help') await openFieldGuide(page)
          else await tap('#menu [data-act=' + action + ']')
          await wait(dismiss)
          await measure('home-' + action)
          if (action === 'settings') {
            const account = await page.locator('#prefs-account').isVisible()
            if (!process.env.PREVIOUS_CLIENT) assert(account, 'Home settings must open on Account')
            if (account && focus?.includes('home-settings-account')) await measure('home-settings-account')
            const tabs = account ? ['audio', 'display', 'controls'] : ['display', 'controls']
            for (const tab of tabs) {
              const selector = '[data-settings-tab=' + tab + ']'
              if (process.env.PREVIOUS_CLIENT && !(await page.locator(selector).count())) continue
              await tap(selector)
              await wait('#prefs-' + tab)
              await measure('home-settings-' + tab)
            }
          }
          if (action === 'help') {
            await tap('dialog.prompt[open]:has(.guide) header [data-dismiss]')
            await tap('.preferences[open] header [data-dismiss]')
          } else await tap(dismiss)
        }
      }
      if (active('prep')) {
        for (const tab of ['rank', 'prep', 'wardrobe']) {
          const extra = { prep: 'runes', wardrobe: 'tryon' }[tab]
          if (focus && ![tab, extra].some((name) => name && focus.includes('prep-' + name))) continue
          await tap('#menu .tools [data-meta=' + tab + ']')
          await wait('.mh-meta[open]')
          if (extended && tab === 'rank') assert.equal(await page.locator('.mh-rank .match').count(), 12)
          await measure('prep-' + tab)
          if (extended && tab === 'wardrobe') {
            await chooseField(page.locator('.mh-wardrobe :is(.game-picker,select)[name=hero]'), 'veil')
            await tap('.mh-wardrobe [data-look-slot=presets]')
            await tap('.mh-wardrobe [data-look-item=streamer]')
            await measure('prep-tryon')
          }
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
        await openPractice(page)
        await tap('.bp [data-card=egg]')
        await measure('draft-ban')
        await tap('.bp [data-confirm=ban]')
        await tap('.bp [data-card=frog]:enabled')
        await measure('draft-pick')
        if (extended) {
          await tap('.bp [data-filter=farm]')
          await measure('draft-filter')
          await tap('.bp [data-filter=all]')
          await tap('.bp [data-card=frog]:enabled')
        }
        await tap('[data-confirm=pick]')
        await wait('.bp [data-confirm=ready]')
        await measure('draft-ready')
        await exit('.bp [data-exit]')
        await openHub(page, 'aram')
        if (!process.env.PREVIOUS_CLIENT || (await page.locator('.hub-options [data-play-mode]').count()))
          await setPlayMode(page, 'solo')
        await tap('[data-act=play]')
        await wait('[data-aram-start]')
        await tap('[data-aram-reroll]')
        await measure('draft-aram')
        await tap('[data-aram-back]')
        await closeHub(page)
      }
      if (active('lobby') || active('battle') || active('tv')) {
        const foot = '.ml-foot .ml-gold:enabled'
        const first = await context.newPage()
        first.setDefaultTimeout(60000)
        await first.emulateMedia({ reducedMotion: 'reduce' })
        watch(first)
        const button = (p, sel) => tap(sel, 0, p)
        try {
          if (
            active('tv') &&
            (!focus || focus.some((n) => /^tv-(standings|wins|damage|kills|feats|history|archive)$/.test(n)))
          ) {
            await go(first, new URL('?spectate=1&voice=0', site).href)
            await wait('[data-party=mvp]', first)
            await button(first, '[data-party=mvp]')
            await wait('.bpdm[data-slide=mvp]', first)
            await measure('tv-standings', first)
            if (extended) {
              for (const slide of ['wins', 'damage', 'kills', 'feats']) {
                await button(first, '[data-party=' + slide + ']')
                await wait('.bpdm[data-slide=' + slide + ']', first)
                await measure('tv-' + slide, first)
              }
            }
            await button(first, '[data-party=history]')
            await wait('[data-past]', first)
            await measure('tv-history', first)
            await button(first, '[data-past]')
            await wait('[data-archived]', first)
            await measure('tv-archive', first)
            await first.goto('about:blank')
          }
          const guest = '小綠 Milky'
          if (!process.env.PREVIOUS_CLIENT) {
            await openHomeSettings(page)
            await page.locator('#prefs-account [data-local-name]').fill(guest)
            await tap('.preferences header [data-dismiss]')
          }
          await tap('[data-act=rooms]')
          await wait('.ml-join input')
          if (!process.env.PREVIOUS_CLIENT) {
            await wait('.ml-entry .ml-setup.ml-actions')
            assert.equal(await page.locator('.ml-entry :is(.ml-player, .ml-local, #ml-voice-notice)').count(), 0)
            const info = page.locator('.ml-entry .ml-local-info')
            assert.equal(await info.count(), 1)
            assert.equal(await info.isVisible(), await info.locator('.ml-nearby > .ml-shortcut[data-room]').count() > 0)
          }
          await measure('lobby-enter')
          await tap('.ml-back')
          await hostRoom(page, 'classic', process.env.PREVIOUS_CLIENT ? guest : undefined)
          const code = await page.locator('.ml-code b').innerText()
          assert.match(code, /^[0-9]{4}$/)
          await wait(foot)
          if (!process.env.PREVIOUS_CLIENT) assert.equal(await page.locator('.ml-mine bdi').innerText(), guest)
          await tap('[data-tier=easy]')
          await measure('lobby-teams')
          if (extended && active('lobby') && (!focus || focus.includes('lobby-ban'))) {
            await tap('.ml-ban')
            await wait('.ml-banning')
            await measure('lobby-ban')
            await tap('.ml-ban')
          }
          if (active('lobby') && (!focus || focus.includes('lobby-qr'))) {
            await tap((await page.locator('.ml-qr-open').isVisible()) ? '.ml-qr-open' : '.ml-qr-zoom')
            await wait('.ml-qr-dialog[open]')
            await measure(
              'lobby-qr',
              page,
              desktop ? sizes : sizes.filter((key) => key === 'portrait' || key === 'landscape'),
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
              // Only the page being inspected needs a full-resolution WebGL
              // buffer while rotating a pair of live clients in software.
              if (desktop) await resize(568, 320)
              await wait('[data-bc-hud]', first)
              await measure('tv-live', first)
              await button(first, '[data-bc-delay]')
              await wait('[data-bc-delay="10"]', first)
              await measure('tv-delay', first)
              await button(first, '[data-bc-delay]')
              await wait('[data-bc-delay="0"]', first)
              await first.setViewportSize({ width: 480, height: 270 })
              if (desktop) await resize(...start)
            }
            // Results-only comparisons can finish the match immediately.
            if (
              active('battle') &&
              (!focus ||
                focus.some(
                  (name) => name.startsWith('battle-') && !['battle-result', 'battle-teams'].includes(name),
                ))
            ) {
              if (desktop && (!focus || focus.includes('battle-hud'))) {
                room.scouting = true
                await wait('.mh-locks [data-lock] img')
              }
              await measure('battle-hud')
              room.scouting = false
              const close = async () => {
                await tap('.mh-dialog [data-close]')
                await page.locator('.mh-dialog').waitFor({ state: 'hidden' })
              }
              await tap('.mh-wallet')
              await wait('.mh-market')
              await measure('battle-shop')
              if (extended) {
                await tap('.mh-dialog [data-attr=vamp]')
                await wait('.mh-shelf .mh-stat')
                await measure('battle-vamp')
              }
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
              if (extended) {
                for (const tab of ['display', 'controls']) {
                  await tap('[data-settings-tab=' + tab + ']')
                  await measure('battle-settings-' + tab)
                }
                await tap('[data-abandon]')
                await wait('[data-leave]')
                await measure('battle-leave')
                await tap('dialog:has([data-leave]) footer [data-dismiss]')
              }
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
              await wait('[data-recap-toggle]')
              await measure('battle-down')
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
            await openResults()
            await measure('battle-result')
            if (extended && active('battle')) {
              await tap('[data-result-tab=charts]')
              await wait('[data-metric=damage]')
              await measure('battle-charts')
              await tap('[data-result-tab=teams]')
              await wait('.mh-result .team-label')
              await measure('battle-teams')
            }
            if (active('tv')) {
              await first.locator('[data-broadcast-report]').waitFor({ timeout: 120000 })
              await measure('tv-report', first)
            }
            await tap('[data-rematch]')
            await wait('.ml-code')
            await measure('lobby-rematch')
          }
          // A rematch exits to Join, a fresh host returns to the battlefield.
          const leaveRoom = async () => {
            await tap('.ml-back')
            await wait('.ml-actions:visible,.battlefields:visible')
            if (await page.locator('.ml-actions').isVisible()) await tap('.ml-back')
            else await closeHub(page)
            await wait(homeEntry)
          }
          await leaveRoom()
          if (active('lobby') && (!focus || focus.some((n) => /^lobby-(duel|bridge|aram)$/.test(n)))) {
            await hostRoom(page, extended ? 'duel' : 'aram', '小綠 Milky')
            if (extended) {
              await wait(foot)
              await measure('lobby-duel')
              if (legacyHome) {
                await leaveRoom()
                await hostRoom(page, 'aram', '小綠 Milky')
              } else {
                await chooseField(page.locator('[name=battlefield]'), 'aram')
                await wait('[data-aram-deal]')
              }
            }
            await wait(foot)
            if (extended) await measure('lobby-bridge')
            await tap(foot)
            await wait('[data-aram-reroll]')
            await tap('[data-aram-reroll]')
            await measure('lobby-aram')
            await leaveRoom()
          }
        } finally {
          await first.close()
        }
      }
      if (active('duel')) {
        await go(page, site)
        await hostRoom(page, 'duel', '奶蛙 · Milky')
        await tap('.ml-foot .ml-gold:enabled')
        await wait('.mh-root.mh-duel')
        await ready()
        const room = games.at(-1)
        // The one-lane board must fit two players without leaving eight
        // empty rows. Keep the test opponent at spawn during the menus.
        room.act = (g) => {
          for (const u of g.world.roster) {
            if (u.bot) g.setBot(u.id, false)
            u.gold = 22000
          }
        }
        await measure('duel-hud')
        // The game cancels an open signal wheel on resize. Reopen it via
        // ordinary input in each viewport, including the initial one.
        const openSignals = async () => {
          if (await page.locator('[data-signals-toggle][aria-expanded=true]').count())
            await page.keyboard.press('Escape')
          await tap('[data-signals-toggle]')
          await wait('.mh-pings [data-emotes]')
        }
        await measure('duel-pings', page, sizes, openSignals)
        await measure('duel-emotes', page, sizes, async () => {
          await openSignals()
          await tap('[data-emotes]')
          await wait('[data-signals-back]')
        })
        if (await page.locator('[data-signals-toggle][aria-expanded=true]').count())
          await page.keyboard.press('Escape')
        await tap('.mh-score b:first-of-type')
        await wait('.mh-board')
        await measure('duel-score')
        await tap('.mh-dialog [data-close]')
        await tap('.mh-wallet')
        await tap('[data-attr=vamp]')
        const results = page.locator('.mh-shelf [data-item]:enabled')
        await results.first().waitFor()
        for (const index of [0, 1]) {
          const item = await results.nth(index).getAttribute('data-item')
          await tap('.mh-shelf [data-item=' + item + ']')
          await tap('.mh-order')
          await wait('[data-cancel-order=' + item + ']')
        }
        await measure('duel-orders')
        room.act = (g) => {
          for (const u of g.world.roster) {
            u.items = [...recommended(u.hero, 'duel')]
            refresh(u, true)
          }
        }
        await tap('.mh-market footer [data-slot="5"]')
        await wait('.mh-swaps [data-swap]')
        await measure('duel-swap')
        await tap('.mh-dialog [data-close]')
        if (focus?.some(name => name === 'duel-down' || name === 'duel-recap')) {
          room.act = (g) => {
            const [victim, other] = g.world.roster
            g.combat.damage(other, victim, 99999, { type: 'true', basic: true })
            room.respawning = victim
          }
          await wait('[data-recap-toggle]')
          await measure('duel-down')
          await tap('[data-recap-toggle]')
          await wait('[data-recap] .mh-damage')
          await measure('duel-recap')
          room.respawning = undefined
          await tap('[data-recap-toggle]')
        }
        room.act = (g) =>
          g.down(
            g.world.units.find((u) => u.kind === 'crystal' && u.team === 1),
            g.world.roster[0],
          )
        await openResults()
        await measure('duel-result')
      }
      if (active('bridge')) {
        await go(page, site)
        await hostRoom(page, 'aram', '小綠 Milky')
        const code = await page.locator('.ml-code b').innerText()
        const startGame = '.ml-foot .ml-gold:enabled'
        await tap(startGame)
        await wait('[data-aram-reroll]')
        await tap(startGame)
        const cards = '.ma-draft:not([hidden]) [data-augment]'
        const folded = '.ma-draft[data-folded]:not([hidden]) [data-fold-hand]'
        await wait(cards)
        await ready()
        await tap('[data-fold-hand]')
        await wait(folded)
        const room = games.at(-1)
        room.scouting = true
        room.act = (g) => {
          g.world.roster[0].gold = 11000
        }
        await wait('.mh-locks [data-lock]:nth-child(5)')
        await measure('bridge-folded')
        await tap(folded)
        await wait(cards)
        await measure('bridge-hand')
        await tap('[data-fold-hand]')
        await wait(folded)
        room.act = (g) => {
          const me = g.world.roster[0]
          const rival = g.world.roster.find((u) => u.team !== me.team)
          g.combat.damage(rival, me, 250, { type: 'true', basic: true })
          g.combat.damage(rival, me, 99999, { type: 'true', tag: 'coin' }, 0)
          me.deadUntil = g.world.time + 20
          room.respawning = me
        }
        await wait('.ma-draft[data-dead] [data-augment]')
        await wait('[data-recap-toggle]')
        await measure('bridge-down')
        await tap('[data-recap-toggle]')
        await wait('[data-recap] .mh-damage')
        await page.locator('.ma-draft').waitFor({ state: 'hidden' })
        await measure('bridge-recap')
        await tap('[data-recap-toggle]')
        await wait(folded)
        await tap(folded)
        await wait(cards)
        room.act = (g) => {
          room.respawning = undefined
          g.world.roster[0].deadUntil = g.world.time
        }
        await wait('.ma-draft:not([data-dead],[data-folded],[hidden]) [data-augment]')
        await measure('bridge-return')
        room.scouting = false
        await tap(cards, 1)
        await page.locator('.ma-draft').waitFor({ state: 'hidden' })
        await tap('.mh-wallet')
        await tap('[data-item=cappa]')
        await wait('.mh-trade[data-buy=cappa]:enabled')
        await measure('bridge-shop')
        await tap('.mh-trade')
        await page.locator('[data-caps]').filter({ hasText: '×1' }).waitFor()
        await tap('.mh-dialog [data-close]')
        room.act = (g) => {
          for (const [i, u] of g.world.roster.entries()) {
            delete u.offer
            u.items = [...recommended(u.hero, 'aram')]
            u.hats = i === 0 ? 50 : i + 1
            u.augments = ['goose', i % 2 ? 'micro' : 'colossus', 'chain', i % 2 ? 'comet' : 'hatter']
            u.level = 15
            refresh(u, true)
          }
        }
        await wait('.mh-quick [data-buy=cappa]')
        await measure('bridge-hats')
        await tap('.mh-score b:first-of-type')
        await wait('.mh-board .ma-loadout')
        await measure('bridge-score')
        await tap('.mh-dialog [data-close]')
        if (!focus || focus.includes('bridge-tv')) {
          await go(page, new URL('?spectate=1&room=' + code + '&voice=0', site).href)
          await page.locator('.bc-roster .ma-loadout').filter({ hasText: '×50' }).waitFor()
          await measure('bridge-tv')
        }
        room.act = (g) =>
          g.down(
            g.world.units.find((u) => u.kind === 'crystal' && u.team === 1),
            g.world.roster[0],
          )
      }
    }
  },
  start,
  webkit,
  makeHost,
  { mouse: desktop },
)
