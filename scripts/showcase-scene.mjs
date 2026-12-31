// Browser-only fixture. Inspect the same renderer, lenses, poses and wardrobe
// effects as the app, with the clock and turntable held for each exposure.
import * as T from 'three'
import { Showcase } from '../src/view/showcase.ts'
import { Surface } from '../src/view/surface.ts'
import { HERO_IDS, SIGNATURES, SLOTS, SLOT_ITEMS, SKINS, RECALLS } from '../src/sim/types.ts'

// Only the routed GLB fixture has an origin. Procedural runs use about:blank.
const sculpt = location.origin === 'http://localhost'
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
const turn = [...angles, Math.PI * 1.25, Math.PI * 1.5, Math.PI * 2 - 0.66, Math.PI * 2]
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
function series(ids, fittings) {
  for (const id of ids) check(HERO_IDS.includes(id), 'Unknown hero ' + id)
  const rows = []
  function add(name, page, list, effects = false) {
    for (let i = 0; i < list.length; i += 6)
      rows.push({
        name: name + '-' + (i / 6 + 1),
        page,
        actors: list.slice(i, i + 6),
        fullTurn: sculpt && name === page,
        effects,
      })
  }
  for (const page of ['home', 'wardrobe']) add(page, page, lines(ids.length ? ids : HERO_IDS))
  if (fittings) {
    // Pair the same three slots as the fit test, then inspect each print
    // without regalia obscuring the boundaries of the paint mask.
    for (const id of ids) {
      const signature = SIGNATURES[id]
      add(id + '-outfits', 'wardrobe', SLOT_ITEMS.head.map((head, i) => ({
        id, look: { head, face: SLOT_ITEMS.face[i], back: SLOT_ITEMS.back[i], ...(signature && { signature }) },
      })))
      add(id + '-coats', 'wardrobe', SKINS.slice(SKINS.indexOf('roast')).map((skin) => ({ id, look: { skin } })))
    }
    add('signature', 'wardrobe', signatures.filter(({ id }) => ids.includes(id)))
  }
  if (!ids.length) {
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
const body = () => stage.actor.root.getObjectByProperty('isSkinnedMesh', true)

// Compare the source paint, masks and active shader across the GLB handoff.
function coating() {
  const { color, finish, coatMask } = body().geometry.attributes
  const { uniforms } = gl.properties.get(body().material)
  const channels = [color, finish, coatMask].flatMap((attribute) => {
    const Vector = attribute.itemSize === 2 ? T.Vector2 : T.Vector3
    const sum = new Vector()
    const point = new Vector()
    for (let i = 0; i < attribute.count; i++) sum.add(point.fromBufferAttribute(attribute, i))
    return sum.divideScalar(attribute.count).toArray()
  })
  return [...channels, uniforms.uCoatKind.value, uniforms.uSigKind.value, ...uniforms.uCoatBounds.value.toArray()]
}

function checkSculpt(id) {
  const { geometry, material } = body()
  check(
    stage.actor.root.userData.sculpted === true && geometry.userData.sculpted === true,
    id + ' missing sculpt',
  )
  const { position, uv } = geometry.attributes
  check(position.count > 0 && uv?.count === position.count, id + ' missing sculpt UVs')
  const mapped = (map) => map?.isTexture && map.image?.width > 0 && map.image.height > 0
  check(
    material.isMeshStandardMaterial &&
      mapped(material.normalMap) &&
      [material.roughnessMap, material.aoMap, material.metalnessMap].some(mapped),
    id + ' missing PBR maps',
  )
}

async function show(id, look) {
  stage.show(id, look)
  if (!sculpt) return
  const { actor, heroGroup } = stage
  const { root } = actor
  check(root.name === id, id + ' wrong actor')
  // Start away from the default facing to catch an asynchronous reset.
  stage.rotate(0.31)
  const yaw = stage.yaw
  const before = gl.info.render.frame
  stage.draw(0.01)
  if (!seen.has(id)) {
    check(gl.info.render.frame > before && gl.info.render.triangles > 0, id + ' missing first draw')
    check(
      !root.userData.sculpted && !body().geometry.userData.sculpted,
      id + ' skipped procedural first draw',
    )
  }
  const paint = coating()
  const scale = root.scale.clone()
  const pivot = root.position.clone()
  const fit = heroGroup.scale.clone()
  const anchor = heroGroup.position.x
  function stable() {
    check(stage.actor === actor && actor.root === root && root.parent === heroGroup, id + ' replaced actor')
    check(root.scale.equals(scale) && heroGroup.scale.equals(fit), id + ' changed scale')
    check(root.position.equals(pivot) && heroGroup.position.x === anchor, id + ' moved pivot')
  }
  const deadline = performance.now() + 20000
  while (root.userData.sculpted !== true) {
    check(performance.now() < deadline, id + ' timed out waiting for sculpt')
    await new Promise(requestAnimationFrame)
    stage.draw(0.08)
    stable()
    check(stage.yaw === yaw, id + ' changed yaw during load')
  }
  checkSculpt(id)
  check(
    coating().every((value, i) => Math.abs(value - paint[i]) < 0.001),
    id + ' changed coating',
  )
  return stable
}

function frame(radians, dt = 0.01) {
  stage.rotate(radians - stage.yaw - 0.057 * Math.sin((stage.time + dt) * 0.62))
  stage.draw(dt)
  const actor = stage.actor
  const key = actor.root.name
  check(Math.abs(stage.heroGroup.rotation.y - radians) < 1e-6, key + ' missed turn')
  if (sculpt) checkSculpt(key)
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
async function sheet({ name, page, actors, effects, fullTurn }) {
  document.body.dataset.page = page
  host.style.inset = page === 'home' ? '0' : '8% 0 23%'
  const sheet = document.createElement('canvas')
  sheet.width = width * angles.length
  const rowHeight = height + 21
  const reverse = fullTurn && actors.some(({ id }) => id === 'dog')
  sheet.height = rowHeight * (actors.length + Number(reverse))
  const ctx = sheet.getContext('2d')
  const gradient = ctx.createLinearGradient(0, 0, width, height)
  gradient.addColorStop(0, '#96d0d9')
  gradient.addColorStop(1, '#e7f3e9')
  const info = []
  for (const [j, { id, look }] of actors.entries()) {
    const key = [id, ...Object.values(look)].join(' / ')
    const stable = await show(id, look)
    if (page === 'wardrobe') await new Promise((resolve) => setTimeout(resolve, 0))
    let fit = 1
    for (const [i, angle] of (fullTurn ? turn : angles).entries()) {
      if (effects && i === 2) look.recall ? stage.previewRecall() : stage.previewVFX()
      frame(angle, effects && i > 1 ? 0.18 : 0.04)
      stable?.()
      if (effects && i === 2)
        check(stage.scene.getObjectByName('Spellwork')?.geometry.drawRange.count > 0, key + ' no VFX')
      if (fullTurn || i === 0 || id === 'dog') fit = Math.min(fit, clearance())
      // Reuse the reverse sweep for a second row of Dog exposures.
      const back = i >= angles.length
      if (back && id !== 'dog') continue
      const column = i % angles.length
      ctx.save()
      ctx.translate(width * column, rowHeight * (back ? actors.length : j))
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, width, height)
      ctx.drawImage(canvas, 0, 0, width, height)
      ctx.fillStyle = '#123c4b'
      ctx.fillRect(0, height, width, rowHeight - height)
      ctx.fillStyle = '#e7f3e9'
      ctx.font = 'bold 13px sans-serif'
      if (column === 0) ctx.fillText(back ? key + ' / reverse' : key, 8, height + 15)
      ctx.restore()
    }
    info.push({ key, fit, ...memory() })
  }
  return { name, info, png: sheet.toDataURL().split(',')[1] }
}
async function repeat() {
  const readings = []
  document.body.dataset.page = 'home'
  host.style.inset = '0'
  for (let round = 0; round < 3; round++) {
    for (const id of HERO_IDS) {
      await show(id, {
        skin: round % 2 ? 'porcelain' : 'gold',
        signature: SIGNATURES[id],
        head: 'crown',
        face: 'shades',
        back: 'cape',
      })
      frame(0.45)
    }
    await show('dog')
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
  await show('dog', { face: 'monocle', signature: SIGNATURES.dog })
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
  await show('frog')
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
