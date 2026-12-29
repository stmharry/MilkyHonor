// Run against dist with node --import tsx scripts/home-stage.mjs.
// LANGS=tw,en,cn VIEWS=390x844,844x390 SHOTS=... selects cases and output.
// Set MOBILE_WEBKIT=1 to run the same cases in WebKit.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tr } from '../src/i18n.ts'
import { heroes } from '../src/sim/heroes.ts'
import { checkHomeTurns } from './home-turns.mjs'
import { accountHost, holdGuestSearch } from './account-host.mjs'
import { selectHomeHero } from './menu-actions.mjs'
import { checkLegend, joyCon } from './pad-fixture.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Home fixtures require a local build')
const webkit = process.env.MOBILE_WEBKIT === '1'
const views = ['390x844', '430x932', '844x390', '568x320', '1200x720', '1440x900']
const locales = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }
const langs = process.env.LANGS?.split(',') ?? ['tw']
for (const lang of langs) assert(Object.hasOwn(locales, lang), 'Unknown locale ' + lang)
const scrub = '[data-hero-scrub]'
const slot = (step) => '.hero-reel > button[data-step="' + step + '"]'
const center = slot(0)
const offer = '[data-install-banner]'
const pill = '.home-head [data-queue-pill]'

// Three's DevTools events expose the production scene without replacing the
// entry point or its renderer. The hero and the mosaic are sibling groups.
function setup(insets) {
  const devtools = (window.__THREE_DEVTOOLS__ = new EventTarget())
  let actor
  window.actor = () => actor
  devtools.addEventListener('observe', ({ detail }) => {
    if (!detail.isScene) return
    detail.onAfterRender = (renderer, _scene, camera) => {
      if (document.body.dataset.page !== 'home') return
      const group = detail.children.find((node) => node.children[0]?.userData.detail === 'showcase')
      if (!group) return
      actor = group
      window.homeCamera = camera
      window.renderer = renderer
      window.sampleTurn?.()
    }
  })
  document.addEventListener('DOMContentLoaded', () => {
    const sync = () => {
      const safe =
        insets.top && innerWidth > innerHeight ? { left: 59, right: 59, top: 0, bottom: 21 } : insets
      for (const [edge, value] of Object.entries(safe))
        document.documentElement.style.setProperty('--safe-' + edge, value + 'px')
    }
    sync()
    window.addEventListener('resize', sync)
  })
}

// checkHomeTurns checks group scale and X at each angle. Also guard the
// mounted rig and the camera that projects that anchor onto the actual canvas.
function trackTurn() {
  const actor = window.actor()
  const root = actor.children[0]
  const scale = root.scale.clone()
  const pivot = root.position.clone()
  const camera = window.homeCamera
  const projection = camera.projectionMatrix.clone()
  const view = camera.matrixWorldInverse.clone()
  const canvas = window.renderer.domElement
  const bounds = canvas.getBoundingClientRect()
  const style = getComputedStyle(canvas)
  const stage = document.getElementById('spot').getBoundingClientRect()
  const origin = actor.position.clone().project(camera)
  const axis = bounds.left + ((origin.x + 1) * bounds.width) / 2
  if (
    !canvas.isConnected ||
    style.visibility !== 'visible' ||
    Number(style.opacity) === 0 ||
    Math.abs(bounds.left) > 0.5 ||
    Math.abs(bounds.top) > 0.5 ||
    Math.abs(bounds.width - innerWidth) > 0.5 ||
    Math.abs(bounds.height - innerHeight) > 0.5 ||
    Math.abs(axis - stage.left - stage.width / 2) > 1
  )
    throw Error('Hidden or misaligned showcase ' + JSON.stringify({ bounds, stage, axis }))
  const sample = { frames: 0, stable: true }
  window.sampleTurn = () => {
    sample.frames++
    sample.stable &&=
      window.actor() === actor &&
      actor.visible &&
      actor.children[0] === root &&
      root.visible &&
      root.scale.equals(scale) &&
      root.position.equals(pivot) &&
      window.homeCamera === camera &&
      camera.projectionMatrix.equals(projection) &&
      camera.matrixWorldInverse.equals(view)
  }
  return sample
}

async function checkTurn(page, id, label) {
  const sample = await page.evaluateHandle(trackTurn)
  try {
    const turn = await checkHomeTurns(page, id, label)
    const { frames, stable } = await sample.jsonValue()
    assert(stable, label + ' mounted hero or camera changed mid-turn')
    assert(frames >= 17, label + ' only rendered ' + frames + ' frames during the turn')
    return turn.minMarginsTopRightBottomLeft
  } finally {
    await page.evaluate(() => delete window.sampleTurn)
    await sample.dispose()
  }
}

// Project actual animated vertices, independent of Showcase's fitting code.
// A large pedestal or shadow must not count toward the hero's height.
function measureHero() {
  const actor = window.actor()
  const camera = window.homeCamera
  const p = actor.position.clone()
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  actor.traverseVisible((mesh) => {
    if (!mesh.isMesh) return
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).project(camera)
      const x = ((p.x + 1) * innerWidth) / 2
      const y = ((1 - p.y) * innerHeight) / 2
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  })
  const rect = document.getElementById('spot').getBoundingClientRect()
  return {
    height: Number((((bottom - top) * 100) / innerHeight).toFixed(1)),
    margins: [top - rect.top, rect.right - right, rect.bottom - bottom, left - rect.left].map(Math.round),
  }
}

function checkLayout({ insets, controls, banner, covered, margins }) {
  const issues = []
  const boxes = []
  const clearance = (a, b) => Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom)
  for (const selector of controls) {
    const node = document.querySelector(selector)
    if (!node) throw Error('Missing ' + selector)
    const r = node.getBoundingClientRect()
    if (
      r.width < 43.8 ||
      r.height < 43.8 ||
      r.left < insets.left - 0.2 ||
      r.top < insets.top - 0.2 ||
      r.right > innerWidth - insets.right + 0.2 ||
      r.bottom > innerHeight - insets.bottom + 0.2
    )
      issues.push(['size or inset', selector, r.toJSON()])
    if (
      !covered &&
      selector !== banner &&
      !node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    )
      issues.push(['covered', selector])
    for (const [name, box] of boxes) {
      const gap = clearance(box, r)
      if (gap < -0.5) issues.push(['overlap', name, selector, gap])
    }
    boxes.push([selector, r])
  }
  const rect = (selector) => document.querySelector(selector).getBoundingClientRect()
  const stage = rect('#spot')
  const intro = rect('.hero-copy')
  const reel = rect('.hero-reel')
  const dock = rect('.playbook')
  const x = (r) => r.left + r.width / 2
  const y = (r) => r.top + r.height / 2
  const brand = rect('.home-head .brand')
  const tools = rect('.home-head .tools')
  const utility = rect('.home-head .utility')
  const battle = rect('.entry-battle')
  const ranked = rect('.entry-rank')
  const join = rect('.entry-party [data-act=rooms]')
  const watch = rect('.entry-party [data-act=spectate]')
  const release = rect('#menu .release')
  if (innerHeight > innerWidth) {
    if (tools.top < Math.max(brand.bottom, utility.bottom) - 0.5 || tools.bottom > stage.top + 0.5)
      issues.push(['shortcuts below header', tools.toJSON()])
    if (battle.right > ranked.left + 0.5 || Math.abs(y(battle) - y(ranked)) > 1)
      issues.push(['portrait Battle and Ranked', battle.toJSON(), ranked.toJSON()])
  } else {
    if (
      stage.right > dock.left + 0.5 ||
      battle.bottom > ranked.top + 0.5 ||
      Math.abs(x(battle) - x(ranked)) > 1
    )
      issues.push(['Battle above Ranked at right', battle.toJSON(), ranked.toJSON()])
    if (innerWidth >= 720) {
      const gap = utility.left - tools.right
      if (gap < -0.5 || gap > 24 || Math.abs(y(tools) - y(utility)) > 2)
        issues.push(['inline shortcuts', tools.toJSON(), utility.toJSON()])
    } else {
      const gap = dock.top - tools.bottom
      if (gap < -0.5 || gap > 12 || Math.abs(x(tools) - x(dock)) > 1)
        issues.push(['shortcuts above dock', tools.toJSON(), dock.toJSON()])
    }
  }
  if (
    Math.min(join.top, watch.top) < Math.max(battle.bottom, ranked.bottom) - 0.5 ||
    join.right > watch.left + 0.5 ||
    Math.abs(y(join) - y(watch)) > 1
  )
    issues.push(['split Join and Watch row', join.toJSON(), watch.toJSON()])
  if (release.top < dock.bottom - 0.5 || release.bottom > innerHeight + 0.5)
    issues.push(['footer', release.toJSON(), dock.toJSON()])

  // Use the bounds of the projected skin across the drag. Check each painted
  // header region separately because tall figures may rise between them.
  if (margins) {
    const [top, right, bottom, left] = margins
    const swept = {
      left: stage.left + left,
      right: stage.right - right,
      top: stage.top + top,
      bottom: stage.bottom - bottom,
    }
    const regions = { brand, tools, utility, intro, reel, dock, release }
    if (banner) regions.banner = rect(banner)
    for (const [name, box] of Object.entries(regions)) {
      if (clearance(box, swept) < -0.5) issues.push(['turned hero overlap', name, swept, box.toJSON()])
    }
  }
  if (stage.bottom > intro.top + 0.5 || intro.bottom > reel.top + 0.5)
    issues.push(['stage, intro, reel', stage.bottom, intro.top, intro.bottom, reel.top])
  if (
    innerHeight > innerWidth
      ? reel.bottom > dock.top + 0.5
      : Math.max(intro.right, reel.right) > dock.left + 0.5
  )
    issues.push(['dock overlap', dock.toJSON()])
  if (
    reel.height < 52 ||
    reel.height > 56 ||
    Math.max(Math.abs(x(stage) - x(intro)), Math.abs(x(stage) - x(reel))) > 1
  )
    issues.push(['carousel size or alignment', reel.height, x(stage), x(intro), x(reel)])
  const center = rect('.hero-reel button[aria-pressed=true]')
  if (Math.abs(x(center) - x(reel)) > 1) issues.push(['off-center portrait', x(center), x(reel)])
  const visible = [...document.querySelectorAll('.hero-reel button:not([aria-hidden=true])')]
  if (visible.length < 5 || document.querySelector('.hero-peek'))
    issues.push(['unexpected portrait controls', visible.length])
  const active = rect('.hero-reel [aria-pressed=true] img')
  for (const item of visible) {
    const r = item.getBoundingClientRect()
    const img = item.querySelector('img').getBoundingClientRect()
    if (
      r.width < 43.8 ||
      r.height < 43.8 ||
      r.left < reel.left - 0.5 ||
      r.right > reel.right + 0.5 ||
      (!covered && !item.contains(document.elementFromPoint(x(r), r.top + r.height / 2)))
    )
      issues.push(['portrait target', item.dataset.step, r.toJSON()])
    if (Math.abs(img.width - img.height) > 0.5 || (item.dataset.step !== '0' && img.width >= active.width))
      issues.push(['portrait emphasis', item.dataset.step, img.width, img.height, active.width])
  }
  if (banner) {
    const bar = document.querySelector(banner)
    if (bar.scrollWidth > bar.clientWidth + 1 || bar.scrollHeight > bar.clientHeight + 1)
      issues.push(['clipped', banner])
    for (const button of bar.querySelectorAll('button')) {
      const r = button.getBoundingClientRect()
      if (
        r.width < 43.8 ||
        r.height < 43.8 ||
        (!covered && !button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
      )
        issues.push(['banner action', button.outerHTML.slice(0, 100)])
    }
  }
  return issues
}

// Chromium has native touch dragging via CDP. WebKit uses captured mouse
// drags on its touch viewport, and native touchscreen taps.
async function drag(page, mouse, x, y, dx, dy, held) {
  const touch = !mouse && !webkit ? await page.context().newCDPSession(page) : null
  const send = (type, x, y) =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y, id: 1 }] })
  try {
    if (touch) await send('touchStart', x, y)
    else {
      await page.mouse.move(x, y)
      await page.mouse.down()
    }
    for (let i = 1; i <= 6; i++) {
      const u = x + (dx * i) / 6,
        v = y + (dy * i) / 6
      if (touch) await send('touchMove', u, v)
      else await page.mouse.move(u, v)
    }
    await held()
  } finally {
    if (touch) {
      await send('touchEnd')
      await touch.detach()
    } else await page.mouse.up()
  }
}

// Share a browser and the local host across translations. Reload to reset
// the controller fixture, queue, saved selection and install invitation.
function forLanguages(insets, run) {
  return async (actions) => {
    const { page, ready } = actions
    await page.addInitScript(setup, insets)
    await holdGuestSearch(page)
    for (const lang of langs) {
      await page.evaluate((lang) => {
        localStorage.removeItem('milky-install-dismissed')
        localStorage.setItem(
          'milky-honor.preferences.1',
          JSON.stringify({ hero: 'frog', mode: 'aram', muted: true, lang }),
        )
      }, lang)
      await page.reload()
      await ready()
      await run(actions, lang)
    }
  }
}

for (const view of process.env.VIEWS?.split(',') ?? views) {
  assert(views.includes(view) || view === '852x393', 'Unknown viewport ' + view)
  const [w, h] = view.split('x').map(Number)
  const mouse = w >= 1200,
    portrait = h > w
  const side = w === 844 || w === 852 ? 59 : 0
  const insets = { left: side, right: side, top: portrait ? 59 : 0, bottom: portrait ? 34 : side ? 21 : 0 }
  await playTest(
    'home-stage',
    forLanguages(insets, async ({ page, tap, out, resize }, lang) => {
      const prefix = [webkit ? 'webkit' : 'chromium', view, lang].join('-')
      const find = (s) => page.locator(s)
      const hero = (id) => find(`body[data-page=home] #menu[data-hero="${id}"]`).waitFor()
      const idle = () =>
        page.waitForFunction(() => {
          const reel = document.querySelector('.hero-reel')
          const slot = reel.querySelector('button[aria-pressed=true]')
          const box = slot.querySelector('img').getBoundingClientRect()
          const row = reel.getBoundingClientRect()
          return (
            !reel.getAnimations().length &&
            Math.abs(box.left + box.width / 2 - row.left - row.width / 2) < 0.3
          )
        })
      const checkSelection = async (shown, saved = shown) => {
        await hero(shown)
        assert.equal(await find(center).getAttribute('data-reel-hero'), shown)
        assert.equal(await find('.hero-copy h2').innerText(), tr(lang, heroes[shown].name))
        assert.equal(await find('.hero-copy .medallion').count(), 4)
        assert.equal(
          await page.evaluate(() => JSON.parse(localStorage.getItem('milky-honor.preferences.1')).hero),
          saved,
        )
      }
      const shot = async (name, banner, turnHero) => {
        const covered = portrait && banner === pill
        if (turnHero) {
          await page.waitForFunction((id) => {
            const actor = window.actor()
            const root = actor?.children[0]
            return (
              root?.name === id && root.userData.sculpted && actor.position.x === 0 && actor.position.y === 0
            )
          }, turnHero)
        }
        await page.evaluate(async () => {
          await document.fonts.ready
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        })
        await page.screenshot({
          path: join(out, prefix + '-' + name + '.png'),
          scale: 'css',
          timeout: 60000,
          // Portrait queues are correctly modal. Expose the underlying layout
          // for this capture only, then cancel through the real rotation dialog.
          style: covered ? '.rotate-view[open], .rotate-view::backdrop { opacity: 0 !important }' : undefined,
        })
        console.log('Captured', prefix, name)
        if (name === 'scrub') return
        const margins = turnHero ? await checkTurn(page, turnHero, prefix + '-' + name) : undefined
        const controls = [
          '.home-head .brand',
          ...['rank', 'prep', 'wardrobe'].map((id) => '.tools [data-meta=' + id + ']'),
          '.utility [data-act=sound]',
          '.utility button[data-act=settings][data-phase]',
          '#spot',
          scrub,
          '.hero-copy .gallery[data-act=roster]',
          '.moves [data-act=skills]',
          '.playbook .entry-battle',
          '.playbook .entry-rank',
          '.entry-party [data-act=rooms]',
          '.entry-party [data-act=spectate]',
        ]
        if (banner) controls.push(banner)
        if (name === 'joycon') controls.push('.utility .pad-badge')
        assert.deepEqual(
          await page.evaluate(checkLayout, { insets, controls, banner, covered, margins }),
          [],
          prefix + '-' + name,
        )
        return margins
      }

      await hero('frog')
      await find('.utility button[data-act=settings][data-phase=guest]').waitFor()
      await page.waitForFunction(() => window.renderer?.info.render.calls > 0 && !!window.actor())
      assert.deepEqual(
        await page.evaluate(() => [
          innerWidth,
          innerHeight,
          matchMedia('(pointer: fine)').matches,
          document.documentElement.lang,
        ]),
        [w, h, mouse, locales[lang]],
        prefix,
      )
      if (!webkit || mouse)
        await page.evaluate(() =>
          window.dispatchEvent(
            Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
              platforms: ['web'],
              prompt: async () => {},
              userChoice: new Promise(() => {}),
            }),
          ),
        )
      await find(offer).waitFor()
      await shot('install', offer, 'frog')

      // A single guest on the loopback host is enough to get a real ARAM
      // status update. Return to Home while the search is still active.
      if (portrait) await resize(h, w)
      await tap('.entry-battle')
      await tap('[data-act=queue-aram]')
      await find('[data-queue-pill]').waitFor()
      await tap('.hub-head [data-act=home]')
      await find(pill).waitFor()
      if (portrait) {
        await resize(w, h)
        await find('.rotate-view[open]').waitFor()
      }
      assert(await find(offer).isHidden())
      await shot('queue', pill)
      await tap(portrait ? '.rotate-view [data-rotate-exit]' : '[data-queue-cancel]')
      await find(pill).waitFor({ state: 'hidden' })
      await tap('[data-install-dismiss]')
      await find(offer).waitFor({ state: 'hidden' })

      // Check the live header and full turn in every locale. Exercise the
      // remaining rigs and input paths once per viewport and browser.
      const full = lang === langs[0]
      const actors = new Set()
      const roster = full
        ? ['frog', 'dog', 'cat', 'fish', 'rooster', 'sigma', 'little', 'veil', 'mai']
        : ['frog']
      for (const id of roster) {
        if (id !== 'frog') await selectHomeHero(page, id)
        await hero(id)
        await idle()
        const margins = await shot(id, undefined, id)
        const fit = await page.evaluate(measureHero)
        console.log(prefix, id, fit)
        assert(
          fit.margins.every((value) => value >= 0),
          'Hero outside the stage',
        )
        await checkSelection(id)
        // Dog's tail sets the scale in profile. Check the width swept during
        // the turn as well as the height of the front-facing silhouette.
        if (portrait) {
          const floor = {
            frog: 44, veil: 44, dog: 35, mai: 38, cat: 31, fish: 35, rooster: 38, sigma: 35, little: 31,
          }
          assert(fit.height >= floor[id], prefix + ' ' + id + ' too small at ' + fit.height + '%')
          if (id === 'dog') {
            const [, right, , left] = margins
            const stage = await find('#spot').boundingBox()
            assert(left + right <= stage.width * 0.08, prefix + ' dog should span at least 92% of the stage')
          }
        }
        actors.add(await page.evaluate(() => window.actor().children[0].uuid))
      }
      assert.equal(actors.size, roster.length, 'Every selection mounts a new actor')
      if (!full) return
      await tap(slot(1))
      await checkSelection('frog')
      await idle()
      await shot('next')
      await tap(slot(2))
      await checkSelection('bean')
      await idle()
      await tap(slot(-2))
      await checkSelection('frog')
      await idle()
      await tap(slot(-1))
      await checkSelection('mai')
      await idle()

      const rail = await find(scrub).boundingBox()
      const x = rail.x + rail.width * 0.65,
        y = rail.y + rail.height / 2
      const pitch = (await find(center).boundingBox()).width
      assert(pitch >= 44)
      const uuid = () => page.evaluate(() => window.actor().children[0].uuid)
      const mai = await uuid()
      await drag(page, mouse, x, y, -pitch * 1.15, 0, async () => {
        await checkSelection('frog', 'mai')
        await shot('scrub')
        assert.notEqual(await uuid(), mai)
      })
      await checkSelection('frog')
      await idle()
      await drag(page, mouse, x, y, -pitch * 0.7, -pitch * 1.3, async () => {
        await checkSelection('frog')
      })
      await idle()
      await drag(page, mouse, x, y, pitch, 0, async () => {
        await checkSelection('mai', 'frog')
        await page.evaluate(() =>
          window.dispatchEvent(
            new PointerEvent('pointerdown', {
              pointerId: 42,
              isPrimary: false,
              pointerType: 'touch',
            }),
          ),
        )
        await checkSelection('frog')
      })
      await idle()
      if (mouse) {
        await page.mouse.move(x, y)
        for (const [dx, id] of [
          [pitch, 'powder'],
          [-pitch, 'frog'],
        ]) {
          await page.mouse.wheel(dx, 0)
          await hero(id)
          await page.waitForFunction(
            (id) => JSON.parse(localStorage.getItem('milky-honor.preferences.1')).hero === id,
            id,
          )
          await checkSelection(id)
          await idle()
        }
      }

      if (!mouse) {
        // Both presses land at the next slot's resting center, even while
        // the first portrait is gliding into place.
        const next = await find(slot(1)).boundingBox()
        for (let i = 0; i < 2; i++)
          await page.touchscreen.tap(next.x + next.width / 2, next.y + next.height / 2)
        await checkSelection('bean')
        await idle()
        await tap(slot(-2))
        await checkSelection('frog')
        await idle()
      }
      const spot = await find('#spot').boundingBox()
      const sx = spot.x + spot.width * 0.33,
        sy = spot.y + spot.height * 0.3
      assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [sx, sy]), 'spot')
      const yaw = await page.evaluate(() => window.actor().rotation.y)
      for (let turn = 0; turn < 3; turn++) {
        await drag(page, mouse, sx, sy, spot.width * 0.56, 0, async () => {
          await page.waitForFunction((start) => window.actor().rotation.y > start, yaw + 2.1 * (turn + 1))
          if (!turn) await shot('spin')
        })
      }
      assert((await page.evaluate(() => window.actor().rotation.y)) > yaw + 2 * Math.PI)
      await hero('frog')
      await page.waitForFunction(() => window.actor().position.y === 0)
      await Promise.all([
        page.waitForFunction(() => window.actor().position.y > 0.01),
        mouse ? page.mouse.click(sx, sy) : page.touchscreen.tap(sx, sy),
      ])
      await hero('frog')

      for (const [action, content] of [
        ['skills', '.skill-row'],
        ['roster', '.roster-grid'],
      ]) {
        await tap('.hero-copy [data-act=' + action + ']')
        await find('.prompt[open] ' + content)
          .first()
          .waitFor()
        await tap('.prompt[open] [data-dismiss]')
        await find('.prompt[open]').waitFor({ state: 'hidden' })
      }
      const pad = await joyCon(page)
      await pad.press(5)
      await hero('powder')
      await pad.press(4)
      await hero('frog')
      await pad.press(4)
      await checkSelection('mai')
      await pad.press(5)
      await checkSelection('frog')
      await idle()
      await pad.move(center)
      await pad.press(15)
      await hero('powder')
      await pad.press(14)
      await checkSelection('frog')
      await pad.press(14)
      await checkSelection('mai')
      await pad.press(15)
      await checkSelection('frog')
      await page.waitForFunction(() => !document.getElementById('toast').textContent)
      await idle()
      await checkLegend(page, '#menu')
      await shot('joycon')
    }),
    [w, h],
    webkit,
    accountHost,
    { mouse, softwareCompositing: true },
  )
}
