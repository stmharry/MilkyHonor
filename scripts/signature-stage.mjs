// node --import tsx scripts/signature-stage.mjs against dist. MOBILE_WEBKIT=1
// selects WebKit. LANGS=tw,en,cn, VIEWS=390x844,852x393 and SHOTS are optional.
// SIGNATURE_DETAIL=1 adds front, side, back and accessory shots for all six heroes.
import assert from 'node:assert/strict'
import { tr } from '../src/i18n.ts'
import { lookNames, slotNames } from '../src/meta/cosmetics.ts'
import { SAVE_KEY } from '../src/meta/profile.ts'
import { RECALLS, SIGNATURES } from '../src/sim/types.ts'
import { accountHost } from './account-host.mjs'
import { chooseField } from './fields.mjs'
import { setHomeLanguage } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Signature fixtures require a local build')
const webkit = process.env.MOBILE_WEBKIT === '1'
const views = (process.env.VIEWS || '390x844,852x393').split(',')
const langs = (process.env.LANGS || 'tw').split(',')
const detail = process.env.SIGNATURE_DETAIL === '1'
const engine = webkit ? 'webkit' : 'chromium'
const stage = '[data-wardrobe-stage]'
const card = (id) => `[data-look-item="${id}"]`
const tab = (id) => `[data-look-slot="${id}"]`

// Like home-stage, observe the production scene via Three's DevTools event.
// Compare the framebuffer immediately around Ink's draw, so neither the idle
// animation nor a changed card, pose or button can stand in for a preview.
function observeStage() {
  const devtools = (window.__THREE_DEVTOOLS__ = new EventTarget())
  devtools.addEventListener('observe', ({ detail: scene }) => {
    if (!scene.isScene) return
    scene.onBeforeRender = (renderer) => {
      if (document.body.dataset.page !== 'wardrobe') return
      window.gallery = scene
      const sample = window.stageSample
      if (!sample || sample.moved || sample.frames >= 8) return
      const mesh = scene.getObjectByName('Spellwork')
      if (!mesh?.visible || !mesh.geometry.drawRange.count) return
      const gl = renderer.getContext()
      const box = document.querySelector('[data-wardrobe-stage]').getBoundingClientRect()
      const sx = gl.drawingBufferWidth / innerWidth
      const sy = gl.drawingBufferHeight / innerHeight
      const x = Math.max(0, Math.round(box.left * sx))
      const y = Math.max(0, Math.round((innerHeight - box.bottom) * sy))
      const w = Math.min(gl.drawingBufferWidth - x, Math.round(box.width * sx))
      const h = Math.min(gl.drawingBufferHeight - y, Math.round(box.height * sy))
      const read = () => {
        const pixels = new Uint8Array(w * h * 4)
        gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        return pixels
      }
      let before
      mesh.onBeforeRender = () => {
        before = read()
      }
      mesh.onAfterRender = () => {
        delete mesh.onBeforeRender
        delete mesh.onAfterRender
        const after = read()
        const mask = new Uint8Array(w * h)
        let count = 0,
          changed = 0
        for (let i = 0; i < mask.length; i++) {
          const j = i * 4
          if (
            Math.abs(after[j] - before[j]) +
              Math.abs(after[j + 1] - before[j + 1]) +
              Math.abs(after[j + 2] - before[j + 2]) >
            24
          ) {
            mask[i] = 1
            count++
          }
          if (sample.first && sample.first[i] !== mask[i]) changed++
        }
        sample.frames++
        sample.counts.push(count)
        if (count < 32) return
        if (!sample.first) sample.first = mask
        else if (changed >= 16) sample.moved = changed
      }
    }
  })
}

async function preview(page, selector, capture) {
  const target = page.locator(selector)
  await target.scrollIntoViewIfNeeded()
  const box = await target.boundingBox()
  assert(box && box.width >= 43.9 && box.height >= 43.9, selector + ' needs a 44px target')
  // Let any automatic try-on animation finish before checking the replay button.
  await page.waitForFunction(
    () => {
      const ink = window.gallery.getObjectByName('Spellwork')
      return !ink?.visible || !ink.geometry.drawRange.count
    },
    null,
    { timeout: 45000 },
  )
  await target.evaluate((button) => {
    button.addEventListener(
      'click',
      () => {
        window.stageSample = { frames: 0, counts: [] }
      },
      { capture: true, once: true },
    )
  })
  await target.tap()
  await page.waitForFunction(() => window.stageSample?.frames > 0)
  await capture()
  await page.waitForFunction(() => window.stageSample.moved || window.stageSample.frames >= 8)
  const result = await page.evaluate(() => {
    const { counts, moved } = window.stageSample
    delete window.stageSample
    return { counts, moved }
  })
  console.log(selector, 'stage pixels', result)
  assert(result.moved, selector + ' must visibly animate on the pedestal')
}

async function turn(page, hero, capture) {
  const box = await page.locator(stage).boundingBox()
  const x = box.x + box.width * 0.2,
    y = box.y + box.height / 2
  const start = await page.evaluate((id) => window.gallery.getObjectByName(id).parent.rotation.y, hero)
  // Native pointer capture in both engines. Two drags cover one full revolution.
  for (let i = 0; i < 2; i++) {
    await page.mouse.move(x, y)
    await page.mouse.down()
    try {
      for (const step of [1, 2]) {
        await page.mouse.move(x + (box.width * step) / 4, y, { steps: 3 })
        await page.waitForFunction(
          ({ id, yaw }) => Math.abs(window.gallery.getObjectByName(id).parent.rotation.y - yaw) < 0.18,
          { id: hero, yaw: start + ((2 * i + step) * Math.PI) / 2 },
        )
        if (!i && capture) await capture(step === 1 ? 'side' : 'back')
      }
    } finally {
      await page.mouse.up()
    }
  }
}

await playTest(
  'signature-stage',
  async ({ page, tap, shot, ready, resize, game }) => {
    const find = (s) => page.locator(s)
    const select = async (s) => {
      await tap(s)
      await find(s + '[aria-pressed=true]').waitFor()
    }
    const open = async () => {
      await tap('#menu .tools [data-meta=wardrobe]')
      await find(stage).waitFor()
      await page.waitForFunction(() => !!window.gallery?.getObjectByName('frog'))
      assert.equal(await find('.rotate-view[open]').count(), 0)
    }
    const locked = async () => {
      const login = find('[data-look-apply][data-look-login]')
      assert((await login.isVisible()) && (await login.isEnabled()), 'Guest sign-in must remain available')
      assert.match(await login.innerText(), /Google/)
    }
    const meshNames = (id) =>
      page.evaluate((hero) => {
        const names = []
        window.gallery.getObjectByName(hero).traverseVisible((node) => {
          if (node.isMesh && node.name) names.push(node.name)
        })
        return names
      }, id)
    const signature = async (hero, lang) => {
      const id = SIGNATURES[hero]
      await select(tab('signature'))
      assert((await find(tab('signature')).textContent()).includes(tr(lang, slotNames.signature)))
      assert((await find(card(id)).textContent()).includes(tr(lang, lookNames[id])))
      const plain = await meshNames(hero)
      await select(card(id))
      const accents = (await meshNames(hero)).filter((name) => !plain.includes(name))
      assert(accents.length, 'Missing signature ornaments on ' + hero)
      await locked()
    }

    await page.addInitScript(observeStage)
    await page.reload()
    await ready()
    await find('.utility button[data-act=settings][data-phase=guest]').waitFor()
    const saved = () => page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)
    const original = await saved()
    for (const view of views) {
      const [w, h] = view.split('x').map(Number)
      await resize(w, h)
      for (const lang of langs) {
        assert(['tw', 'en', 'cn'].includes(lang))
        await setHomeLanguage(page, lang)
        const capture = (name) => shot([engine, view, lang, name].join('-'))
        await open()
        await signature('frog', lang)
        await preview(page, '[data-preview-vfx]', () => capture('signature'))
        await turn(page, 'frog')
        await select(tab('recall'))
        assert((await find(tab('recall')).textContent()).includes(tr(lang, slotNames.recall)))
        for (const id of RECALLS)
          assert((await find(card(id)).textContent()).includes(tr(lang, lookNames[id])))
        await preview(page, card('seasonGlory'), () => capture('recall-auto'))
        await find(card('seasonGlory') + '[aria-pressed=true]').waitFor()
        assert((await find('#wardrobe-total').textContent()).includes(tr(lang, lookNames.seasonGlory)))
        await locked()
        await preview(page, '[data-preview-recall]', () => capture('recall-replay'))
        await select(tab('signature'))
        await find(card('pondSovereign') + '[aria-pressed=true]').waitFor()
        assert((await find('#wardrobe-total').textContent()).includes(tr(lang, lookNames.pondSovereign)))
        await tap('[data-look-owned]')
        assert.equal(await find(card('pondSovereign')).count(), 0)
        await select(tab('recall'))
        assert.equal(await find('[data-look-item]').count(), 1)
        await find(card('classic') + '[aria-pressed=true]').waitFor()
        await tap('[data-look-owned]')
        await select(card('starGate'))
        await locked()
        await tap('.mh-wardrobe .close')
        await find(stage).waitFor({ state: 'detached' })
        assert.equal(await saved(), original, 'Guest previews must not write the loadout or wallet')

        if (detail) {
          await open()
          for (const hero of Object.keys(SIGNATURES)) {
            if (hero !== 'frog') await chooseField(find('.mh-wardrobe [name=hero]'), hero)
            await signature(hero, lang)
            await capture(hero + '-front')
            await turn(page, hero, (angle) => capture(hero + '-' + angle))
            for (const [slot, id] of [
              ['head', 'crown'],
              ['face', 'shades'],
              ['back', 'cape'],
            ]) {
              await select(tab(slot))
              await select(card(id))
            }
            await select(tab('signature'))
            await find(card(SIGNATURES[hero]) + '[aria-pressed=true]').waitFor()
            const pieces = await meshNames(hero)
            for (const id of ['crown', 'shades', 'cape']) assert(pieces.includes(id), hero + ' missing ' + id)
            await capture(hero + '-accessories')
          }
          await tap('.mh-wardrobe .close')
        }
      }
    }

    // Distinct peak, current stars and wins make stale or swapped counters visible.
    // Seed the loopback host itself so a controlling worker sees the same
    // progress in both engines, even on requests Playwright cannot intercept.
    const snapshot = game.signIn()
    Object.assign(snapshot.ranked, { stars: 6, peakStars: 7, wins: 7, losses: 1 })
    snapshot.online = { matches: 11, wins: 9 }
    snapshot.profile.owned.push('firstLight', 'silverMist')
    await page.reload()
    await ready()
    await find('.utility button[data-act=settings][data-phase=synced][data-signed-in]').waitFor()
    await open()
    for (const [slot, id, targets] of [
      ['signature', 'pondSovereign', [7, 15, 9, 10]],
      ['recall', 'seasonGlory', [7, 10]],
    ]) {
      await select(tab(slot))
      await select(card(id))
      const text = await find('.mh-wardrobe .surface').innerText()
      for (const n of targets) assert.match(text, new RegExp(`(^|\\D)${n}(?!\\d)`), text)
      assert(await find('[data-look-apply]').isDisabled(), 'Milestones cannot be bought with coins')
      await shot([engine, views.at(-1), langs.at(-1), slot, 'progress'].join('-'))
      if (slot === 'signature') await select(card('none'))
    }
  },
  views[0].split('x').map(Number),
  webkit,
  accountHost,
)
