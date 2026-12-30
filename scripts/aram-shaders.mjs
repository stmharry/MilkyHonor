// MAP=aram (default) or MAP=classic node --import tsx scripts/aram-shaders.mjs
// DIST=... REPORT_ONLY=1 for a baseline. Timings measure submission, not GPU completion.
import assert from 'node:assert/strict'
import { openingGate } from '../src/sim/rules.ts'
import { openHub } from './match-hub.mjs'
import { setPlayMode } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE, 'Use a local DIST')
const reportOnly = process.env.REPORT_ONLY === '1'

const mode = process.env.MAP || 'aram'
assert(['aram', 'classic'].includes(mode))
const bridge = mode === 'aram'

function instrument(gate) {
  const scene = document.querySelector('#scene')
  const cover = document.querySelector('#loading')
  const meter = document.querySelector('#loading-progress')
  const rows = {}
  let start, row, pending
  function phase(name) {
    const now = performance.now()
    start ??= now
    if (row) row.durationMs = Math.round(now - row.at)
    row = rows[name] = {
      at: now, startMs: Math.round(now - start), compileShader: 0, linkProgram: 0, draws: 0, frames: 0,
    }
  }

  // The last warm() report precedes active.draw(0), still behind the cover.
  const observe = new MutationObserver(() => {
    const percent = Number(meter.getAttribute('aria-valuenow'))
    if (!row && !cover.hidden && percent < 85) phase('loading')
    if (rows.loading && !rows.firstFrame && percent === 85) phase('firstFrame')
    if (rows.firstFrame && !rows.reveal && cover.hidden) phase('reveal')
  })
  observe.observe(meter, { attributes: true, attributeFilter: ['aria-valuenow'] })
  observe.observe(cover, { attributes: true, attributeFilter: ['hidden'] })

  const gl = WebGL2RenderingContext.prototype
  for (const key of ['compileShader', 'linkProgram', 'drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const original = gl[key]
    const draw = key.startsWith('draw')
    gl[key] = function (...args) {
      const result = original.apply(this, args)
      if (row && this.canvas === scene) {
        if (draw) {
          row.draws++
          pending = row
        } else row[key]++
      }
      return result
    }
  }
  function frame() {
    if (pending) pending.frames++
    pending = null
    const afterStart = gate.bridge ? rows.choice : rows.reveal
    if (afterStart && !rows.live && document.querySelector('.mh-score time')?.textContent >= gate.time)
      phase('live')
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  document.addEventListener('pointerdown', (event) => {
    if (rows.reveal && !rows.choice && event.target.closest('[data-augment]')) phase('choice')
  }, true)
  window.shaderProbe = { rows, phase }
}

await playTest(
  mode + '-shaders',
  async ({ page, tap, ready }) => {
    page.setDefaultTimeout(90000)
    await openHub(page, mode)
    await setPlayMode(page, 'solo')
    if (bridge) {
      await tap('[data-act=play]')
      await page.locator('[data-aram-start]').waitFor()
      await ready()
    }
    await page.evaluate(instrument, { bridge, time: '00:' + String(openingGate(mode)).padStart(2, '0') })
    await tap(bridge ? '[data-aram-start]' : '[data-act=play]')
    await ready()
    if (bridge) {
      const cards = '.ma-draft:not([hidden]):not([data-folded]) [data-augment]'
      await page.locator(cards).first().waitFor()
      assert.equal(await page.locator(cards).count(), 3)
      await page.waitForFunction(() => window.shaderProbe.rows.reveal?.frames >= 2)
      await tap(cards)
      await page.locator('.ma-draft').waitFor({ state: 'hidden' })
    }
    await page.waitForFunction(() =>
      window.shaderProbe.rows.live?.frames >= 3 && document.querySelector('.mh-score time')?.textContent >= '00:10',
    )
    const rows = await page.evaluate(() => {
      const { rows, phase } = window.shaderProbe
      phase('done')
      delete rows.done
      return rows
    })
    console.table(rows)
    assert(rows.loading.compileShader > 0 && rows.loading.linkProgram > 0, 'Missing staging shader activity')
    for (const name of ['firstFrame', 'reveal', ...(bridge ? ['choice'] : []), 'live']) {
      const row = rows[name]
      assert(row.draws > 0 && row.frames > 0, 'No scene frames during ' + name)
      if (!reportOnly) assert.equal(row.compileShader + row.linkProgram, 0, 'Late shader work during ' + name)
    }
  },
  [844, 390],
  process.env.MOBILE_WEBKIT === '1',
)
