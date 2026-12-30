import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openHomeSettings, setPlayMode } from './menu-actions.mjs'

// The side-by-side runner can also compare newer releases that both use the hub.
function needsLegacyHome() {
  if (process.env.PREVIOUS_CLIENT !== '1') return false
  const path = join(process.env.DIST ?? 'dist', 'build.json')
  const [major, minor] = JSON.parse(readFileSync(path, 'utf8')).version.split('.').map(Number)
  return major < 2 || (major === 2 && minor === 0)
}
export const legacyHome = needsLegacyHome()
export const homeEntry = legacyHome ? '#menu [data-act=play]' : '#menu [data-act=battlefields]'

async function press(page, selector) {
  const button = page.locator(selector)
  return (await page.evaluate(() => navigator.maxTouchPoints > 0)) ? button.tap() : button.click()
}

export async function openPractice(page) {
  await press(page, '#menu [data-act=draft]')
  // The comparison client may predate online ranked and go straight to ban/pick.
  await page.locator('[data-queue-practice], .bp[data-phase=ban]').first().waitFor()
  if (await page.locator('[data-queue-practice]').isVisible()) await press(page, '[data-queue-practice]')
}

export async function openHub(page, mode) {
  if (!legacyHome && !(await page.locator('.battlefields').isVisible())) await press(page, homeEntry)
  const selector = `#menu [data-mode="${mode}"]`
  await press(page, selector)
  assert.equal(await page.locator(selector).getAttribute('aria-pressed'), 'true')
}

export async function closeHub(page) {
  if (!legacyHome) await press(page, '#menu [data-act=home]')
  await page.locator(homeEntry).waitFor()
}

// Pass directly to addInitScript for a fresh guest, or evaluate before navigation.
// Merge into the save so language, controls and build preferences survive.
export function seedGuestName(name) {
  const key = 'milky-honor.preferences.1'
  const prefs = JSON.parse(localStorage.getItem(key) ?? '{}')
  localStorage.setItem(key, JSON.stringify({ ...prefs, name }))
}

export async function setGuestName(page, name) {
  await openHomeSettings(page)
  if (process.env.PREVIOUS_CLIENT === '1' && !(await page.locator('[data-settings-tab=account]').count())) {
    await press(page, '[data-settings-tab=controls]')
    await page.locator('#prefs-controls input[maxlength]').fill(name)
  } else {
    await page.locator('#prefs-account [data-local-name]').fill(name)
  }
  await press(page, '.preferences header [data-dismiss]')
}

// Keep the fifth argument for existing before-create callbacks.
export async function hostRoom(page, mode, name, _unused, beforeCreate) {
  if (legacyHome) {
    await press(page, '[data-act=rooms]')
    if (name) await page.locator('.ml-player input').fill(name)
    await press(page, `.ml-arena[data-mode="${mode}"]`)
    await beforeCreate?.()
    await press(page, '.ml-actions .ml-gold')
  } else {
    if (name) await setGuestName(page, name)
    await openHub(page, mode)
    // Earlier comparison builds offered Create room directly beside Play solo.
    const directCreate =
      process.env.PREVIOUS_CLIENT === '1' && !(await page.locator('.hub-options [data-play-mode=custom]').count())
    if (!directCreate) await setPlayMode(page, 'custom')
    await beforeCreate?.()
    await press(page, directCreate ? '.hub-actions [data-act=create]' : '.launch[data-act=create]')
  }
  await page.locator('.ml-code b').waitFor()
  if (!legacyHome) {
    assert.equal(await page.locator('[name=battlefield]').getAttribute('value'), mode)
    assert.equal(await page.locator('.ml-arena,select').count(), 0)
  }
}
