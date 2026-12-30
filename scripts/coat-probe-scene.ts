// Offscreen WebGL fixture. Each card shows the same posed rig with the classic
// and equipped body materials, then the equipped material on two flat grids.
import * as T from 'three'
import { clearActorCache, makeActor, type Actor } from '../src/art/index.ts'
import { HERO_IDS, SIGNATURES, type HeroId, type Look } from '../src/sim/types.ts'
import { coatings } from '../src/art/coatings.ts'

const heroes = HERO_IDS.filter((id) => !(id in SIGNATURES))
const cases: [HeroId, Look][] = [
  ...Object.keys(coatings).map((skin, i): [HeroId, Look] => [
    heroes[i],
    { skin: skin as keyof typeof coatings },
  ]),
  ...Object.entries(SIGNATURES).map(([id, signature]): [HeroId, Look] => [id as HeroId, { signature }]),
]
const size = 144
const width = 12 * size
const height = 6 * size
const atlasHeight = height + 3 * size
const background = 0x132237
const body = (actor: Actor) => actor.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh

function swatch(mesh: T.SkinnedMesh, divisions: number) {
  // Cover one bind height with constant normals, dye weight, shade and finish.
  // A vertex-only implementation sees just four corners on the coarse plane.
  const { x: bottom, y: scale } = mesh.geometry.userData.coatBounds as T.Vector2
  const geo = new T.PlaneGeometry(1 / scale, 1 / scale, divisions, divisions)
  geo.userData.coatBounds = mesh.geometry.userData.coatBounds
  const center = bottom + 0.5 / scale
  geo.translate(0, center, 0.08 / scale)
  function constant(name: string, ...values: number[]) {
    const data = new Uint8Array(geo.attributes.position.count * values.length)
    for (let i = 0; i < data.length; i += values.length) data.set(values, i)
    geo.setAttribute(name, new T.BufferAttribute(data, values.length, true))
  }
  constant('color', 100, 100, 100)
  constant('finish', 180, 128, 10)
  constant('coatMask', 255, 255)
  constant('mark', 255)
  const plane = new T.Mesh(geo, mesh.material)
  plane.scale.setScalar(scale)
  plane.position.y = -center * scale
  return plane
}

function compare([classic, equipped, coarse, dense]: ImageData[]) {
  // A stale skeleton matrix can crop ears or tails out of the evidence.
  for (const tile of [classic, equipped]) {
    const rgb = tile.data
    for (let i = 0; i < size; i++) {
      for (const offset of [i, i * size, i * size + size - 1, (size - 1) * size + i]) {
        const k = offset * 4
        if (((rgb[k] << 16) | (rgb[k + 1] << 8) | rgb[k + 2]) !== background)
          throw Error('Battle body touches the edge of its frame')
      }
    }
  }
  let changed = 0,
    sum = 0,
    outliers = 0
  const red = []
  const min = [255, 255, 255],
    max = [0, 0, 0]
  for (let i = 0; i < coarse.data.length; i += 4) {
    let delta = 0,
      error = 0
    for (let c = 0; c < 3; c++) {
      delta = Math.max(delta, Math.abs(classic.data[i + c] - equipped.data[i + c]))
      const value = coarse.data[i + c]
      min[c] = Math.min(min[c], value)
      max[c] = Math.max(max[c], value)
      error = Math.max(error, Math.abs(value - dense.data[i + c]))
    }
    if (delta > 8) changed++
    if (error > 4) outliers++
    sum += error
    red.push(coarse.data[i])
  }
  // Cow is two solid colours. On a front-lit orthographic plane, intermediate
  // reds come from the shader's antialiased boundary, not geometry or MSAA.
  const transitions = red.filter((v) => v > min[0] + 20 && v < max[0] - 20).length
  const range = Math.max(...max.map((v, c) => v - min[c]))
  return { changed, range, transitions, meanError: sum / red.length, outliers: outliers / red.length }
}

export async function render() {
  const renderer = new T.WebGLRenderer({ antialias: false })
  const gl = renderer.getContext()
  renderer.debug.onShaderError = (ctx, program, vs, fs) => {
    throw Error(
      [ctx.getProgramInfoLog(program), ctx.getShaderInfoLog(vs), ctx.getShaderInfoLog(fs)].join('\n'),
    )
  }
  const memory = () => ({ ...renderer.info.memory, programs: renderer.info.programs!.length })
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.1, 30)
  camera.position.z = 10
  const sun = new T.DirectionalLight(0xfff6df, 2)
  sun.position.set(-3, 5, 4)
  scene.add(sun, new T.HemisphereLight(0xffffff, 0xaaccee, 1.6))
  // Three lazily retains a shared DFG texture on first standard material use.
  const warm = new T.Mesh(new T.PlaneGeometry(), new T.MeshStandardMaterial())
  renderer.render(scene.add(warm), camera)
  scene.remove(warm)
  warm.geometry.dispose()
  warm.material.dispose()
  const before = memory()
  const atlas = new T.WebGLRenderTarget(width, atlasHeight, { colorSpace: T.SRGBColorSpace })
  renderer.setRenderTarget(atlas)
  renderer.setClearColor(background)
  renderer.clear()
  renderer.autoClear = false
  const program = (mesh: T.SkinnedMesh) =>
    (renderer.properties.get(mesh.material) as { currentProgram?: { id: number } }).currentProgram
  const rigs: Actor[] = []
  const programs = cases.map(([hero, look], i) => {
    const classic = makeActor(hero)
    const actor = makeActor(hero, look)
    rigs.push(classic, actor)
    const mesh = body(actor)
    const draw = (object: T.Object3D, column: number) => {
      renderer.setViewport((4 * (i % 3) + column) * size, Math.floor(i / 3) * size, size, size)
      renderer.render(scene.add(object), camera)
      scene.remove(object)
    }
    // Keep each rig's own onBeforeRender hook so Frog and Powder update
    // the camera-space hand shadows on both materials. Isolate the body
    // by hiding detachable ornaments on the equipped copy.
    for (const rig of [classic, actor]) {
      rig.animate(1 / 60, { battle: true })
      rig.root.rotation.set(0.55, 0.48, 0)
      for (const piece of rig.accessories) piece.visible = false
      // The bounds query samples skinned positions before the first draw.
      rig.root.updateMatrixWorld(true)
    }
    const box = new T.Box3().setFromObject(actor.root, true)
    const extent = box.getSize(new T.Vector3())
    const center = box.getCenter(new T.Vector3())
    camera.position.set(center.x, center.y, 10)
    camera.zoom = 0.92 / Math.max(extent.x, extent.y)
    camera.updateProjectionMatrix()
    draw(classic.root, 0)
    const shared = program(body(classic))
    draw(actor.root, 1)
    if (!shared || program(mesh) !== shared) throw Error(hero + ' failed to reuse the classic body program')

    camera.position.set(0, 0, 10)
    camera.zoom = 1
    camera.updateProjectionMatrix()
    for (const [j, divisions] of [1, 32].entries()) {
      const plane = swatch(mesh, divisions)
      draw(plane, j + 2)
      plane.geometry.dispose()
    }
    // Compare the protected half of a swatch right through the seam. The
    // opposite half ramps from zero to full pigment and material response.
    const seam = swatch(mesh, 2)
    const { position, coatMask } = seam.geometry.attributes
    for (let j = 0; j < position.count; j++) coatMask.setX(j, Number(position.getX(j) > 0))
    for (const [j, paint] of [body(classic).material, mesh.material].entries()) {
      seam.material = paint
      renderer.setViewport((2 * (i % 6) + j) * size, height + Math.floor(i / 6) * size, size, size)
      renderer.render(scene.add(seam), camera)
      scene.remove(seam)
    }
    seam.geometry.dispose()
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error(hero + ' WebGL error')
    return shared.id
  })
  // One asynchronous readback avoids driver stalls and preserves the exact RGB8 samples.
  const pixels = new Uint8Array(width * atlasHeight * 4)
  await renderer.readRenderTargetPixelsAsync(atlas, 0, 0, width, atlasHeight, pixels)
  renderer.setRenderTarget(null)
  atlas.dispose()
  for (const rig of rigs) rig.dispose()
  clearActorCache()
  const after = memory()
  if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('WebGL readback or disposal failed')
  renderer.dispose()

  const sheet = document.createElement('canvas')
  sheet.width = width
  sheet.height = height + 6 * 30
  const ctx = sheet.getContext('2d')!
  ctx.fillStyle = '#0b1523'
  ctx.fillRect(0, 0, sheet.width, sheet.height)
  ctx.fillStyle = '#eef7ff'
  ctx.font = '14px sans-serif'
  const rows = cases.map(([hero, look], i) => {
    const x = (i % 3) * 4 * size,
      y = Math.floor(i / 3) * (size + 30)
    const name = look.signature ?? look.skin
    const tiles = ['Classic · ' + hero, name, '2 triangles', '2,048 triangles'].map((title, j) => {
      const tile = ctx.createImageData(size, size)
      const left = x + j * size
      for (let k = 0; k < size; k++) {
        const start = ((Math.floor(i / 3) * size + k) * width + left) * 4
        tile.data.set(pixels.subarray(start, start + 4 * size), (size - k - 1) * 4 * size)
      }
      ctx.fillText(title!, left + 8, y + 20)
      ctx.putImageData(tile, left, y + 30)
      return tile
    })
    const start = ((height + Math.floor(i / 6) * size) * width + 2 * (i % 6) * size) * 4
    let protectedError = 0,
      paintedPixels = 0
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const k = start + (width * y + x) * 4
        let error = 0
        for (let c = 0; c < 3; c++)
          error = Math.max(error, Math.abs(pixels[k + c] - pixels[k + size * 4 + c]))
        if (x < size / 2) protectedError = Math.max(error, protectedError)
        else if (error > 8) paintedPixels++
      }
    }
    return { hero, look: name, program: programs[i], ...compare(tiles), protectedError, paintedPixels }
  })
  return { rows, before, after, png: sheet.toDataURL().split(',')[1] }
}
