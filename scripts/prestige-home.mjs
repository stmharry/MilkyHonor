// Run against dist with node --import tsx scripts/prestige-home.mjs.
// VIEWS=390x844,568x320 STYLES=prestige MOBILE_WEBKIT=1 SHOTS=... narrows a rerun.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { accountHost } from './account-host.mjs'
import { checkHomeTurns } from './home-turns.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Home fixtures require a local build')
const webkit = process.env.MOBILE_WEBKIT === '1'
const views = ['390x844', '430x932', '844x390', '568x320', '1200x720', '1440x900']
const styles = process.env.STYLES?.split(',') ?? ['classic', 'prestige']
for (const style of styles) assert(['classic', 'prestige'].includes(style), 'Unknown style ' + style)

// Observe the production Three scene and camera used by checkHomeTurns.
function setup(insets) {
  const devtools = (window.__THREE_DEVTOOLS__ = new EventTarget())
  let scene
  window.actor = () => scene?.children.find((node) => node.isGroup && node.children.length === 1)
  devtools.addEventListener('observe', ({ detail }) => {
    if (!detail.isScene) return
    detail.onAfterRender = (_gl, _scene, camera) => {
      scene = detail
      window.homeCamera = camera
    }
  })
  document.addEventListener('DOMContentLoaded', () => {
    for (const [edge, value] of Object.entries(insets))
      document.documentElement.style.setProperty('--safe-' + edge, value + 'px')
  })
}

function layout({ insets, prestige }) {
  const issues = []
  const x = (r) => (r.left + r.right) / 2
  const y = (r) => (r.top + r.bottom) / 2
  const rect = (selector) => document.querySelector(selector).getBoundingClientRect()
  const controls = new Map()
  function target(selector) {
    const node = document.querySelector(selector)
    if (!node) throw Error('Missing Home control ' + selector)
    const r = node.getBoundingClientRect()
    if (
      Math.min(r.width, r.height) < 43.8 ||
      r.left < insets.left - 0.5 ||
      r.right > innerWidth - insets.right + 0.5 ||
      r.top < insets.top - 0.5 ||
      r.bottom > innerHeight - insets.bottom + 0.5 ||
      !node.contains(document.elementFromPoint(x(r), y(r)))
    )
      issues.push(['undersized, unsafe or covered', selector, r.toJSON()])
    for (const [other, box] of controls) {
      const gap = Math.max(box.left - r.right, r.left - box.right, box.top - r.bottom, r.top - box.bottom)
      if (gap < -0.5) issues.push(['overlap', other, selector, gap])
    }
    controls.set(selector, r)
    return r
  }
  function row(parent, selectors) {
    const bar = rect(parent)
    let edge = bar.left
    for (const selector of selectors) {
      const r = target(parent + ' ' + selector)
      if (r.left < edge - 0.5 || r.right > bar.right + 0.5 || Math.abs(y(r) - y(bar)) > 1)
        issues.push(['row order or alignment', selector, r.toJSON(), bar.toJSON()])
      edge = r.right
    }
    return bar
  }
  const brand = target('.home-head .brand')
  const utility = row('.utility', ['[data-act=sound]', 'button[data-act=settings][data-phase=guest]'])
  if (document.querySelectorAll('.utility button:not(.pad-badge):not([hidden])').length !== 2)
    issues.push(['unexpected guest utility buttons'])
  const tools = row('.tools', ['[data-meta=rank]', '[data-meta=prep]', '[data-meta=wardrobe]'])
  const battle = target('.playbook .entry-battle')
  const ranked = target('.playbook .entry-rank')
  const party = row('.entry-party', ['[data-act=rooms]', '[data-act=spectate]'])
  const stage = target('#spot')
  const intro = rect('.hero-copy')
  target('.hero-copy [data-act=roster]')
  target('.hero-copy [data-act=skills]')
  const reel = rect('.hero-reel')
  const portrait = innerHeight > innerWidth
  if (
    brand.left >= innerWidth / 2 ||
    utility.right <= innerWidth / 2 ||
    brand.bottom <= utility.top ||
    brand.top >= utility.bottom
  )
    issues.push(['masthead', brand.toJSON(), utility.toJSON()])
  if (portrait) {
    if (
      tools.top < Math.max(brand.bottom, utility.bottom) - 0.5 ||
      tools.bottom > stage.top + 0.5 ||
      Math.abs(x(tools) - x(stage)) > 1
    )
      issues.push(['portrait strip', tools.toJSON()])
    if (reel.bottom > battle.top + 0.5 || Math.abs(battle.top - ranked.top) > 1 || battle.right > ranked.left)
      issues.push(['portrait dock', battle.toJSON(), ranked.toJSON()])
  } else {
    if (!prestige) {
      if (tools.top < brand.bottom + 12 || Math.abs(tools.left - brand.left) > 1)
        issues.push(['Classic shortcuts below logo', brand.toJSON(), tools.toJSON()])
    } else if (innerWidth >= 720) {
      const gap = utility.left - tools.right
      if (Math.abs(y(tools) - y(utility)) > 2 || gap < -0.5 || gap > 24)
        issues.push(['shortcuts inline before utilities', gap, tools.toJSON(), utility.toJSON()])
    } else {
      const gap = battle.top - tools.bottom
      if (
        Math.abs(tools.right - ranked.right) > 1 ||
        Math.abs(tools.left - battle.left) > 1 ||
        gap < -0.5 ||
        gap > 12 ||
        tools.top < utility.bottom - 0.5
      )
        issues.push(['shortcuts flush above Battle', gap, tools.toJSON(), battle.toJSON()])
    }
    if (
      Math.max(stage.right, intro.right, reel.right) > battle.left + 0.5 ||
      (prestige
        ? battle.right > ranked.left || Math.abs(battle.top - ranked.top) > 1
        : battle.bottom > ranked.top + 0.5 || Math.abs(battle.left - ranked.left) > 1)
    )
      issues.push(['landscape dock', battle.toJSON(), ranked.toJSON(), stage.toJSON()])
  }
  if (party.top < Math.max(battle.bottom, ranked.bottom) - 0.5) issues.push(['footer', party.toJSON()])
  if (
    stage.bottom > intro.top + 0.5 ||
    intro.bottom > reel.top + 0.5 ||
    Math.abs(x(reel) - x(stage)) > 1 ||
    reel.height < 52 ||
    reel.height > 56
  )
    issues.push(['stage, intro and reel', stage.toJSON(), intro.toJSON(), reel.toJSON()])

  // Measure the painted medallion separately from the unscaled pointer target.
  const center = document.querySelector('.hero-reel [aria-pressed=true] .hero-medallion')
  const ring = center.getBoundingClientRect()
  const lift = ring.width / center.offsetWidth
  if (
    Math.abs(x(ring) - x(reel)) > 1 ||
    Math.abs(ring.width - ring.height) > 0.5 ||
    ring.top < reel.top - 0.5 ||
    ring.bottom > reel.bottom + 0.5 ||
    Math.abs(lift - (prestige ? 1.11 : 1)) > 0.025
  )
    issues.push(['center lift or clipping', lift, ring.toJSON(), reel.toJSON()])
  for (const step of [-1, 0, 1]) {
    const selector = `.hero-reel button[data-step="${step}"]`
    target(selector)
    if (step && rect(selector + ' .hero-medallion').width >= ring.width)
      issues.push(['neighbor larger than center', step])
  }
  return issues
}

async function settled(page, id) {
  await page.waitForFunction((id) => {
    const actor = window.actor?.()
    const reel = document.querySelector('.hero-reel')
    return (
      actor?.children[0].name === id &&
      actor.position.x === 0 &&
      document.querySelector('#menu').dataset.hero === id &&
      reel.querySelector('[aria-pressed=true]').dataset.reelHero === id &&
      !reel.getAnimations().length
    )
  }, id)
}

// Drag from Mai across the roster boundary. Chromium supports native touch
// moves via CDP. WebKit uses a captured mouse drag and real touchscreen taps.
async function scrub(page, mouse) {
  const box = await page.locator('.hero-reel [aria-pressed=true]').boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const touch = !mouse && !webkit ? await page.context().newCDPSession(page) : null
  const send = (type, x) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: x == null ? [] : [{ x, y, id: 1 }],
    })
  try {
    if (touch) {
      await send('touchStart', x)
      await send('touchMove', x - box.width * 0.4)
      await send('touchMove', x - box.width * 0.9)
    } else {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x - box.width * 0.9, y, { steps: 3 })
    }
    await page.locator('#menu[data-hero=frog] .is-scrubbing').waitFor()
    assert.equal(await savedHero(page), 'mai')
  } finally {
    if (touch) {
      await send('touchEnd')
      await touch.detach()
    } else await page.mouse.up()
  }
  await settled(page, 'frog')
  assert.equal(await savedHero(page), 'frog')
}

const savedHero = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('milky-honor.preferences.1')).hero)

for (const view of process.env.VIEWS?.split(',') ?? views) {
  assert(views.includes(view), 'Unknown viewport ' + view)
  const [w, h] = view.split('x').map(Number)
  const mouse = w >= 1200
  const side = w === 844 ? 59 : 0
  const insets = { left: side, right: side, top: h > w ? 59 : 0, bottom: h > w ? 34 : side ? 21 : 0 }
  await playTest(
    'prestige-home',
    async ({ page, ready, tap, out }) => {
      assert.equal(await page.locator('html').getAttribute('data-ui-style'), null)
      await page.addInitScript(setup, insets)
      for (const style of styles) {
        const prefix = [webkit ? 'webkit' : 'chromium', style, view].join('-')
        console.log('Checking Home', prefix)
        const prestige = style === 'prestige'
        await page.evaluate((prestige) => {
          localStorage.setItem('milky-install-dismissed', '1')
          localStorage.setItem(
            'milky-honor.preferences.1',
            JSON.stringify({ hero: 'frog', muted: true, mode: 'classic' }),
          )
          if (prestige) localStorage.setItem('milky-honor.ui-style.1', 'prestige')
          else localStorage.removeItem('milky-honor.ui-style.1')
        }, prestige)
        await page.reload()
        await ready()
        await page.locator('.utility button[data-act=settings][data-phase=guest]').waitFor()
        await settled(page, 'frog')
        if (prestige) await page.locator('.entry-rank .rank-queue').waitFor()
        assert.equal(
          await page.locator('html').getAttribute('data-ui-style'),
          prestige ? 'prestige' : null,
          prefix,
        )
        assert.deepEqual(
          await page.evaluate(() => [innerWidth, innerHeight, matchMedia('(pointer: fine)').matches]),
          [w, h, mouse],
          prefix,
        )
        await page.screenshot({ path: join(out, prefix + '.png'), scale: 'css', timeout: 60000 })
        assert.deepEqual(await page.evaluate(layout, { insets, prestige }), [], prefix)
        await checkHomeTurns(page, 'frog', prefix)
        await page.waitForFunction(() => window.actor().position.y === 0)
        // WebKit can report zero maxTouchPoints on an emulated phone.
        // Verify the input delivered to the stage by the actual salute.
        await page.locator('#spot').evaluate((stage) => {
          stage.addEventListener('pointerdown', (e) => { window.salutePointer = e.pointerType }, { once: true })
        })
        await Promise.all([page.waitForFunction(() => window.actor().position.y > 0.01), tap('#spot')])
        assert.equal(await page.evaluate(() => window.salutePointer), mouse ? 'mouse' : 'touch', prefix)
        await tap('.hero-reel [data-step="-1"]')
        await settled(page, 'mai')
        await checkHomeTurns(page, 'mai', prefix)
        await scrub(page, mouse)
        assert.deepEqual(await page.evaluate(layout, { insets, prestige }), [], prefix + ' after snap')
      }
    },
    [w, h],
    webkit,
    accountHost,
    { mouse },
  )
}
