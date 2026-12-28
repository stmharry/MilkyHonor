import { chooseField, fieldValue } from './fields.mjs'
import { setHomeLanguage, setPlayMode } from './menu-actions.mjs'
import assert from 'node:assert/strict'
import { playTest } from './play-test.mjs'
import { reloadOffline } from './browser.mjs'
const mobile = process.env.MOBILE_WEBKIT === '1'
const waitFrame = async (p) =>
  p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
async function accessible(page, selector, label) {
  await page.locator(selector).first().waitFor()
  await waitFrame(page)
  const issues = await page.locator(selector).evaluateAll((list) =>
    list.flatMap((el) => {
      const { x, y, width: w, height: h } = el.getBoundingClientRect()
      if (!el.getClientRects().length) return [[el.outerHTML.slice(0, 98), 'invisible']]
      const hit = document.elementFromPoint(x + w / 2, y + h / 2)
      if (
        x >= -1 &&
        y >= -1 &&
        x + w <= innerWidth + 1 &&
        y + h <= innerHeight + 1 &&
        w >= 19 &&
        h >= 18 &&
        hit &&
        el.contains(hit)
      )
        return []
      return [[el.outerHTML.slice(0, 93), hit?.outerHTML.slice(0, 75), [x, y, w, h].map(Math.round)]]
    }),
  )
  assert.deepEqual(issues, [], label + ' ' + JSON.stringify(issues))
}
await playTest(
  'brawl',
  async ({ page, tap, ready, resizeForPlay, resize, shot }) => {
    const hand = page.locator('.aram-draft [data-aram-hero]')
    const hero = () => hand.getAttribute('data-aram-hero')
    const roll = page.locator('.aram-draft [data-aram-reroll]')
    const cases = [
      [1366, 768, 'tw'],
      [390, 844, 'tw'],
      [320, 568, 'en'],
      [568, 320, 'en'],
      [844, 390, 'cn'],
      [844, 390, 'tw'],
    ]
    for (const [width, height, lang] of cases) {
      await resizeForPlay(width, height)
      await setHomeLanguage(page, lang)
      await tap('[data-act=battlefields]')
      await tap('[data-mode="aram"]')
      const label = lang + '-' + width
      assert.deepEqual(
        await page.locator('.hub-maps [data-mode]').evaluateAll((list) => list.map((el) => el.dataset.mode)),
        ['classic', 'aram', 'duel'],
      )
      assert.equal(await page.locator('.game-picker[name=lane]:visible').count(), 0)
      await shot('battlefields-' + label)
      await accessible(
        page,
        '.hub-maps [data-mode], .hub-options [data-play-mode], .battlefields [data-act]',
        'Battlefields ' + label,
      )
      await setPlayMode(page, 'custom')
      await accessible(page, '.battlefields [data-act=create]', 'Custom ' + label)
      await setPlayMode(page, 'solo')
      await accessible(page, '.battlefields [data-act=play]', 'Solo ' + label)
      await tap('[data-act=play]')
      await hand.waitFor()
      assert.equal(await page.locator('.aram-top [name=difficulty]:visible').count(),1)
      await shot('draw-' + label)
      await accessible(page, '.aram-draft button', 'Draw ' + label)
      assert.equal(await page.locator('[data-aram-ally]').count(), 4)
      assert.equal(await page.locator('[data-aram-bench]').count(), 2)
      const initial = await hero()
      for (const i of [1, 2]) {
        const before = await hero()
        await roll.tap()
        await page.locator('[data-aram-bench="' + before + '"]').waitFor()
        assert.notEqual(await hero(), before)
        assert.equal(await page.locator('[data-aram-bench]').count(), 2 + i)
      }
      assert(await roll.isDisabled())
      await tap('[data-aram-bench="' + initial + '"]')
      assert.equal(await hero(), initial)
      assert(await roll.isDisabled())
      const cards = await page
        .locator('[data-aram-bench],[data-aram-ally]')
        .evaluateAll((list) => list.map((el) => el.dataset.aramBench || el.dataset.aramAlly))
      assert.equal(new Set([initial, ...cards]).size, 9)
      await chooseField(page.locator('.aram-draft [name=spell]'), 'heal')
      if (width === 390 || width === 568) {
        await tap('[data-aram-skills]')
        await tap('dialog[open] [data-dismiss]')
        await tap('[data-aram-prep]')
        await page.locator('.mh-prep').waitFor()
        await shot('loadout-' + label)
        await tap('.mh-prep header .close')
        assert.equal(await hero(), initial)
        assert.equal(await fieldValue(page.locator('.aram-draft [name=spell]')), 'heal')
      }
      await tap('[data-aram-back]')
      await tap('[data-act=home]')
    }
    // Install the actual scoped worker, reload offline and play through it.
    if (!mobile) {
      await page.evaluate(async () => {
        if (!navigator.serviceWorker.controller) await navigator.serviceWorker.ready
      })
      const response = await reloadOffline(page, ready)
      assert(response?.fromServiceWorker(), 'The worker must serve the offline game')
    }
    await tap('[data-act=battlefields]')
    assert.equal(await page.locator('[data-mode="aram"]').getAttribute('aria-pressed'), 'true')
    await setPlayMode(page, 'solo')
    await tap('[data-act=play]')
    await hand.waitFor()
    const mine = await hero()
    await tap('[data-aram-start]')
    await page.locator('.mh-root.mh-aram').waitFor({ timeout: 35000 })
    await ready()
    await page.locator('#mh-shop-window[data-window=base]').waitFor()
    assert.equal(await page.locator('.mc-recall').count(), 0)
    const choices = page.locator('.ma-draft [data-augment]')
    await choices.first().waitFor()
    assert.equal(await choices.count(), 3)
    const picked = await choices.nth(1).getAttribute('data-card')
    await choices.nth(1).tap()
    await page.locator('.ma-draft').waitFor({ state: 'hidden' })
    await tap('.mh-wallet')
    await tap('[data-item=cappa]')
    await tap('.mh-trade[data-buy=cappa]:enabled')
    await page.locator('[data-caps]').filter({ hasText: '×1' }).waitFor()
    await tap('.mh-dialog [data-close]')
    const gold = Number(await page.locator('.mh-wallet b').textContent())
    await tap('.mh-quick [data-buy]')
    await page.waitForFunction(
      (g) => Number(document.querySelector('.mh-wallet b').textContent) < g - 50,
      gold,
    )
    await shot('spawn')
    await tap('.mh-score b:first-of-type')
    await page.locator('.mh-board').waitFor()
    assert.equal(await page.locator('.mh-board [data-player]').count(), 10)
    assert.equal(await page.locator('.mh-board [data-ult-ready]').count(), 5)
    assert.equal(await page.locator('.mh-self .ma-loadout').getAttribute('data-kit'), '1|' + picked)
    console.log('Solo ARAM selected', picked, 'and bought a hat followed by an ordinary quick buy.')
    const img = await page.locator('.mh-self img').first().getAttribute('src')
    assert(img.includes('/' + mine + '.'), img + ' / ' + mine)
    await shot('teams')
    await tap('.mh-dialog [data-close]')
    await page.keyboard.press('b')
    await page.keyboard.down('d')
    await page.locator('#mh-shop-window[data-window=locked]').waitFor({ timeout: 48000 })
    await page.keyboard.up('d')
    assert.equal(await page.locator('.mh-quick [data-buy]:visible').count(), 0)
    await tap('.mh-wallet')
    await page.locator('.mh-shop-rule').waitFor()
    assert(await page.locator('.mh-trade').isDisabled())
    await shot('locked')
    await tap('.mh-dialog [data-close]')
    await resize(1366, 768)
    const map = await page.locator('.mh-map canvas').boundingBox()
    await page.mouse.move(map.x + map.width * 0.5, map.y + map.height * 0.5)
    await page.mouse.down()
    await page.mouse.move(map.x + map.width * 0.51, map.y + map.height * 0.49, { steps: 2 })
    await shot('bridge')
    await page.mouse.up()
    await resize(390, 844)
    await shot('portrait')
    console.log(
      'Six layouts, two rerolls, free swaps, skill and loadout, ten players, shop departure and map peek passed.',
    )
  },
  [844, 390],
  mobile,
)
