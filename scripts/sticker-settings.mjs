// After building dist, run LANG_ID=en VIEW=568x320 node --import tsx scripts/sticker-settings.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { build } from 'esbuild'
import { noNative } from './fields.mjs'
import { fixture } from './fixture.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE, 'Sticker settings require a loopback build')
const view = process.env.VIEW || '852x393'
const lang = process.env.LANG_ID || 'tw'
const webkit = process.env.MOBILE_WEBKIT === '1'
const mouse = view === '1280x800'
assert(['568x320', '852x393', '390x844', '1280x800'].includes(view), view)
assert(['tw', 'en', 'cn'].includes(lang), lang)
if (process.env.CAPTURE) {
  assert(isAbsolute(process.env.CAPTURE), 'CAPTURE must be an absolute directory')
  process.env.SHOTS = process.env.CAPTURE
}
const run = `sticker-settings-${webkit ? 'webkit' : 'chromium'}-${lang}-${view}`
const ids = ['smug', 'grin', 'shook', 'gg', 'sly', 'sweat', 'cheers', 'huh']
const key = 'milky-honor.preferences.1'

// Boot only the real dialog and its delegated fields. No renderer or audio playback.
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import { prefs } from './src/prefs.ts'
      import { installFields } from './src/ui/fields.ts'
      import { settings } from './src/ui/settings.ts'
      import { Sound } from './src/view/audio.ts'

      // Match the app's font warmup before mounting buttons in the fixture.
      await Promise.all([
        document.fonts.load('15px Cloudrise', '繁對抗閃現'),
        document.fonts.load('32px Daybreak', '奶蛙榮耀'),
      ])
      document.getElementById('loading').remove()
      document.body.dataset.page = 'home'
      document.documentElement.lang = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }[prefs.lang]
      installFields()
      settings(undefined, new Sound(false))
    `,
  },
  bundle: true,
  write: false,
  format: 'esm',
  loader: { '.css': 'empty' },
  define: {
    'import.meta.env.PROD': 'false',
    __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json')).version),
  },
})

function layout(pane) {
  const issues = []
  const area = pane.getBoundingClientRect()
  const targets = pane.querySelectorAll('[data-auto-emote], [data-sticker-slot], [data-sticker-choice]')
  if (pane.scrollWidth > pane.clientWidth + 1) issues.push('Horizontal scrolling')
  for (const el of targets) {
    const name = el.getAttribute('aria-label') || el.innerText
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
    const r = el.getBoundingClientRect()
    if (
      Math.min(r.width, r.height) < 43.9 ||
      r.left < Math.max(0, area.left) - 1 ||
      r.right > Math.min(innerWidth, area.right) + 1 ||
      r.top < Math.max(0, area.top) - 1 ||
      r.bottom > Math.min(innerHeight, area.bottom) + 1 ||
      !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    )
      issues.push(['Small, clipped or covered', name, r.toJSON()])
    for (const other of pane.querySelectorAll('button')) {
      if (other === el) continue
      const b = other.getBoundingClientRect()
      if (
        Math.min(r.right, b.right) > Math.max(r.left, b.left) + 1 &&
        Math.min(r.bottom, b.bottom) > Math.max(r.top, b.top) + 1
      )
        issues.push(['Overlap', name, other.outerHTML.slice(0, 80)])
    }
    const label = el.closest('label') || el
    for (const part of [label, ...label.querySelectorAll('span, strong, small, b')]) {
      if (!part.clientWidth || !part.innerText.trim()) continue
      if (part.scrollWidth > part.clientWidth + 1 || part.scrollHeight > part.clientHeight + 1)
        issues.push(['Clipped text', name, part.innerText])
    }
  }
  return issues
}

await playTest(
  run,
  async ({ page, site, ready, shot }) => {
    await fixture(page, bundle)
    await page.addInitScript(
      ({ key, lang }) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ lang, muted: true }))
      },
      { key, lang },
    )

    const panel = page.locator('dialog.preferences[open]')
    const pane = panel.locator('#prefs-controls')
    const auto = pane.locator('button.game-switch[role=switch][data-auto-emote]')
    const slot = (i) => pane.locator(`button[data-sticker-slot="${i}"]`)
    const choice = (id) => pane.locator(`button[data-sticker-choice="${id}"]`)
    const hit = (target, key) => (mouse ? (key ? target.press(key) : target.click()) : target.tap())
    const wheel = ids.slice(0, 4)
    const names = new Map()

    async function open(enabled) {
      await ready()
      await hit(panel.locator('[data-settings-tab=controls]'))
      await pane.waitFor()
      await page.evaluate(() => document.fonts.ready)
      await noNative(page)
      assert.equal(await pane.locator('[data-sticker-slot]').count(), 4)
      assert.equal(await pane.locator('[data-sticker-choice]').count(), 8)
      assert.equal(await auto.getAttribute('aria-checked'), String(enabled))
      const label = await auto.getAttribute('aria-label')
      assert.match(label, { tw: /自動/, en: /auto/i, cn: /自动/ }[lang])
      assert.match(label, lang === 'en' ? /emot|sticker|react/i : /表情|貼圖|贴图/)
      assert((await pane.innerText()).includes(label), label)
    }

    async function checkWheel(active) {
      const slots = await pane.locator('button[data-sticker-slot]').evaluateAll((buttons) =>
        buttons.map((button) => ({
          i: Number(button.dataset.stickerSlot),
          label: button.getAttribute('aria-label') ?? button.innerText,
          pressed: button.getAttribute('aria-pressed'),
        })),
      )
      assert.deepEqual(slots.map(({ i }) => i).sort(), [0, 1, 2, 3])
      for (const { i, label, pressed } of slots) {
        assert(label.includes(names.get(wheel[i])), `Slot ${i} should show ${wheel[i]}, got ${label}`)
        if (active !== undefined) assert.equal(pressed, String(i === active))
      }
      if (active !== undefined) {
        const pressed = await choice(wheel[active]).getAttribute('aria-pressed')
        if (pressed !== null) assert.equal(pressed, 'true', wheel[active])
      }
    }

    async function saveCheck(enabled) {
      const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key)
      assert.deepEqual(saved.stickerWheel, wheel)
      assert.equal(new Set(saved.stickerWheel).size, 4)
      assert.equal(saved.autoEmote, enabled)
      assert.equal(await auto.getAttribute('aria-checked'), String(enabled))
    }

    await page.goto(site)
    await open(true)
    for (const id of ids) {
      const button = choice(id)
      // An equipped choice can also display its slot number or a checkmark.
      const text = (await button.innerText()).replace(/^[\s1-4✓✔]+|[\s1-4✓✔]+$/gu, '')
      const name = (await button.getAttribute('aria-label')) || text
      assert.match(name, lang === 'en' ? /[a-z]/i : /\p{Script=Han}|\bGG\b/iu, id)
      assert(!/undefined|null|\[object Object\]/.test(name), name)
      names.set(id, text || name)
    }
    assert.equal(new Set(names.values()).size, 8)
    assert.deepEqual(await pane.evaluate(layout), [])
    // Exercise each choice once. Swap the original pairs, then replace all four.
    const actions = [
      [0, 'grin'],
      [0, 'smug'],
      [2, 'gg'],
      [2, 'shook'],
      [0, 'sly'],
      [1, 'sweat'],
      [2, 'cheers'],
      [3, 'huh'],
    ]
    for (const [i, id] of actions) {
      await hit(slot(i), i % 2 ? 'Enter' : undefined)
      await checkWheel(i)
      if (id === 'grin') {
        await slot(0).evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await shot(run + '-editor')
      }
      const from = wheel.indexOf(id)
      if (from !== -1) wheel[from] = wheel[i]
      wheel[i] = id
      await hit(choice(id), i % 2 ? 'Space' : undefined)
      await checkWheel()
      await saveCheck(true)
    }
    await choice('huh').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await shot(run + '-selection')
    await hit(auto, 'Space')
    await saveCheck(false)
    await page.reload()
    await open(false)
    await checkWheel()
    assert.deepEqual(await pane.evaluate(layout), [])
    await slot(3).evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await shot(run + '-saved')
    await hit(auto)
    await saveCheck(true)
    await page.reload()
    await open(true)
    await checkWheel()
  },
  view.split('x').map(Number),
  webkit,
  undefined,
  { mouse, skipBoot: true, softwareCompositing: true },
)
