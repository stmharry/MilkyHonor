import { playTest } from './play-test.mjs'
import assert from 'node:assert/strict'
import { items as catalog } from '../src/sim/items.ts'

await playTest('build-plan', async ({ page, tap, shot, resize, ready }) => {
  const loadout = async () => {
    await tap('#menu .tools [data-meta=prep]')
    await page.locator('.mh-prep .six [data-slot-id]').first().waitFor()
    return page.locator('.mh-prep .six [data-slot-id]').evaluateAll((slots) => slots.map((s) => s.dataset.slotId))
  }
  const items = () =>
    page.locator('.mh-shelf [data-item]').evaluateAll((els) => els.map((s) => s.dataset.item))
  const planned = ['axe', 'grip', 'edge', 'sky', 'double', 'glaive']
  await tap('[data-act=battlefields]')
  await tap('[data-mode=duel]')
  await tap('[data-act=home]')
  await shot('home')
  await loadout()
  await tap('.slot', 1)
  await tap('[data-shift="-1"]')
  await tap('.slot', 2)
  await tap('[data-gear=edge]')
  // Replace the active in slot six before adding the other active in slot four.
  for (const index of [5, 4, 3]) {
    const item = planned[index]
    await tap('.slot', index)
    await tap('[data-gear=' + item + ']')
  }
  await shot('loadout')
  await resize(568, 320)
  await shot('loadout-compact')
  await resize(844, 390)
  await tap('.mh-prep .close')
  assert.deepEqual(await loadout(), planned)
  await tap('.mh-prep .close')
  await page.reload()
  await ready()
  assert.deepEqual(await loadout(), planned)
  await tap('.mh-prep .close')
  await tap('[data-act=battlefields]')
  await tap('[data-act=play]')
  await page.locator('.mh-wallet').waitFor()
  await ready()
  await tap('.mh-wallet')
  assert.deepEqual(await items(), planned)
  assert.deepEqual(await page.locator('.mh-step').allTextContents(), ['1', '2', '3', '4', '5', '6'])
  assert.equal(await page.locator('.mh-shelf [aria-current]').getAttribute('data-item'), 'axe')
  await tap('.mh-shelf [data-item=glaive]')
  assert.ok(await page.locator('.mh-trade').isDisabled())
  await tap('.mh-order')
  await page.locator('[data-cancel-order=glaive]').waitFor()
  await tap('.mh-shelf [data-item=edge]')
  await tap('.mh-order')
  assert.equal(await page.locator('.mh-shelf [data-queued]').count(), 2)
  await shot('preorders')
  await resize(568, 320)
  await shot('preorders-compact')
  await resize(844, 390)
  await tap('.mh-shelf [data-item=sky]')
  await tap('.mh-order')
  assert.deepEqual(
    await page.locator('[data-cancel-order]').evaluateAll((els) => els.map((s) => s.dataset.cancelOrder)),
    ['glaive', 'sky'],
  )
  await tap('[data-cancel-order=sky]')
  await tap('.mh-dialog [data-close]')
  const quick = page.locator('.mh-quick [data-order=glaive]').first()
  const id = await quick.getAttribute('data-buy')
  assert.ok(['knife', 'cleaver'].includes(id))
  assert.equal(await quick.locator('i').innerText(), '預購')
  await shot('quick-badge')
  await quick.tap()
  await tap('.mh-wallet')
  await page.locator('.mh-market footer [data-slot]').first().waitFor()
  assert.ok(await page.locator('.mh-market [data-cancel-order=glaive]').isVisible())
  assert.equal(await page.locator('.mh-market footer [data-slot]').count(), 1)
  await tap('[data-item=glaive]')
  assert.ok(
    (await page.locator('.mh-trade').textContent()).includes(String(catalog.glaive.price - catalog[id].price)),
  )
  await tap('.mh-order')
  assert.equal(await page.locator('[data-cancel-order]').count(), 0)
  await tap('[data-group=parts]')
  await tap('[data-item=whisk]')
  await tap('.mh-order')
  await page.locator('.mh-trade:enabled').waitFor({ timeout: 40000 })
  await tap('.mh-trade')
  await page.locator('[data-item=whisk][data-owned]').waitFor()
  await page.locator('[data-cancel-order=whisk]').waitFor({ state: 'detached' })
  assert.equal(await page.locator('.mh-market footer [data-slot]').count(), 2)
  await tap('.mh-dialog [data-close]')
  assert.equal(await page.locator('.mh-quick button[data-order]').count(), 0)
}, [844, 390], process.env.MOBILE_WEBKIT === '1')
