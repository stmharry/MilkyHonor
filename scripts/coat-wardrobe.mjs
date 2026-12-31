// Run against dist with node --import tsx scripts/coat-wardrobe.mjs.
// MOBILE_WEBKIT=1 selects WebKit. HERO limits the run. SHOTS sets the PNG directory.
import assert from 'node:assert/strict'
import { Color } from 'three'
import { palette } from '../src/art/coatings.ts'
import { SIGNATURES, SKINS } from '../src/sim/types.ts'
import { chooseField, fieldValue } from './fields.mjs'
import { playTest } from './play-test.mjs'

const mobile = process.env.MOBILE_WEBKIT === '1'
const cases = {
  rooster: ['cow', 'porcelain', 'starlight', 'cyber', 'ink'],
  dog: ['roast', 'sesame', 'gold'],
  mai: ['berry', 'silverMist'],
  frog: ['matcha', 'firstLight'],
  sigma: [],
  cat: [],
  soy: [],
  veil: [],
}
// Exercise the complete dog sequence without pausing for PNGs between taps.
const guardrails = process.env.RENDER_GUARDRAILS === '1'
const heroes = guardrails ? ['dog'] : process.env.HERO ? [process.env.HERO] : Object.keys(cases)
const prints = SKINS.slice(SKINS.indexOf('roast'))
assert.deepEqual(Object.values(cases).flat().sort(), [...prints].sort())
assert(Object.hasOwn(cases, heroes[0]), 'Expected HERO from ' + Object.keys(cases).join(', '))
for (const hero in SIGNATURES) assert(Object.hasOwn(cases, hero), 'Missing signature on ' + hero)
assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Wardrobe check requires a local build')

function observe(hero) {
  localStorage.setItem('milky-install-dismissed', '1')
  localStorage.setItem(
    'milky-honor.preferences.1',
    JSON.stringify({ hero, muted: true, lang: 'en', quality: 'detail' }),
  )
  const gl = WebGL2RenderingContext.prototype
  const { compileShader, linkProgram, useProgram, drawElements } = gl
  const probe = (window.coats = { compiles: 0, links: 0, bodies: 0, draw: null })
  const sculptures = new WeakMap()
  let active

  // Count every compile and link on the game canvas, including ornament
  // programs. Only a fully blended draw counts as evidence of the chosen look.
  gl.compileShader = function (shader) {
    if (this.canvas.id === 'scene') probe.compiles++
    compileShader.call(this, shader)
  }
  gl.linkProgram = function (program) {
    linkProgram.call(this, program)
    if (this.canvas.id !== 'scene') return
    probe.links++
    if (!this.getProgramParameter(program, this.LINK_STATUS)) {
      console.error('WebGL shader link failed: ' + this.getProgramInfoLog(program))
      return
    }
    const shaders = this.getAttachedShaders(program)
    if (!shaders.some((shader) => /^\s*#define\s+USE_SKINNING\b/m.test(this.getShaderSource(shader)))) return
    probe.bodies++
    const location = (name) => this.getUniformLocation(program, name)
    const blend = location('clayMix')
    if (!blend) return
    const coat = location('uCoatKind')
    const signature = location('uSigKind')
    const low = location('uCoatLow')
    if (!coat || !signature || !low) throw Error('Sculpted body is missing coating uniforms')
    sculptures.set(program, () => {
      if (this.getUniform(program, blend) !== 1) return
      probe.draw = {
        kinds: [this.getUniform(program, coat), this.getUniform(program, signature)],
        low: Array.from(this.getUniform(program, low)),
      }
    })
  }
  gl.useProgram = function (program) {
    useProgram.call(this, program)
    if (this.canvas.id === 'scene') active = sculptures.get(program)
  }
  gl.drawElements = function (...args) {
    drawElements.apply(this, args)
    if (!active || probe.draw || !args[1] || this.canvas.id !== 'scene') return
    if (document.body.dataset.page === 'wardrobe') active()
  }
}

await playTest(
  'coat-wardrobe',
  async ({ page, site, ready, tap, shot, b }) => {
    const warnings = []
    const models = new Set()
    page.on('console', (entry) => {
      if (
        entry.type() === 'warning' &&
        // Three falls back to synchronous linking on software renderers.
        entry.text() !== 'THREE.WebGLRenderer: KHR_parallel_shader_compile extension not supported.' &&
        /WebGL|GL_INVALID|shader|GLSL|context lost|Showcase reflections/i.test(entry.text())
      )
        warnings.push(entry.text())
    })
    page.on('response', (response) => {
      if (response.ok() && response.url().endsWith('.glb')) models.add(response.url())
    })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript(observe, heroes[0])
    await page.goto(site, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await ready()
    await tap('#menu .tools [data-meta=wardrobe]')
    await page.locator('[data-wardrobe-stage]').waitFor()
    await ready()
    const picker = page.locator('.mh-wardrobe [name=hero]')
    assert.equal(await fieldValue(picker), heroes[0])
    for (const hero of heroes) {
      if (hero !== heroes[0]) await chooseField(picker, hero)
      await tap('[data-look-slot=skin]')
      let warm
      const capture = async (item, coat, signature = 0, label = item) => {
        const name = [b.browserType().name(), hero, label].join('-')
        const selector = `[data-look-item="${item}"]`
        if (warm) await tap(selector)
        await page.locator(selector + '[aria-pressed=true]').waitFor()
        // Require a fresh, fully blended indexed draw after the selection.
        await page.evaluate(() => {
          window.coats.draw = null
        })
        await page.waitForFunction(() => window.coats.draw, null, { timeout: 60000 })
        assert(models.has(site + 'models/showcase/' + hero + '.glb'), 'Missing sculpture for ' + hero)
        if (!guardrails) await shot(name)
        const { draw, ...counts } = await page.evaluate(() => window.coats)
        assert.deepEqual(draw.kinds, [coat, signature], name + ' body uniforms')
        if (coat === -1) {
          const mint = new Color(palette.mint).toArray()
          assert(mint.every((value, i) => Math.abs(draw.low[i] - value) < 0.001), name + ' mint tint')
        }
        assert(counts.bodies > 0 && counts.compiles > 0, 'No body shader observed')
        // Freeze the classic draw baseline before the first preview. Slot
        // changes and returns share the same cumulative scene counters.
        warm ??= counts
        assert.deepEqual(counts, warm, name + ' compiled or linked another shader')
        assert.deepEqual(warnings, [])
      }
      await capture('classic', 0)
      if (hero === 'rooster') await capture('mint', 0)
      if (hero === 'soy') await capture('ink', prints.indexOf('ink') + 1)
      let coat = 0
      for (const skin of cases[hero]) {
        coat = prints.indexOf(skin) + 1
        await capture(skin, coat)
      }
      const signature = SIGNATURES[hero]
      if (signature) {
        await tap('[data-look-slot=signature]')
        const kind = Object.values(SIGNATURES).indexOf(signature) + 1
        await capture(signature, coat, kind)
        if (hero === 'dog') {
          await tap('[data-look-slot=skin]')
          await capture('mint', -1, kind)
          await tap('[data-look-slot=signature]')
          await capture('none', 0)
          await capture(signature, -1, kind, signature + '-mint')
          await tap('[data-look-slot=skin]')
          await capture('classic', 0, kind, signature + '-base')
          await tap('[data-look-slot=signature]')
          await capture('none', 0, 0, 'return-classic')
        }
      }
      console.log(hero, warm, 'after warmup, no additional shader compiles or links')
    }
  },
  mobile || guardrails ? [932, 430] : [1680, 1000],
  mobile,
  undefined,
  { skipBoot: true },
)
