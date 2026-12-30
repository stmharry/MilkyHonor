// Run against dist with node --import tsx scripts/pause-settings.mjs.
// MOBILE_WEBKIT=1 selects WebKit. LANGS=en,cn VIEWS=390x844,568x320 SHOTS=... narrows a rerun.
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
      if (size && size === previous) return
      previous = size
      draw(...args)
    }
  })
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
      for (const lang of langs) {
        await resize(844, 390)
        await setHomeLanguage(page, lang)
        await tap('#menu [data-act=settings]')
        await panel.waitFor()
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
          await tap(menu)
          await panel.waitFor()
          const paused = await clock.textContent()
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
    // Repeated full-screen blur readbacks can stall Chromium's SwiftShader
    // compositor. Keep WebGL2 for the field and composite the HUD on the CPU.
    { mouse, softwareCompositing: true },
  )
}
