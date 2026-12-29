// After building, run node --import tsx scripts/prestige-screens.mjs.
// MOBILE_WEBKIT=1 selects WebKit. SHOTS overrides the capture directory.
import assert from 'node:assert/strict'
import { accountHost } from './account-host.mjs'
import { closeHub, openHub } from './match-hub.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Prestige screens require the loopback guest fixture')
const webkit = process.env.MOBILE_WEBKIT === '1'

await playTest(
  'prestige-screens',
  async ({ page, ready, tap, shot, resize }) => {
    const find = (selector) => page.locator(selector)
    const home = 'body[data-page=home] #menu[data-hero=frog] .entry-battle'
    const close = 'dialog[open] header .ui-close'
    const panel = () => find('body').evaluate((el) => getComputedStyle(el).getPropertyValue('--ui-panel'))
    const classic = await panel()
    await page.addInitScript(() => {
      localStorage.setItem('milky-honor.ui-style.1', 'prestige')
      const prefs = { hero: 'frog', muted: true }
      localStorage.setItem('milky-honor.preferences.1', JSON.stringify(prefs))
      document.addEventListener('DOMContentLoaded', () => {
        const sync = () => {
          const style = document.documentElement.style
          style.setProperty('--safe-top', innerHeight > innerWidth ? '59px' : '0px')
          style.setProperty('--safe-bottom', innerHeight > innerWidth ? '34px' : '0px')
        }
        sync()
        window.addEventListener('resize', sync)
      })
      // Observe the production stage, as in signature-stage.mjs.
      const devtools = (window.__THREE_DEVTOOLS__ = new EventTarget())
      devtools.addEventListener('observe', ({ detail: scene }) => {
        if (!scene.isScene) return
        scene.onBeforeRender = () => {
          if (document.body.dataset.page === 'wardrobe') window.gallery = scene
        }
      })
    })
    await page.reload()
    await ready()
    await find('.utility button[data-act=settings][data-phase=guest]').waitFor()
    assert.equal(await find('html').getAttribute('data-ui-style'), 'prestige')
    assert.notEqual(await panel(), classic, 'Prestige must change the rendered panel palette')

    const box = async (selector) => {
      const target = find(selector)
      await target.waitFor()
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
    const capture = async (name, control = close) => {
      assert.equal(await find('.rotate-view[open]').count(), 0)
      await box(control)
      await shot([webkit ? 'webkit' : 'chromium', page.viewportSize().width, name].join('-'))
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

    await tap('#menu [data-act=skills]')
    await find('.skill-row').first().waitFor()
    assert.equal(await find('.skill-row').count(), 4)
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
    await capture('record')
    await select('[data-rank-tab=online]')
    await find('.mh-rank .ui-google-btn').waitFor()
    await dismiss()

    await tap('#menu [data-act=roster]')
    await box('.family [data-card=frog][aria-pressed=true]')
    assert.equal(await find('.family [data-card]').count(), 18)
    await capture('roster')
    await select('.family [data-filter=clash]')
    await tap('.family [data-card=frog]')
    await find('.family[open]').waitFor({ state: 'hidden' })

    await tap(home)
    await select('.battlefields [data-mode=classic]')
    await capture('battlefields', '.launch[data-act=play]')
    await select('.battlefields [data-mode=aram]')
    await box('.launch[data-act=queue-aram]')
    await tap('.hub-head [data-act=home]')

    await tap('#menu .entry-rank')
    await box('.rq-hub [data-queue-login]')
    assert.match(await find('.rq-top h2').innerText(), /第 1 賽季/)
    await capture('ranked-s1')
    await tap('[data-queue-leaderboard]')
    await find('#rq-ladder').getByText('Mint Leaf', { exact: true }).first().waitFor()
    await dismiss()

    for (const portrait of [true, false]) {
      if (!portrait) await resize(844, 390)
      await tap('.tools [data-meta=wardrobe]')
      await find('[data-wardrobe-stage]').waitFor()
      await ready()
      for (const [slot, item, replay] of [
        ['signature', 'pondSovereign', '[data-preview-vfx]'],
        ['recall', 'seasonGlory', '[data-preview-recall]'],
      ]) {
        await select(`[data-look-slot=${slot}]`)
        await select(`[data-look-item=${item}]`)
        const stage = await box('[data-wardrobe-stage]')
        const rack = await find('.mh-wardrobe .surface').boundingBox()
        assert(
          stage.height > 150 && (portrait ? stage.bottom <= rack.y + 1 : stage.right <= rack.x + 1),
          'Wardrobe must leave the stage clear ' + JSON.stringify({ stage, rack }),
        )
        const spot = await find('#spot').boundingBox()
        if (portrait) {
          for (const key of ['x', 'y', 'width', 'height'])
            assert(Math.abs(spot[key] - stage[key]) < 2, 'Wardrobe anchor mismatch on ' + key)
        } else assert(spot.x + spot.width <= rack.x + 1, 'Rack covers the hero')
        await box(replay)
        // The try-on also plays automatically. Require a new draw from the replay button.
        await page.waitForFunction(() => {
          const ink = window.gallery?.getObjectByName('Spellwork')
          return ink && !ink.geometry.drawRange.count
        }, null, { timeout: 45000 })
        await page.evaluate(() => {
          window.replayed = false
          const ink = window.gallery.getObjectByName('Spellwork')
          ink.onAfterRender = () => {
            if (ink.geometry.drawRange.count) window.replayed = true
          }
        })
        await tap(replay)
        await page.waitForFunction(() => window.replayed)
        assert(await page.evaluate(() => window.gallery.getObjectByName('signature/pondSovereign/head')?.visible))
        await capture('wardrobe-' + slot)
      }
      await dismiss()
    }
    // Keep the real search and cancellation on the same socket. A queue
    // occupies the header while the rank card shows public activity.
    await openHub(page, 'aram')
    await tap('.launch[data-act=queue-aram]')
    await find('[data-queue-pill]').waitFor()
    if (await find('.battlefields').isVisible()) await closeHub(page)
    const cancel = '.home-head [data-queue-cancel]'
    await box(cancel)
    const gap = await find('.home-head').evaluate((header) => {
      const ends = ['.brand', '[data-queue-pill]', '.tools', '.utility']
        .map((q) => header.querySelector(q).getBoundingClientRect())
      return Math.min(...ends.slice(1).map((r, i) => r.left - ends[i].right))
    })
    assert(gap >= 0, 'Search covers a Home control')
    await tap(cancel)
    await find('[data-queue-pill]').waitFor({ state: 'detached' })
  },
  [390, 844],
  webkit,
  accountHost,
)
