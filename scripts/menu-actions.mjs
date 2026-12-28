import { chooseField } from './fields.mjs'

async function press(page, selector) {
  const button = page.locator(selector)
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await button.tap()
  else await button.click()
}

// Go through the same controls as players. In particular, selecting the
// current hero still plays the selection cue and the salute.
export async function selectHomeHero(page, id) {
  await press(page, '#menu [data-act=roster]')
  await press(page, `dialog.family[open] [data-card="${id}"]`)
  await page.locator(`#menu[data-hero="${id}"]`).waitFor()
}

export async function setHomeLanguage(page, lang) {
  const code = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }[lang]
  await page.locator('body[data-page=home] #menu [data-act=settings]').waitFor()
  if ((await page.locator('html').getAttribute('lang')) === code) return
  await press(page, '#menu [data-act=settings]')
  await press(page, 'dialog.preferences [data-settings-tab=display]')
  await chooseField(page.locator('dialog.preferences [data-locale]'), lang)
  await press(page, 'dialog.preferences header [data-dismiss]')
  await page.locator(`html[lang="${code}"] #menu [data-act=settings]`).waitFor()
}

export async function openFieldGuide(page) {
  await press(page, '#menu [data-act=settings]')
  await press(page, 'dialog.preferences [data-guide]')
  await page.locator('dialog[open] .guide').waitFor()
}

export async function setPlayMode(page, mode) {
  const selector = `.hub-options [data-play-mode="${mode}"]`
  if ((await page.locator(selector).getAttribute('aria-pressed')) !== 'true') await press(page, selector)
  await page.locator(selector + '[aria-pressed=true]').waitFor()
}
