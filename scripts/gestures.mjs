import assert from 'node:assert/strict'
import { HERO_IDS } from '../src/sim/types.ts'
import { selectHomeHero } from './menu-actions.mjs'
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
          true,
          true,
        ],
        selector,
      )
    }
    // WebKit doesn't expose a native press-and-hold through Playwright. Give
    // each contact its own ID and inspect the start after propagation, while
    // the finger is still down. A guard on touchend is too late for the loupe.
    const rapid = async (selector, protectedSurface) => {
      const starts = await page
        .locator(selector)
        .first()
        .evaluate(async (el) => {
          const rect = el.getBoundingClientRect()
          const clientX = rect.left + rect.width / 2
          const clientY = rect.top + rect.height / 2
          const dispatch = (type, identifier) => {
            const point = { identifier, target: el, clientX, clientY }
            const touches = type === 'touchstart' ? [point] : []
            const event = new Event(type, { bubbles: true, cancelable: true, composed: true })
            Object.assign(event, { touches, targetTouches: touches, changedTouches: [point] })
            el.dispatchEvent(event)
            return event.defaultPrevented
          }
          const tap = (id) => {
            const blocked = dispatch('touchstart', id)
            dispatch('touchend', id)
            return blocked
          }
          const starts = [tap(1), tap(2), tap(3), dispatch('touchstart', 4)]
          await new Promise(requestAnimationFrame)
          dispatch('touchcancel', 4)
          return starts
        })
      if (protectedSurface) {
        assert.equal(starts[0], selector !== '.brand h1', selector + ' initial tap')
        assert.equal(starts[1], true, selector + ' rapid tap')
        assert.equal(starts[3], true, selector + ' tap then hold')
      } else assert.deepEqual(starts, [false, false, false, false], selector + ' native touch')
    }
    const edit = async (selector, prefix) => {
      const field = page.locator(selector).first()
      await guards(selector, true)
      await rapid(selector, false)
      await field.fill(prefix + '123')
      await field.evaluate((f, start) => f.setSelectionRange(start, f.value.length), prefix.length)
      await page.keyboard.insertText('456')
      assert.equal(await field.inputValue(), prefix + '456')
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
    // Use real back-to-back taps on a stable, non-scrolling button. Observe
    // the same capture phase as Sound, including any extra synthesized click.
    const speaker = page.locator('[data-act=sound]')
    const { x, y } = await speaker.evaluate((button) => {
      const { left, top, width, height } = button.getBoundingClientRect()
      const presses = (window.speakerPresses = [])
      const controller = new AbortController()
      window.stopSpeakerProbe = () => controller.abort()
      for (const type of ['pointerdown', 'pointerup', 'touchend', 'click']) {
        window.addEventListener(
          type,
          (event) => {
            if (!event.composedPath().includes(button) || (type !== 'click' && !event.isTrusted)) return
            if (type === 'pointerdown') presses.push({ pointerup: 0, touchend: 0, click: 0 })
            else presses.at(-1)[type]++
          },
          { capture: true, passive: true, signal: controller.signal },
        )
      }
      return { x: left + width / 2, y: top + height / 2 }
    })
    await page.touchscreen.tap(x, y)
    await page.touchscreen.tap(x, y)
    await page.waitForFunction(() => window.speakerPresses[1]?.click)
    await page.evaluate(() => window.stopSpeakerProbe())
    const press = { pointerup: 1, touchend: 1, click: 1 }
    assert.deepEqual(await page.evaluate(() => window.speakerPresses), [press, press])
    if ((await speaker.getAttribute('data-glyph')) === 'mute') await speaker.tap()
    // A rapid second tap at the same coordinates should hit the same slot,
    // even though the portrait in that slot has changed.
    const selected = () => page.locator('#menu').getAttribute('data-hero')
    const original = await selected()
    assert(HERO_IDS.includes(original))
    const next = page.locator('.hero-reel > button[data-step="1"][data-reel-hero]')
    const slot = await next.boundingBox()
    assert(slot && slot.width >= 44 && slot.height >= 44)
    for (let i = 0; i < 2; ++i) await page.touchscreen.tap(slot.x + slot.width / 2, slot.y + slot.height / 2)
    const expected = HERO_IDS[(HERO_IDS.indexOf(original) + 2) % HERO_IDS.length]
    assert.equal(await selected(), expected)
    const center = page.locator('.hero-reel > button[data-step="0"][aria-pressed=true]')
    assert.equal(await center.getAttribute('data-reel-hero'), expected)
    await selectHomeHero(page, original)
    await guards('.brand')
    await rapid('.brand h1', true)
    await guards('#scene')
    await rapid('#scene', true)
    await tap('.gallery[data-act=roster]')
    const filters = 'dialog.family[open] .roster-filters'
    await rapid(filters, false)
    assert.equal(await page.locator(filters).evaluate((el) => getComputedStyle(el).touchAction), 'pan-x')
    await tap('dialog.family[open] header [data-dismiss]')
    await tap('[data-act=settings]')
    await scroll('#prefs-account')
    await edit('#prefs-account [data-local-name]', '奶蛙')
    await tap('[data-settings-tab=audio]')
    await scroll('#prefs-audio')
    await rapid('#prefs-audio [data-hero-voices]', false)
    await tap('dialog[open] header [data-dismiss]')
    await tap('[data-act=rooms]')
    assert.equal(await page.locator('[data-room-name]').innerText(), '奶蛙456')
    await guards('[data-room-name]')
    await edit('.ml-join input', '0')
    await tap('.ml-back')
    await tap('[data-act=battlefields]')
    await tap('[data-mode=duel]')
    await tap('[data-act=play]')
    await page.locator('.mh-root').waitFor({ timeout: 35000 })
    await ready()
    await page.waitForFunction(() => !document.querySelector('.mc-q').disabled)
    for (const sel of ['#scene', '#match', '.mc-field', '.mc-q', '.mh-map canvas'])
      assert.equal(await page.locator(sel).evaluate((el) => getComputedStyle(el).touchAction), 'none', sel)
    for (const sel of ['#scene', '.mc-field', '.mc-btn.mc-q', '.mh-map canvas']) await rapid(sel, true)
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
    await tap('.mh-market [data-group=physical]')
    await scroll('.mh-market .mh-shelf')
    await rapid('.mh-market .mh-shelf', false)
    await guards('.mh-market')
    console.log(
      'Viewport, zoom, selection, rapid touches, click and unlock events, editing, scrolling, joystick hold and skill cast passed',
    )
  },
  [852, 393],
  process.env.MOBILE_WEBKIT === '1',
)
