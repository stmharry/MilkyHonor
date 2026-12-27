import assert from 'node:assert/strict'
import { playTest } from './play-test.mjs'

await playTest(
  'gestures',
  async ({ page, tap, ready }) => {
    assert.equal(
      await page.locator('meta[name=viewport]').getAttribute('content'),
      'width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover',
    )
    const guards = async (selector, editable = false) => {
      const result = await page
        .locator(selector)
        .first()
        .evaluate((el) => {
          const cancel = (event) => !el.dispatchEvent(event)
          const flags = { cancelable: true, bubbles: true }
          const events = [
            'selectstart',
            'contextmenu',
            'dblclick',
            'gesturestart',
            'gesturechange',
            'gestureend',
            'touchstart',
            'touchmove',
          ]
          return [
            getComputedStyle(el).webkitUserSelect || getComputedStyle(el).userSelect,
            ...events.map((k) => cancel(new Event(k, flags))),
            ...[{}, { ctrlKey: true }, { metaKey: true }].map((opts) =>
              cancel(new WheelEvent('wheel', { ...flags, ...opts })),
            ),
          ]
        })
      assert.deepEqual(
        result,
        [
          editable ? 'text' : 'none',
          !editable,
          !editable,
          !editable,
          true,
          true,
          true,
          false,
          false,
          false,
          true,
          true,
        ],
        selector,
      )
    }
    const edit = async (selector) => {
      const field = page.locator(selector).first()
      await guards(selector, true)
      await field.fill('奶蛙123')
      await field.evaluate((f) => f.setSelectionRange(2, 5))
      await page.keyboard.insertText('456')
      assert.equal(await field.inputValue(), '奶蛙456')
      await field.blur()
    }
    const scroll = async (selector) => {
      const result = await page
        .locator(selector)
        .first()
        .evaluate((el) => {
          const style = getComputedStyle(el)
          el.scrollTop = 42
          return [style.touchAction, style.overflowY, el.scrollHeight <= el.clientHeight || el.scrollTop > 0]
        })
      assert.equal(result[0], 'pan-y', selector)
      assert.ok(['auto', 'scroll'].includes(result[1]) && result[2], selector)
    }
    await guards('.brand')
    await guards('#scene')
    await tap('[data-act=settings]')
    await scroll('dialog.prompt[open] section')
    await tap('dialog[open] header [data-dismiss]')
    await tap('[data-act=rooms]')
    await edit('.ml-player input')
    await tap('.ml-back')
    await tap('#menu .tools [data-meta=backup]')
    await edit('.mh-meta textarea')
    await tap('.mh-meta .close')
    await tap('[data-act=battlefields]')
    await tap('[data-mode=duel]')
    await tap('[data-act=play]')
    await page.locator('.mh-root').waitFor({ timeout: 35000 })
    await ready()
    await page.waitForFunction(() => !document.querySelector('.mc-q').disabled)
    for (const sel of ['#scene', '#match', '.mc-field', '.mc-q'])
      assert.equal(await page.locator(sel).evaluate((el) => getComputedStyle(el).touchAction), 'none', sel)
    // WebKit's automation API provides single contacts. Hold a synthetic first
    // pointer while a real tap uses the other hand. test:touch drives two native
    // concurrent contacts on Chromium via its input protocol.
    await page.evaluate(() => {
      const field = document.querySelector('.mc-field')
      const r = field.getBoundingClientRect()
      const old = field.setPointerCapture.bind(field)
      field.setPointerCapture = (id) => {
        if (id !== 1007) old(id)
      }
      window.joystick = (name, x) =>
        field.dispatchEvent(
          new PointerEvent(name, {
            pointerId: 1007,
            pointerType: 'touch',
            button: 0,
            buttons: name === 'pointerup' ? 0 : 1,
            clientX: r.left + x,
            clientY: r.top + r.height * 0.58,
            cancelable: true,
            bubbles: true,
          }),
        )
      joystick('pointerdown', 50)
      joystick('pointermove', 112)
    })
    await page.locator('.mc-stick.mc-drag').waitFor()
    await tap('.mc-q')
    await page.locator('.mc-q.mc-cooling').waitFor()
    assert.equal(await page.locator('.mc-stick.mc-drag').count(), 1)
    await page.evaluate(() => joystick('pointerup', 112))
    await tap('.mh-wallet')
    await scroll('.mh-market nav')
    await scroll('.mh-market .mh-shelf')
    await guards('.mh-market')
    console.log(
      'Viewport, zoom and selection guards, input replacement, backup editing, scrolling, joystick hold and skill cast passed',
    )
  },
  [852, 393],
  process.env.MOBILE_WEBKIT === '1',
)
