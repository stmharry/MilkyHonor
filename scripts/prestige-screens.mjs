// After building, run npm run test:prestige-screens. For the full matrix set
// LANGS=tw,en,cn VIEWS=390x844,430x932,844x390,568x320,1200x720,1440x900.
// MOBILE_WEBKIT=1 selects WebKit. SHOTS overrides the capture directory.
import assert from 'node:assert/strict'
import { tr, tx } from '../src/i18n.ts'
import { lookNames, slotNames } from '../src/meta/cosmetics.ts'
import { heroes } from '../src/sim/heroes.ts'
import { HERO_IDS } from '../src/sim/types.ts'
import { accountHost, holdGuestSearch } from './account-host.mjs'
import { closeHub, openHub } from './match-hub.mjs'
import { openHomeSettings, setHomeLanguage } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Prestige screens require the loopback guest fixture')
const webkit = process.env.MOBILE_WEBKIT === '1'
const engine = webkit ? 'webkit' : 'chromium'
const langs = (process.env.LANGS ?? 'tw').split(',').map((s) => s.trim())
const views = (process.env.VIEWS ?? '390x844,844x390').split(',').map((s) => s.trim())
for (const lang of langs) assert(['tw', 'en', 'cn'].includes(lang), 'Unknown locale ' + lang)
for (const view of views) assert.match(view, /^[1-9]\d*x[1-9]\d*$/, 'Invalid viewport ' + view)

const home = 'body[data-page=home] #menu[data-hero=frog] .entry-battle'
const close = 'dialog[open] header .ui-close'
const stage = '[data-wardrobe-stage]'
const settingsFields = {
  account: ['[data-local-name]', '[data-account-login]'],
  audio: ['[data-track-mode]', '[data-mute]'],
  display: ['[data-quality]', '[data-show-fps][role=switch]', '[data-locale]'],
  controls: ['[name=difficulty]'],
}

// Observe the production draw as in signature-stage.mjs. The procedural
// placeholder can already rotate before the GLB has finished blending in.
function setup() {
  localStorage.setItem('milky-honor.preferences.1', JSON.stringify({ hero: 'frog', muted: true }))
  const devtools = (window.__THREE_DEVTOOLS__ = new EventTarget())
  devtools.addEventListener('observe', ({ detail: scene }) => {
    if (!scene.isScene) return
    scene.onBeforeRender = () => {
      if (document.body.dataset.page !== 'wardrobe') return
      const hero = scene.getObjectByName('frog')
      if (!hero?.userData.sculpted || hero.userData.detail !== 'showcase' || hero === window.frog) return
      const body = hero.getObjectByProperty('isSkinnedMesh', true)
      if (!body?.geometry.userData.sculpted || !body.material.normalMap?.image?.width) return
      body.onAfterRender = () => {
        window.frog = hero
        window.gallery = scene
        delete body.onAfterRender
      }
    }
  })
}

async function turn(page, drag) {
  const start = await page.evaluate(() => window.frog.parent.rotation.y)
  const x = drag.x + drag.width / 2
  const y = drag.y + drag.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  try {
    // A quarter-width drag turns the live rig by 90 degrees. Restore the
    // original angle for the replay captures, allowing for idle sway.
    for (const fraction of [0.25, 0]) {
      await page.mouse.move(x + fraction * drag.width, y)
      await page.waitForFunction(
        (yaw) => Math.abs(window.frog.parent.rotation.y - yaw) < 0.18,
        start + fraction * Math.PI * 2,
      )
    }
  } finally {
    await page.mouse.up()
  }
}

async function replay(page, selector) {
  // Let the automatic try-on end. Only a new nonempty draw after the tap counts.
  await page.waitForFunction(
    () => {
      const ink = window.gallery?.getObjectByName('Spellwork')
      return ink && !ink.geometry.drawRange.count
    },
    null,
    { timeout: 45000 },
  )
  const target = page.locator(selector)
  await target.evaluate((button) => {
    window.replayed = false
    button.addEventListener(
      'click',
      () => {
        const ink = window.gallery.getObjectByName('Spellwork')
        ink.onAfterRender = () => {
          if (!ink.geometry.drawRange.count) return
          window.replayed = true
          delete ink.onAfterRender
        }
      },
      { capture: true, once: true },
    )
  })
  await target.tap()
  await page.waitForFunction(() => window.replayed)
}

await playTest(
  'prestige-screens',
  async ({ page, ready, tap, shot, resize }) => {
    const find = (selector) => page.locator(selector)
    await holdGuestSearch(page)
    await page.addInitScript(setup)
    await page.reload()
    await ready()
    await find('.utility button[data-act=settings][data-phase=guest]').waitFor()

    // Only scroll controls inside scrollable panels. A fixed control or
    // the stage must be reachable without first moving the page.
    const box = async (selector, scroll = false) => {
      const target = find(selector)
      await target.waitFor()
      if (scroll) await target.scrollIntoViewIfNeeded()
      const rect = await target.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return { ...r.toJSON(), clear: el.contains(hit) }
      })
      const { width, height } = page.viewportSize()
      const [top, bottom] = height > width ? [59, 34] : [0, 0]
      assert(
        rect.clear && rect.width >= 43.9 && rect.height >= 43.9 &&
          rect.left >= -1 && rect.right <= width + 1 &&
          rect.top >= top - 1 && rect.bottom <= height - bottom + 1,
        selector + ' obstructed or undersized ' + JSON.stringify(rect),
      )
      return rect
    }
    const dismiss = async () => {
      await tap(close)
      await find('dialog[open]').waitFor({ state: 'hidden' })
      await find(home).waitFor()
    }
    const select = async (selector) => {
      await tap(selector)
      await find(selector + '[aria-pressed=true]').waitFor()
    }

    const settings = async (lang, capture) => {
      await openHomeSettings(page)
      const panel = find('dialog.preferences[open]')
      assert.equal(await panel.locator('[role=tab]').count(), 4)
      for (const [tab, fields] of Object.entries(settingsFields)) {
        const button = `[data-settings-tab=${tab}]`
        await box(button)
        if (tab !== 'account') await tap(button)
        await find(`#prefs-${tab}[role=tabpanel]`).waitFor()
        const selected = panel.locator('[role=tab][aria-selected=true]')
        assert.equal(await selected.getAttribute('aria-controls'), 'prefs-' + tab)
        assert.equal(await panel.locator('[role=tabpanel]:visible').count(), 1)
        if (tab === 'display') {
          assert.equal(await panel.locator('#prefs-display [role=combobox]').count(), 2)
          assert.equal(await panel.locator('[data-locale]').getAttribute('value'), lang)
        }
        await capture('settings-' + tab)
        for (const field of fields) await box(`#prefs-${tab} ${field}`, true)
        await box('.preferences footer [data-guide]')
        await box('.preferences footer [data-dismiss]')
      }
      await dismiss()
    }

    const wardrobe = async (lang, capture, portrait) => {
      await page.evaluate(() => {
        delete window.frog
        delete window.gallery
      })
      await tap('.tools [data-meta=wardrobe]')
      await find(stage).waitFor()
      await ready()
      await page.waitForFunction(() => !!window.frog)
      await box('.mh-wardrobe [name=hero][value=frog]')
      await capture('wardrobe')
      for (const [slot, item, button] of [
        ['signature', 'pondSovereign', '[data-preview-vfx]'],
        ['recall', 'seasonGlory', '[data-preview-recall]'],
      ]) {
        const tab = `[data-look-slot=${slot}]`
        await select(tab)
        assert.equal(await find(tab).getAttribute('aria-label'), tr(lang, slotNames[slot]))
        await select(`[data-look-item=${item}]`)
        assert((await find('#wardrobe-total').textContent()).includes(tr(lang, lookNames[item])))
        await box('[data-look-apply][data-look-login]', true)
        await box(close, true)
        const drag = await box(stage)
        const rack = await find('.mh-wardrobe .surface').boundingBox()
        assert(
          drag.height > 150 && (portrait ? drag.bottom <= rack.y + 1 : drag.right <= rack.x + 1),
          'Wardrobe must leave the stage clear ' + JSON.stringify({ drag, rack }),
        )
        const spot = await find('#spot').boundingBox()
        if (portrait) {
          for (const key of ['x', 'y', 'width', 'height'])
            assert(Math.abs(spot[key] - drag[key]) < 2, 'Wardrobe anchor mismatch on ' + key)
        } else assert(spot.x + spot.width <= rack.x + 1, 'Rack covers the hero')
        await page.waitForFunction(() => window.frog?.getObjectByName('signature/pondSovereign/head')?.visible)
        if (slot === 'signature') await turn(page, drag)
        await box(button)
        await replay(page, button)
        await capture('wardrobe-' + slot)
      }
      await dismiss()
    }

    for (const view of views) {
      const [width, height] = view.split('x').map(Number)
      const portrait = height > width
      await resize(width, height)
      await page.evaluate((portrait) => {
        const style = document.documentElement.style
        style.setProperty('--safe-top', portrait ? '59px' : '0px')
        style.setProperty('--safe-bottom', portrait ? '34px' : '0px')
      }, portrait)
      for (const lang of langs) {
        const prefix = [engine, view, lang].join('-')
        console.log('Checking', prefix)
        await setHomeLanguage(page, lang)
        const capture = async (name, control = close) => {
          assert.equal(await find('.rotate-view[open]').count(), 0)
          await box(control, control !== close)
          await shot(prefix + '-' + name)
        }

        await settings(lang, capture)
        await tap('#menu [data-act=skills]')
        const frog = heroes.frog
        const descriptions = [frog.passive, ...frog.skills].map((s) => tr(lang, s.desc))
        await find('.skill-row').first().waitFor()
        assert.deepEqual(await find('.skill-row p').allTextContents(), descriptions)
        const [panel, rim, shape] = await find('dialog[open]').evaluate((el) => {
          const css = getComputedStyle(el)
          return [css.backgroundImage, css.borderImageSource, css.clipPath]
        })
        assert.match(panel, /gradient/, 'Missing jade panel')
        assert.match(rim, /gradient/, 'Missing brass rim')
        assert.match(shape, /polygon/, 'Missing faceted corners')
        await capture('skills')
        await dismiss()

        await tap('.tools [data-meta=prep]')
        await find('.mh-prep .catalog').waitFor()
        await capture('loadout')
        await select('.mh-prep .tabs button:last-child')
        await find('.mh-prep .rune-page').waitFor()
        await dismiss()

        await tap('.tools [data-meta=rank]')
        await find('.mh-rank .history').waitFor()
        await box('[data-rank-tab=practice][aria-pressed=true]', true)
        await capture('record')
        await select('[data-rank-tab=online]')
        await box('.mh-rank .ui-google-btn', true)
        await dismiss()

        await tap('#menu [data-act=roster]')
        await box('.family [data-card=frog][aria-pressed=true]')
        const roster = () => find('.family [data-card]').evaluateAll((cards) => cards.map((el) => el.dataset.card))
        assert.deepEqual(await roster(), HERO_IDS)
        await capture('roster')
        await box('.family [data-card=mai]', true)
        await select('.family [data-filter=clash]')
        assert.deepEqual(await roster(), HERO_IDS.filter((id) => heroes[id].lanes.includes('clash')))
        await tap('.family [data-card=frog]')
        await find('.family[open]').waitFor({ state: 'hidden' })

        await openHub(page, 'classic')
        assert.equal(await find('.hub-maps [data-mode]').count(), 3)
        await box('.hub-options [data-play-mode=solo][aria-pressed=true]', true)
        await capture('battlefields', '.launch[data-act=play]')
        await select('.battlefields [data-mode=aram]')
        await box('.hub-options [data-play-mode=online][aria-pressed=true]', true)
        await box('.launch[data-act=queue-aram]', true)
        await closeHub(page)

        await tap('#menu .entry-rank')
        await box('.rq-hub [data-queue-login]', true)
        const season = tx(lang, '第 1 賽季', 'Season 1', '第 1 赛季')
        assert((await find('.rq-top h2').textContent()).includes(season))
        await capture('ranked-s1')
        await box('[data-queue-leaderboard]')
        await tap('[data-queue-leaderboard]')
        await find('#rq-ladder').getByText('Mint Leaf', { exact: true }).first().waitFor()
        assert.equal(await find('[data-queue-leaderboard]').getAttribute('aria-selected'), 'true')
        await dismiss()

        await wardrobe(lang, capture, portrait)
      }

      // Use a real search once per viewport. A portrait queue puts its
      // cancellation control on the rotation dialog, above the inert hub.
      await openHub(page, 'aram')
      await tap('.launch[data-act=queue-aram]')
      await find('[data-queue-pill]').waitFor()
      if (!portrait && (await find('.battlefields').isVisible())) await closeHub(page)
      const cancel = portrait ? '.rotate-view[open] [data-rotate-exit]' : '.home-head [data-queue-cancel]'
      await box(cancel)
      if (!portrait) {
        const gap = await find('.home-head').evaluate((header) => {
          // The narrow shortcut strip lives above the dock on its own row.
          const row = ['.brand', '[data-queue-pill]', ...(innerWidth >= 720 ? ['.tools'] : []), '.utility']
          const ends = row.map((q) => header.querySelector(q).getBoundingClientRect())
          return Math.min(...ends.slice(1).map((r, i) => r.left - ends[i].right))
        })
        assert(gap >= 0, 'Search covers a Home control')
      }
      await tap(cancel)
      await find('[data-queue-pill]').waitFor({ state: 'detached' })
      await find('.rotate-view[open]').waitFor({ state: 'hidden' })
      if (await find('.battlefields').isVisible()) await closeHub(page)
    }
  },
  views[0].split('x').map(Number),
  webkit,
  accountHost,
  { softwareCompositing: true },
)
