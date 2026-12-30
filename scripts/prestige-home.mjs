// Run against dist with node --import tsx scripts/prestige-home.mjs.
// LANGS=tw,en,cn VIEWS=390x844,568x320 MOBILE_WEBKIT=1 SHOTS=... narrows a rerun.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { accountHost } from './account-host.mjs'
import { checkHomeTurns } from './home-turns.mjs'
import { joyCon } from './pad-fixture.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Home fixtures require a local build')
const webkit = process.env.MOBILE_WEBKIT === '1'
const views = ['390x844', '430x932', '844x390', '568x320', '1200x720', '1440x900']
const copy = {
  tw: { locale: 'zh-Hant', tools: ['戰績', '備戰', '造型'], queue: '3 人配對中' },
  en: { locale: 'en', tools: ['Record', 'Loadout', 'Looks'], queue: '3 in queue' },
  cn: { locale: 'zh-Hans', tools: ['战绩', '备战', '造型'], queue: '3 人匹配中' },
}
const langs = process.env.LANGS?.split(',') ?? Object.keys(copy)
for (const lang of langs) assert(Object.hasOwn(copy, lang), 'Unknown language ' + lang)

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

function layout({ insets, resume }) {
  const issues = []
  const portrait = innerHeight > innerWidth
  const x = (r) => (r.left + r.right) / 2
  const y = (r) => (r.top + r.bottom) / 2
  const rect = (selector) => document.querySelector(selector).getBoundingClientRect()
  const safe = { ...insets, right: innerWidth - insets.right, bottom: innerHeight - insets.bottom }
  const inside = (r, box) =>
    r.width > 0 && r.height > 0 &&
    r.left >= box.left - 0.5 && r.right <= box.right + 0.5 &&
    r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5
  const aligned = (a, b) => Math.abs(a.left - b.left) <= 1 && Math.abs(a.right - b.right) <= 1
  const gap = (a, b) => Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom)
  const controls = new Map()
  function target(selector) {
    const node = document.querySelector(selector)
    if (!node) throw Error('Missing Home control ' + selector)
    const r = node.getBoundingClientRect()
    if (
      Math.min(r.width, r.height) < 43.95 ||
      !inside(r, safe) ||
      !node.contains(document.elementFromPoint(x(r), y(r)))
    )
      issues.push(['undersized, unsafe or covered', selector, r.toJSON()])
    for (const [other, box] of controls) {
      if (gap(box, r) < -0.5) issues.push(['overlap', other, selector, gap(box, r)])
    }
    controls.set(selector, r)
    return r
  }
  function row(parent, selectors) {
    const bar = rect(parent)
    let edge = bar.left
    for (const selector of selectors) {
      const r = target(parent + ' ' + selector)
      if (r.left < edge - 0.5 || !inside(r, bar) || Math.abs(y(r) - y(bar)) > 1)
        issues.push(['row order or alignment', selector, r.toJSON(), bar.toJSON()])
      edge = r.right
    }
    return bar
  }
  const brand = target('.home-head .brand')
  const actions = ['button[data-act=sound]', 'button[data-act=social]', 'button[data-act=settings]']
  if (resume) actions.unshift('.funds')
  const utility = row('.utility', actions)
  const pad = resume ? target('.utility .pad-badge') : null
  if (document.querySelectorAll('.utility button:not(.pad-badge):not([hidden])').length !== actions.length)
    issues.push(['unexpected utility buttons'])
  const tools = row('.tools', ['[data-meta=rank]', '[data-meta=prep]', '[data-meta=wardrobe]'])
  const dock = rect('.playbook')
  const rejoin = resume ? target('.playbook [data-queue-resume]') : null
  const battle = target('.playbook .entry-battle')
  const ranked = target('.playbook .entry-rank')
  const card = document.querySelector('.playbook .entry-battle')
  const base = getComputedStyle(card, '::before')
  const action = getComputedStyle(card).getPropertyValue('--ui-primary').trim()
  if (!action || !base.backgroundImage.includes('gradient') || base.backgroundImage !== normalizePaint(action))
    issues.push(['Battle lost its bright action background', base.backgroundImage])
  function normalizePaint(value) {
    const sample = document.createElement('span')
    sample.style.backgroundImage = value
    document.body.append(sample)
    const paint = getComputedStyle(sample).backgroundImage
    sample.remove()
    return paint
  }
  const party = row('.entry-party', ['[data-act=rooms]', '[data-act=spectate]'])
  const join = controls.get('.entry-party [data-act=rooms]')
  const watch = controls.get('.entry-party [data-act=spectate]')
  const stage = target('#spot')
  const intro = rect('.hero-copy')
  const roster = target('.hero-copy [data-act=roster]')
  const skills = target('.hero-copy [data-act=skills]')
  const reel = rect('.hero-reel')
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
      Math.abs(tools.left - dock.left) > 1 ||
      Math.abs((pad ?? tools).right - dock.right) > 1 ||
      (pad && (Math.abs(y(pad) - y(tools)) > 1 || pad.left < tools.right - 0.5))
    )
      issues.push(['portrait strip', tools.toJSON()])
    if (
      reel.bottom > dock.top + 0.5 || Math.abs(x(dock) - x(stage)) > 1 ||
      Math.abs(battle.top - ranked.top) > 1 || Math.abs(battle.height - ranked.height) > 1 ||
      Math.abs(battle.width - ranked.width) > 1 || battle.right > ranked.left + 0.5 ||
      Math.abs(battle.left - dock.left) > 1 || Math.abs(ranked.right - dock.right) > 1
    )
      issues.push(['portrait dock', battle.toJSON(), ranked.toJSON()])
  } else {
    if (Math.min(gap(brand, tools), gap(brand, intro), gap(tools, intro)) < 12)
      issues.push(['landscape header clearance', brand.toJSON(), tools.toJSON(), intro.toJSON()])
    if (innerWidth >= 720) {
      const space = utility.left - tools.right
      if (Math.abs(y(tools) - y(utility)) > 2 || space < -0.5 || space > 24)
        issues.push(['shortcuts inline before utilities', space, tools.toJSON(), utility.toJSON()])
    } else {
      const space = dock.top - tools.bottom
      if (!aligned(tools, dock) || space < -0.5 || space > 12 || tools.top < utility.bottom - 0.5)
        issues.push(['shortcuts flush above dock', space, tools.toJSON(), dock.toJSON()])
    }
    if (
      dock.left < innerWidth / 2 || Math.max(stage.right, intro.right, reel.right) > dock.left + 0.5 ||
      !aligned(battle, dock) || !aligned(ranked, dock) || battle.bottom > ranked.top + 0.5
    )
      issues.push(['landscape dock', battle.toJSON(), ranked.toJSON(), stage.toJSON()])
  }
  if (
    !inside(dock, safe) || Math.abs((rejoin ?? battle).top - dock.top) > 1 ||
    (rejoin && (!aligned(rejoin, dock) || rejoin.bottom > battle.top + 0.5))
  )
    issues.push(['dock or reconnect placement', dock.toJSON(), rejoin?.toJSON(), battle.toJSON()])
  if (
    party.top < Math.max(battle.bottom, ranked.bottom) - 0.5 || !aligned(party, dock) ||
    Math.abs(party.bottom - dock.bottom) > 1 ||
    party.height > Math.min(battle.height, ranked.height, Math.max(48, innerHeight * 0.08)) + 1 ||
    Math.abs(join.left - party.left) > 1 || Math.abs(watch.right - party.right) > 1 ||
    Math.abs(join.right - watch.left) > 1 || Math.abs(join.height - watch.height) > 1
  )
    issues.push(['split footer', party.toJSON(), join.toJSON(), watch.toJSON()])
  if (!resume && !inside(rect('.entry-rank .rank-queue'), ranked)) issues.push(['clipped queue count'])
  if (
    !inside(intro, safe) || !inside(reel, safe) || stage.height < innerHeight * 0.4 ||
    stage.bottom > intro.top + 0.5 ||
    intro.bottom > reel.top + 0.5 ||
    Math.abs(x(intro) - x(stage)) > 1 ||
    Math.abs(x(reel) - x(stage)) > 1 ||
    reel.height < 52 ||
    reel.height > 56
  )
    issues.push(['stage, intro and reel', stage.toJSON(), intro.toJSON(), reel.toJSON()])
  const label = rect('.hero-copy .hero-label')
  if (!inside(label, intro) || label.right > roster.left + 0.5 || roster.right > skills.left + 0.5)
    issues.push(['hero label and actions', label.toJSON(), roster.toJSON(), skills.toJSON()])
  const medals = document.querySelectorAll('.hero-copy [data-act=skills] .medallion')
  if (medals.length !== 4) issues.push(['skill count', medals.length])
  let edge = skills.left
  for (const medal of medals) {
    const r = medal.getBoundingClientRect()
    if (!inside(r, skills) || r.left < edge - 0.5 || Math.abs(r.width - r.height) > 0.5)
      issues.push(['skill medallion', r.toJSON()])
    edge = r.right
  }

  // The fixed ring is painted by the reel. Only the artwork inside each
  // equal-width hit target should shrink and fade toward the edges.
  const track = document.querySelector('.hero-reel')
  const ring = getComputedStyle(track, '::after')
  const center = track.querySelector('[data-step="0"][aria-pressed=true] .hero-medallion')
  const face = center.getBoundingClientRect()
  const lift = face.width / center.offsetWidth
  const px = (value) => (value === 'auto' ? 0 : parseFloat(value))
  if (
    ring.content === 'none' || ring.transform !== 'none' || !(px(ring.borderTopWidth) > 0) ||
    Math.abs(px(ring.left) + px(ring.marginLeft) - px(ring.right) - px(ring.marginRight)) > 1 ||
    Math.abs(px(ring.top) + px(ring.marginTop) - px(ring.bottom) - px(ring.marginBottom)) > 1 ||
    Math.abs(px(ring.width) - face.width) > 1 || Math.abs(px(ring.height) - face.height) > 1 ||
    Math.abs(x(face) - x(reel)) > 1 || Math.abs(y(face) - y(reel)) > 1 ||
    Math.abs(lift - 1.11) > 0.025
  )
    issues.push(['center ring or lift', lift, ring.width, ring.height, face.toJSON(), reel.toJSON()])
  const slots = track.querySelectorAll('button:not([aria-hidden=true])')
  if (slots.length < 5 || slots.length % 2 !== 1 || track.querySelectorAll('[aria-pressed=true]').length !== 1)
    issues.push(['unexpected carousel slots', slots.length])
  const pitch = reel.width / slots.length
  for (const [i, button] of slots.entries()) {
    const step = i - (slots.length - 1) / 2
    const box = target(`.hero-reel button[data-step="${step}"]`)
    const art = button.querySelector('.hero-medallion')
    const r = art.getBoundingClientRect()
    const opacity = Number(getComputedStyle(art).opacity)
    if (
      !inside(box, reel) || Math.abs(box.width - pitch) > 0.5 ||
      Math.abs(x(box) - x(reel) - step * pitch) > 0.5 ||
      !inside(r, reel) || Math.abs(x(r) - x(box)) > 1 || Math.abs(r.width - r.height) > 0.5 ||
      !art.querySelector('img').naturalWidth || !(opacity > 0)
    )
      issues.push(['portrait target or artwork', step, box.toJSON(), r.toJSON()])
    if (step) {
      const nearer = slots[i - Math.sign(step)].querySelector('.hero-medallion')
      if (r.width >= nearer.getBoundingClientRect().width || opacity >= Number(getComputedStyle(nearer).opacity))
        issues.push(['portrait depth', step, r.width, opacity])
    }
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
  const slot = page.locator('.hero-reel [aria-pressed=true]')
  const box = await slot.boundingBox()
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
    assert.equal(await slot.getAttribute('data-reel-hero'), 'frog')
    const art = await slot.locator('.hero-medallion').boundingBox()
    // A 0.9-slot drag wraps the roster and leaves the new portrait 0.1 slots to the right.
    assert(Math.abs(art.x + art.width / 2 - x - box.width * 0.1) < 2, 'Portrait missed scrub position')
    assert.equal(await savedHero(page), 'mai')
  } finally {
    if (touch) {
      await send('touchEnd')
      await touch.detach()
    } else await page.mouse.up()
  }
  // Clear the hover highlight before comparing portrait opacity.
  await page.mouse.move(0, 0)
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
    async ({ page, ready, tap, out, game }) => {
      await page.addInitScript(setup, insets)
      const prefix = (lang) => [webkit ? 'webkit' : 'chromium', view, lang].join('-')
      const queue = page.locator('.entry-rank .rank-queue')
      const rejoin = page.locator('.playbook [data-queue-resume]')
      const open = async (lang, phase) => {
        console.log('Checking Home', prefix(lang), phase)
        await page.evaluate((lang) => {
          localStorage.setItem('milky-install-dismissed', '1')
          localStorage.setItem(
            'milky-honor.preferences.1',
            JSON.stringify({ hero: 'frog', muted: true, lang }),
          )
        }, lang)
        await page.reload()
        await ready()
        await page.locator(`.utility button[data-act=settings][data-phase=${phase}]`).waitFor()
        await settled(page, 'frog')
        const friends = page.locator('.utility button[data-act=social][aria-haspopup=dialog]')
        assert.equal(await friends.getAttribute('aria-label'), lang === 'en' ? 'Friends' : '好友', prefix(lang))
        assert.deepEqual(
          await page.evaluate(() => [
            innerWidth, innerHeight, matchMedia('(pointer: fine)').matches, document.documentElement.lang,
          ]),
          [w, h, mouse, copy[lang].locale],
          prefix(lang),
        )
        assert.deepEqual(
          await page.locator('.tools button').evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label'))),
          copy[lang].tools,
          prefix(lang),
        )
      }
      const capture = async (name, resume) => {
        await page.screenshot({ path: join(out, name + '.png'), scale: 'css', timeout: 60000 })
        assert.deepEqual(await page.evaluate(layout, { insets, resume }), [], name)
      }

      for (const lang of langs) {
        const name = prefix(lang)
        await open(lang, 'guest')
        await queue.waitFor()
        assert.equal(await queue.innerText(), copy[lang].queue, name)
        assert.equal(await rejoin.count(), 0, name)
        await capture(name, false)
        await checkHomeTurns(page, 'frog', name)
        await page.waitForFunction(() => window.actor().position.y === 0)
        // WebKit can report zero maxTouchPoints on an emulated phone.
        // Verify the input delivered to the stage by the actual salute.
        await page.locator('#spot').evaluate((stage) => {
          stage.addEventListener('pointerdown', (e) => { window.salutePointer = e.pointerType }, { once: true })
        })
        await Promise.all([page.waitForFunction(() => window.actor().position.y > 0.01), tap('#spot')])
        assert.equal(await page.evaluate(() => window.salutePointer), mouse ? 'mouse' : 'touch', name)
        await tap('.hero-reel [data-step="-1"]')
        await settled(page, 'mai')
        await checkHomeTurns(page, 'mai', name)
        await scrub(page, mouse)
        assert.deepEqual(await page.evaluate(layout, { insets, resume: false }), [], name + ' after snap')
      }

      // Exercise the extra dock row and the wallet with a connected controller.
      // The active seat disables Ranked and replaces the live count with rejoin copy.
      game.signIn()
      game.activeMatch(true)
      for (const lang of langs) {
        await open(lang, 'synced')
        await rejoin.waitFor()
        await joyCon(page)
        await page.waitForFunction(() => !document.getElementById('toast').textContent)
        assert(await page.locator('.entry-rank').isDisabled(), prefix(lang))
        assert.equal(await queue.count(), 0, prefix(lang))
        await capture(prefix(lang) + '-resume-pad', true)
      }
    },
    [w, h],
    webkit,
    accountHost,
    { mouse, softwareCompositing: true },
  )
}
