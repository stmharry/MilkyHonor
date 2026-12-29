// Run against dist with node --import tsx scripts/dog-stage.mjs.
// MOBILE_WEBKIT=1 selects WebKit. SHOTS overrides test-results/dog-stage.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import sharp from 'sharp'
import { outfits } from '../src/meta/cosmetics.ts'
import { defaults } from '../src/meta/profile.ts'
import { lookItems } from '../src/sim/looks.ts'
import { accountHost } from './account-host.mjs'
import { checkHomeTurns } from './home-turns.mjs'
import { selectHomeHero } from './menu-actions.mjs'
import { hostRoom, openPractice } from './match-hub.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Dog fixtures require a local build')
const webkit = process.env.MOBILE_WEBKIT === '1'
const portrait = [390, 844]
const landscape = [852, 393]

function observeHome() {
  const devtools = (window.__THREE_DEVTOOLS__ = new EventTarget())
  let scene
  window.actor = () => scene?.children.find((node) => node.isGroup && node.children.length === 1)
  devtools.addEventListener('observe', ({ detail }) => {
    if (!detail.isScene) return
    detail.onAfterRender = (renderer, _scene, camera) => {
      const page = document.body.dataset.page
      if (detail.environment?.name === 'Showcase reflections') {
        const hero = detail.getObjectByName('dog')
        if (hero?.userData.detail === 'showcase' && hero.userData.sculpted) {
          window.lastGallery = page
          if (page === 'lobby') window.lobbyYaw = hero.parent.rotation.y
        }
      }
      if (document.body.dataset.page !== 'home') return
      scene = detail
      window.homeCamera = camera
      window.sampleDog?.(renderer.domElement)
    }
  })
  document.addEventListener('DOMContentLoaded', () => {
    const sync = () => {
      const upright = innerHeight > innerWidth
      const style = document.documentElement.style
      style.setProperty('--safe-top', upright ? '59px' : '0px')
      style.setProperty('--safe-bottom', upright ? '34px' : '21px')
      for (const edge of ['left', 'right']) style.setProperty('--safe-' + edge, upright ? '0px' : '59px')
    }
    sync()
    window.addEventListener('resize', sync)
  })
}

// Use the actual skinned soles, not the ankles or the lowest point of the
// whole model. A dangling tail or one planted paw can hide three floating feet.
function inspectDog(expected) {
  const actor = window.actor()
  const root = actor.children[0]
  const mesh = root.getObjectByProperty('isSkinnedMesh', true)
  if (!mesh.geometry.userData.sculpted || !mesh.material.normalMap?.image?.width)
    throw Error('Expected the loaded Milky Dog body and normal map')
  const pieces = []
  root.traverseVisible((node) => {
    if (node.isMesh && node !== mesh) pieces.push(node.name)
  })
  for (const name of expected) if (!pieces.includes(name)) throw Error('Missing ' + name)
  if (!expected.length && pieces.length) throw Error('Unexpected outfit ' + pieces.join(', '))

  const point = actor.position.clone()
  const tile = actor.parent
    .getObjectsByProperty('isMesh', true)
    .find((node) => node.geometry.type === 'CircleGeometry')
  const floor = point.setFromMatrixPosition(tile.matrixWorld).y
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes
  const { bones } = mesh.skeleton
  const paws = ['hand.-1', 'hand.1', 'boot.-1', 'boot.1']
  const soles = new Map(paws.map((name) => [bones.findIndex((b) => b.name === name), Infinity]))
  for (let i = 0; i < position.count; i++) {
    const bone = skinIndex.getX(i)
    if (!soles.has(bone) || skinWeight.getX(i) < 0.95) continue
    mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld)
    soles.set(bone, Math.min(soles.get(bone), point.y - floor))
  }
  const rect = document.getElementById('spot').getBoundingClientRect()
  if (Math.min(rect.left, rect.top, innerWidth - rect.right, innerHeight - rect.bottom) < -0.5)
    throw Error('Stage outside the viewport')
  const camera = window.homeCamera
  const pixels = innerHeight / (camera.top - camera.bottom)
  const gaps = [...soles.values()].map((y) => y * pixels)
  if (gaps.length !== 4 || !gaps.every((y) => Math.abs(y) <= 2))
    throw Error('Paw gaps from the podium in CSS pixels ' + gaps.join(', '))
  // A seated dog can still touch the floor. Check the spine against the
  // horizontal plane independently of the turntable's yaw.
  const body = mesh.skeleton.getBoneByName('body')
  const pitch = Math.asin(point.set(0, 0, 1).transformDirection(body.matrixWorld).y)
  if (!(Math.abs(pitch) < Math.PI / 8)) throw Error('Dog is sitting, spine pitch ' + pitch)

  // checkHomeTurns drives the captured pointer and projects every vertex at
  // 17 angles. Copy five actual frames before WebGL discards its back buffer.
  const sheet = document.createElement('canvas')
  const w = Math.round(rect.width)
  const h = Math.round(rect.height)
  sheet.width = 5 * w
  sheet.height = h
  const ctx = sheet.getContext('2d')
  const pivot = root.position.clone()
  const scale = root.scale.clone()
  const groupScale = actor.scale.clone()
  const anchor = actor.position.clone()
  const paw = mesh.skeleton.getBoneByName('hand.1')
  const rest = point.setFromMatrixPosition(paw.matrixWorld).y
  // Measure the reach against the dog's own size so width-limited outfits
  // and different stage aspect ratios use the same gesture threshold.
  const lift = (point.setFromMatrixPosition(body.matrixWorld).y - floor) * 0.18
  const angles = [0, Math.PI / 4, Math.PI / 2, Math.PI]
  let next = 0
  window.dogSheet = sheet
  window.dogSalute = false
  window.sampleDog = (canvas) => {
    if (
      window.actor() !== actor ||
      actor.children[0] !== root ||
      !root.position.equals(pivot) ||
      !root.scale.equals(scale) ||
      !actor.scale.equals(groupScale) ||
      actor.position.x !== anchor.x ||
      actor.position.z !== anchor.z
    )
      throw Error('Dog pivot or scale changed')
    if (next < angles.length) {
      if (Math.abs(actor.rotation.y - angles[next]) > 0.03) return
    } else {
      if (!window.dogSalute || point.setFromMatrixPosition(paw.matrixWorld).y - rest < lift) return
      let margin = Infinity
      actor.traverseVisible((part) => {
        if (!part.isMesh) return
        for (let i = 0; i < part.geometry.attributes.position.count; i++) {
          part.getVertexPosition(i, point).applyMatrix4(part.matrixWorld).project(camera)
          const x = ((point.x + 1) * innerWidth) / 2
          const y = ((1 - point.y) * innerHeight) / 2
          margin = Math.min(margin, x - rect.left, rect.right - x, y - rect.top, rect.bottom - y)
        }
      })
      if (!(Number.isFinite(margin) && margin >= -0.5)) throw Error('Clipped salute ' + margin)
    }
    const sx = canvas.width / innerWidth
    const sy = canvas.height / innerHeight
    ctx.drawImage(canvas, rect.x * sx, rect.y * sy, rect.width * sx, rect.height * sy, next * w, 0, w, h)
    if (++next === 5) delete window.sampleDog
  }
  return { gaps, pitch, pieces }
}

await playTest(
  'dog-stage',
  async ({ page, game, ready, resize, tap, out, shot }) => {
    await page.addInitScript(observeHome)
    const check = async (style, views, name = 'original', look) => {
      if (look) {
        const snapshot = game.signIn()
        snapshot.profile.owned = [...new Set(['classic', ...lookItems(look)])]
        snapshot.profile.heroes.dog = { ...defaults('dog'), ...look }
      }
      await page.evaluate((style) => {
        localStorage.setItem('milky-install-dismissed', '1')
        localStorage.setItem(
          'milky-honor.preferences.1',
          JSON.stringify({ hero: 'frog', muted: true, lang: 'en' }),
        )
        if (style === 'prestige') localStorage.setItem('milky-honor.ui-style.1', style)
        else localStorage.removeItem('milky-honor.ui-style.1')
      }, style)
      await resize(...views[0])
      await page.reload()
      await ready()
      const phase = look ? 'synced' : 'guest'
      await page.locator(`.utility button[data-act=settings][data-phase=${phase}]`).waitFor()
      assert.equal((await page.locator('html').getAttribute('data-ui-style')) ?? 'classic', style)
      await selectHomeHero(page, 'dog')
      await page.locator('.hero-reel [data-reel-hero=dog][aria-pressed=true]').waitFor()
      for (const [width, height] of views) {
        const label = [webkit ? 'webkit' : 'chromium', style, width + 'x' + height, name].join('-')
        await resize(width, height)
        await page.waitForFunction(
          ([w, h]) => {
            const actor = window.actor()
            return (
              innerWidth === w &&
              innerHeight === h &&
              window.homeCamera &&
              actor?.children[0].name === 'dog' &&
              actor.children[0].userData.sculpted &&
              actor.position.y === 0
            )
          },
          [width, height],
        )
        await page.evaluate(
          () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
        )
        const home = await page.screenshot({ scale: 'css', timeout: 60000 })
        await sharp(home)
          .webp({ quality: 90 })
          .toFile(join(out, label + '-home.webp'))
        const pieces = [look?.head, look?.face, look?.back, look?.signature && 'signature/starCourier/body']
        console.log(label, await page.evaluate(inspectDog, pieces.filter(Boolean)))
        await checkHomeTurns(page, 'dog', label)
        await page.locator('#spot').evaluate((stage) => {
          stage.addEventListener(
            'pointerdown',
            (e) => {
              window.dogSalute = e.pointerType === 'touch'
            },
            { once: true },
          )
        })
        await tap('#spot')
        await page.waitForFunction(() => !window.sampleDog)
        const data = await page.evaluate(() => {
          const sheet = window.dogSheet
          delete window.dogSheet
          const ctx = sheet.getContext('2d')
          const w = sheet.width / 5
          for (let i = 0; i < 5; i++) {
            const rgba = ctx.getImageData(i * w, 0, w, sheet.height).data
            let opaque = 0
            for (let j = 3; j < rgba.length; j += 4) if (rgba[j] > 127) opaque++
            if (opaque < w * sheet.height * 0.02) throw Error('Empty stage capture ' + i)
          }
          return sheet.toDataURL().split(',')[1]
        })
        await sharp(Buffer.from(data, 'base64'))
          .flatten({ background: '#dae7ee' })
          .webp({ quality: 90 })
          .toFile(join(out, label + '-poses.webp'))
      }
    }
    await check('classic', [portrait, landscape])
    await openPractice(page)
    await tap('.bp [data-card=dog]')
    await page.waitForFunction(() => window.lastGallery === 'draft')
    await shot('draft-dog')
    await tap('.bp [data-exit]')
    await check('prestige', [landscape, portrait])
    await check('prestige', [portrait], 'starCourier', {
      signature: 'starCourier',
    })
    await check('classic', [landscape], 'tycoon', outfits.find((o) => o.id === 'tycoon').look)
    await tap('#menu .tools [data-meta=wardrobe]')
    await page.waitForFunction(() => window.lastGallery === 'wardrobe')
    for (const view of [portrait, landscape]) {
      await resize(...view)
      await shot('wardrobe-' + view.join('x'))
    }
    await tap('.mh-wardrobe .close')
    await hostRoom(page, 'duel')
    await page.evaluate(() => {
      window.originalCanvas = document.querySelector('#scene')
    })
    for (const view of [landscape, [568, 320]]) {
      await resize(...view)
      await page.evaluate(() => {
        window.lastGallery = ''
      })
      await tap('[data-quick-open]:visible')
      await page.locator('.quick-stage #scene').waitFor()
      await page.waitForFunction(() => window.lastGallery === 'lobby')
      await tap('[data-look-slot=head]')
      await tap('[data-look-item=none]')
      const yaw = await page.evaluate(() => window.lobbyYaw)
      const stage = await page.locator('.quick-stage').boundingBox()
      await page.mouse.move(stage.x + stage.width * 0.4, stage.y + stage.height * 0.5)
      await page.mouse.down()
      await page.mouse.move(stage.x + stage.width * 0.63, stage.y + stage.height * 0.5, { steps: 4 })
      await page.waitForFunction((start) => Math.abs(window.lobbyYaw - start) > 0.6, yaw)
      await shot('lobby-' + view.join('x'))
      await page.mouse.up()
      if (view === landscape) await tap('.quick-look [data-dismiss]')
      else {
        const request = page.waitForResponse(
          (r) => r.request().method() === 'PUT' && new URL(r.url()).pathname === '/api/profile',
        )
        await tap('[data-look-apply]')
        const saved = await request
        assert.equal(saved.status(), 200)
        const dog = (await saved.json()).profile.heroes.dog
        assert(!dog.head && dog.face === 'shades' && dog.back === 'chain' && dog.skin === 'gold')
      }
      await page.waitForFunction(() => window.originalCanvas === document.querySelector('body > #scene'))
      assert.equal(await page.locator('#scene').count(), 1)
    }
  },
  portrait,
  webkit,
  accountHost,
)
