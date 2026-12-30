// Against dist: VIEW=852x393 LANG_ID=en node --import tsx scripts/sticker-wheel.mjs
// Set MOBILE_WEBKIT=1 for WebKit and CAPTURE=/absolute/path to redirect captures.
// STICKER_GEOMETRY=1 checks the ARAM launcher through a portrait round trip.
import assert from 'node:assert/strict'
import { isAbsolute } from 'node:path'
import { build } from 'esbuild'
import { fixture } from './fixture.mjs'
import { playTest } from './play-test.mjs'

const { VIEW: view = '568x320', LANG_ID: lang = 'tw', CAPTURE: capture } = process.env
const webkit = process.env.MOBILE_WEBKIT === '1'
const geometry = process.env.STICKER_GEOMETRY === '1'
const mode = geometry ? 'aram' : 'classic'
const mouse = view === '1280x800'
const locales = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }
assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Local fixture only')
assert(['568x320', '852x393', '1280x800'].includes(view), 'Invalid VIEW')
assert(Object.hasOwn(locales, lang), 'Invalid LANG_ID')
if (capture) {
  assert(isAbsolute(capture), 'CAPTURE must be an absolute directory')
  process.env.SHOTS = capture
}
const run = [webkit ? 'webkit' : 'chromium', view, lang].join('-')
const [side, bottom] = view === '852x393' ? [59, 21] : [0, 0]
const toggle = '[data-sticker-toggle]'
const choice = (id) => `.mh-sticker-wheel [data-sticker="${id}"]`
const slots = ['smug', 'grin', 'shook', 'gg']

// Use the actual offline session, controls, HUD and release styles. Keep the
// ten seats idle and advance the match clock explicitly, independent of paint.
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import { LocalSession } from './src/sim/game.ts'
      import { HERO_IDS, LANES } from './src/sim/types.ts'
      import { norm } from './src/sim/math.ts'
      import { Control } from './src/ui/control.ts'
      import { Hud } from './src/ui/hud.ts'
      import { guardTaps } from './src/ui/touch.ts'
      import { portrait } from './src/ui/words.ts'
      import { prefs } from './src/prefs.ts'

      // Match the app's font warmup before mounting buttons in the fixture.
      await Promise.all([
        document.fonts.load('15px Cloudrise', '繁對抗閃現'),
        document.fonts.load('32px Daybreak', '奶蛙榮耀'),
      ])
      const players = HERO_IDS.slice(0, 10).map((hero, i) => ({
        hero, team: i < 5 ? 0 : 1, lane: LANES[i % 5], name: hero, spell: 'flash',
      }))
      const session = new LocalSession({ mode: '${mode}', players, seed: 157 })
      const { id, team, arena } = session
      const rivals = session.game.world.roster.filter(u => u.team !== team)
      window.reveal = visible => {
        for (const u of rivals) {
          if (visible) u.buffs.reveal = { until: 600, value: 1, source: id }
          else delete u.buffs.reveal
        }
      }
      window.reveal(true)
      window.banner = () => session.game.event('kill', session.game.get(id), rivals[0],
        { first: true, target: rivals[0].id })
      const advance = seconds => {
        for (let left = seconds; left > 0; left -= .25) session.advance(Math.min(.25, left))
      }
      advance(9)
      const host = document.querySelector('#match')
      document.body.dataset.page = 'battle'
      document.documentElement.lang = '${locales[lang]}'
      guardTaps(document.querySelector('#scene'))
      const me = () => session.frame.roster.find(u => u.id === id)
      const inputs = []
      const bridge = {
        id, team, arena, mode: arena.mode, lang: prefs.lang, online: false, portrait, me,
        frame: () => session.frame,
        send(input) { inputs.push(input); session.input(input) },
        blocked: () => false, shopOpen: () => false,
        get viewport() { return { width: innerWidth, height: innerHeight } },
        world: (x, y) => ({ x: me().x + (x - innerWidth / 2) / 24, z: me().z + (y - innerHeight / 2) / 18 }),
        vector: (x, y) => norm({ x, z: y }),
        aim() {}, sound() {}, toast() {}, peek() {},
      }
      const control = new Control(host, bridge, true)
      const hud = new Hud(host, bridge, { observeActivation: () => () => {} })
      function paint() {
        control.update(null, hud.handlePad(null))
        hud.update()
        window.trackToggle?.()
      }
      window.sample = (seconds = .05) => {
        advance(seconds)
        paint()
        const events = session.frame.events.filter(e => e.source === id)
        return {
          inputs: inputs.splice(0),
          stickers: events.filter(e => e.type === 'sticker').map(e => e.tag),
          signals: events.filter(e => e.type === 'signal').map(e => e.tag),
        }
      }
      window.slots = prefs.stickerWheel
      document.querySelector('#loading').hidden = true
      requestAnimationFrame(function draw() { paint(); requestAnimationFrame(draw) })
    `,
  },
  bundle: true,
  platform: 'browser',
  format: 'esm',
  write: false,
  loader: { '.css': 'empty' },
})

function layout({ view, side, bottom, open }) {
  const issues = []
  const visible = (el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
  const all = (selector) => [...document.querySelectorAll(selector)].filter(visible)
  const targets = all('[data-sticker-toggle], .mh-sticker-wheel [data-sticker]')
  const locks = all('.mh-locks [data-lock]')
  if (innerWidth + 'x' + innerHeight !== view) issues.push(['viewport', innerWidth, innerHeight])
  if (targets.length !== (open ? 5 : 1)) issues.push(['visible targets', targets.length])
  if (locks.length !== 5) issues.push(['visible locks', locks.length])
  const controls = all(
    '.mc-btn,.mc-stick,.mh-map,.mh-wallet,.mh-quick button,.mh-tools button,.mh-score,.mh-timers span,[data-signals-toggle]',
  )
  const name = (el) => el.dataset.sticker || el.dataset.command || el.outerHTML.slice(0, 70)
  for (const el of [...targets, ...locks]) {
    const r = el.getBoundingClientRect()
    if (
      r.width < 43.9 ||
      r.height < 43.9 ||
      r.left < side - 0.5 ||
      r.top < -0.5 ||
      r.right > innerWidth - side + 0.5 ||
      r.bottom > innerHeight - bottom + 0.5
    )
      issues.push(['small or clipped', name(el), r.toJSON()])
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    if (!el.contains(hit)) issues.push(['covered', name(el), hit && name(hit)])
  }
  for (const [i, el] of targets.entries()) {
    const r = el.getBoundingClientRect()
    for (const other of [...targets.slice(i + 1), ...locks, ...controls]) {
      const b = other.getBoundingClientRect()
      if (
        Math.min(r.right, b.right) - Math.max(r.left, b.left) > 0.5 &&
        Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 0.5
      )
        issues.push(['overlap', name(el), name(other)])
    }
  }
  return issues
}

// Chromium supports simultaneous native contacts. Playwright WebKit only
// exposes native taps, so route its drag events through the actual capture
// owner, hit-testing every new contact as in combat-touch.mjs.
async function contacts(page) {
  if (!webkit) {
    const cdp = await page.context().newCDPSession(page)
    const held = new Map()
    return (type, id, point) => {
      if (type === 'up') held.delete(id)
      else held.set(id, { id, ...point })
      return cdp.send('Input.dispatchTouchEvent', {
        type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type],
        touchPoints: type === 'up' && held.size ? [{ id, ...point }] : [...held.values()],
      })
    }
  }
  return (type, id, point) =>
    page.evaluate(
      ({ type, id, point }) => {
        const pointerId = 1000 + id
        const captures = (window.captures ??= new Map())
        const target = captures.get(pointerId) ?? document.elementFromPoint(point.x, point.y)
        const capture = Element.prototype.setPointerCapture
        Element.prototype.setPointerCapture = function (n) {
          if (n === pointerId) captures.set(n, this)
          else capture.call(this, n)
        }
        try {
          target.dispatchEvent(
            new PointerEvent('pointer' + type, {
              pointerId,
              pointerType: 'touch',
              isPrimary: id === 1,
              bubbles: true,
              cancelable: true,
              clientX: point.x,
              clientY: point.y,
              button: type === 'move' ? -1 : 0,
              buttons: type === 'up' ? 0 : 1,
            }),
          )
        } finally {
          Element.prototype.setPointerCapture = capture
          if (type === 'up') captures.delete(pointerId)
        }
      },
      { type, id, point },
    )
}

await playTest(
  'sticker-wheel',
  async ({ page, site, ready, tap, shot, resize }) => {
    await fixture(page, bundle)
    await page.emulateMedia({ reducedMotion: geometry ? 'no-preference' : 'reduce' })
    await page.addInitScript((lang) => {
      localStorage.setItem('milky-honor.preferences.1', JSON.stringify({ lang, muted: true }))
    }, lang)
    await page.goto(site)
    await ready()
    await page.locator('.mh-' + mode + ' ' + toggle).waitFor()
    await page
      .locator('.mh-locks img')
      .evaluateAll((images) => Promise.all(images.map((img) => img.decode())))
    const insets = (side, bottom, top = 0) =>
      page.evaluate(
        (edges) => {
          for (const [edge, px] of Object.entries(edges))
            document.documentElement.style.setProperty('--safe-' + edge, px + 'px')
        },
        { left: side, right: side, bottom, top },
      )
    await insets(side, bottom)
    assert.deepEqual(await page.evaluate(() => window.slots), slots)
    const center = (selector) =>
      page.locator(selector).evaluate((el) => {
        const r = el.getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      })
    const state = async (open) => {
      await page.locator(toggle + '[aria-expanded="' + open + '"]').waitFor({ state: 'attached' })
      await page.locator(choice('smug')).waitFor({ state: open ? 'visible' : 'hidden' })
    }
    const show = async () => {
      if (mouse) await page.keyboard.press('t')
      else await tap(toggle)
      await state(true)
    }
    const check = async (open) => {
      await shot(run + (open ? '-wheel' : '-ready'))
      assert.deepEqual(await page.evaluate(layout, { view, side, bottom, open }), [])
    }
    const sample = (seconds) => page.evaluate((s) => window.sample(s), seconds)
    const sent = async (id) => {
      await state(false)
      const { inputs, stickers, signals } = await sample()
      assert.deepEqual(
        inputs.filter((i) => !i.move),
        [{ sticker: id }],
      )
      assert.deepEqual(stickers, [id])
      assert.deepEqual(signals, [])
    }

    if (geometry) {
      const hand = page.locator('[data-fold-hand]')
      const banner = page.locator('.mh-announcement > div')
      const clock = page.locator('#mh-sticker-time')
      const finishMotion = (el) => Promise.allSettled(el.getAnimations().map((a) => a.finished))
      const measure = () =>
        page.locator(toggle).evaluate((el) => {
          const { x, y, width, height } = el.getBoundingClientRect()
          return { x, y, width, height }
        })
      const exercise = async (size) => {
        await hand.waitFor()
        await shot(run + '-draw-' + size)
        const start = await measure()
        // Keep the first displaced frame even if a transition snaps back
        // before Playwright gets control again.
        await page.evaluate(
          ({ toggle, start }) => {
            window.drift = null
            window.trackToggle = () => {
              const r = document.querySelector(toggle).getBoundingClientRect()
              if (Object.keys(start).some((key) => Math.abs(r[key] - start[key]) > 0.5))
                window.drift ??= { start, actual: r.toJSON() }
            }
          },
          { toggle, start },
        )
        const stable = async (step) => {
          const drift = await page.evaluate(async () => {
            await new Promise(requestAnimationFrame)
            window.trackToggle()
            return window.drift
          })
          assert.equal(drift, null, size + ' ' + step + ': ' + JSON.stringify(drift))
        }
        for (const visible of [false, true]) {
          await page.evaluate((visible) => window.reveal(visible), visible)
          await sample()
          assert.equal(await page.locator('.mh-locks [data-lock]:visible').count(), visible ? 5 : 0)
          await stable(visible ? 'rivals revealed' : 'rivals hidden')
        }
        await page.evaluate(() => window.banner())
        await sample()
        await banner.waitFor()
        await banner.evaluate(finishMotion)
        await stable('first blood')
        await sample(4.1)
        await banner.waitFor({ state: 'detached' })
        await stable('banner cleared')
        await tap('[data-fold-hand]')
        await page.locator('[data-augment]').first().waitFor()
        await shot(run + '-hand-' + size)
        await stable('hand open')
        await tap('[data-fold-hand]')
        await page.locator('.ma-draft[data-folded] [data-fold-hand]').waitFor()
        await stable('hand folded')
        await show()
        await page.locator('.mh-sticker-wheel').evaluate(finishMotion)
        await shot(run + '-wheel-' + size)
        await stable('wheel open')
        await page.keyboard.press('1')
        await sent('smug')
        await clock.waitFor()
        await stable('cooldown')
        await sample(3)
        await clock.waitFor({ state: 'hidden' })
        await hand.waitFor()
        await stable('ready')
        await page.evaluate(() => delete window.trackToggle)
        return start
      }
      const landscape = await exercise(view)
      await resize(393, 852)
      await insets(0, 34, 59)
      await exercise('393x852')
      await resize(...view.split('x').map(Number))
      await insets(side, bottom)
      await shot(run + '-returned')
      assert.deepEqual(await measure(), landscape, 'Launcher moved after returning to landscape')
      console.log('Sticker launcher stayed fixed through ARAM HUD changes and rotation', run)
      return
    }

    const touch = mouse ? null : await contacts(page)
    await sample()
    await state(false)
    await check(false)
    await show()
    await check(true)
    for (const id of slots) await page.locator(choice(id)).waitFor()
    if (mouse) {
      await page.keyboard.press('t')
      await state(false)
      await show()
      await page.keyboard.press('1')
    } else await tap(choice('smug'))
    await sent('smug')

    // Try another selection immediately, including when cooldown disables
    // the launcher itself. Coordinate taps do not wait for enabled buttons.
    const press = async (selector, key) => {
      if (mouse) return page.keyboard.press(key)
      const p = await center(selector)
      await page.touchscreen.tap(p.x, p.y)
    }
    await press(toggle, 't')
    if (await page.locator(choice('grin')).isVisible()) await press(choice('grin'), '2')
    assert.deepEqual((await sample()).stickers, ['smug'], 'Cooldown allowed a second sticker')
    if (await page.locator(choice('grin')).isVisible()) await page.keyboard.press('Escape')
    await state(false)
    await sample(10)

    if (mouse) {
      for (const i of [1, 2, 3]) {
        await show()
        await page.keyboard.press(String(i + 1))
        await sent(slots[i])
        await sample(10)
      }
    } else {
      const stick = await center('.mc-stick')
      const left = { x: stick.x - 42, y: stick.y }
      await touch('down', 1, stick)
      await touch('move', 1, left)
      await page.locator('.mc-stick.mc-drag').waitFor()
      // Chromium queues/coalesces touchmove until the next compositor frame.
      const displaced = (axis) =>
        page.waitForFunction(
          ({ axis, center }) => {
            const r = document.querySelector('.mc-stick i').getBoundingClientRect()
            return r[axis] + (axis === 'x' ? r.width : r.height) / 2 < center - 12
          },
          { axis, center: stick[axis] },
          { timeout: 2000 },
        )
      await displaced('x')
      await touch('down', 2, await center(toggle))
      await state(true)
      const target = await center(choice('gg'))
      await touch('move', 2, target)
      await state(true)
      await shot(run + '-moving')
      await touch('up', 2, target)
      await sent('gg')
      assert(await page.locator('.mc-stick.mc-drag').isVisible(), 'Flick released the joystick')
      const up = { x: stick.x, y: stick.y - 42 }
      await touch('move', 1, up)
      await displaced('y')
      await touch('up', 1, up)
      await page.locator('.mc-stick.mc-drag').waitFor({ state: 'detached' })
      const moves = (await sample()).inputs.map((i) => i.move)
      assert(
        moves.some((m) => m?.z < -0.9),
        'Steering did not reach the game after the flick',
      )
      assert.deepEqual(moves.at(-1), { x: 0, z: 0 })
      await sample(10)
    }

    // Team signals and a fresh aimed cast must still own their inputs.
    await show()
    await page.keyboard.press('p')
    await page.locator('[data-signal=gather]').waitFor()
    await state(false)
    await tap('[data-signal=gather]')
    const ping = await sample()
    assert.deepEqual(ping.signals, ['gather'])
    assert.deepEqual(ping.stickers, [])
    await page.locator('[data-team-signal=gather]').waitFor()
    await show()
    const q = await center('.mc-q')
    const aim = { x: q.x - 24, y: q.y - 24 }
    if (mouse) {
      await page.mouse.move(q.x, q.y)
      await page.mouse.down()
      await page.mouse.move(aim.x, aim.y)
    } else {
      await touch('down', 1, q)
      await touch('move', 1, aim)
    }
    await page.locator('.mc-q.mc-held').waitFor()
    await page.locator('.mc-cancel:not(.mc-over)').waitFor()
    await state(false)
    if (mouse) await page.mouse.up()
    else await touch('up', 1, aim)
    const cast = await sample()
    assert.deepEqual(cast.stickers, [])
    assert.deepEqual(
      cast.inputs.map((i) => i.action?.type),
      ['skill'],
    )
    assert.equal(cast.inputs[0].action.slot, 0)
    assert(cast.inputs[0].action.aim, 'Q lost its aim')
    await page.locator('.mc-q.mc-cooling').waitFor()
    await page.locator('.mc-cancel').waitFor({ state: 'hidden' })
    console.log('Sticker wheel, cooldown, team signals and aim passed', run)
  },
  view.split('x').map(Number),
  webkit,
  undefined,
  { mouse, skipBoot: true },
)
