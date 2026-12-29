// Browser-only fixture. Inspect the same renderer, lenses, poses and wardrobe
// effects as the app, with the clock and turntable held for each exposure.
import * as T from 'three'
import { Showcase } from '../src/view/showcase.ts'
import { Surface } from '../src/view/surface.ts'
import { HERO_IDS, SIGNATURES, SLOTS, SLOT_ITEMS, SKINS, RECALLS } from '../src/sim/types.ts'

const canvas = document.createElement('canvas')
const host = document.createElement('div')
document.body.style.cssText = 'margin:0;overflow:hidden'
canvas.style.cssText = 'position:absolute;width:100%;height:100%;inset:0'
host.style.cssText = 'position:absolute;inset:0'
document.body.append(canvas, host)
const surface = new Surface(canvas)
const stage = new Showcase(surface, host)
const { gl } = surface
const memory = () => ({ ...gl.info.memory, programs: gl.info.programs.length })
// r188 lazily shares the DFG lookup texture across PBR materials. Measure
// the empty renderer after a plain mesh so it can't mask a gallery leak.
const probe = new T.Mesh(new T.PlaneGeometry(), new T.MeshStandardMaterial())
const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 3)
camera.position.z = 1
gl.render(new T.Scene().add(probe), camera)
probe.geometry.dispose()
probe.material.dispose()
const baseline = memory()
const seen = new Set()
const context = gl.getContext()
const check = (ok, label) => {
  if (!ok) throw Error(label)
}
const width = 320
const height = 312
const angles = [0, 0.66, Math.PI / 2, Math.PI]
const dog = [
  ...SLOTS.flatMap((slot) => SLOT_ITEMS[slot].map((piece) => ({ [slot]: piece }))),
  ...SKINS.map((skin) => ({ skin })),
  { signature: SIGNATURES.dog },
]
const signatures = Object.entries(SIGNATURES).map(([id, signature]) => ({
  id,
  look: { signature },
}))
const recalls = RECALLS.slice(1).map((recall) => ({
  id: 'dog',
  look: { signature: SIGNATURES.dog, recall },
}))
const lines = (ids) => ids.map((id) => ({ id, look: {} }))
function series(ids, small) {
  const rows = []
  function add(name, page, list, effects = false) {
    for (let i = 0; i < list.length; i += 6)
      rows.push({
        name: name + '-' + (i / 6 + 1),
        page,
        actors: list.slice(i, i + 6),
        effects,
      })
  }
  for (const page of ['home', 'wardrobe']) add(page, page, lines(ids.length ? ids : HERO_IDS))
  if (!small) {
    add(
      'dog',
      'wardrobe',
      dog.map((look) => ({ id: 'dog', look })),
    )
    add('signature', 'wardrobe', signatures, true)
    add('recall', 'wardrobe', recalls, true)
  }
  return rows
}
let atlas
function frame(radians, dt = 0.01) {
  stage.yaw = radians - 0.057 * Math.sin((stage.time + dt) * 0.62)
  stage.draw(dt)
  const actor = stage.actor
  const key = actor.root.name
  check(actor.root.userData.detail === 'showcase', key + ' wrong mesh')
  check(stage.scene.environment?.name === 'Showcase reflections', key + ' no studio')
  atlas ??= stage.scene.environment
  check(atlas === stage.scene.environment, key + ' studio rebuilt')
  const contact = stage.contact.shadows
  check(contact.visible && contact.count >= 2, key + ' missing contacts')
  if (key === 'dog') check(contact.count === 5, 'Dog needs four paw shadows')
  check(context.getError() === context.NO_ERROR && !context.isContextLost(), key + ' GL error')
  seen.add(key)
}
// Compute the worst projected horizontal extent of the entire continuous
// rotation from every animated vertex's distance to the turntable axis.
function clearance() {
  const p = new T.Vector3()
  const inverse = stage.heroGroup.matrixWorld.clone().invert()
  const radius = (stage.heroGroup.scale.x * 2) / (stage.camera.right - stage.camera.left)
  let furthest = 0
  stage.actor.root.traverseVisible((mesh) => {
    if (!mesh.isMesh) return
    const matrix = inverse.clone().multiply(mesh.matrixWorld)
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      mesh.getVertexPosition(i, p).applyMatrix4(matrix)
      furthest = Math.max(furthest, p.x * p.x + p.z * p.z)
    }
  })
  return +(1 - radius * Math.sqrt(furthest)).toFixed(3)
}
async function sheet({ name, page, actors, effects }) {
  document.body.dataset.page = page
  host.style.inset = page === 'home' ? '0' : '8% 0 23%'
  const sheet = document.createElement('canvas')
  sheet.width = width * angles.length
  const rowHeight = height + 21
  sheet.height = rowHeight * actors.length
  const ctx = sheet.getContext('2d')
  const gradient = ctx.createLinearGradient(0, 0, width, height)
  gradient.addColorStop(0, '#96d0d9')
  gradient.addColorStop(1, '#e7f3e9')
  const info = []
  for (const [j, { id, look }] of actors.entries()) {
    const key = [id, ...Object.values(look)].join(' / ')
    stage.show(id, look)
    if (page === 'wardrobe') await new Promise((resolve) => setTimeout(resolve, 0))
    let fit = 1
    for (const [i, angle] of angles.entries()) {
      if (effects && i === 2) look.recall ? stage.previewRecall() : stage.previewVFX()
      frame(angle, effects && i > 1 ? 0.18 : 0.04)
      if (effects && i === 2)
        check(stage.scene.getObjectByName('Spellwork')?.geometry.drawRange.count > 0, key + ' no VFX')
      if (i === 0 || id === 'dog') fit = Math.min(fit, clearance())
      ctx.save()
      ctx.translate(width * i, rowHeight * j)
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, width, height)
      ctx.drawImage(canvas, 0, 0, width, height)
      ctx.fillStyle = '#123c4b'
      ctx.fillRect(0, height, width, rowHeight - height)
      ctx.fillStyle = '#e7f3e9'
      ctx.font = 'bold 13px sans-serif'
      if (i === 0) ctx.fillText(key, 8, height + 15)
      ctx.restore()
    }
    info.push({ key, fit, ...memory() })
  }
  return { name, info, png: sheet.toDataURL().split(',')[1] }
}
function repeat() {
  const readings = []
  document.body.dataset.page = 'home'
  host.style.inset = '0'
  for (let round = 0; round < 3; round++) {
    for (const id of HERO_IDS) {
      stage.show(id, {
        skin: round % 2 ? 'porcelain' : 'gold',
        signature: SIGNATURES[id],
        head: 'crown',
        face: 'shades',
        back: 'cape',
      })
      frame(0.45)
    }
    stage.show('dog')
    frame(0)
    readings.push(memory())
  }
  check(
    readings.every((m) => JSON.stringify(m) === JSON.stringify(readings[0])),
    'Resident allocations grew: ' + JSON.stringify(readings),
  )
  return readings
}
async function restore() {
  const loss = context.getExtension('WEBGL_lose_context')
  check(loss, 'Cannot exercise context loss')
  document.body.dataset.page = 'wardrobe'
  // Fit the entire plinth for both renders, including the low gold studs.
  host.style.inset = '10% 8% 44%'
  stage.show('dog', { face: 'monocle', signature: SIGNATURES.dog })
  stage.previewVFX()
  frame(0.53, 0.18)
  const initial = memory()
  const actor = stage.actor
  const old = atlas
  const wait = (type) =>
    new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error(type + ' timed out')), 10000)
      canvas.addEventListener(
        type,
        () => {
          clearTimeout(timeout)
          resolve()
        },
        { once: true },
      )
    })
  const lost = wait('webglcontextlost')
  loss.loseContext()
  await lost
  check(context.getError() === context.CONTEXT_LOST_WEBGL, 'Missing loss notification')
  const restored = wait('webglcontextrestored')
  // Let the loss event finish dispatching before requesting restoration.
  setTimeout(() => loss.restoreContext(), 100)
  await restored
  atlas = undefined
  frame(0.53)
  check(stage.actor === actor && atlas !== old, 'Lost the outfit or reused the old studio')
  check(stage.scene.getObjectByName('Spellwork')?.geometry.drawRange.count > 0, 'Lost signature effects')
  const recovered = memory()
  stage.show('frog')
  frame(0)
  return { initial, recovered }
}
function stop() {
  stage.hide()
  check(!stage.scene.environment && !stage.heroGroup.children.length, 'Retained studio or hero')
  stage.dispose()
  const released = memory()
  surface.dispose()
  check(
    released.geometries === baseline.geometries && released.textures === baseline.textures,
    'Leaked gallery resources ' + JSON.stringify({ released, baseline }),
  )
  const afterSurface = memory()
  check(
    !afterSurface.geometries && !afterSurface.textures && !afterSurface.programs,
    'Surface leak ' + JSON.stringify(afterSurface),
  )
  return { seen: [...seen], baseline, released, afterSurface }
}
window.exposures = { series, sheet, repeat, restore, stop }
