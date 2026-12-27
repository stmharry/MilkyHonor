// Run after npm run build with node --import tsx scripts/portrait.mjs.
// Playwright WebKit has neither a Home Screen launcher nor iOS viewport overrides.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'
import { fixture } from './fixture.mjs'
import { devices, webkit } from 'playwright'
import { createGameServer } from '../server/index.ts'

if (process.env.SITE) throw Error('Portrait instrumentation is for local tests only')
const out = process.env.SHOTS || 'test-results/portrait'
mkdirSync(out, { recursive: true })
const viewport = { width: 393, height: 852 }
const top = 59,
  bottom = 34
const shortHeight = viewport.height - top - bottom

// Keep the release CSS, markup and all art. Expose projected bounds only in
// this test entry. getVertexPosition includes the current skinned pose.
const bundle = await build({
  stdin: {
    contents: `
      import { Vector3 } from 'three'
      import { Showcase } from './src/view/showcase.ts'
      import { Home } from './src/ui/home.ts'
      const status = Home.prototype.status
      Home.prototype.status = function () {
        this.offline = true
        status.call(this)
      }
      const draw = Showcase.prototype.draw
      Showcase.prototype.draw = function (dt) {
        draw.call(this, dt)
        window.stage = this
      }
      window.projectStage = () => {
        const { camera, surface, heroGroup, dais } = window.stage
        const rect = surface.gl.domElement.getBoundingClientRect()
        function project(root) {
          const v = new Vector3()
          let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
          root.traverseVisible(mesh => {
            if (!mesh.isMesh) return
            for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
              mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).project(camera)
              const x = rect.left + (v.x + 1) * rect.width / 2
              const y = rect.top + (1 - v.y) * rect.height / 2
              left = Math.min(left, x)
              right = Math.max(right, x)
              top = Math.min(top, y)
              bottom = Math.max(bottom, y)
            }
          })
          return { left, right, top, bottom }
        }
        return { actor: project(heroGroup), pedestal: project(dais.root) }
      }
      await import('./src/main.ts')
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  write: false,
  loader: { '.css': 'empty' },
  define: {
    'import.meta.env.PROD': 'false',
    __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json')).version),
  },
})

const browser = await webkit.launch({ executablePath: process.env.WEBKIT || webkit.executablePath() })
const game = createGameServer()
try {
  game.server.listen(0, '127.0.0.1')
  await once(game.server, 'listening')
  const context = await browser.newContext({
    ...devices['iPhone 14 Pro'],
    viewport,
    screen: viewport,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  // Only substitute the missing device inputs, leaving the actual positioning
  // rules unchanged. The root and innerHeight start 93px short. A transformed
  // body makes fixed children follow its size even in desktop WebKit.
  await fixture(page, bundle, (source) => {
    const css = source
      .replace(/env\(safe-area-inset-top(?:,[^)]*)?\)/g, top + 'px')
      .replace(/env\(safe-area-inset-bottom(?:,[^)]*)?\)/g, bottom + 'px')
    return css + `html { height: ${shortHeight}px !important; min-height: 0 !important }
                  body { transform: translateZ(0) }`
  })
  await page.addInitScript((height) => {
    Object.defineProperty(navigator, 'standalone', { value: true })
    Object.defineProperty(window, 'innerHeight', { value: height, configurable: true })
    localStorage.setItem(
      'milky-honor.preferences.1',
      JSON.stringify({
        hero: 'cat',
        mode: 'classic',
        spell: 'smite',
        lang: 'tw',
      }),
    )
  }, shortHeight)
  await page.goto('http://127.0.0.1:' + game.server.address().port + '/')
  await page.locator('#loading').waitFor({ state: 'hidden' })
  await page.locator('.scrollcast [data-pick=cat][aria-pressed=true]').waitFor()
  await page.locator('.release .ready').waitFor()
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.querySelectorAll('.scrollcast img')].map((img) => img.decode()))
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  const overlay=page.locator('.rotate-view[open]')
  await overlay.waitFor()
  assert.equal(await overlay.locator('h1').textContent(),'請將裝置轉為橫向')
  assert(await overlay.evaluate(el=>el.getBoundingClientRect().height===visualViewport.height && el.scrollHeight<=el.clientHeight+1))
  await page.screenshot({ path: join(out, 'iphone-393-short.png'), scale: 'css' })

  const { boxes, buffer, initial, items, moves, nav } = await page.evaluate(() => {
    const rect = (el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect()
      return { left, right, top, bottom }
    }
    const boxes = window.projectStage()
    for (const selector of [
      '#sky',
      '#scene',
      '#menu',
      '.brand',
      '.utility',
      '.funds',
      '#menu .tools',
      '.hero-copy',
      '.moves',
      '.hero-build',
      '#spot',
      '.cast',
      '.playbook',
      '.release',
    ])
      boxes[selector] = rect(document.querySelector(selector))
    const canvas = document.querySelector('#scene')
    return {
      boxes,
      buffer: [canvas.width, canvas.height],
      initial: [innerHeight, document.documentElement.getBoundingClientRect().height, visualViewport.height],
      items: [...document.querySelectorAll('.hero-build span svg')].map(rect),
      moves: [...document.querySelectorAll('.moves .medallion')].map(rect),
      nav: [...document.querySelectorAll('.battle-nav button')].map(rect),
    }
  })
  console.log({ initial, buffer, boxes })
  assert.deepEqual(errors, [])
  assert.deepEqual(initial, [shortHeight, shortHeight, viewport.height])
  assert.ok(Math.abs(buffer[0] / buffer[1] - viewport.width / viewport.height) < 0.001)
  for (const layer of ['#sky', '#scene', '#menu']) {
    assert.deepEqual(boxes[layer], { left: 0, right: viewport.width, top: 0, bottom: viewport.height }, layer)
  }
  function inside(box, outer, label) {
    assert.ok(box.left < box.right && box.top < box.bottom, label + ' is empty')
    assert.ok(
      box.left >= outer.left - 0.1 &&
        box.right <= outer.right + 0.1 &&
        box.top >= outer.top - 0.1 &&
        box.bottom <= outer.bottom + 0.1,
      label + ' spills outside its bounds',
    )
  }
  function separate(a, b) {
    const first = boxes[a],
      second = boxes[b]
    assert.ok(
      first.right <= second.left ||
        second.right <= first.left ||
        first.bottom <= second.top ||
        second.bottom <= first.top,
      a + ' overlaps ' + b,
    )
  }
  const controls = [
    '.brand',
    '.utility',
    '.funds',
    '#menu .tools',
    '.hero-copy',
    '.cast',
    '.playbook',
    '.release',
  ]
  for (const [i, name] of controls.entries()) {
    inside(boxes[name], { top, bottom: viewport.height - bottom, left: 0, right: viewport.width }, name)
    for (const other of controls.slice(i + 1)) separate(name, other)
    for (const part of ['#spot', 'actor', 'pedestal']) separate(name, part)
  }
  inside(boxes['#spot'], boxes['#menu'], '#spot')
  for (const part of ['actor', 'pedestal']) inside(boxes[part], boxes['#spot'], part)
  assert.ok(boxes['.cast'].top - boxes.pedestal.bottom >= 8)
  assert.ok(boxes['#menu .tools'].top - boxes['.brand'].bottom >= 8)
  assert.ok(Math.abs(viewport.height - bottom - boxes['.release'].bottom) < 1)
  assert.equal(items.length, 6)
  assert.equal(moves.length, 4)
  assert.equal(nav.length, 3)
  for (const group of ['.moves', '.hero-build']) inside(boxes[group], boxes['.hero-copy'], group)
  for (const item of items) inside(item, boxes['.hero-build'], 'build item')
  for (const move of moves) inside(move, boxes['.moves'], 'skill')
  for (const button of nav) inside(button, boxes['.playbook'], 'battle nav')
  const ids = await page
    .locator('.scrollcast [data-pick]')
    .evaluateAll((list) => list.map((e) => e.dataset.pick))
  assert.equal(new Set(ids).size, 17)
  for (const id of ids) {
    await page.locator('.scrollcast [data-pick="' + id + '"]').evaluate((el) => el.click())
    await page.waitForFunction((id) => window.stage.id === id, id)
    const model = await page.evaluate(async () => {
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      return window.projectStage()
    })
    if (id === 'soy') await page.screenshot({ path: join(out, 'iphone-393-soy.png'), scale: 'css' })
    if (id === 'little') await page.screenshot({ path: join(out, 'iphone-393-little.png'), scale: 'css' })
    for (const part of ['actor', 'pedestal']) {
      const r = model[part]
      try {
        inside(r, boxes['#spot'], id + ' ' + part)
      } catch (e) {
        console.log(id, r, boxes['#spot'])
        throw e
      }
    }
  }
  await page.setViewportSize({width:852,height:393})
  await overlay.waitFor({state:'detached'})
  assert.deepEqual(errors, [])
  console.log('Passed WebKit standalone portrait and projected bounds for all 17 models in', out)
} finally {
  await browser.close()
  await game.close()
}
