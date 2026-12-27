import assert from 'node:assert/strict'

export async function chooseField(trigger, value) {
  const page = trigger.page()
  if (await trigger.evaluate((el) => el instanceof HTMLSelectElement)) {
    // A desktop before/after review may be running against an older release.
    await trigger.selectOption(value)
    return
  }
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0)
  const hit = (el) => (touch ? el.tap() : el.click())
  await hit(trigger)
  const menu = page.locator('.field-popup[open] [role=listbox]')
  await menu.waitFor()
  const item = menu.locator(`[role=option][value="${value}"]`)
  await item.scrollIntoViewIfNeeded()
  await hit(item)
  await menu.waitFor({ state: 'detached' })
  assert.equal(await fieldValue(trigger), value)
}

export const fieldValue = (el) => el.evaluate((node) => node.getAttribute('aria-valuenow') ?? node.value)
export const fieldOn = (el) => el.evaluate((node) => node.getAttribute('aria-checked') === 'true')
export const options = (el) =>
  el.evaluate((node) =>
    [...node.querySelector('template').content.querySelectorAll('[role=option]')].map((c) => ({
      value: c.value,
      label: c.querySelector('span').textContent,
    })),
  )

export async function noNative(page) {
  const controls = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        'select,input[type=checkbox],input[type=range],input:not([type=file]),textarea',
      ),
    ]
      .filter(
        (el) =>
          el.matches('select,[type=checkbox],[type=range]') || getComputedStyle(el).appearance !== 'none',
      )
      .map((el) => el.outerHTML.slice(0, 70)),
  )
  assert.deepEqual(controls, [])
}
