// Run against dist with node --import tsx scripts/home-stage.mjs.
// VIEWS=390x844,852x393 selects sizes. MOBILE_WEBKIT=1 selects WebKit.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { accountHost } from './account-host.mjs'
import { selectHomeHero } from './menu-actions.mjs'
import { checkLegend, joyCon } from './pad-fixture.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Home fixtures require a local build')
const webkit = process.env.MOBILE_WEBKIT === '1'
const views = ['390x844', '430x932', '852x393', '1440x900']
const scrub = '[data-hero-scrub]'
const strip = scrub + ' .scrollcast'
const next = '.hero-carousel .hero-peek[data-step="1"]'
const previous = '.hero-carousel .hero-peek[data-step="-1"]'
const offer = '[data-install-banner]'
const pill = '.home-head [data-queue-pill]'

// Three's DevTools events expose the production scene without replacing the
// entry point or its renderer. The hero and the mosaic are sibling groups.
function setup(insets) {
  const devtools = (window.__THREE_DEVTOOLS__ = new EventTarget())
  devtools.addEventListener('observe', ({ detail }) => {
    if (detail.isScene) {
      window.homeScene = detail
      detail.onAfterRender = (_gl, _scene, camera) => {
        window.homeCamera = camera
      }
    }
    if (detail.isWebGLRenderer) window.renderer = detail
  })
  window.actor = () => window.homeScene?.children.find((node) => node.isGroup && node.children.length === 1)
  localStorage.setItem(
    'milky-honor.preferences.1',
    JSON.stringify({ hero: 'frog', mode: 'aram', muted: true, lang: 'tw' }),
  )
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

function checkLayout({ insets, controls, banner, covered }) {
  const issues = []
  const boxes = []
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
      const gap = Math.max(box.left - r.right, r.left - box.right, box.top - r.bottom, r.top - box.bottom)
      if (gap < -0.5) issues.push(['overlap', name, selector, gap])
    }
    boxes.push([selector, r])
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

for (const view of process.env.VIEWS?.split(',') ?? views) {
  assert(views.includes(view), 'Unknown viewport ' + view)
  const [w, h] = view.split('x').map(Number)
  const mouse = w === 1440,
    portrait = h > w
  const side = w === 852 ? 59 : 0
  const insets = { left: side, right: side, top: portrait ? 59 : 0, bottom: portrait ? 34 : side ? 21 : 0 }
  const prefix = (webkit ? 'webkit-' : 'chromium-') + view
  await playTest(
    'home-stage',
    async ({ page, ready, tap, out, resize }) => {
      const find = (s) => page.locator(s)
      const hero = (id) => find(`body[data-page=home] #menu[data-hero="${id}"]`).waitFor()
      const idle = () =>
        page.waitForFunction((s) => Number(getComputedStyle(document.querySelector(s)).opacity) < 0.05, strip)
      const shot = async (name, banner) => {
        const covered = portrait && banner === pill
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
        const controls = [
          '.home-head .brand',
          ...['rank', 'prep', 'wardrobe'].map((id) => '.tools [data-meta=' + id + ']'),
          '.utility [data-account-chip]',
          '.utility [data-act=settings]',
          previous,
          next,
          scrub,
          '.hero-copy .gallery[data-act=roster]',
          '.moves [data-act=skills]',
          '.playbook .entry-battle',
          '.playbook .entry-rank',
          '.entry-party [data-act=rooms]',
          '.entry-party [data-act=spectate]',
        ]
        if (!banner || (await find('.utility [data-act=sound]').isVisible()))
          controls.push('.utility [data-act=sound]')
        if (banner) controls.push(banner)
        assert.deepEqual(
          await page.evaluate(checkLayout, { insets, controls, banner, covered }),
          [],
          prefix + '-' + name,
        )
      }

      await page.addInitScript(setup, insets)
      await page.reload()
      await ready()
      await hero('frog')
      await find('[data-account-chip][data-phase=guest]').waitFor()
      await page.waitForFunction(() => window.renderer?.info.render.calls > 0 && !!window.actor())
      assert.equal(await page.evaluate(() => matchMedia('(pointer: fine)').matches), mouse)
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
      await shot('install', offer)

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

      const actors = new Set()
      for (const id of ['frog', 'dog', 'sigma', 'veil', 'mai']) {
        if (id !== 'frog') await selectHomeHero(page, id)
        await hero(id)
        await idle()
        await shot(id)
        const fit = await page.evaluate(measureHero)
        console.log(prefix, id, fit)
        assert(
          fit.margins.every((value) => value >= 0),
          'Hero outside the stage',
        )
        assert(fit.height >= 47 && fit.height <= 61, 'Unexpected idle height of ' + id + ': ' + fit.height)
        actors.add(await page.evaluate(() => window.actor().children[0].uuid))
      }
      assert.equal(actors.size, 5, 'Every selection mounts a new actor')
      await tap(next)
      await hero('frog')
      await page.waitForTimeout(280)
      await shot('peek-next')
      await tap(previous)
      await hero('mai')

      const rail = await find(scrub).boundingBox()
      const x = rail.x + rail.width * 0.65,
        y = rail.y + rail.height / 2
      const reel = find(scrub + ' .hero-reel')
      const pitch = (await reel.boundingBox()).width
      assert(pitch >= 44)
      await drag(page, mouse, x, y, -pitch * 1.15, 0, async () => {
        await page.waitForFunction(
          (s) => Number(getComputedStyle(document.querySelector(s)).opacity) > 0.9,
          strip,
        )
        await hero('mai')
        await shot('scrub')
      })
      await hero('frog')
      await idle()
      assert(
        await reel.evaluate((el) => {
          const transform = getComputedStyle(el).transform
          return transform === 'none' || Math.abs(new DOMMatrix(transform).m41) < 0.5
        }),
        'Reel did not snap to the selected hero',
      )
      // Drift far enough sideways to advance if the vertical lock is broken.
      await drag(page, mouse, x, y, -pitch * 0.7, -pitch * 1.3, async () => {
        assert(Number(await find(strip).evaluate((el) => getComputedStyle(el).opacity)) < 0.05)
      })
      await hero('frog')
      await idle()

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
      await pad.move(next)
      await pad.press(15)
      await hero('powder')
      await pad.press(14)
      await hero('frog')
      await page.waitForFunction(() => !document.getElementById('toast').textContent)
      await checkLegend(page, '#menu')
      await shot('joycon')
    },
    [w, h],
    webkit,
    accountHost,
    { mouse },
  )
}
