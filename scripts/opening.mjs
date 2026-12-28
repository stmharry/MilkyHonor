import assert from 'node:assert/strict'
import { setHomeLanguage, setPlayMode } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'
import { openingGate } from '../src/sim/rules.ts'

const mobile = process.env.MOBILE_WEBKIT === '1'
await playTest(
  'opening',
  async ({ page, tap, resizeForPlay: resize, shot, ready }) => {
    for (const [mode, lang, x, y, message] of [
      ['classic', 'tw', 844, 390, '全軍出擊！'],
      ['duel', 'en', 320, 568, 'Battle begins!'],
      ['classic', 'cn', 390, 844, '全军出击！'],
      ['aram', 'tw', 568, 320, '全軍出擊！'],
      ['aram', 'en', 320, 568, 'Battle begins!'],
    ]) {
      await resize(x, y)
      await setHomeLanguage(page, lang)
      await tap('[data-act=battlefields]')
      await tap('[data-mode=' + mode + ']')
      if (mode === 'aram') await setPlayMode(page, 'solo')
      await page.evaluate(() => {
        window.gate = []
        window.buyAt = null
        window.observer = new MutationObserver(() => {
          const el = document.querySelector('[data-opening]')
          if (!el || el.hidden || el.dataset.opening === window.gate.at(-1)?.key) return
          const rect = el.getBoundingClientRect()
          const overlap = []
          for (const sel of [
            '.mh-score',
            '.mh-tools',
            '.mh-wallet',
            '.mh-quick',
            '.mh-map',
            '.mh-timers',
            '[data-signals-toggle]',
            '[data-rtt]',
            '[data-fold-hand]',
            '.ma-options',
          ]) {
            const node = document.querySelector(sel)
            if (!node) continue
            const { top, bottom, left, right } = node.getBoundingClientRect()
            if (left < rect.right && right > rect.left && top < rect.bottom && bottom > rect.top)
              overlap.push(sel)
          }
          window.gate.push({
            key: el.dataset.opening,
            label: el.textContent,
            clock: document.querySelector('.mh-score time').textContent,
            overlap,
            pointer: getComputedStyle(el).pointerEvents,
          })
        })
        window.observer.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-opening', 'hidden'],
        })
        document.body.addEventListener(
          'pointerdown',
          (e) => {
            if (e.target.closest('.mh-quick [data-buy]'))
              window.buyAt = document.querySelector('[data-opening]').dataset.opening
          },
          { capture: true, once: false },
        )
      })
      await tap('[data-act=play]')
      if (mode === 'aram') await tap('[data-aram-start]')
      await page.locator('[data-opening]').waitFor()
      await ready()
      await tap('.mh-quick [data-buy]')
      await page.waitForFunction(
        (gold) => Number(document.querySelector('.mh-wallet b')?.textContent) < gold,
        mode === 'aram' ? 1050 : 370,
      )
      await shot(mode + '-' + lang + '-gate')
      await page.waitForFunction(() => window.gate.at(-1)?.key === '0', null, { timeout: 60000 })
      await shot(mode + '-' + lang + '-open')
      await page.locator('[data-opening]').waitFor({ state: 'hidden' })
      const { buyAt, gate } = await page.evaluate(() => {
        window.observer.disconnect()
        return { buyAt: window.buyAt, gate: window.gate }
      })
      console.log(mode, lang, x + '×' + y, 'buy at', buyAt, gate.map((q) => q.label).join(' · '))
      assert.ok(Number(buyAt) > 0)
      assert.deepEqual(
        gate.map((q) => q.label),
        [...Array.from({ length: openingGate(mode) }, (_, i) => String(openingGate(mode) - i)), message],
      )
      assert.equal(gate.at(-1).clock, '00:' + String(openingGate(mode)).padStart(2, '0'))
      for (const row of gate) {
        assert.equal(row.pointer, 'none')
        assert.deepEqual(row.overlap, [], mode + ' ' + row.label + ' overlaps ' + row.overlap.join(','))
      }
      await tap('[data-menu]')
      await tap('[data-abandon]')
      await tap('[data-leave]')
      await page.locator('[data-act=battlefields]').waitFor()
    }
  },
  [844, 390],
  mobile,
)
