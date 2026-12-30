// Run against dist with node --import tsx scripts/pause-settings.mjs.
// MOBILE_WEBKIT=1 selects WebKit. LANGS=en,cn VIEWS=390x844,568x320 SHOTS=... narrows a rerun.
// LANGS=en VIEWS=844x390 npm run test:pause-settings includes the four touch panel timings.
import assert from 'node:assert/strict'
import { accountHost } from './account-host.mjs'
import { openHub } from './match-hub.mjs'
import { setHomeLanguage, setPlayMode } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Pause checks require the local guest fixture')
const webkit = process.env.MOBILE_WEBKIT === '1'
const engine = webkit ? 'webkit' : 'chromium'
const views = ['390x844', '430x932', '844x390', '568x320', '1200x720', '1440x900']
const langs = process.env.LANGS?.split(',') ?? ['tw', 'en', 'cn']
const sizes = process.env.VIEWS?.split(',') ?? views
for (const lang of langs) assert(['tw', 'en', 'cn'].includes(lang), 'Unknown language ' + lang)
for (const size of sizes) assert(views.includes(size), 'Unknown viewport ' + size)

function setup(lang) {
  const prefs = { lang, mode: 'duel', quality: 'battery', muted: true }
  localStorage.setItem('milky-honor.preferences.1', JSON.stringify(prefs))
  // Keep the first real field paint at each viewport size. Repeated software
  // draws can starve input on the test host. The simulation, match clock,
  // HUD, resize handling and the warm-up renders still run normally.
  const devtools = (window.__THREE_DEVTOOLS__ = new EventTarget())
  devtools.addEventListener('observe', ({ detail: renderer }) => {
    if (!renderer.isWebGLRenderer) return
    const draw = renderer.render.bind(renderer)
    let previous
    renderer.render = (...args) => {
      const canvas = renderer.domElement
      if (renderer.getRenderTarget()) return draw(...args)
      const live = document.body.dataset.page === 'battle' && document.querySelector('#loading').hidden
      const size = live && canvas.width + 'x' + canvas.height
      if (live) window.fieldDraws = (window.fieldDraws ?? 0) + 1
      if (size && size === previous) return
      previous = size
      draw(...args)
    }
  })
}

async function checkLayer(layer, expectedPage, name) {
  assert(await layer.isVisible(), name + ' missing visible layer')
  const { page, styles, color } = await layer.evaluate((el, home) => {
    const properties = ['backdrop-filter', '-webkit-backdrop-filter'].filter((property) =>
      CSS.supports(property, 'none'),
    )
    const styles = (home ? ['::backdrop'] : ['', '::backdrop']).map((pseudo) => {
      const style = getComputedStyle(el, pseudo || null)
      return {
        pseudo,
        filters: properties.map((property) => [property, style.getPropertyValue(property)]),
        color: style.backgroundColor,
      }
    })
    return {
      page: document.body.dataset.page,
      styles,
      color: el instanceof HTMLDialogElement ? styles.at(-1).color : styles[0].color,
    }
  }, expectedPage === 'home')
  assert.equal(page, expectedPage, name)
  for (const { pseudo, filters } of styles) {
    assert(filters.length, name + pseudo + ' missing supported backdrop filter')
    if (page === 'home') {
      assert(filters.some(([, value]) => value.includes('blur(')), name + ' missing menu blur')
    } else {
      for (const [property, value] of filters) assert.equal(value, 'none', name + pseudo + ' ' + property)
    }
  }
  return color
}

async function checkBackdrop(layer, expectedPage, name) {
  const color = await checkLayer(layer, expectedPage, name)
  const alpha = Number(color.match(/^rgba\(.*?,\s*([\d.]+)\)$/)?.[1])
  assert(alpha > 0 && alpha < 1, name + ' expected translucent backdrop, got ' + color)
  return alpha
}

// Measure the real HUD pointer dispatch and the first box delivered after layout.
// ResizeObserver avoids forcing a layout read in the input handler.
function watchOpening(selector) {
  const sample = (window.panelOpening = {})
  let start
  function begin() {
    start = performance.now()
  }
  function dispatched() {
    sample.dispatchMs = performance.now() - start
    const observer = new ResizeObserver(() => {
      sample.firstSizeMs = performance.now() - start
      observer.disconnect()
    })
    observer.observe(document.querySelector(selector))
  }
  window.addEventListener('pointerdown', begin, { capture: true, once: true })
  window.addEventListener('pointerdown', dispatched, { once: true })
}

// A focus move can require one layout after all DOM writes. Count only
// layouts nested inside pointerdown, excluding later animation frames.
async function traceOpen(cdp) {
  const events = []
  const append = ({ value }) => events.push(...value)
  cdp.on('Tracing.dataCollected', append)
  await cdp.send('Tracing.start', { categories: 'devtools.timeline', transferMode: 'ReportEvents' })
  return async () => {
    const complete = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve))
    await cdp.send('Tracing.end')
    await complete
    cdp.off('Tracing.dataCollected', append)
    const downs = events.filter((e) => e.name === 'EventDispatch' && e.args.data?.type === 'pointerdown')
    assert(downs.length, 'Missing pointerdown in panel trace')
    return events.filter((e) => e.name === 'Layout' && downs.some((d) =>
      e.pid === d.pid && e.tid === d.tid && e.ts >= d.ts && e.ts < d.ts + d.dur,
    )).length
  }
}

async function metrics(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics')
  return Object.fromEntries(metrics.map(({ name, value }) => [name, value]))
}

function layout(panel, { tab, lang, size }) {
  const issues = []
  const rail = innerWidth >= 520 && innerWidth > innerHeight
  const nav = panel.querySelector('[role=tablist]')
  const tabs = [...nav.querySelectorAll('[data-settings-tab]')]
  const panes = [...panel.querySelectorAll('[role=tabpanel]')].filter((el) => el.getClientRects().length)
  const active = tabs.filter((el) => el.getAttribute('aria-selected') === 'true')
  if (innerWidth + 'x' + innerHeight !== size) issues.push('Unexpected viewport')
  if (nav.getAttribute('aria-orientation') !== (rail ? 'vertical' : 'horizontal'))
    issues.push('Wrong tab orientation')
  if (
    active.length !== 1 ||
    active[0].dataset.settingsTab !== tab ||
    panes.length !== 1 ||
    active[0].getAttribute('aria-controls') !== panes[0].id
  )
    return [...issues, 'Wrong selection or visible panel']
  const pane = panes[0]
  if (tab === 'display') {
    const fields = [
      '[data-quality][role=combobox]',
      '[data-fps-cap][role=combobox]',
      '[data-show-fps][role=switch]',
      '[data-locale][role=combobox]',
    ]
    if (document.fullscreenEnabled) fields.push('[data-full]')
    if (pane.querySelectorAll('button,input,select,[role=slider]').length !== fields.length)
      issues.push('Unexpected Display controls')
    for (const selector of fields)
      if (!pane.querySelector(selector)?.getClientRects().length)
        issues.push(['Missing control', selector])
    if (pane.querySelector('[data-quality]')?.value !== 'battery') issues.push('Wrong quality')
    if (pane.querySelector('[data-locale]')?.value !== lang) issues.push('Wrong language')
  }
  const list = nav.getBoundingClientRect()
  const content = pane.getBoundingClientRect()
  if (rail ? list.right > content.left + 1 : list.bottom > content.top + 1)
    issues.push('Navigation overlaps settings')
  if (!pane.querySelector('.pref-card')?.getClientRects().length) issues.push('Missing setting groups')
  for (const el of [panel, nav, pane, ...pane.querySelectorAll('.pref-card'), ...tabs])
    if (el.scrollWidth > el.clientWidth + 1) issues.push(['Horizontal overflow', el.id || el.className])
  function target(el) {
    const r = el.getBoundingClientRect()
    if (
      Math.min(r.width, r.height) < 43.9 ||
      r.left < -0.5 ||
      r.right > innerWidth + 0.5 ||
      r.top < -0.5 ||
      r.bottom > innerHeight + 0.5 ||
      !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    )
      issues.push(['Small, clipped or covered', el.outerHTML.slice(0, 90), r.toJSON()])
  }
  for (const el of [...tabs, ...panel.querySelectorAll('header [data-dismiss], footer button')]) target(el)
  for (const el of pane.querySelectorAll('button, [role=slider]')) {
    if (el.hidden || el.disabled) continue
    el.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    target(el)
  }
  pane.scrollTop = 0
  return issues
}

// Touch devices deliberately cover a portrait battle with the rotation dialog.
// Use narrow mouse windows for upright pause panels and touch on both phones in landscape.
for (const mouse of [false, true]) {
  const selected = sizes.filter((size) => ['844x390', '568x320'].includes(size) !== mouse)
  if (!selected.length) continue
  await playTest(
    'pause-settings',
    async ({ page, tap, resize, ready, shot }) => {
      await page.addInitScript(setup, langs[0])
      await page.reload()
      await ready()
      const panel = page.locator('dialog.preferences[open]')
      const tabs = () =>
        panel.locator('[data-settings-tab]').evaluateAll((els) => els.map((el) => el.dataset.settingsTab))
      const sections = ['audio', 'display', 'controls']
      const select = (id) => tap('.preferences [data-settings-tab=' + id + ']')
      const menu = '.mh-duel [data-menu]'
      const clock = page.locator('.mh-score time')
      const cdp = !mouse && !webkit ? await page.context().newCDPSession(page) : null
      await cdp?.send('Performance.enable')
      const openPanel = async (name, trigger, content) => {
        await page.evaluate(watchOpening, content)
        const finishTrace = cdp && !name.endsWith('-settings') && (await traceOpen(cdp))
        const before = cdp && (await metrics(cdp))
        await tap(trigger)
        await page.waitForFunction(() => window.panelOpening.firstSizeMs !== undefined)
        const sample = await page.evaluate(() => window.panelOpening)
        // Chromium counters include the whole page during the tap, including
        // live HUD updates. Report diagnostics without a host-dependent budget.
        if (cdp) {
          const after = await metrics(cdp)
          if (finishTrace) sample.dispatchLayouts = await finishTrace()
          sample.layouts = after.LayoutCount - before.LayoutCount
          sample.styleRecalcs = after.RecalcStyleCount - before.RecalcStyleCount
          sample.layoutMs = 1000 * (after.LayoutDuration - before.LayoutDuration)
        }
        console.log(name, JSON.stringify(sample, (_, v) => typeof v === 'number' ? +v.toFixed(2) : v))
        if (finishTrace) assert(sample.dispatchLayouts <= 1, name + ' repeated layout during opening')
        await page.locator(content).waitFor()
      }
      for (const lang of langs) {
        await resize(844, 390)
        await setHomeLanguage(page, lang)
        await tap('#menu [data-act=settings]')
        await panel.waitFor()
        const homeAlpha = await checkBackdrop(panel, 'home', engine + '-' + lang + '-home')
        assert.deepEqual(await tabs(), ['account', ...sections])
        assert(await panel.locator('[data-settings-tab=account][aria-selected=true]').isVisible())
        await tap('.preferences header [data-dismiss]')
        await openHub(page, 'duel')
        await setPlayMode(page, 'solo')
        await tap('.launch[data-act=play]')
        await page.locator(menu).waitFor({ timeout: 60000 })
        await ready()

        // Reuse the Duel across all sizes.
        for (const size of selected) {
          await resize(...size.split('x').map(Number))
          const prefix = [engine, lang, size].join('-')
          if (mouse) await tap(menu)
          else {
            const shade = page.locator('.mh-shade:not([hidden])')
            for (const [id, trigger, content] of [
              ['shop', '.mh-wallet', '.mh-market'],
              ['scoreboard', '.mh-score b:first-of-type', '.mh-board'],
              ['skills', '.mh-tools [data-open=skills]', '.mh-skills'],
            ]) {
              const name = prefix + '-' + id
              await openPanel(name, trigger, content)
              await checkBackdrop(shade, 'battle', name)
              const dialog = shade.locator('.mh-dialog')
              await checkLayer(dialog, 'battle', name + '-dialog')
              await checkLayer(dialog.locator(content), 'battle', name + '-content')
              await shot(name)
              await tap('.mh-dialog [data-close]')
              await shade.waitFor({ state: 'hidden' })
            }
            const signals = page.locator('.mh-signals')
            const wheel = signals.locator('.mh-emote-wheel')
            await tap('[data-signals-toggle]')
            try {
              await tap('.mh-pings [data-emotes]')
              await wheel.locator('[data-signal]').first().waitFor()
              assert(await wheel.isVisible(), prefix + ' emote wheel did not open')
              await checkLayer(signals, 'battle', prefix + '-signals')
              await checkLayer(wheel, 'battle', prefix + '-emotes')
              await shot(prefix + '-emotes')
            } finally {
              await tap('[data-signals-toggle][aria-expanded=true]')
            }
            await wheel.waitFor({ state: 'hidden' })
            await openPanel(prefix + '-settings', menu, 'dialog.preferences[open]')
          }
          await panel.waitFor()
          const battleAlpha = await checkBackdrop(panel, 'battle', prefix + '-settings')
          assert(battleAlpha > homeAlpha, prefix + ' expected deeper dimming over the field')
          const paused = await clock.textContent()
          const settled = await page.evaluate(async () => {
            const paint = () => new Promise((done) => requestAnimationFrame(done))
            for (let i = 0; i < 4; ++i) await paint()
            const at = window.fieldDraws
            for (let i = 0; i < 8; ++i) await paint()
            return [at, window.fieldDraws]
          })
          assert(settled[0] > 0 && settled[0] === settled[1], prefix + ' redrew paused Solo ' + settled)
          assert.deepEqual(await tabs(), sections, prefix)
          const identity = panel.locator('[data-account-settings], input[maxlength], #prefs-account')
          assert.equal(await identity.count(), 0, prefix)
          assert.equal(await page.locator('.rotate-view[open]').count(), 0, prefix)
          for (const tab of sections) {
            if (tab !== 'audio') await select(tab)
            const name = prefix + '-' + tab
            // On a short phone the menu trigger sits under the new Close
            // button. Wait out the tap and its 0.965 press scale before
            // measuring the resting 44 px targets. The record spins forever.
            await page.waitForFunction(() => {
              const dialog = document.querySelector('dialog.preferences[open]')
              return (
                dialog &&
                !dialog.querySelector('button:active') &&
                !dialog.getAnimations({ subtree: true }).some((a) => a.transitionProperty === 'transform')
              )
            })
            await shot(name)
            assert.deepEqual(await panel.evaluate(layout, { tab, lang, size }), [], name)
          }
          await tap('.preferences [data-abandon]')
          await checkBackdrop(page.locator('dialog[open]:has([data-leave])'), 'battle', prefix + '-leave')
          await tap('dialog:has([data-leave]) footer [data-dismiss]')
          await page.locator('[data-leave]').waitFor({ state: 'detached' })
          assert(
            await panel.locator('[data-settings-tab=controls][aria-selected=true]').isVisible(),
            prefix,
          )
          assert.equal(await clock.textContent(), paused, prefix)
          await tap('.preferences footer [data-dismiss]')
          await panel.waitFor({ state: 'detached' })
          await page.locator(menu).waitFor()
        }
        await resize(844, 390)
        await page.waitForFunction(
          (time) => document.querySelector('.mh-score time')?.textContent !== time,
          await clock.textContent(),
        )
        await tap(menu)
        await tap('.preferences [data-abandon]')
        await tap('[data-leave]')
        await page.locator('body[data-page=home] #menu [data-act=settings]').waitFor()
      }
    },
    [844, 390],
    webkit,
    accountHost,
    // Keep WebGL2 for the field and composite the HUD on the CPU. Home
    // still uses a blurred backdrop over the gallery on SwiftShader.
    { mouse, softwareCompositing: true },
  )
}
